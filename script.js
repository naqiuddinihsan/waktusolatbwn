/*
File Name: script.js
Version: 0.16.31
Description: Stripped out dead Javascript DOM hooks for the removed Nightstand countdown widget.
*/

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => console.log('SW registration failed:', err));
  });
}

const DATA_REMOTE_BASE = "https://raw.githubusercontent.com/naqiuddinihsan/waktusolatbwn/main/data/";
const WAKTU_SOLAT_DATA_FILE = "waktu_solat.json";
const ARCHIVE_DATA_DIR = "prayer_data/bn-brunei/";
const FADHILAT_DATA_FILE = "fadhilat.json";

const loadedYearPromises = {};

let currentLang = "ms";
let visualsEnabled = localStorage.getItem('bwn_visuals') === 'true';
let wakeLock = null;

let fullYearSchedule = {};
let fadhilatData = null;

// The app defaults to tracking 'today'. If true, it auto-rolls over at midnight.
let isTrackingToday = true;
let selectedDate = new Date();

let quranCache = {};
let isQuranLoaded = false;
let currentQuranFontSize = parseFloat(localStorage.getItem('quranFontSize')) || 2.2;

const nightstandQuery = window.matchMedia('(orientation: landscape) and (max-height: 600px)');

async function evaluateWakeLock() {
  if (!('wakeLock' in navigator)) return;
  const isNightstand = nightstandQuery.matches && !document.body.classList.contains('quran-active');
  const isVisible = document.visibilityState === 'visible';

  if (isNightstand && isVisible) {
    if (wakeLock === null) {
      try { 
        wakeLock = await navigator.wakeLock.request('screen'); 
        console.log("Wake Lock acquired.");
      } catch (err) { console.warn('Wake Lock failed:', err.message); }
    }
  } else {
    if (wakeLock !== null) {
      wakeLock.release().then(() => { 
        wakeLock = null; 
        console.log("Wake Lock released.");
      });
    }
  }
}

nightstandQuery.addEventListener('change', evaluateWakeLock);
document.addEventListener('visibilitychange', evaluateWakeLock);
document.addEventListener('click', evaluateWakeLock);

const SVG_PULL = `<svg viewBox="0 0 24 24" width="22" height="22" stroke="var(--text-secondary)" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" style="transition: transform 0.2s;"><line x1="12" y1="5" x2="12" y2="19"></line><polyline points="19 12 12 19 5 12"></polyline></svg>`;
const SVG_RELEASE = `<svg viewBox="0 0 24 24" width="22" height="22" stroke="var(--text-secondary)" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" style="transition: transform 0.2s; transform: rotate(180deg)"><line x1="12" y1="5" x2="12" y2="19"></line><polyline points="19 12 12 19 5 12"></polyline></svg>`;
const SVG_SPINNER = `<span class="ptr-spinner"></span>`;

const SVG_SUN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
const SVG_MOON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;

