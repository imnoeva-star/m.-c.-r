const STORAGE_KEY = "bulles-daube.v1";
const INSTALL_DISMISSED_KEY = "petite-bulle.install-dismissed.v1";
const ADVENT_LENGTH = 27;
const ageBands = ["under13", "teen", "adult", "senior"];
const moodOptions = ["Paisible", "Chargé", "Reconnaissant", "En réflexion", "Fatigué"];
const adviceFilters = ["Tout", "Apaiser l’esprit", "Clarté & choix", "Courage", "Gratitude", "Relations"];
const noteFilters = ["Toutes", ...moodOptions];

if (!Array.isArray(window.ADVENT_CONTENT) || window.ADVENT_CONTENT.length !== ADVENT_LENGTH) {
  throw new Error("Le contenu de l’Avent doit contenir exactement 27 jours.");
}
if (!window.SEASONAL_CONTENT || ["winter", "spring", "summer", "autumn"].some(key => !Array.isArray(window.SEASONAL_CONTENT[key]?.entries))) {
  throw new Error("Le contenu des saisons est incomplet.");
}
if (!Array.isArray(window.DAILY_VERSES) || window.DAILY_VERSES.length !== 365 ||
  window.DAILY_VERSES.some(item => !item || typeof item.reference !== "string" || typeof item.verse !== "string" || !item.verse.trim()) ||
  new Set(window.DAILY_VERSES.map(item => item.verse.normalize("NFC").trim().replace(/\s+/g, " "))).size !== 365 ||
  new Set(window.DAILY_VERSES.map(item => item.reference)).size !== 365) {
  throw new Error("Le calendrier doit contenir 365 références et textes bibliques distincts.");
}
if (!window.LEAP_DAY_VERSE || typeof window.LEAP_DAY_VERSE.reference !== "string" || typeof window.LEAP_DAY_VERSE.verse !== "string" ||
  !window.LEAP_DAY_VERSE.verse.trim() ||
  window.DAILY_VERSES.some(item => item.reference === window.LEAP_DAY_VERSE.reference ||
    item.verse.normalize("NFC").trim().replace(/\s+/g, " ") === window.LEAP_DAY_VERSE.verse.normalize("NFC").trim().replace(/\s+/g, " "))) {
  throw new Error("Le verset du 29 février est manquant ou déjà utilisé.");
}

const adventContent = window.ADVENT_CONTENT;
const dailyVerses = window.DAILY_VERSES;
const leapDayVerse = window.LEAP_DAY_VERSE;
const weeks = [
  { title: "Espérance", className: "week-hope", icon: "☾", start: 0, end: 6 },
  { title: "Paix", className: "week-peace", icon: "❋", start: 7, end: 13 },
  { title: "Joie", className: "week-joy", icon: "✿", start: 14, end: 20 },
  { title: "Lumière & Amour", className: "week-light", icon: "✦", start: 21, end: 26 }
];
const adventMeta = {
  label: "Parole du jour",
  icon: "✷",
  headline: "La Parole,",
  accent: "au cœur de chaque jour.",
  intro: "Chaque jour, un verset biblique complet pour nourrir ta foi et t’encourager."
};
const ageGuidance = {
  under13: "Petit pas du jour : choisis une seule chose simple, et demande de l’aide si tu en as besoin.",
  teen: "Pas besoin de tout régler maintenant. Garde une piste qui te parle et avance à ton rythme.",
  adult: "Garde ce qui t’est utile et laisse le reste pour un autre jour.",
  senior: "À ton rythme : un petit geste peut suffire pour aujourd’hui."
};

