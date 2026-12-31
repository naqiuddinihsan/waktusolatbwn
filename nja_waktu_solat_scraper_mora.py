"""
Script Name: nja_waktu_solat_scraper_mora.py
Version: 1.13.0
Description: Forces Asia/Brunei timezone to prevent server-side date shifting. Uses isolated browser contexts per month to defeat ASP.NET AJAX crashes.
"""

import json
import re
import sys
import os
from datetime import datetime, timezone, timedelta
from playwright.sync_api import sync_playwright

def parse_time_to_24h(raw_text, prayer_name):
    text = raw_text.strip()
    match = re.search(r'(\d{1,2})[.:](\d{2})', text)
    if not match: return text
    
    hour = int(match.group(1))
    minute = int(match.group(2))
    
    pm_prayers = ["zuhur", "asar", "maghrib", "isya"]
    if prayer_name.lower() in pm_prayers:
        if hour < 12: hour += 12
    else:
        if hour == 12: hour = 0
        
    return f"{hour:02d}:{minute:02d}"

def extract_prayer_times():
    url = "https://www.mora.gov.bn/SitePages/WaktuSembahyang.aspx"
    months = ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai", "Ogos", "September", "Oktober", "November", "Disember"]
    
    year = sys.argv[1] if len(sys.argv) > 1 else str(datetime.now().year)
    print(f"Targeting year: {year}")
    
    structured_json = {}

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        # CRITICAL: Force Brunei Timezone so KHEU's server generates the correct Hijri dates
        context = browser.new_context(
            timezone_id="Asia/Brunei",
            locale="ms-BN"
        )

        for month_idx, month in enumerate(months):
            page = context.new_page()
            try:
                print(f"Fetching {month} {year}...")
                page.goto(url, wait_until="networkidle", timeout=60000)
                page.wait_for_timeout(3000)

                # Set Zone strictly by searching options
                for sel in page.locator("select").all():
                    if "Tutong" in sel.inner_text():
                        for opt in sel.locator("option").all_inner_texts():
                            if "Brunei" in opt and "Muara" in opt:
                                sel.select_option(label=opt)
                                page.wait_for_timeout(1500)
                                break
                        break

                # Set Year
                for sel in page.locator("select").all():
                    if year in sel.inner_text() or str(int(year)-1) in sel.inner_text():
                        for opt in sel.locator("option").all_inner_texts():
                            if year in opt:
                                sel.select_option(label=opt)
                                page.wait_for_timeout(1500)
                                break
                        break

                # Set Month
                for sel in page.locator("select").all():
                    if "Januari" in sel.inner_text() and "Disember" in sel.inner_text():
                        for opt in sel.locator("option").all_inner_texts():
                            if month.lower() == opt.lower().strip():
                                sel.select_option(label=opt)
                                page.wait_for_timeout(1500)
                                break
                        break

                # Click Paparkan and wait for AJAX
                btn = page.locator("input[value='Paparkan'], button:has-text('Paparkan')").first
                if btn.count() > 0:
                    btn.click(force=True)
                    page.wait_for_timeout(8000) 

                rows = page.locator("table tr").all()
                expected_month_str = f"-{month_idx + 1:02d}-" 

                for row in rows:
                    cols = row.locator("td, th").all()
                    col_texts = [col.inner_text().strip() for col in cols]
                    
                    if len(col_texts) > 7 and "Tarikh" not in col_texts[0] and "Tarikh" not in col_texts[1]:
                        idx_offset = None
                        formatted_date = ""
                        
                        m0 = re.match(r'(\d{1,2})[-/](\d{1,2})[-/](\d{4})', col_texts[0])
                        m1 = re.match(r'(\d{1,2})[-/](\d{1,2})[-/](\d{4})', col_texts[1])
                        
                        if m0:
                            idx_offset = -1
                            formatted_date = f"{int(m0.group(1)):02d}-{int(m0.group(2)):02d}-{m0.group(3)}"
                        elif m1:
                            idx_offset = 0
                            formatted_date = f"{int(m1.group(1)):02d}-{int(m1.group(2)):02d}-{m1.group(3)}"

                        if idx_offset is not None:
                            hijrah = col_texts[1].strip() if idx_offset == -1 else col_texts[2].strip()

                            # Guard against ghost rows
                            if expected_month_str in formatted_date:
                                structured_json[formatted_date] = {
                                    "date_gregorian": formatted_date,
                                    "date_hijrah": hijrah,
                                    "imsak": parse_time_to_24h(col_texts[3 + idx_offset], "imsak"),
                                    "subuh": parse_time_to_24h(col_texts[4 + idx_offset], "subuh"),
                                    "syuruk": parse_time_to_24h(col_texts[5 + idx_offset], "syuruk"),
                                    "duha": parse_time_to_24h(col_texts[6 + idx_offset], "duha"),
                                    "zuhur": parse_time_to_24h(col_texts[7 + idx_offset], "zuhur"),
                                    "asar": parse_time_to_24h(col_texts[8 + idx_offset], "asar"),
                                    "maghrib": parse_time_to_24h(col_texts[9 + idx_offset], "maghrib"),
                                    "isya": parse_time_to_24h(col_texts[10 + idx_offset], "isya")
                                }
            except Exception as e:
                print(f"Error on {month}: {e}")
            finally:
                page.close() 

        browser.close()

    # CRITICAL FAILSAFE: Do not overwrite if scraping failed
    if len(structured_json) == 0:
        print("CRITICAL ERROR: No data scraped. The KHEU website structure may have changed, or the table is empty.")
        print("Aborting script to protect existing 'waktu_solat.json' from being wiped.")
        sys.exit(1)

    brunei_tz = timezone(timedelta(hours=8))
    last_updated = datetime.now(brunei_tz).isoformat()
    structured_json["metadata"] = {"last_updated": last_updated}

    archive_dir = os.path.join("data", "prayer_data", "bn-brunei")
    os.makedirs(archive_dir, exist_ok=True)
    year_file = os.path.join(archive_dir, f"bwn_waktu_solat_{year}.json")
    print(f"Saving {year} prayer data to {year_file}...")
    with open(year_file, mode="w", encoding="utf-8") as f:
        json.dump(structured_json, f, indent=2, ensure_ascii=False)

    target_year_int = int(year)
    active_years = {target_year_int - 1, target_year_int}
    json_file = os.path.join("data", "waktu_solat.json")
    merged_json = {}

    if os.path.exists(json_file):
        try:
            with open(json_file, mode="r", encoding="utf-8") as f:
                existing = json.load(f)
            for k, v in existing.items():
                if re.match(r'^\d{2}-\d{2}-\d{4}$', k) and int(k.split('-')[2]) in active_years:
                    merged_json[k] = v
        except Exception as e:
            print(f"Warning: could not read existing {json_file}: {e}")

    prev_archive = os.path.join(archive_dir, f"bwn_waktu_solat_{target_year_int - 1}.json")
    if os.path.exists(prev_archive):
        try:
            with open(prev_archive, mode="r", encoding="utf-8") as f:
                prev_data = json.load(f)
            for k, v in prev_data.items():
                if re.match(r'^\d{2}-\d{2}-\d{4}$', k) and k not in merged_json:
                    merged_json[k] = v
        except Exception as e:
            print(f"Warning: could not read {prev_archive}: {e}")

    for k, v in structured_json.items():
        if k != "metadata":
            merged_json[k] = v

    all_years = set(active_years)
    all_iso_dates = [f"{k[6:10]}-{k[3:5]}-{k[0:2]}" for k in merged_json if re.match(r'^\d{2}-\d{2}-\d{4}$', k)]
    for fname in os.listdir(archive_dir):
        m_yr = re.match(r'^bwn_waktu_solat_(\d{4})\.json$', fname)
        if m_yr:
            yr_num = int(m_yr.group(1))
            all_years.add(yr_num)
            try:
                with open(os.path.join(archive_dir, fname), mode="r", encoding="utf-8") as f:
                    arch = json.load(f)
                for k in arch:
                    if re.match(r'^\d{2}-\d{2}-\d{4}$', k):
                        all_iso_dates.append(f"{k[6:10]}-{k[3:5]}-{k[0:2]}")
            except Exception:
                pass

    merged_json["metadata"] = {
        "last_updated": last_updated,
        "min_date": min(all_iso_dates) if all_iso_dates else f"{target_year_int}-01-01",
        "max_date": max(all_iso_dates) if all_iso_dates else f"{target_year_int}-12-31",
        "legacy_years": sorted(all_years),
    }

    print(f"Saving rolling active window ({sorted(active_years)}) to {json_file}...")
    with open(json_file, mode="w", encoding="utf-8") as f:
        json.dump(merged_json, f, indent=2, ensure_ascii=False)
        
    print("Extraction complete. Safely updated with new data.")

if __name__ == "__main__":
    extract_prayer_times()