function vibrateTap() {
  if (navigator.vibrate) {
    try { navigator.vibrate(15); } catch (e) {}
  }
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function toArabicNumeral(enNum) {
  return ("" + enNum).replace(/[0-9]/g, function(t) {
      return String.fromCharCode(t.charCodeAt(0) + 1584);
  });
}

const I18N = {
  ms: {
    appTitle: "Waktu Solat BWN",
    nowLabel: "Sekarang:",
    enteredAt: "Masuk pada",
    toNext: "ke",
    localeDate: "ms-MY",
    yesterdaySuffix: "(Malam Tadi)",
    tomorrowSuffix: "(Esok)",
    viewingOtherDate: "Tarikh Pilihan:",
    resetToday: "Kembali ke Hari Ini",
    noData: "Tiada Data",
    nsTimeLeft: "Time left:",
    nsNextLabel: "Next:",
    nsStartsAt: "Starts at",
    dataAsOf: "Data dikemas kini pada",
    quranModeVerse: "Ayat",
    quranModeReading: "Mushaf",
    badges: { qabliyyah: "Qabliyyah", ba_diyyah: "Ba'diyyah", witir: "Witir", sunat: "Sunat" },
    districts: [
      { val: 0, text: "Brunei-Muara" },
      { val: 3, text: "Belait (+3 min)" },
      { val: 1, text: "Tutong (+1 min)" },
      { val: 0, text: "Temburong" }
    ],
    prayers: { imsak: "Imsak", subuh: "Subuh", syuruk: "Syuruk", duha: "Duha", zuhur: "Zuhur", asar: "Asar", maghrib: "Maghrib", isya: "Isya'" },
    about: { title: "Maklumat Aplikasi", sourceLabel: "Sumber Data Rasmi:", sourceName: "Kementerian Hal Ehwal Ugama (KHEU) Brunei", devLabel: "Dibangunkan oleh:", version: "Versi 0.16.31" }
  },
  en: {
    appTitle: "Waktu Solat BWN",
    nowLabel: "Now:",
    enteredAt: "Entered at",
    toNext: "to",
    localeDate: "en-GB",
    yesterdaySuffix: "(Last Night)",
    tomorrowSuffix: "(Tomorrow)",
    viewingOtherDate: "Selected Date:",
    resetToday: "Back to Today",
    noData: "No Data Available",
    nsTimeLeft: "Time left:",
    nsNextLabel: "Next:",
    nsStartsAt: "Starts at",
    dataAsOf: "Data as of",
    quranModeVerse: "Verse",
    quranModeReading: "Reading",
    badges: { qabliyyah: "Qabliyyah", ba_diyyah: "Ba'diyyah", witir: "Witr", sunat: "Sunnah" },
    districts: [
      { val: 0, text: "Brunei-Muara" },
      { val: 3, text: "Belait (+3 min)" },
      { val: 1, text: "Tutong (+1 min)" },
      { val: 0, text: "Temburong" }
    ],
    prayers: { imsak: "Imsak", subuh: "Fajr", syuruk: "Sunrise", duha: "Dhuha", zuhur: "Zuhr", asar: "Asr", maghrib: "Maghrib", isya: "Isha'" },
    about: { title: "App Information", sourceLabel: "Official Data Source:", sourceName: "Ministry of Religious Affairs (MORA) Brunei", devLabel: "Developed by:", version: "Version 0.16.31" }
  }
};

const ALL_KEYS = ["imsak", "subuh", "syuruk", "duha", "zuhur", "asar", "maghrib", "isya"];

let cachedSchedule = {
  imsak: "04:42", subuh: "04:52", syuruk: "06:09", duha: "06:31",
  zuhur: "12:13", asar: "15:22", maghrib: "18:15", isya: "19:24"
};
let hijrahString = "13 Rabiulakhir 1448 H";

function timeStringToMinutes(str) {
  if (!str || str === "--:--") return NaN;
  const parts = str.split(":");
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

function minutesToDisplay(mins) {
  if (isNaN(mins)) return "--:--";
  let normalized = (mins % 1440 + 1440) % 1440;
  let h = Math.floor(normalized / 60);
  let m = normalized % 60;
  let period = h >= 12 ? "PM" : "AM";
  let displayH = h % 12;
  displayH = displayH === 0 ? 12 : displayH;
  let displayM = m < 10 ? "0" + m : m;
  return displayH + ":" + displayM + " " + period;
}

function populateDistricts() {
  const sel = document.getElementById("district-select");
  if (!sel) return;
  const currentVal = sel.value || "0";
  sel.innerHTML = "";
  I18N[currentLang].districts.forEach(d => {
    let opt = document.createElement("option");
    opt.value = d.val;
    opt.textContent = d.text;
    if (d.val == currentVal) opt.selected = true;
    sel.appendChild(opt);
  });
}

function handleDistrictChange() {
  vibrateTap();
  updateTick();
}

function applyVisualState() {
  const toggleBtn = document.getElementById('visuals-toggle');
  if (toggleBtn) toggleBtn.textContent = visualsEnabled ? "BG ON" : "BG OFF";
  if (visualsEnabled) { document.body.classList.remove('visuals-off'); } 
  else { document.body.classList.add('visuals-off'); }
}

function toggleVisuals() {
  vibrateTap();
  visualsEnabled = !visualsEnabled;
  localStorage.setItem('bwn_visuals', visualsEnabled ? 'true' : 'false');
  applyVisualState();
  updateTick();
}

function setLanguage(lang) {
  vibrateTap();
  currentLang = lang;
  const btnMs = document.getElementById("lang-btn-ms");
  const btnEn = document.getElementById("lang-btn-en");
  if (btnMs) btnMs.classList.toggle("active", lang === "ms");
  if (btnEn) btnEn.classList.toggle("active", lang === "en");

  const t = I18N[currentLang];
  setText("ui-app-title", t.appTitle);
  document.title = t.appTitle;
  setText("reset-date-btn", t.resetToday);
  setText("ui-now-label", t.nowLabel);
  
  setText("mode-verse", t.quranModeVerse);
  setText("mode-reading", t.quranModeReading);

  let sel = document.getElementById("district-select");
  let savedIndex = sel ? sel.selectedIndex : 0;
  populateDistricts();
  if (sel) sel.selectedIndex = savedIndex > -1 ? savedIndex : 0;

  let dataAsOfStr = "";
  if (fullYearSchedule && fullYearSchedule.metadata && fullYearSchedule.metadata.last_updated) {
    const dObj = new Date(fullYearSchedule.metadata.last_updated);
    const fmt = dObj.toLocaleString(t.localeDate, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    dataAsOfStr = `<br><span style="margin-top: 6px; display: inline-block; color: var(--text-muted); font-size: 0.65rem;">${t.dataAsOf}: ${fmt}</span>`;
  }

  setText("about-title", t.about.title);
  const aboutBody = document.getElementById("about-body-content");
  if (aboutBody) {
    aboutBody.innerHTML = `
      <p><strong>${t.about.sourceLabel}</strong><br><a href="https://www.mora.gov.bn/SitePages/WaktuSembahyang.aspx" target="_blank">${t.about.sourceName}</a></p>
      <p><strong>Data Al-Quran:</strong><br><a href="https://quran.com" target="_blank">Quran.com Foundation API</a><br><span style="font-size: 0.75rem; color: var(--text-secondary);">Terjemahan BM: Abdullah Basmeih<br>Terjemahan EN: Saheeh International, Yusuf Ali</span></p>
      <p><strong>${t.about.devLabel}</strong><br><a href="https://www.qwamii.com" target="_blank">Qwamii</a> / <a href="https://www.behance.net/naqiuddinihsan" target="_blank">Naqiuddin Ihsan</a></p>
      <p class="about-version">${t.about.version}${dataAsOfStr}</p>
    `;
  }
  setDateHeaders();
  updateTick();
}

function checkDateStatus() {
  const isToday = selectedDate.toDateString() === new Date().toDateString();
  const resetBtnWrapper = document.getElementById('return-today-wrapper');
  const heroCard = document.getElementById('hero-tracker-card');
  const dateStacked = document.querySelector('.date-stacked');

  if (isToday) {
    if(resetBtnWrapper) resetBtnWrapper.classList.remove('is-visible');
    if(dateStacked) dateStacked.classList.remove('is-not-today');
    if(heroCard) heroCard.classList.remove('is-collapsed');
  } else {
    if(resetBtnWrapper) resetBtnWrapper.classList.add('is-visible');
    if(dateStacked) dateStacked.classList.add('is-not-today');
    if(heroCard) heroCard.classList.add('is-collapsed'); 
  }
}

function handleDateChange(e) {
  if (e.target.value) {
    isTrackingToday = false; // Disable auto-rollover when user manually picks a date
    const [y, m, d] = e.target.value.split('-');
    selectedDate = new Date(Number(y), Number(m) - 1, Number(d));
    animateDateUpdate();
  }
}

function resetDateToToday() {
  vibrateTap();
  isTrackingToday = true; // Re-enable auto-rollover
  selectedDate = new Date();
  document.getElementById('native-date-input').value = "";
  animateDateUpdate();
}

function animateDateUpdate() {
  const list = document.getElementById("prayer-list-container");
  if (list) list.classList.add("is-updating");
  
  setTimeout(() => {
    syncScheduleToSelectedDate();
    if (list) list.classList.remove("is-updating");
  }, 150);
}

function applyDatePickerLimits() {
  const keys = Object.keys(fullYearSchedule).filter(k => /^\d{2}-\d{2}-\d{4}$/.test(k));
  const candidates = [];

  if (keys.length > 0) {
    const parsedDates = keys.map(k => {
      const [d, m, y] = k.split('-');
      return `${y}-${m}-${d}`;
    });
    parsedDates.sort();
    candidates.push(parsedDates[0], parsedDates[parsedDates.length - 1]);
  }

  const meta = fullYearSchedule && fullYearSchedule.metadata;
  if (meta) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(meta.min_date || "")) candidates.push(meta.min_date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(meta.max_date || "")) candidates.push(meta.max_date);
  }

  if (candidates.length > 0) {
    candidates.sort();
    const input = document.getElementById("native-date-input");
    if (input) {
      input.min = candidates[0];
      input.max = candidates[candidates.length - 1];
    }
  }
}

function syncScheduleToSelectedDate() {
  const day = String(selectedDate.getDate()).padStart(2, "0");
  const month = String(selectedDate.getMonth() + 1).padStart(2, "0");
  const year = selectedDate.getFullYear();
  const dateKey = `${day}-${month}-${year}`;
  const t = I18N[currentLang];

  if (fullYearSchedule && fullYearSchedule[dateKey]) {
    cachedSchedule = fullYearSchedule[dateKey];
    hijrahString = fullYearSchedule[dateKey].date_hijrah || hijrahString;
  } else {
    if (fullYearSchedule && Object.keys(fullYearSchedule).length > 0 && !loadedYearPromises[year]) {
      loadYearArchive(year).then(loaded => {
        if (loaded) syncScheduleToSelectedDate();
      });
    } else {
      console.warn("Offline/Missing data for chosen date: " + dateKey);
    }
    cachedSchedule = {
      imsak: "--:--", subuh: "--:--", syuruk: "--:--", duha: "--:--",
      zuhur: "--:--", asar: "--:--", maghrib: "--:--", isya: "--:--"
    };
    hijrahString = t.noData;
  }
  setDateHeaders();
  checkDateStatus();
  updateTick();
}

function getAdjustedSchedule() {
  const adjusted = {};
  const sel = document.getElementById("district-select");
  const offset = parseInt((sel ? sel.value : 0) || 0, 10);
  ALL_KEYS.forEach(function(key) {
    if (cachedSchedule[key] === "--:--") {
      adjusted[key] = NaN;
    } else {
      let baseMins = timeStringToMinutes(cachedSchedule[key]);
      adjusted[key] = baseMins + offset;
    }
  });
  return adjusted;
}

function openPrayerModal(key) {
  vibrateTap();
  const t = I18N[currentLang];
  const prayerName = t.prayers[key];
  
  let detail = { desc: "-", benefit: "-", source: "-" };
  if (fadhilatData && fadhilatData[currentLang] && fadhilatData[currentLang][key]) {
    detail = fadhilatData[currentLang][key];
  }

  const adjustedTimes = getAdjustedSchedule();
  const timeStr = minutesToDisplay(adjustedTimes[key]);

  const modalTitle = document.getElementById("modal-title");
  if (modalTitle) modalTitle.textContent = prayerName + " (" + timeStr + ")";

  let bodyHtml =
    '<p class="modal-desc"><strong>Waktu:</strong> ' + timeStr + '</p>' +
    '<p class="modal-desc">' + detail.desc + '</p>' +
    '<div class="modal-benefit-box">' +
      '<strong>Kelebihan / Fadilat:</strong><br>' + detail.benefit +
    '</div>' +
    '<p class="modal-source"><strong>Sumber Rujukan:</strong> ' + detail.source + '</p>';

  const modalBody = document.getElementById("modal-body-content");
  if (modalBody) modalBody.innerHTML = bodyHtml;

  const modal = document.getElementById("info-modal");
  if (modal) modal.classList.add("is-visible");
}

function openAboutModal() {
  vibrateTap();
  const modal = document.getElementById("about-modal");
  if (modal) modal.classList.add("is-visible");
}

function closeModal(event) {
  const modal = document.getElementById("info-modal");
  if (modal) modal.classList.remove("is-visible");
}

function closeAboutModal(event) {
  const modal = document.getElementById("about-modal");
  if (modal) modal.classList.remove("is-visible");
}

function renderPrayerList(adjustedTimes, activeKey) {
  const list = document.getElementById("prayer-list-container");
  if (!list) return;
  list.innerHTML = "";

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const isToday = selectedDate.toDateString() === now.toDateString();
  const b = I18N[currentLang].badges;

  const sequence = [
    { key: "imsak", type: "secondary" },
    { key: "subuh", type: "fardhu", badges: [{ text: b.qabliyyah + " &#10003;", type: "is-ok" }, { text: b.ba_diyyah + " &#10007;", type: "is-haram" }] },
    { key: "syuruk", type: "secondary" },
    { key: "duha", type: "secondary", badges: [{ text: b.sunat + " &#10003;", type: "is-ok" }] },
    { key: "zuhur", type: "fardhu", badges: [{ text: b.qabliyyah + " &#10003;", type: "is-ok" }, { text: b.ba_diyyah + " &#10003;", type: "is-ok" }] },
    { key: "asar", type: "fardhu", badges: [{ text: b.qabliyyah + " &#10003;", type: "is-ok" }, { text: b.ba_diyyah + " &#10007;", type: "is-haram" }] },
    { key: "maghrib", type: "fardhu", badges: [{ text: b.qabliyyah + " &#10003;", type: "is-ok" }, { text: b.ba_diyyah + " &#10003;", type: "is-ok" }] },
    { key: "isya", type: "fardhu", badges: [{ text: b.qabliyyah + " &#10003;", type: "is-ok" }, { text: b.ba_diyyah + " &#10003;", type: "is-ok" }, { text: b.witir + " &#10003;", type: "is-ok" }] }
  ];

  sequence.forEach(function(item) {
    const row = document.createElement("div");
    row.className = "prayer-row is-" + item.type;
    const prayerMins = adjustedTimes[item.key];
    const prayerName = I18N[currentLang].prayers[item.key];

    if (isToday && !isNaN(prayerMins)) {
      if (item.key === activeKey) { row.classList.add("is-active"); } 
      else if (prayerMins < currentMinutes) { row.classList.add("is-past"); }
    }

    let badgesHtml = '';
    if (item.badges) {
      item.badges.forEach(badge => { badgesHtml += `<span class="fiqh-badge ${badge.type}">${badge.text}</span>`; });
    }

    const nameClass = item.type === "fardhu" ? "row-left-fardhu" : "row-left-sec";
    const timeClass = item.type === "fardhu" ? "row-right-fardhu" : "row-right-sec";

    row.innerHTML =
      `<div class="${nameClass}">${prayerName}</div>` +
      `<div class="row-mid">${badgesHtml}</div>` +
      `<div class="${timeClass}">${minutesToDisplay(prayerMins)}</div>`;

    list.appendChild(row);
  });
}

function renderNightstandPrayerList(adjustedTimes, state) {
  const nsList = document.getElementById("ns-prayer-list");
  if (!nsList) return;
  nsList.innerHTML = "";

  const isToday = selectedDate.toDateString() === new Date().toDateString();
  const sequence = ["imsak", "subuh", "syuruk", "duha", "zuhur", "asar", "maghrib", "isya"];

  sequence.forEach(key => {
    const row = document.createElement("div");
    let cls = "ns-prayer-row";
    
    if (isToday) {
       if (state.active && state.active.key === key) cls += " is-active-ns";
       if (state.next && state.next.key === key) cls += " is-next";
    }
    
    row.className = cls;
    const prayerName = I18N[currentLang].prayers[key];
    const prayerMins = adjustedTimes[key];
    
    row.innerHTML = `<span>${prayerName}</span><span>${minutesToDisplay(prayerMins)}</span>`;
    nsList.appendChild(row);
  });
}

function checkFridayBanner() {
  const banner = document.getElementById('friday-banner');
  if (!banner) return;
  
  if (localStorage.getItem('hideFridayBanner') === new Date().toDateString()) {
    banner.classList.remove('is-visible');
    return;
  }
  
  const now = new Date();
  
  if (now.getDay() === 5) {
     banner.classList.add('is-visible');
  } else {
     banner.classList.remove('is-visible');
  }
}

function determinePrayerState(adjustedTimes) {
  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();
  const currentSecs = now.getSeconds();
  const t = I18N[currentLang];

  if (isNaN(adjustedTimes["subuh"])) {
    return { active: null, next: null, currentMinutes: currentMins, currentSeconds: currentSecs };
  }

  const sequence = ALL_KEYS.map(key => ({ key: key, mins: adjustedTimes[key] }));

  let activeItem = null;
  let nextItem = null;

  if (currentMins < sequence[0].mins) {
    activeItem = { key: "isya", name: t.prayers["isya"] + " " + t.yesterdaySuffix, mins: sequence[sequence.length - 1].mins - 1440 };
    nextItem = { key: sequence[0].key, name: t.prayers[sequence[0].key], mins: sequence[0].mins };
  } else {
    for (let i = 0; i < sequence.length; i++) {
      if (i === sequence.length - 1) {
        activeItem = { key: sequence[i].key, name: t.prayers[sequence[i].key], mins: sequence[i].mins };
        nextItem = { key: sequence[0].key, name: t.prayers[sequence[0].key] + " " + t.tomorrowSuffix, mins: sequence[0].mins + 1440 };
      } else if (currentMins >= sequence[i].mins && currentMins < sequence[i + 1].mins) {
        activeItem = { key: sequence[i].key, name: t.prayers[sequence[i].key], mins: sequence[i].mins };
        nextItem = { key: sequence[i + 1].key, name: t.prayers[sequence[i + 1].key], mins: sequence[i + 1].mins };
        break;
      }
    }
  }

  return { active: activeItem, next: nextItem, currentMinutes: currentMins, currentSeconds: currentSecs };
}

function updateSkyVisuals(adjustedTimes, currentMins) {
  const skyBg = document.getElementById("sky-bg");
  const celestial = document.getElementById("celestial-body");
  const cloudsLayer = document.getElementById("clouds-layer");

  if (!skyBg || !celestial || !cloudsLayer) return;

  if (!visualsEnabled) {
    skyBg.style.background = "#050505";
    celestial.style.opacity = "0";
    cloudsLayer.style.opacity = "0";
    return;
  }

  const subuhMins = isNaN(adjustedTimes.subuh) ? 300 : adjustedTimes.subuh;
  const syurukMins = isNaN(adjustedTimes.syuruk) ? 360 : adjustedTimes.syuruk;
  const zuhurMins = isNaN(adjustedTimes.zuhur) ? 720 : adjustedTimes.zuhur;
  const asarMins = isNaN(adjustedTimes.asar) ? 900 : adjustedTimes.asar;
  const maghribMins = isNaN(adjustedTimes.maghrib) ? 1080 : adjustedTimes.maghrib;
  const isyaMins = isNaN(adjustedTimes.isya) ? 1140 : adjustedTimes.isya;

  let isDay = currentMins >= subuhMins && currentMins < maghribMins;
  celestial.style.opacity = "1";

  if (isDay) {
    cloudsLayer.style.opacity = "0.7";
    let dayDuration = Math.max(1, maghribMins - subuhMins);
    let dayProgress = Math.max(0, Math.min(1, (currentMins - subuhMins) / dayDuration));

    celestial.style.background = "radial-gradient(circle, #fffdf2 0%, #ffe484 50%, transparent 100%)";
    celestial.style.boxShadow = "0 0 50px 25px rgba(255, 228, 132, 0.45)";
    celestial.style.left = (5 + (dayProgress * 90)) + "vw";

    let heightMultiplier = Math.sin(dayProgress * Math.PI);
    celestial.style.top = (85 - (heightMultiplier * 70)) + "vh";

    if (currentMins >= subuhMins && currentMins < syurukMins) {
      skyBg.style.background = "linear-gradient(to bottom, #0f172a 0%, #312e81 50%, #db2777 100%)";
    } else if (currentMins >= syurukMins && currentMins < zuhurMins) {
      skyBg.style.background = "linear-gradient(to bottom, #0284c7 0%, #38bdf8 60%, #bae6fd 100%)";
    } else if (currentMins >= zuhurMins && currentMins < asarMins) {
      skyBg.style.background = "linear-gradient(to bottom, #0369a1 0%, #0ea5e9 100%)";
    } else if (currentMins >= asarMins && currentMins < maghribMins - 30) {
      skyBg.style.background = "linear-gradient(to bottom, #0284c7 0%, #60a5fa 100%)";
    } else {
      skyBg.style.background = "linear-gradient(to bottom, #4338ca 0%, #c2410c 65%, #9a3412 100%)";
    }
  } else {
    cloudsLayer.style.opacity = "0.15";
    let nightDuration = (1440 - maghribMins) + subuhMins;
    let elapsedNight = currentMins >= maghribMins ? (currentMins - maghribMins) : ((1440 - maghribMins) + currentMins);
    let nightProgress = Math.max(0, Math.min(1, elapsedNight / Math.max(1, nightDuration)));

    celestial.style.background = "radial-gradient(circle, #ffffff 0%, #cbd5e1 60%, transparent 100%)";
    celestial.style.boxShadow = "0 0 35px 12px rgba(255, 255, 255, 0.25)";
    celestial.style.left = (5 + (nightProgress * 90)) + "vw";

    let heightMultiplier = Math.sin(nightProgress * Math.PI);
    celestial.style.top = (80 - (heightMultiplier * 50)) + "vh";

    if (currentMins >= maghribMins && currentMins < isyaMins) {
      skyBg.style.background = "linear-gradient(to bottom, #090d16 0%, #1e1b4b 60%, #31102b 100%)";
    } else {
      skyBg.style.background = "linear-gradient(to bottom, #020617 0%, #000000 100%)";
    }
  }
}

function updateTick() {
  const now = new Date();
  
  // MIDNIGHT ROLLOVER ENGINE
  if (isTrackingToday && selectedDate.toDateString() !== now.toDateString()) {
     selectedDate = new Date(); // Snap to new day
     syncScheduleToSelectedDate(); // Pull new schedule and re-trigger UI updates
     return; // Abort this stale tick
  }

  const adjustedTimes = getAdjustedSchedule();
  const state = determinePrayerState(adjustedTimes);
  const t = I18N[currentLang];
  const isToday = selectedDate.toDateString() === now.toDateString();
  const hasData = !isNaN(adjustedTimes["subuh"]);

  let timeOnlyStr = "--:--:--";
  let activeIcon = SVG_MOON;
  let nextIcon = SVG_MOON;

  if (isToday) {
    if (!hasData) {
      setText("hero-current-name", t.noData);
      setText("hero-countdown-text", "--:--:--");
      setText("hero-current-range", "--:--");
      const progressFill = document.getElementById("hero-progress-fill");
      if (progressFill) progressFill.style.width = "0%";
    } else if (state.active && state.next) {
      setText("hero-current-name", state.active.name);
      
      const subuhMins = adjustedTimes.subuh;
      const maghribMins = adjustedTimes.maghrib;
      if (state.currentMinutes >= subuhMins && state.currentMinutes < maghribMins) {
        activeIcon = SVG_SUN;
      }
      if (state.next.mins >= subuhMins && state.next.mins < maghribMins) {
        nextIcon = SVG_SUN;
      }
      
      let targetMins = state.next.mins;
      let currentTotalSecs = state.currentMinutes * 60 + state.currentSeconds;
      let targetTotalSecs = targetMins * 60;
      let diffSeconds = targetTotalSecs - currentTotalSecs;

      if (diffSeconds < 0) diffSeconds = 0;
      let hours = Math.floor(diffSeconds / 3600);
      let mins = Math.floor((diffSeconds % 3600) / 60);
      let secs = diffSeconds % 60;
      
      let hStr = hours; 
      let mStr = mins < 10 ? "0" + mins : mins;
      let sStr = secs < 10 ? "0" + secs : secs;

      timeOnlyStr = hStr + ":" + mStr + ":" + sStr;
      let countdownString = timeOnlyStr + " " + t.toNext + " " + state.next.name;
      setText("hero-countdown-text", countdownString);

      let activeMinsDisplay = adjustedTimes[state.active.key] ? minutesToDisplay(adjustedTimes[state.active.key]) : "-";
      setText("hero-current-range", t.enteredAt + " " + activeMinsDisplay);

      let startTotalSecs = state.active.mins * 60;
      let intervalSecs = targetTotalSecs - startTotalSecs;
      let progressPercent = 0;
      if (intervalSecs > 0) {
        let elapsedSecs = currentTotalSecs - startTotalSecs;
        progressPercent = Math.min(100, Math.max(0, (elapsedSecs / intervalSecs) * 100));
      }
      const progressFill = document.getElementById("hero-progress-fill");
      if (progressFill) progressFill.style.width = progressPercent.toFixed(1) + "%";
    }
  }

  const nhh = String(now.getHours()).padStart(2, '0');
  const nmm = String(now.getMinutes()).padStart(2, '0');
  
  const nsTimeEl = document.getElementById("ns-time");
  if (nsTimeEl) nsTimeEl.innerHTML = `${nhh}<span class="blink-colon">:</span>${nmm}`;
  
  const nsTimeEl2 = document.getElementById("ns-time-2");
  if (nsTimeEl2) nsTimeEl2.innerHTML = `${nhh}<span class="blink-colon">:</span>${nmm}`;
  
  if (isToday && hasData && state.next) {
     setText("ns-next", document.getElementById("hero-countdown-text").textContent);
  } else {
     setText("ns-next", "-");
  }

  renderPrayerList(adjustedTimes, state.active ? state.active.key : null);
  renderNightstandPrayerList(adjustedTimes, state);
  checkFridayBanner();
  const engineAdjustedTimes = getAdjustedSchedule();
  updateSkyVisuals(engineAdjustedTimes, (now.getHours() * 60) + now.getMinutes());
}

function setDateHeaders() {
  const gregorianOptions = { weekday: "long", day: "numeric", month: "short", year: "numeric" };
  const gregorianStr = selectedDate.toLocaleDateString(I18N[currentLang].localeDate, gregorianOptions);
  
  setText("gregorian-date", gregorianStr);
  setText("hijrah-date", hijrahString);
  setText("ns-date", gregorianStr);
  setText("ns-date-2", gregorianStr); 
}

async function fetchDataJson(filename) {
  const localUrl = `./data/${filename}`;
  const remoteUrl = `${DATA_REMOTE_BASE}${filename}`;
  try {
    const res = await fetch(localUrl);
    if (res.ok) return await res.json();
  } catch (e) {}
  try {
    const res = await fetch(remoteUrl);
    if (res.ok) return await res.json();
  } catch (e) {}
  return null;
}

function mergePrayerSchedules(datasets) {
  const merged = {};
  let latestUpdated = null;
  let minDate = null;
  let maxDate = null;
  const legacyYears = new Set();

  datasets.forEach(data => {
    if (!data || typeof data !== 'object') return;
    Object.keys(data).forEach(key => {
      if (/^\d{2}-\d{2}-\d{4}$/.test(key) && data[key]) {
        merged[key] = data[key];
      }
    });
    if (data.metadata) {
      if (data.metadata.last_updated) {
        const ts = Date.parse(data.metadata.last_updated);
        if (!isNaN(ts) && (latestUpdated === null || ts > latestUpdated.ts)) {
          latestUpdated = { ts, iso: data.metadata.last_updated };
        }
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(data.metadata.min_date || "")) {
        if (!minDate || data.metadata.min_date < minDate) minDate = data.metadata.min_date;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(data.metadata.max_date || "")) {
        if (!maxDate || data.metadata.max_date > maxDate) maxDate = data.metadata.max_date;
      }
      if (Array.isArray(data.metadata.legacy_years)) {
        data.metadata.legacy_years.forEach(y => legacyYears.add(Number(y)));
      }
    }
  });

  if (latestUpdated || minDate || maxDate || legacyYears.size > 0) {
    merged.metadata = {};
    if (latestUpdated) merged.metadata.last_updated = latestUpdated.iso;
    if (minDate) merged.metadata.min_date = minDate;
    if (maxDate) merged.metadata.max_date = maxDate;
    if (legacyYears.size > 0) merged.metadata.legacy_years = Array.from(legacyYears).sort((a, b) => a - b);
  }
  return merged;
}

function loadYearArchive(year) {
  if (loadedYearPromises[year]) return loadedYearPromises[year];

  const req = fetchDataJson(`${ARCHIVE_DATA_DIR}bwn_waktu_solat_${year}.json`)
    .then(yearData => {
      if (!yearData || !Object.keys(yearData).some(k => /^\d{2}-\d{2}-\d{4}$/.test(k))) {
        return false;
      }
      fullYearSchedule = mergePrayerSchedules([fullYearSchedule, yearData]);
      applyDatePickerLimits();
      return true;
    })
    .catch(() => false);

  loadedYearPromises[year] = req;
  return req;
}

function fetchRemoteData() {
  Object.keys(loadedYearPromises).forEach(y => {
    delete loadedYearPromises[y];
  });

  const prayerReq = fetchDataJson(WAKTU_SOLAT_DATA_FILE);
  const fadhilatReq = fetchDataJson(FADHILAT_DATA_FILE);

  return Promise.all([prayerReq, fadhilatReq])
    .then(([prayers, fadhilat]) => {
      if (prayers && Object.keys(prayers).some(k => /^\d{2}-\d{2}-\d{4}$/.test(k))) { 
        fullYearSchedule = mergePrayerSchedules([fullYearSchedule, prayers]);
        applyDatePickerLimits();
      } else { 
        console.warn("Prayer data empty/failed."); 
      }
      if (fadhilat) { fadhilatData = fadhilat; } 
      
      syncScheduleToSelectedDate();
      setLanguage(currentLang);
    });
}

function initPullToRefresh() {
  const list = document.getElementById("prayer-list-container");
  const ptr = document.getElementById("ptr-indicator");
  if (!list || !ptr) return;

  let startY = 0;
  let isPulling = false;

  list.addEventListener('touchstart', (e) => {
    if (list.scrollTop === 0) {
      startY = e.touches[0].clientY;
      isPulling = true;
      ptr.style.transition = 'none';
    }
  }, { passive: true });

  list.addEventListener('touchmove', (e) => {
    if (!isPulling) return;
    const currentY = e.touches[0].clientY;
    const dist = currentY - startY;
    
    if (dist > 0 && list.scrollTop === 0) {
      let ptrHeight = Math.min(dist * 0.4, 65);
      ptr.style.height = ptrHeight + 'px';
      if (ptrHeight >= 55) { ptr.innerHTML = SVG_RELEASE; } 
      else { ptr.innerHTML = SVG_PULL; }
    }
  }, { passive: true });

  const endPull = () => {
    if (!isPulling) return;
    isPulling = false;
    const currentHeight = parseInt(ptr.style.height || '0');
    ptr.style.transition = 'height 0.3s ease';
    
    if (currentHeight >= 55) {
      ptr.style.height = '40px';
      ptr.innerHTML = SVG_SPINNER;
      vibrateTap();
      fetchRemoteData().finally(() => { setTimeout(() => { ptr.style.height = '0px'; }, 600); });
    } else {
      ptr.style.height = '0px';
    }
  };

  list.addEventListener('touchend', endPull);
  list.addEventListener('touchcancel', endPull);
}

async function loadSurah(chapterId) {
  const versesContainer = document.getElementById('quran-verses');
  const transSelect = document.getElementById('quran-translation-select');
  const transId = transSelect ? transSelect.value : "39";
  const cacheKey = `${chapterId}_${transId}`;
  
  if (quranCache[cacheKey]) {
     renderSurah(quranCache[cacheKey]);
     return;
  }
  
  versesContainer.innerHTML = '<div class="quran-loading"><span class="ptr-spinner"></span></div>';

  try {
     let allVerses = [];
     let page = 1;
     let totalPages = 1;
     
     do {
       let apiUrl = `https://api.quran.com/api/v4/verses/by_chapter/${chapterId}?fields=text_uthmani&page=${page}&per_page=50`;
       if (transId !== "none") {
         apiUrl += `&translations=${transId}`;
       }
         
       const res = await fetch(apiUrl);
       if (!res.ok) throw new Error("API Fetch failed");
       const data = await res.json();
       if (data && data.verses) {
          allVerses = allVerses.concat(data.verses);
          totalPages = data.pagination ? data.pagination.total_pages : 1;
          page++;
       } else {
          break;
       }
     } while (page <= totalPages);
     
     if (allVerses.length > 0) {
        quranCache[cacheKey] = allVerses;
        renderSurah(allVerses);
     }
  } catch (e) {
     versesContainer.innerHTML = `<p style="color:var(--text-secondary); text-align:center; margin-top: 40px; font-size: 0.85rem;">Memerlukan sambungan internet untuk memuat turun Surah buat kali pertama.</p>`;
  }
}

function renderSurah(verses) {
  const versesContainer = document.getElementById('quran-verses');
  versesContainer.innerHTML = '';
  
  const surahSelect = document.getElementById('surah-select');
  const chapterId = surahSelect.value;
  
  if (chapterId !== "1" && chapterId !== "9") {
      const bismillah = document.createElement('div');
      bismillah.className = 'bismillah-header';
      bismillah.textContent = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";
      versesContainer.appendChild(bismillah);
  }

  const verseSelect = document.getElementById('verse-select');
  if (verseSelect) {
     verseSelect.innerHTML = '<option value="">Ayat</option>';
  }

  verses.forEach(v => {
     const row = document.createElement('div');
     row.className = 'verse-row';
     row.id = `verse-${v.verse_key}`;
     
     const vNum = v.verse_key.split(':')[1];
     const arNum = toArabicNumeral(vNum);

     if (verseSelect) {
        const opt = document.createElement('option');
        opt.value = v.verse_key;
        opt.textContent = vNum;
        verseSelect.appendChild(opt);
     }

     const textWrap = document.createElement('div');
     textWrap.className = 'verse-arabic';
     textWrap.innerHTML = v.text_uthmani + " ۝" + arNum;
     
     const transWrap = document.createElement('div');
     transWrap.className = 'verse-translation';
     const transText = v.translations && v.translations.length > 0 ? v.translations[0].text : "";
     transWrap.innerHTML = transText;
     if (!transText) transWrap.style.display = 'none';
     
     const rightStack = document.createElement('div');
     rightStack.className = 'verse-right-stack';
     rightStack.appendChild(textWrap);
     rightStack.appendChild(transWrap);

     const numWrap = document.createElement('div');
     numWrap.className = 'verse-number-side';
     numWrap.textContent = v.verse_key;
     
     // Vector Copy Engine formats purely based on translation existence
     const actionsWrap = document.createElement('div');
     actionsWrap.className = 'verse-actions';
     const copyBtn = document.createElement('button');
     copyBtn.className = 'icon-btn copy-btn';
     copyBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
     
     copyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const activeSurahName = surahSelect.options[surahSelect.selectedIndex].text.replace(/^[0-9.]+\s/, '');
        const textToCopy = transText 
           ? `${v.text_uthmani}\n\n${transText}\n\n[Surah ${activeSurahName}, Ayat ${vNum}]` 
           : `${v.text_uthmani}\n\n[Surah ${activeSurahName}, Ayat ${vNum}]`;
           
        navigator.clipboard.writeText(textToCopy).then(() => {
            const originalHTML = copyBtn.innerHTML;
            copyBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" stroke="#34d399" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
            setTimeout(() => { copyBtn.innerHTML = originalHTML; }, 2000);
        });
        vibrateTap();
     });
     actionsWrap.appendChild(copyBtn);

     const sideBar = document.createElement('div');
     sideBar.className = 'verse-sidebar';
     sideBar.appendChild(numWrap);
     sideBar.appendChild(actionsWrap);

     row.appendChild(rightStack);
     row.appendChild(sideBar);
     
     // Verse Focus Modal Injection natively adapts if translation is absent
     row.addEventListener('click', () => {
        vibrateTap();
        const qvModal = document.getElementById('quran-verse-modal');
        if (qvModal) {
            const activeSurahName = surahSelect.options[surahSelect.selectedIndex].text.replace(/^[0-9.]+\s/, '');
            document.getElementById('qv-modal-title').textContent = `Surah ${activeSurahName} - Ayat ${vNum}`;
            document.getElementById('qv-arabic').innerHTML = v.text_uthmani + " ۝" + arNum;
            
            const qvTrans = document.getElementById('qv-translation');
            qvTrans.innerHTML = transText;
            qvTrans.style.display = transText ? 'block' : 'none';
            
            document.getElementById('qv-quran-link').href = `https://quran.com/${chapterId}/${vNum}`;
            
            const scrollArea = document.querySelector('.qv-scroll-area');
            if(scrollArea) scrollArea.scrollTop = 0;
            
            qvModal.classList.add('is-visible');
        }
     });

     versesContainer.appendChild(row);
  });

  if (verseSelect) {
     verseSelect.disabled = false;
  }
}