const adviceItems = [
  { title: "Faire une pause", text: "Pose les pieds au sol. Inspire doucement, puis expire un peu plus longtemps. Tu n’as rien à résoudre dans cette minute.", category: "Apaiser l’esprit", symbol: "☁" },
  { title: "Un pas suffit", text: "Tu n’as pas besoin de voir tout le chemin. Quel serait le plus petit pas possible, là, maintenant ?", category: "Clarté & choix", symbol: "↗" },
  { title: "À ton rythme", text: "Le courage n’est pas toujours spectaculaire. Parfois, c’est simplement recommencer avec douceur.", category: "Courage", symbol: "✦" },
  { title: "Le détail du jour", text: "Garde en mémoire une chose toute simple qui t’a fait du bien aujourd’hui. Les petites lumières comptent.", category: "Gratitude", symbol: "♡" },
  { title: "Écouter vraiment", text: "Offrir toute son attention quelques instants, c’est parfois le plus beau cadeau à partager.", category: "Relations", symbol: "❋" },
  { title: "Laisser de l’espace", text: "Tu peux remettre à plus tard ce qui n’a pas besoin d’être réglé aujourd’hui. Respire et reviens à l’essentiel.", category: "Apaiser l’esprit", symbol: "☼" }
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const dateInput = $("#preview-date");

function readStoredData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
      throw new TypeError("Le format des données locales est invalide.");
    }
    const profile = saved.profile &&
      typeof saved.profile.name === "string" &&
      ageBands.includes(saved.profile.ageBand) &&
      saved.profile.name.trim()
      ? { name: saved.profile.name.trim(), ageBand: saved.profile.ageBand }
      : null;
    const notes = Array.isArray(saved.notes)
      ? saved.notes.filter(note =>
        note &&
        typeof note.id === "string" &&
        typeof note.text === "string" &&
        Number.isFinite(note.createdAt) &&
        (note.mood === "" || moodOptions.includes(note.mood)))
      : [];
    if (Array.isArray(saved.notes) && notes.length !== saved.notes.length) {
      console.warn("Certaines notes locales ont été ignorées car leur format est invalide.");
    }
    const preferences = saved.preferences && typeof saved.preferences === "object" && !Array.isArray(saved.preferences)
      ? { ...saved.preferences }
      : {};
    if (!moodOptions.includes(preferences.mood)) preferences.mood = "";
    if (!adviceFilters.includes(preferences.adviceFilter)) preferences.adviceFilter = "Tout";
    if (!noteFilters.includes(preferences.noteFilter)) preferences.noteFilter = "Toutes";
    return {
      notes,
      preferences,
      profile
    };
  } catch (error) {
    console.warn("Les notes locales n’ont pas pu être lues.", error);
    return { notes: [], preferences: {}, profile: null };
  }
}

let appData = readStoredData();
let selectedMood = appData.preferences.mood || "";
let activeBubbleButton = null;
let activeAdventItem = null;
let isPreviewingDate = false;
let offlineReady = false;
let deferredInstallPrompt = null;
const installButton = $("#install-app");
const profileInstallButton = $("#profile-install");
const installDialog = $("#install-dialog");
const installBanner = $("#install-banner");
const standaloneDisplay = window.matchMedia("(display-mode: standalone)");

function isAppInstalled() {
  return standaloneDisplay.matches || window.navigator.standalone === true;
}

function updateInstallButton() {
  const isInstalled = isAppInstalled();
  installButton.hidden = isInstalled;
  profileInstallButton.hidden = isInstalled;
  if (isInstalled) {
    installBanner.hidden = true;
    installBanner.classList.remove("is-visible");
  }
}

function showInstallHelp() {
  if (!installDialog.open) installDialog.showModal();
}

function installNoticeWasDismissed() {
  try {
    return localStorage.getItem(INSTALL_DISMISSED_KEY) === "true";
  } catch (error) {
    console.warn("La préférence de notification d’installation n’a pas pu être lue.", error);
    return false;
  }
}

function showInstallBanner() {
  if (isAppInstalled() || installNoticeWasDismissed()) return;
  installBanner.hidden = false;
  installBanner.classList.add("is-visible");
}

function hideInstallBanner(rememberDismissal = false) {
  if (rememberDismissal) {
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, "true");
    } catch (error) {
      console.warn("La préférence de notification d’installation n’a pas pu être enregistrée.", error);
    }
  }
  installBanner.classList.remove("is-visible");
  window.setTimeout(() => {
    if (!installBanner.classList.contains("is-visible")) installBanner.hidden = true;
  }, 350);
}

async function requestInstall() {
  hideInstallBanner();
  if (!deferredInstallPrompt) {
    showInstallHelp();
    return;
  }

  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "dismissed") {
      $("#install-status").textContent = "Tu peux installer Ministère Christ Roi depuis le menu de ton navigateur.";
    }
  } catch (error) {
    console.error("La fenêtre d’installation ne s’est pas ouverte.", error);
    showInstallHelp();
  }
}

function toInputDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