function updateQuranFontSize(delta) {
  currentQuranFontSize += delta;
  if(currentQuranFontSize < 1.0) currentQuranFontSize = 1.0;
  if(currentQuranFontSize > 4.0) currentQuranFontSize = 4.0;
  document.documentElement.style.setProperty('--quran-font-size', currentQuranFontSize + 'rem');
  localStorage.setItem('quranFontSize', currentQuranFontSize);
}

function applyQuranTheme(theme) {
  document.getElementById('quran-wrapper').setAttribute('data-theme', theme);
  document.body.setAttribute('data-quran-theme', theme);
  localStorage.setItem('quranTheme', theme);
  document.querySelectorAll('.theme-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.theme === theme);
  });
}

function bindEvents() {
  const toggleBtn = document.getElementById('visuals-toggle');
  if (toggleBtn) toggleBtn.addEventListener('click', toggleVisuals);

  const btnMs = document.getElementById('lang-btn-ms');
  if (btnMs) btnMs.addEventListener('click', () => setLanguage('ms'));

  const btnEn = document.getElementById('lang-btn-en');
  if (btnEn) btnEn.addEventListener('click', () => setLanguage('en'));

  const distSel = document.getElementById('district-select');
  if (distSel) distSel.addEventListener('change', handleDistrictChange);

  const infoBtn = document.getElementById('info-btn-trigger');
  if (infoBtn) infoBtn.addEventListener('click', openAboutModal);
  
  const resetBtn = document.getElementById('reset-date-btn');
  if (resetBtn) resetBtn.addEventListener('click', resetDateToToday);
  
  const dateInput = document.getElementById('native-date-input');
  if (dateInput) {
    dateInput.addEventListener('change', handleDateChange);
    dateInput.addEventListener('click', (e) => {
      if (typeof dateInput.showPicker === 'function') {
        try {
          dateInput.showPicker();
          e.preventDefault();
        } catch (err) {}
      }
    });
  }

  document.querySelectorAll('.modal-close-btn').forEach(btn => {
    btn.addEventListener('click', (e) => { 
        closeModal(e); 
        closeAboutModal(e); 
        const qvModal = document.getElementById('quran-verse-modal');
        if (qvModal) qvModal.classList.remove('is-visible');
    });
  });

  const infoModal = document.getElementById('info-modal');
  if (infoModal) infoModal.addEventListener('click', closeModal);

  const aboutModal = document.getElementById('about-modal');
  if (aboutModal) aboutModal.addEventListener('click', closeAboutModal);
  
  const qvModal = document.getElementById('quran-verse-modal');
  if (qvModal) {
      qvModal.addEventListener('click', () => { qvModal.classList.remove('is-visible'); });
  }

  document.querySelectorAll('.modal-card').forEach(card => {
    card.addEventListener('click', (e) => e.stopPropagation());
  });

  // Friday Banner Interaction
  const fbClose = document.getElementById('fb-close-btn');
  const fBanner = document.getElementById('friday-banner');
  if (fbClose && fBanner) {
    fbClose.addEventListener('click', (e) => {
      e.stopPropagation();
      fBanner.classList.remove('is-visible');
      localStorage.setItem('hideFridayBanner', new Date().toDateString());
    });
    fBanner.addEventListener('click', () => {
      const surahSelect = document.getElementById('surah-select');
      const masterSlider = document.getElementById('master-slider');
      if (surahSelect && masterSlider) {
        surahSelect.value = "18";
        loadSurah("18");
        masterSlider.scrollTo({left: window.innerWidth, behavior: 'smooth'});
      }
    });
  }

  const nsScroll = document.getElementById('ns-scroll-container');
  if(nsScroll) {
    nsScroll.addEventListener('scroll', () => {
      const width = nsScroll.clientWidth;
      const activeIndex = Math.round(nsScroll.scrollLeft / width);
      const dot1 = document.getElementById('ns-dot-1');
      const dot2 = document.getElementById('ns-dot-2');
      if (dot1) dot1.classList.toggle('active', activeIndex === 0);
      if (dot2) dot2.classList.toggle('active', activeIndex === 1);
    }, {passive: true});
  }

  const masterSlider = document.getElementById('master-slider');
  const quranWrapper = document.getElementById('quran-wrapper');
  const dot1 = document.getElementById('mn-dot-1');
  const dot2 = document.getElementById('mn-dot-2');
  const surahSelect = document.getElementById('surah-select');
  const verseSelect = document.getElementById('verse-select');

  if (masterSlider && quranWrapper) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting && entry.intersectionRatio > 0.5) {
           document.body.classList.add('quran-active');
           if(dot1) dot1.classList.remove('active');
           if(dot2) dot2.classList.add('active');
           if (!isQuranLoaded) {
              loadSurah(surahSelect.value);
              isQuranLoaded = true;
           }
        } else {
           document.body.classList.remove('quran-active');
           if(dot1) dot1.classList.add('active');
           if(dot2) dot2.classList.remove('active');
        }
      });
    }, { root: masterSlider, threshold: 0.5 });
    observer.observe(quranWrapper);
    
    surahSelect.addEventListener('change', (e) => {
       if (verseSelect) {
         verseSelect.innerHTML = '<option value="">Ayat</option>';
         verseSelect.disabled = true;
       }
       loadSurah(e.target.value);
    });

    if (verseSelect) {
       verseSelect.addEventListener('change', (e) => {
          if (!e.target.value) return;
          const targetEl = document.getElementById(`verse-${e.target.value}`);
          if (targetEl) {
             targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
       });
    }
  }

  // Fullscreen Expand/Restore Toggle
  const qExpandBtn = document.getElementById('quran-expand-toggle');
  const qRestoreBtn = document.getElementById('quran-restore-toggle');
  if (qExpandBtn && qRestoreBtn && quranWrapper) {
    qExpandBtn.addEventListener('click', () => {
      quranWrapper.classList.add('is-fullscreen');
    });
    qRestoreBtn.addEventListener('click', () => {
      quranWrapper.classList.remove('is-fullscreen');
    });
  }
  
  // Quran Settings Controls
  const qSettingsBtn = document.getElementById('quran-settings-toggle');
  const qSettingsPanel = document.getElementById('quran-settings-panel');
  if (qSettingsBtn && qSettingsPanel) {
     qSettingsBtn.addEventListener('click', () => {
        qSettingsPanel.classList.toggle('is-expanded');
        qSettingsBtn.classList.toggle('active');
     });
  }

  const transSelect = document.getElementById('quran-translation-select');
  if (transSelect) {
     let savedTrans = localStorage.getItem('quranTransId') || "39";
     if (savedTrans === "131") {
         savedTrans = "20";
         localStorage.setItem('quranTransId', savedTrans);
     }
     transSelect.value = savedTrans;
     
     transSelect.addEventListener('change', (e) => {
        localStorage.setItem('quranTransId', e.target.value);
        if (isQuranLoaded && surahSelect) {
           loadSurah(surahSelect.value);
        }
     });
  }

  const modeVerse = document.getElementById('mode-verse');
  const modeReading = document.getElementById('mode-reading');
  const quranVerses = document.getElementById('quran-verses');

  if(modeVerse && modeReading) {
     const savedMode = localStorage.getItem('quranMode') || "verse";
     if (savedMode === "reading") {
        quranVerses.classList.add('is-reading-mode');
        modeReading.classList.add('active');
        modeVerse.classList.remove('active');
     }
     
     modeVerse.addEventListener('click', () => {
        quranVerses.classList.remove('is-reading-mode');
        modeVerse.classList.add('active');
        modeReading.classList.remove('active');
        localStorage.setItem('quranMode', 'verse');
     });
     modeReading.addEventListener('click', () => {
        quranVerses.classList.add('is-reading-mode');
        modeReading.classList.add('active');
        modeVerse.classList.remove('active');
        localStorage.setItem('quranMode', 'reading');
     });
  }

  document.querySelectorAll('.theme-btn').forEach(btn => {
     btn.addEventListener('click', (e) => {
        const targetBtn = e.target.closest('.theme-btn');
        if (targetBtn) {
            applyQuranTheme(targetBtn.dataset.theme);
        }
     });
  });

  const fontDec = document.getElementById('font-decrease');
  const fontInc = document.getElementById('font-increase');
  if(fontDec) fontDec.addEventListener('click', () => updateQuranFontSize(-0.2));
  if(fontInc) fontInc.addEventListener('click', () => updateQuranFontSize(0.2));
}

function initApp() {
  document.documentElement.style.setProperty('--quran-font-size', currentQuranFontSize + 'rem');
  applyQuranTheme(localStorage.getItem('quranTheme') || 'dark');
  bindEvents();
  applyVisualState();
  setLanguage("ms");
  fetchRemoteData();
  initPullToRefresh();
  setInterval(updateTick, 1000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}