dateInput.value = toInputDate(new Date());

function persistData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
    return true;
  } catch (error) {
    console.error("Impossible d’enregistrer les données sur cet appareil.", error);
    window.alert("Les changements n’ont pas pu être enregistrés sur cet appareil. Vérifie l’espace disponible dans ton navigateur.");
    return false;
  }
}

function savePreference(key, value) {
  const hadPreviousValue = Object.prototype.hasOwnProperty.call(appData.preferences, key);
  const previousValue = appData.preferences[key];
  appData.preferences[key] = value;
  if (persistData()) return true;
  if (hadPreviousValue) appData.preferences[key] = previousValue;
  else delete appData.preferences[key];
  return false;
}

function localDate(date) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(date).replace(".", "").toUpperCase();
}

function selectedDate() {
  if (!dateInput.value) dateInput.value = toInputDate(new Date());
  const [year, month, day] = dateInput.value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function adventStartForYear(year) {
  const start = new Date(year, 10, 27);
  while (start.getDay() !== 0) start.setDate(start.getDate() + 1);
  return start;
}

function dateNumber(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

function getDailyVerse(date) {
  if (date.getMonth() === 1 && date.getDate() === 29) return leapDayVerse;

  const yearStart = new Date(date.getFullYear(), 0, 1, 12);
  const isLeapYear = new Date(date.getFullYear(), 1, 29).getDate() === 29;
  const leapDayOffset = isLeapYear && date.getMonth() > 1 ? 1 : 0;
  const index = dateNumber(date) - dateNumber(yearStart) - leapDayOffset;
  const verse = dailyVerses[index];
  if (!verse) throw new RangeError(`Aucun verset biblique pour le ${localDate(date)}.`);
  return verse;
}

function getSeason(date) {
  const year = date.getFullYear();
  const adventStart = adventStartForYear(year);
  const previewStart = new Date(adventStart);
  previewStart.setDate(previewStart.getDate() - 1);
  const christmas = new Date(year, 11, 25, 23, 59, 59);

  if (date >= previewStart && date <= christmas) {
    return { id: "advent", start: adventStart, isPreview: date < adventStart };
  }

  const month = date.getMonth();
  const day = date.getDate();
  if ((month === 11 && day >= 26) || month <= 1) {
    const start = month === 11 ? new Date(year, 11, 26) : new Date(year - 1, 11, 26);
    return { id: "winter", start };
  }
  if (month >= 2 && month <= 4) return { id: "spring", start: new Date(year, 2, 1) };
  if (month >= 5 && month <= 7) return { id: "summer", start: new Date(year, 5, 1) };
  return { id: "autumn", start: new Date(year, 8, 1) };
}

function dayDate(index, startDate) {
  const date = new Date(startDate);
  date.setDate(date.getDate() + index);
  return date;
}

function formatWeekRange(startDate, firstIndex, lastIndex) {
  const first = localDate(dayDate(firstIndex, startDate)).toLocaleLowerCase("fr");
  const last = localDate(dayDate(lastIndex, startDate)).toLocaleLowerCase("fr");
  return `${first} — ${last}`;
}

function renderProfileGreeting() {
  const profile = appData.profile;
  const name = profile ? profile.name.trim() : "";
  const greetings = {
    under13: `BONJOUR ${name} · UN VERSET POUR AUJOURD’HUI`,
    teen: `BONJOUR ${name} · UN VERSET POUR AUJOURD’HUI`,
    adult: `BONJOUR ${name} · UN VERSET POUR AUJOURD’HUI`,
    senior: `BONJOUR ${name} · UN VERSET POUR AUJOURD’HUI`
  };
  $("#season-eyebrow").textContent = profile ? greetings[profile.ageBand] : "UN VERSET POUR AUJOURD’HUI";
  $("#profile-trigger").hidden = false;
  $("#profile-name").textContent = profile ? name : "Mon profil";
  $("#profile-avatar").textContent = profile ? [...name][0].toLocaleUpperCase("fr") : "☺";
  $("#profile-trigger").setAttribute("aria-label", profile ? `Modifier le profil de ${name}` : "Créer mon profil");
  document.body.dataset.ageBand = profile ? profile.ageBand : "";
}

function greetingForHour(hour) {
  return hour >= 5 && hour < 18 ? "Bonjour" : "Bonsoir";
}

function closeEntryScreen() {
  const entryScreen = $("#entry-screen");
  if (entryScreen.hidden || entryScreen.classList.contains("is-leaving")) return;

  window.clearTimeout(entryScreenTimer);
  const finish = () => {
    entryScreen.hidden = true;
    entryScreen.classList.remove("is-leaving");
    document.body.classList.remove("is-welcoming");
    $("#app-shell").removeAttribute("inert");
    $("#app-shell").removeAttribute("aria-hidden");
    $(".mobile-nav").removeAttribute("inert");
    $(".mobile-nav").removeAttribute("aria-hidden");
    $("#advent-title").focus();
  };

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finish();
    return;
  }

  entryScreen.classList.add("is-leaving");
  window.setTimeout(finish, 450);
}

let entryScreenTimer = 0;

function renderSeasonalDay(date, season) {
  const data = window.SEASONAL_CONTENT[season.id];
  const elapsedDays = dateNumber(date) - dateNumber(season.start);
  const item = data.entries[((elapsedDays % data.entries.length) + data.entries.length) % data.entries.length];
  const dailyVerse = getDailyVerse(date);
  const card = $("#season-daily-card");
  card.className = `season-daily-card season-${season.id}`;
  $("#season-daily-icon").textContent = data.icon;
  $("#season-daily-kicker").textContent = data.label.toLocaleUpperCase("fr");
  $("#season-daily-title").textContent = item.title;
  $("#season-daily-date").textContent = localDate(date);
  $("#season-daily-thought").textContent = `« ${dailyVerse.verse} »`;
  $("#season-daily-reference").textContent = `${dailyVerse.reference} · Louis Segond 1910`;
  $("#season-daily-advice").textContent = item.advice;
  $("#season-daily-challenge").textContent = item.challenge;
  $("#season-daily-question").textContent = item.question;
  $("#age-personalization").textContent = ageGuidance[appData.profile?.ageBand] || ageGuidance.adult;
}

function renderAdvent(date, startDate, isPreview) {
  const root = $("#advent-weeks");
  const todayNumber = dateNumber(new Date());
  const selectedNumber = dateNumber(date);
  root.replaceChildren();

  weeks.forEach((week, weekIndex) => {
    const card = document.createElement("article");
    card.className = `week-card ${week.className}`;
    const heading = document.createElement("div");
    heading.className = "week-heading";
    heading.innerHTML = `<span class="week-symbol" aria-hidden="true">${week.icon}</span><div><h2>${week.title}</h2><p>${formatWeekRange(startDate, week.start, week.end)}</p></div>`;
    const days = document.createElement("div");
    days.className = "week-days";

    for (let index = week.start; index <= week.end; index += 1) {
      const day = dayDate(index, startDate);
      const dayNumber = dateNumber(day);
      const isAvailable = dayNumber <= selectedNumber;
      const isPast = dayNumber < todayNumber;
      const isToday = dayNumber === todayNumber;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `day-bubble${isAvailable ? " is-open" : ""}${isPast ? " is-past" : ""}${isToday ? " is-today" : ""}`;
      button.disabled = !isAvailable;
      const dayStatus = isToday ? ", aujourd’hui" : isPast ? ", jour passé" : "";
      button.setAttribute("aria-label", `${localDate(day)}${dayStatus}${isAvailable ? ", ouvrir le verset" : ", verset bientôt disponible"}`);
      button.innerHTML = `<span class="day-number">${day.getDate()}</span><span class="day-name">${["D", "L", "M", "M", "J", "V", "S"][day.getDay()]}</span>`;
      if (isAvailable) button.addEventListener("click", () => openBubble(index, startDate, week, weekIndex));
      days.append(button);
    }

    card.append(heading, days);
    root.append(card);
  });

  if (isPreview) {
    $("#today-heading").textContent = "Le verset du jour arrive demain";
    $("#today-copy").textContent = "Tu peux déjà parcourir les versets bibliques de la période.";
    $("#today-date").textContent = localDate(startDate);
  } else {
    const activeIndex = Math.min(ADVENT_LENGTH, Math.max(1, dateNumber(date) - dateNumber(startDate) + 1));
    $("#today-heading").textContent = appData.profile
      ? `${appData.profile.name}, ton verset du jour est prêt`
      : "Ton verset du jour est prêt";
    $("#today-copy").textContent = `${activeIndex} verset${activeIndex > 1 ? "s" : ""} disponible${activeIndex > 1 ? "s" : ""}. Ouvre un jour pour lire et méditer. ${ageGuidance[appData.profile?.ageBand] || ""}`;
    $("#today-date").textContent = localDate(date);
  }
}

function renderSeason() {
  const date = selectedDate();
  const season = getSeason(date);
  const advent = season.id === "advent";
  const data = advent ? adventMeta : window.SEASONAL_CONTENT[season.id];
  const stampLabels = { advent: "AVENT", winter: "HIVER", spring: "PRINTEMPS", summer: "ÉTÉ", autumn: "AUTOMNE" };
  const stamp = $("#season-stamp");

  $(".heading-main").textContent = data.headline;
  $("#season-heading-accent").textContent = data.accent;
  $("#season-intro").textContent = data.intro;
  $("#season-stamp-label").textContent = stampLabels[season.id];
  $("#season-stamp-year").textContent = date.getFullYear();
  $("#season-stamp-icon").textContent = data.icon;
  stamp.setAttribute("aria-label", `${data.label} ${date.getFullYear()}`);
  stamp.className = `season-stamp season-${season.id}`;

  $$(".nav-item[data-view='advent'] span:nth-child(2)").forEach(label => {
    label.textContent = advent ? "Versets" : "Verset du jour";
  });
  $$(".nav-count").forEach(count => { count.hidden = !advent; });

  $(".today-callout").hidden = !advent;
  $("#advent-weeks").hidden = !advent;
  $("#season-daily-card").hidden = advent;
  if (advent) renderAdvent(date, season.start, season.isPreview);
  else renderSeasonalDay(date, season);
}

function openBubble(index, startDate, week, weekIndex) {
  const date = dayDate(index, startDate);
  const content = adventContent[index];
  if (!content) throw new RangeError(`Aucun contenu de l’Avent pour le jour ${index + 1}.`);
  const dailyVerse = getDailyVerse(date);

  activeAdventItem = { ...content, ...dailyVerse };
  activeBubbleButton = document.activeElement;
  $("#bubble-sheet").classList.remove("week-hope", "week-peace", "week-joy", "week-light");
  $("#bubble-sheet").classList.add(week.className);
  $("#modal-title").textContent = `Jour ${index + 1} — ${content.title}`;
  $("#modal-date").textContent = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(date);
  $("#modal-week-label").textContent = `MÉDITATION BIBLIQUE · ${week.title.toUpperCase()}`;
  $("#modal-verse").textContent = `« ${dailyVerse.verse} »`;
  $("#modal-reference").textContent = `${dailyVerse.reference} · Louis Segond 1910`;
  $("#modal-advice").textContent = content.advice;
  $("#modal-challenge").textContent = content.challenge;
  $("#modal-age-guidance").textContent = ageGuidance[appData.profile?.ageBand] || ageGuidance.adult;
  $("#modal-question").textContent = content.question;
  $("#modal-share-text").textContent = `« ${dailyVerse.verse} »\n${dailyVerse.reference} · Louis Segond 1910\n\n${content.share}`;
  $("#share-status").textContent = "";
  $("#bubble-modal").hidden = false;
  $("#close-modal").focus();
}

function closeBubble() {
  if ($("#bubble-modal").hidden) return;
  $("#bubble-modal").hidden = true;
  if (activeBubbleButton && activeBubbleButton.isConnected) activeBubbleButton.focus();
  activeBubbleButton = null;
}

function closeProfileEditor() {
  if (!appData.profile || $("#profile-overlay").hidden) return;
  $("#profile-overlay").hidden = true;
  $("#profile-trigger").focus();
}

function setView(view) {
  $$(".view-panel").forEach(panel => {
    const active = panel.id === `view-${view}`;
    panel.classList.toggle("active", active);
    panel.hidden = !active;
  });
  $$(".nav-item[data-view]").forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}

function renderAdvice(filter = "Tout") {
  const cards = $("#advice-cards");
  cards.replaceChildren();
  const visible = filter === "Tout" ? adviceItems : adviceItems.filter(item => item.category === filter);
  visible.forEach(item => {
    const card = document.createElement("article");
    card.className = "advice-card";
    const tag = document.createElement("span");
    tag.className = "advice-tag";
    tag.textContent = item.category;
    const title = document.createElement("h2");
    title.textContent = item.title;
    const text = document.createElement("p");
    text.textContent = item.text;
    const mark = document.createElement("span");
    mark.className = "advice-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = item.symbol;
    card.append(tag, title, text, mark);
    cards.append(card);
  });
}

const savedAdviceFilter = adviceFilters.includes(appData.preferences.adviceFilter) ? appData.preferences.adviceFilter : "Tout";
const savedNoteFilter = appData.preferences.noteFilter || "Toutes";

function renderNotes() {
  const list = $("#notes-list");
  const search = $("#note-search").value.trim().toLocaleLowerCase("fr");
  const filter = $("#note-filter").value;
  const notes = appData.notes
    .filter(note => (filter === "Toutes" || note.mood === filter) && note.text.toLocaleLowerCase("fr").includes(search))
    .sort((a, b) => b.createdAt - a.createdAt);
  list.replaceChildren();
  $("#note-count").textContent = appData.notes.length ? `${appData.notes.length} note${appData.notes.length > 1 ? "s" : ""} gardée${appData.notes.length > 1 ? "s" : ""} sur cet appareil` : "Ton carnet est à toi, et à toi seul.";

  if (!notes.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = appData.notes.length ? "Aucune note ne correspond à ta recherche." : "Tes pensées trouveront leur place ici.";
    list.append(empty);
    return;
  }

  notes.forEach(note => {
    const card = document.createElement("article");
    card.className = "note-card";
    const meta = document.createElement("div");
    meta.className = "note-meta";
    const mood = document.createElement("span");
    mood.className = "note-mood";
    mood.textContent = note.mood || "Sans humeur";
    const date = document.createElement("span");
    date.textContent = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(note.createdAt));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "note-delete";
    remove.setAttribute("aria-label", "Supprimer cette note");
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      const index = appData.notes.findIndex(item => item.id === note.id);
      if (index < 0) return;
      const [removedNote] = appData.notes.splice(index, 1);
      if (!persistData()) {
        appData.notes.splice(index, 0, removedNote);
        return;
      }
      renderNotes();
    });
    const text = document.createElement("p");
    text.textContent = note.text;
    meta.append(mood, date, remove);
    card.append(meta, text);
    list.append(card);
  });
}

function showProfileEditor() {
  const profile = appData.profile;
  $("#profile-form").reset();
  $("#profile-name-input").value = profile ? profile.name : "";
  $("#profile-age-band").value = profile ? profile.ageBand : "";
  $("#profile-title").textContent = profile ? "Ton espace, à ton image." : "Bienvenue dans ton espace.";
  $("#profile-submit").firstChild.textContent = profile ? "Enregistrer mes changements " : "Entrer dans mon espace ";
  $("#profile-cancel").hidden = !profile;
  $("#profile-delete").hidden = !profile;
  $("#profile-overlay").hidden = false;
  $("#profile-name-input").focus();
}

function openJournalWithPrompt(prompt) {
  const textarea = $("#note-text");
  textarea.value = textarea.value.trim() ? `${textarea.value.trim()}\n\n${prompt}\n\n` : `${prompt}\n\n`;
  setView("journal");
  textarea.focus();
}

$("#profile-form").addEventListener("submit", event => {
  event.preventDefault();
  const name = $("#profile-name-input").value.trim();
  const ageBand = $("#profile-age-band").value;
  if (!name || !ageBands.includes(ageBand)) return;

  const previousProfile = appData.profile;
  appData.profile = { name, ageBand };
  if (!persistData()) {
    appData.profile = previousProfile;
    return;
  }
  renderProfileGreeting();
  renderSeason();
  $("#profile-overlay").hidden = true;
  $("#profile-trigger").focus();
});

$("#profile-trigger").addEventListener("click", showProfileEditor);
$("#profile-cancel").addEventListener("click", closeProfileEditor);
$("#profile-delete").addEventListener("click", () => {
  if (!window.confirm("Effacer ce profil et toutes les notes de Ministère Christ Roi enregistrées sur cet appareil ? Cette action est définitive.")) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.error("Impossible d’effacer les données locales.", error);
    window.alert("Les données n’ont pas pu être effacées. Réessaie depuis les réglages de ton navigateur.");
    return;
  }
  appData = { notes: [], preferences: {}, profile: null };
  selectedMood = "";
  renderProfileGreeting();
  renderNotes();
  showProfileEditor();
});

$$(".nav-item[data-view]").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
dateInput.addEventListener("change", () => {
  isPreviewingDate = true;
  renderSeason();
});
$("#advice-filters").addEventListener("click", event => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  const previous = $(".filter-chip.selected", $("#advice-filters"))?.dataset.filter || "Tout";
  if (!savePreference("adviceFilter", button.dataset.filter)) {
    renderAdvice(previous);
    return;
  }
  $$(".filter-chip", $("#advice-filters")).forEach(chip => {
    const selected = chip === button;
    chip.classList.toggle("selected", selected);
    chip.setAttribute("aria-pressed", String(selected));
  });
  renderAdvice(button.dataset.filter);
});
$$(".mood-chip").forEach(button => button.addEventListener("click", () => {
  const previousMood = selectedMood;
  selectedMood = button.dataset.mood;
  if (!savePreference("mood", selectedMood)) {
    selectedMood = previousMood;
    return;
  }
  $$(".mood-chip").forEach(chip => {
    const selected = chip === button;
    chip.classList.toggle("selected", selected);
    chip.setAttribute("aria-pressed", String(selected));
  });
  $("#selected-mood-label").textContent = selectedMood;
}));
$("#save-note").addEventListener("click", () => {
  const text = $("#note-text").value.trim();
  if (!text) {
    $("#note-text").focus();
    return;
  }
  const note = { id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, mood: selectedMood, text, createdAt: Date.now() };
  appData.notes.push(note);
  if (!persistData()) {
    appData.notes.pop();
    return;
  }
  $("#note-text").value = "";
  renderNotes();
});
$("#note-search").addEventListener("input", renderNotes);
$("#note-filter").addEventListener("change", () => {
  const previousFilter = appData.preferences.noteFilter || "Toutes";
  if (!savePreference("noteFilter", $("#note-filter").value)) {
    $("#note-filter").value = previousFilter;
    return;
  }
  renderNotes();
});
$("#close-modal").addEventListener("click", closeBubble);
$("#bubble-modal").addEventListener("click", event => {
  if (event.target === $("#bubble-modal")) closeBubble();
});
$("#install-dialog-close").addEventListener("click", () => installDialog.close());
$("#install-dialog-close-icon").addEventListener("click", () => installDialog.close());
installButton.addEventListener("click", requestInstall);
profileInstallButton.addEventListener("click", requestInstall);
$("#install-banner-action").addEventListener("click", requestInstall);
$("#install-banner-dismiss").addEventListener("click", () => hideInstallBanner(true));
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  showInstallBanner();
});
window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  installButton.hidden = true;
  profileInstallButton.hidden = true;
  hideInstallBanner();
  $("#install-status").textContent = "Ministère Christ Roi est installée sur cet appareil.";
});
updateInstallButton();
if (!isAppInstalled() && !installNoticeWasDismissed()) {
  window.setTimeout(showInstallBanner, 3000);
}
document.addEventListener("keydown", event => {
  const entryDialog = $("#entry-screen").hidden ? null : $("#entry-screen");
  const profileDialog = $("#profile-overlay").hidden ? null : $(".profile-card", $("#profile-overlay"));
  const bubbleDialog = $("#bubble-modal").hidden ? null : $("#bubble-sheet");
  const dialog = entryDialog || profileDialog || bubbleDialog;
  if (!dialog) return;

  if (event.key === "Escape") {
    if (entryDialog) closeEntryScreen();
    else if (bubbleDialog) closeBubble();
    else closeProfileEditor();
    return;
  }

  if (event.key !== "Tab") return;
  const focusable = [...dialog.querySelectorAll("a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])")]
    .filter(element => !element.hidden && element.getClientRects().length > 0);
  if (!focusable.length) {
    event.preventDefault();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
    event.preventDefault();
    first.focus();
  }
});
$("#write-reflection").addEventListener("click", () => {
  const prompt = $("#modal-question").textContent;
  closeBubble();
  openJournalWithPrompt(prompt);
});
$("#season-write-reflection").addEventListener("click", () => {
  openJournalWithPrompt($("#season-daily-question").textContent);
});
$("#share-day").addEventListener("click", async () => {
  if (!activeAdventItem) return;
  const shareText = `« ${activeAdventItem.verse} »\n${activeAdventItem.reference} · Louis Segond 1910\n\n${activeAdventItem.share}\n\nMinistère Christ Roi`;
  const status = $("#share-status");

  if (navigator.share) {
    try {
      await navigator.share({ title: "Ministère Christ Roi", text: shareText });
      status.textContent = "Merci d’avoir partagé cette pensée.";
    } catch (error) {
      if (error.name === "AbortError") return;
      console.error("Le partage de cette pensée a échoué.", error);
      status.textContent = "Le partage n’a pas fonctionné. Tu peux réessayer.";
    }
    return;
  }

  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(shareText);
      status.textContent = "La pensée a été copiée. Tu peux la partager où tu veux.";
    } catch (error) {
      console.error("La copie de cette pensée a échoué.", error);
      status.textContent = "La copie n’a pas fonctionné. Réessaie depuis ton navigateur.";
    }
    return;
  }

  status.textContent = "Le partage n’est pas disponible dans ce navigateur.";
});

function updateConnectionStatus() {
  const connected = navigator.onLine;
  $("#connection-label").textContent = connected ? "Connecté" : (offlineReady ? "Hors ligne prêt" : "Hors ligne");
  $("#connection-status").classList.toggle("is-online", connected);
}

function loadOptionalFonts() {
  if (!navigator.onLine || $("#optional-google-fonts")) return;
  const fontStylesheet = document.createElement("link");
  fontStylesheet.id = "optional-google-fonts";
  fontStylesheet.rel = "stylesheet";
  fontStylesheet.href = "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Nunito:wght@400;500;600;700;800&display=swap";
  document.head.append(fontStylesheet);
}

window.addEventListener("online", updateConnectionStatus);
window.addEventListener("online", loadOptionalFonts);
window.addEventListener("offline", updateConnectionStatus);
window.addEventListener("load", loadOptionalFonts, { once: true });
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !isPreviewingDate) refreshToday();
});
$("#note-filter").value = [...$("#note-filter").options].some(option => option.value === savedNoteFilter) ? savedNoteFilter : "Toutes";
$$(".filter-chip", $("#advice-filters")).forEach(button => {
  const selected = button.dataset.filter === savedAdviceFilter;
  button.classList.toggle("selected", selected);
  button.setAttribute("aria-pressed", String(selected));
});
if (selectedMood) {
  const moodButton = $$(".mood-chip").find(button => button.dataset.mood === selectedMood);
  if (moodButton) {
    moodButton.classList.add("selected");
    $("#selected-mood-label").textContent = selectedMood;
  } else {
    selectedMood = "";
  }
}
$$(".mood-chip").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mood === selectedMood)));
setView("advent");
function refreshToday() {
  if (isPreviewingDate) return;
  const today = toInputDate(new Date());
  if (dateInput.value !== today) {
    dateInput.value = today;
    renderSeason();
  }
}

function scheduleMidnightRefresh() {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 250);
  window.setTimeout(() => {
    refreshToday();
    scheduleMidnightRefresh();
  }, nextMidnight.getTime() - now.getTime());
}

renderProfileGreeting();
renderSeason();
renderAdvice(savedAdviceFilter);
renderNotes();
updateConnectionStatus();
const entryGreeting = $("#entry-greeting");
const greeting = `${greetingForHour(new Date().getHours())}${appData.profile ? `, ${appData.profile.name}` : ""}`;
entryGreeting.setAttribute("aria-label", greeting);
const greetingLetters = document.createDocumentFragment();
[...greeting].forEach((letter, index) => {
  const character = document.createElement("span");
  character.setAttribute("aria-hidden", "true");
  character.textContent = letter === " " ? "\u00a0" : letter;
  character.style.setProperty("--letter-index", index);
  greetingLetters.append(character);
});
entryGreeting.replaceChildren(greetingLetters);
document.body.classList.add("is-welcoming");
entryGreeting.focus();
entryScreenTimer = window.setTimeout(closeEntryScreen, 3200);
scheduleMidnightRefresh();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then(() => {
        offlineReady = true;
        updateConnectionStatus();
      })
      .catch(error => {
        console.error("L’installation du mode hors ligne a échoué.", error);
        updateConnectionStatus();
      });
  });
}
