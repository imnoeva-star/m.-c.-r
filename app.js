import "./daily-verses.js";
import "./daily-content.js";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

const STORAGE_KEY = "bulles-daube.v1";
const INSTALL_DISMISSED_KEY = "ministere-christ-roi.install-dismissed.v6";
const INSTALL_DISMISSAL_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const MORNING_REMINDER_ID = 8201;
const MORNING_REMINDER_CHANNEL = "daily-verse";
const DEFAULT_REMINDER_TIME = "08:00";
const DAILY_CONTENT_LENGTH = 365;
const ageBands = ["under13", "teen", "adult", "senior"];
const moodOptions = ["Paisible", "Chargé", "Reconnaissant", "En réflexion", "Fatigué"];
const adviceFilters = ["Tout", "Apaiser l’esprit", "Clarté & choix", "Courage", "Gratitude", "Relations"];
const noteFilters = ["Toutes", ...moodOptions];

if (!Array.isArray(window.DAILY_VERSES) || window.DAILY_VERSES.length !== 365 ||
  window.DAILY_VERSES.some(item => !item || typeof item.reference !== "string" || typeof item.verse !== "string" || !item.verse.trim()) ||
  new Set(window.DAILY_VERSES.map(item => item.verse.normalize("NFC").trim().replace(/\s+/g, " "))).size !== 365 ||
  new Set(window.DAILY_VERSES.map(item => item.reference)).size !== 365) {
  throw new Error("Les versets quotidiens doivent contenir 365 références et textes bibliques distincts.");
}
if (!window.LEAP_DAY_VERSE || typeof window.LEAP_DAY_VERSE.reference !== "string" || typeof window.LEAP_DAY_VERSE.verse !== "string" ||
  !window.LEAP_DAY_VERSE.verse.trim() ||
  window.DAILY_VERSES.some(item => item.reference === window.LEAP_DAY_VERSE.reference ||
    item.verse.normalize("NFC").trim().replace(/\s+/g, " ") === window.LEAP_DAY_VERSE.verse.normalize("NFC").trim().replace(/\s+/g, " "))) {
  throw new Error("Le verset du 29 février est manquant ou déjà utilisé.");
}
if (!Array.isArray(window.DAILY_REFLECTIONS) || window.DAILY_REFLECTIONS.length !== DAILY_CONTENT_LENGTH ||
  window.DAILY_REFLECTIONS.some((item, index) => !item ||
    item.reference !== window.DAILY_VERSES[index].reference ||
    ["title", "thought", "advice"].some(key => typeof item[key] !== "string" || !item[key].trim()))) {
  throw new Error("Les méditations quotidiennes doivent correspondre, dans le même ordre, aux 365 versets.");
}
if (!window.LEAP_DAY_REFLECTION ||
  window.LEAP_DAY_REFLECTION.reference !== window.LEAP_DAY_VERSE.reference ||
  ["title", "thought", "advice"].some(key =>
    typeof window.LEAP_DAY_REFLECTION[key] !== "string" || !window.LEAP_DAY_REFLECTION[key].trim())) {
  throw new Error("La méditation du 29 février est manquante ou ne correspond pas à son verset.");
}

const dailyReflections = window.DAILY_REFLECTIONS;
const dailyVerses = window.DAILY_VERSES;
const leapDayVerse = window.LEAP_DAY_VERSE;
const leapDayReflection = window.LEAP_DAY_REFLECTION;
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

const dailyAdvicePrompts = {
  "Faire une pause": item => `Relis ${item.reference} et laisse le thème « ${item.title} » t’aider à ralentir avant ta prochaine réponse.`,
  "Un pas suffit": item => `À partir de ${item.reference}, choisis une décision précise où « ${item.title} » peut t’aider à avancer sans tout résoudre.`,
  "À ton rythme": item => `Dans le passage ${item.reference}, repère une parole qui rejoint « ${item.title} », puis choisis un petit pas courageux pour aujourd’hui.`,
  "Le détail du jour": item => `Relis ${item.reference}, puis note un signe concret d’espérance que le thème « ${item.title} » t’aide à reconnaître.`,
  "Écouter vraiment": item => `En méditant ${item.reference} et « ${item.title} », choisis une personne à écouter pleinement aujourd’hui.`,
  "Laisser de l’espace": item => `Le thème « ${item.title} » t’invite à relire ${item.reference} : quelle préoccupation peux-tu remettre à Dieu pour faire place à la paix ?`
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const readVerseButton = $("#read-verse");
let activeUtterance = null;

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
        (note.context === undefined || typeof note.context === "string") &&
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
let activeDailyItem = null;
let activeMeditationQuestion = "";
let offlineReady = false;
let deferredInstallPrompt = null;
let installBannerTimer = 0;
let morningReminderInitialization = Promise.resolve();
const profileInstallButton = $("#profile-install");
const installDialog = $("#install-dialog");
const verseCardDialog = $("#verse-card-dialog");
const installBanner = $("#install-banner");
const standaloneDisplay = window.matchMedia("(display-mode: standalone)");
let verseCardBlob = null;

function isAppInstalled() {
  return Capacitor.isNativePlatform() || standaloneDisplay.matches || window.navigator.standalone === true;
}

function updateInstallButton() {
  const isInstalled = isAppInstalled();
  profileInstallButton.hidden = isInstalled || /Android/i.test(navigator.userAgent);
  if (isInstalled) {
    hideInstallBanner();
  }
}

function showInstallHelp() {
  if (isAppInstalled()) return;

  const ios = isIOSDevice();
  const android = /Android/i.test(navigator.userAgent);
  if (android) return;
  const safari = isIosSafari();
  const instructions = ios
    ? safari
      ? {
          intro: "Dans Safari, ajoute Ministère Christ Roi à ton écran d’accueil en quelques étapes.",
          steps: [
            ["1. Ouvre le menu Partager", "Touche l’icône de partage en bas de Safari (le carré avec une flèche vers le haut)."],
            ["2. Ajoute à l’écran d’accueil", "Choisis « Sur l’écran d’accueil », puis touche « Ajouter »."]
          ]
        }
      : {
          intro: "Pour installer cette application sur iPhone ou iPad, ouvre d’abord cette adresse dans Safari.",
          steps: [
            ["1. Ouvre Safari", "Copie l’adresse de cette page et ouvre-la dans Safari."],
            ["2. Ajoute à l’écran d’accueil", "Dans Safari, touche Partager → « Sur l’écran d’accueil » → « Ajouter »."]
          ]
        }
    : android
      ? {
          intro: "Si le navigateur ne propose pas l’installation automatiquement, essaie depuis son menu.",
          steps: [
            ["1. Ouvre le menu du navigateur", "Touche ⋮, puis « Installer l’application » ou « Ajouter à l’écran d’accueil »."],
            ["2. Confirme l’installation", "Si cette option n’apparaît pas, ouvre le site dans Chrome et réessaie."]
          ]
        }
      : {
          intro: "Tu peux ajouter l’application depuis le menu de ton navigateur, si celui-ci prend en charge les applications web.",
          steps: [
            ["1. Ouvre le menu du navigateur", "Cherche « Installer l’application » ou « Ajouter à l’écran d’accueil »."],
            ["2. Confirme l’installation", "Si l’option n’est pas proposée, réessaie dans Chrome ou Edge."]
          ]
        };
  $("#install-dialog-title").textContent = ios ? "Ajouter à l’écran d’accueil" : "Installer l’application";
  $("#install-intro").textContent = instructions.intro;
  const steps = $("#install-steps");
  steps.replaceChildren();
  instructions.steps.forEach(([heading, description]) => {
    const section = document.createElement("section");
    const title = document.createElement("h3");
    title.textContent = heading;
    const text = document.createElement("p");
    text.textContent = description;
    section.append(title, text);
    steps.append(section);
  });
  if (!installDialog.open) installDialog.showModal();
}

function installNoticeWasDismissed() {
  try {
    const dismissedAt = Number(localStorage.getItem(INSTALL_DISMISSED_KEY));
    return Number.isFinite(dismissedAt) &&
      dismissedAt <= Date.now() &&
      Date.now() - dismissedAt < INSTALL_DISMISSAL_COOLDOWN_MS;
  } catch (error) {
    console.warn("La préférence de notification d’installation n’a pas pu être lue.", error);
    return false;
  }
}

function isIOSDevice() {
  const userAgent = navigator.userAgent;
  return /iPad|iPhone|iPod/i.test(userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isIosSafari() {
  const userAgent = navigator.userAgent;
  return isIOSDevice() && /Safari/i.test(userAgent) && !/(CriOS|FxiOS|EdgiOS|OPiOS)/i.test(userAgent);
}

function showInstallBanner() {
  installBannerTimer = 0;
  if (isAppInstalled() || installNoticeWasDismissed()) return;
  const ios = isIOSDevice();
  const android = /Android/i.test(navigator.userAgent);
  const action = $("#install-banner-action");
  $("#install-banner-title").textContent = ios ? "Ajouter à l’écran d’accueil" : "Installer l’application";
  $("#install-banner-instructions").textContent = deferredInstallPrompt
    ? "Installe Ministère Christ Roi sur cet appareil."
    : android
      ? "Installe Ministère Christ Roi sur ton téléphone."
    : ios && isIosSafari()
      ? "Safari : Partager → Sur l’écran d’accueil."
        : "Découvre comment l’ajouter depuis le menu du navigateur.";
  action.textContent = deferredInstallPrompt || android ? "Installer" : "Comment faire";
  action.hidden = false;
  installBanner.hidden = false;
  window.requestAnimationFrame(() => {
    if (!installBanner.hidden) installBanner.classList.add("is-visible");
  });
}

function scheduleInstallBanner() {
  window.clearTimeout(installBannerTimer);
  if (isAppInstalled() || installNoticeWasDismissed() ||
    !$("#entry-screen").hidden) return;
  installBannerTimer = window.setTimeout(showInstallBanner, 1500);
}

function hideInstallBanner(rememberDismissal = false) {
  window.clearTimeout(installBannerTimer);
  installBannerTimer = 0;
  if (rememberDismissal) {
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now()));
    } catch (error) {
      console.warn("La préférence de notification d’installation n’a pas pu être enregistrée.", error);
    }
  }
  installBanner.classList.remove("is-visible");
  window.setTimeout(() => {
    if (!installBanner.classList.contains("is-visible")) installBanner.hidden = true;
  }, 450);
}

async function requestInstall() {
  if (!deferredInstallPrompt) {
    if (/Android/i.test(navigator.userAgent)) {
      $("#install-banner-instructions").textContent = "L’invite native n’est pas disponible dans ce navigateur pour le moment.";
      $("#install-banner-action").hidden = true;
      return;
    }
    hideInstallBanner();
    showInstallHelp();
    return;
  }

  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  hideInstallBanner();
  updateInstallButton();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") {
      hideInstallBanner(true);
    } else {
      $("#install-status").textContent = "L’installation n’a pas été confirmée.";
    }
  } catch (error) {
    console.error("La fenêtre d’installation ne s’est pas ouverte.", error);
    $("#install-status").textContent = "Le navigateur n’a pas pu ouvrir l’invite d’installation. Réessaie.";
  }
}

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

function getMorningReminderTime() {
  const time = appData.preferences.morningReminderTime;
  return typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
    ? time
    : DEFAULT_REMINDER_TIME;
}

function saveMorningReminderPreferences(enabled, time) {
  const previousPreferences = appData.preferences;
  appData.preferences = {
    ...previousPreferences,
    morningReminderEnabled: enabled,
    morningReminderTime: time
  };
  if (persistData()) return true;
  appData.preferences = previousPreferences;
  return false;
}

function showMorningReminderStatus(message) {
  $("#morning-reminder-status").textContent = message;
}

function renderMorningReminder() {
  const enabled = appData.preferences.morningReminderEnabled === true;
  const toggle = $("#morning-reminder-toggle");
  toggle.setAttribute("aria-pressed", String(enabled));
  toggle.replaceChildren(
    document.createTextNode(enabled ? "Désactiver le rappel" : "Activer le rappel"),
    document.createTextNode(" ↗")
  );
  $("#morning-reminder-time").value = getMorningReminderTime();
}

async function requestNotificationPermission() {
  let permission = await LocalNotifications.checkPermissions();
  if (permission.display !== "granted") {
    permission = await LocalNotifications.requestPermissions();
  }
  return permission.display === "granted";
}

async function scheduleMorningReminder(time) {
  const [hour, minute] = time.split(":").map(Number);
  await LocalNotifications.schedule({
    notifications: [{
      id: MORNING_REMINDER_ID,
      title: "Ministère Christ Roi",
      body: "Ton verset du jour et sa méditation t’attendent.",
      schedule: { on: { hour, minute }, allowWhileIdle: true },
      channelId: MORNING_REMINDER_CHANNEL,
      isExactNotification: false
    }]
  });
}

async function cancelMorningReminder() {
  await LocalNotifications.cancel({
    notifications: [{ id: MORNING_REMINDER_ID }]
  });
}

async function initializeMorningReminder() {
  if (!Capacitor.isNativePlatform()) return;

  $("#morning-reminder").hidden = false;
  renderMorningReminder();
  try {
    if (Capacitor.getPlatform() === "android") {
      await LocalNotifications.createChannel({
        id: MORNING_REMINDER_CHANNEL,
        name: "Rappel du verset du jour",
        description: "Rappel quotidien de lecture biblique",
        importance: 3
      });
    }

    if (appData.preferences.morningReminderEnabled !== true) return;
    const permission = await LocalNotifications.checkPermissions();
    if (permission.display !== "granted") {
      showMorningReminderStatus("Les notifications sont désactivées. Autorise-les dans les réglages du téléphone pour recevoir ton rappel.");
      return;
    }
    const pending = await LocalNotifications.getPending();
    if (!pending.notifications.some(notification => notification.id === MORNING_REMINDER_ID)) {
      await scheduleMorningReminder(getMorningReminderTime());
    }
    showMorningReminderStatus(`Ton rappel quotidien est activé pour ${getMorningReminderTime()}. Android peut ajuster l’heure selon l’économie d’énergie.`);
  } catch (error) {
    console.error("Le rappel quotidien n’a pas pu être initialisé.", error);
    showMorningReminderStatus("Le rappel n’a pas pu être préparé. Vérifie les réglages de notification de ton téléphone.");
  }
}

async function requestMorningReminderOnFirstLaunch() {
  if (appData.preferences.morningReminderPrompted === true ||
    appData.preferences.morningReminderEnabled === true ||
    Object.prototype.hasOwnProperty.call(appData.preferences, "morningReminderEnabled")) return;
  if (!savePreference("morningReminderPrompted", true)) return;

  const time = getMorningReminderTime();
  showMorningReminderStatus(`Autorise les notifications pour recevoir ton verset chaque matin à ${time}.`);
  try {
    if (!(await requestNotificationPermission())) {
      showMorningReminderStatus("Les notifications n’ont pas été autorisées. Tu peux activer le rappel plus tard depuis cet écran.");
      return;
    }
    await scheduleMorningReminder(time);
    if (!saveMorningReminderPreferences(true, time)) {
      await cancelMorningReminder();
      return;
    }
    renderMorningReminder();
    showMorningReminderStatus(`Ton rappel quotidien est activé pour ${time}. Android peut ajuster l’heure selon l’économie d’énergie.`);
  } catch (error) {
    console.error("Le rappel quotidien n’a pas pu être activé après l’autorisation.", error);
    showMorningReminderStatus("Le rappel n’a pas pu être activé. Tu peux réessayer depuis cet écran.");
  }
}

async function toggleMorningReminder() {
  const enabled = appData.preferences.morningReminderEnabled === true;
  const time = getMorningReminderTime();
  try {
    if (enabled) {
      await cancelMorningReminder();
      if (!saveMorningReminderPreferences(false, time)) {
        await scheduleMorningReminder(time);
        return;
      }
      showMorningReminderStatus("Le rappel quotidien est désactivé.");
    } else {
      if (!(await requestNotificationPermission())) {
        showMorningReminderStatus("Les notifications n’ont pas été autorisées. Tu peux les activer dans les réglages du téléphone.");
        return;
      }
      await scheduleMorningReminder(time);
      if (!saveMorningReminderPreferences(true, time)) {
        await cancelMorningReminder();
        return;
      }
      showMorningReminderStatus(`Ton rappel quotidien est activé pour ${time}. Android peut ajuster l’heure selon l’économie d’énergie.`);
    }
    renderMorningReminder();
  } catch (error) {
    console.error("Le réglage du rappel quotidien a échoué.", error);
    showMorningReminderStatus("Le rappel n’a pas pu être modifié. Vérifie les réglages de notification de ton téléphone.");
  }
}

async function saveMorningReminderTime() {
  const time = $("#morning-reminder-time").value;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    showMorningReminderStatus("Choisis une heure valide pour ton rappel.");
    return;
  }
  const enabled = appData.preferences.morningReminderEnabled === true;
  const previousTime = getMorningReminderTime();
  try {
    if (enabled && !(await requestNotificationPermission())) {
      renderMorningReminder();
      showMorningReminderStatus("Les notifications ne sont pas autorisées. Active-les dans les réglages du téléphone avant de modifier l’heure.");
      return;
    }
    if (enabled) {
      await scheduleMorningReminder(time);
    }
    if (!saveMorningReminderPreferences(enabled, time)) {
      if (enabled) await scheduleMorningReminder(previousTime);
      renderMorningReminder();
      return;
    }
    showMorningReminderStatus(enabled
      ? `L’heure du rappel a été enregistrée : ${time}. Android peut ajuster l’heure selon l’économie d’énergie.`
      : `L’heure préférée a été enregistrée : ${time}. Active le rappel pour recevoir une notification.`);
  } catch (error) {
    console.error("L’heure du rappel quotidien n’a pas pu être enregistrée.", error);
    renderMorningReminder();
    showMorningReminderStatus("L’heure n’a pas pu être enregistrée. Réessaie.");
  }
}

function localDate(date) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(date).replace(".", "").toUpperCase();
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

function buildDailyChallenge(reflection) {
  return `Aujourd’hui, relie « ${reflection.title} » à une situation concrète de ta journée, puis choisis un petit geste réaliste à poser avant ce soir.`;
}

function buildDailyPrayer(reflection) {
  return `Seigneur, merci pour cette parole qui m’invite à méditer sur « ${reflection.title} ». Aide-moi à en accueillir le sens et à laisser cette vérité guider mes pensées, mes choix et mes relations aujourd’hui. Amen.`;
}

function getDailyReflection(verse) {
  const reflection = verse.reference === leapDayVerse.reference
    ? leapDayReflection
    : dailyReflections[dailyVerses.indexOf(verse)];
  if (!reflection) throw new RangeError(`Aucune méditation pour le verset ${verse.reference}.`);
  return {
    ...reflection,
    challenge: reflection.challenge || buildDailyChallenge(reflection),
    prayer: reflection.prayer || buildDailyPrayer(reflection),
    question: reflection.question || `Qu’est-ce que « ${reflection.title} » t’invite à vivre aujourd’hui ?`,
    share: reflection.share || reflection.thought,
    hasMatchingReflection: true
  };
}

function formatProfileName(name) {
  return name.trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("fr")
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, separator, letter) => `${separator}${letter.toLocaleUpperCase("fr")}`);
}

function welcomeGreeting(name = appData.profile?.name) {
  const displayName = name ? formatProfileName(name) : "";
  return `${greetingForHour(new Date().getHours())}${displayName ? `, ${displayName}` : ""}`;
}

function renderProfileGreeting() {
  const profile = appData.profile;
  const name = profile ? formatProfileName(profile.name) : "";
  $("#daily-eyebrow").textContent = profile ? welcomeGreeting(name) : "UN VERSET POUR AUJOURD’HUI";
  $("#profile-trigger").hidden = false;
  $("#profile-name").textContent = profile ? name : "Mon profil";
  $("#profile-avatar").textContent = profile ? [...name][0].toLocaleUpperCase("fr") : "☺";
  $("#profile-trigger").setAttribute("aria-label", profile ? `Modifier le profil de ${name}` : "Créer mon profil");
  document.body.dataset.ageBand = profile ? profile.ageBand : "";
}

function updateEntryGreeting() {
  const entryGreeting = $("#entry-greeting");
  const greeting = welcomeGreeting();
  entryGreeting.setAttribute("aria-label", greeting);
  entryGreeting.textContent = greeting;
}

function greetingForHour(hour) {
  return hour >= 5 && hour < 18 ? "Bonjour" : "Bonsoir";
}

function closeEntryScreen() {
  const entryScreen = $("#entry-screen");
  if (entryScreen.hidden || entryScreen.classList.contains("is-leaving")) return;

  window.clearTimeout(entryScreenTimer);
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    entryScreen.hidden = true;
    entryScreen.classList.remove("is-leaving");
    $("#entry-greeting").replaceChildren();
    document.body.classList.remove("is-welcoming");
    $("#app-shell").removeAttribute("inert");
    $("#app-shell").removeAttribute("aria-hidden");
    $(".mobile-nav").removeAttribute("inert");
    $(".mobile-nav").removeAttribute("aria-hidden");
    $("#home-title").focus();
    scheduleInstallBanner();
    if (Capacitor.isNativePlatform()) {
      void morningReminderInitialization.then(requestMorningReminderOnFirstLaunch).catch(error => {
        console.error("La demande initiale de notification a échoué.", error);
        showMorningReminderStatus("Le rappel n’a pas pu être préparé. Vérifie les réglages de notification de ton téléphone.");
      });
    }
  };

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finish();
    return;
  }

  entryScreen.classList.add("is-leaving");
  window.setTimeout(finish, 450);
}

let entryScreenTimer = 0;

function renderDailyContent() {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const dailyVerse = getDailyVerse(date);
  const content = getDailyReflection(dailyVerse);
  activeDailyItem = { ...content, ...dailyVerse };

  $("#daily-date").dateTime = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  $("#daily-date").textContent = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(date);
  $("#daily-kicker").textContent = content.hasMatchingReflection ? "LA PENSÉE DU JOUR" : "PISTE DE LECTURE";
  $("#daily-theme").textContent = content.title;
  $("#daily-verse").textContent = `« ${dailyVerse.verse} »`;
  $("#daily-reference").textContent = `${dailyVerse.reference} · Louis Segond 1910`;
  $("#daily-thought").textContent = content.thought;
  $("#daily-advice").textContent = content.advice;
  $("#daily-challenge").textContent = content.challenge;
  $("#daily-prayer").textContent = content.prayer;
  $("#daily-question").textContent = content.question;
  $("#advice-theme").textContent = content.title;
  $("#advice-reference").textContent = `${dailyVerse.reference} · Louis Segond 1910`;
  $("#age-personalization").textContent = ageGuidance[appData.profile?.ageBand] || ageGuidance.adult;
  $("#share-status").textContent = "";
  renderAdvice($(".filter-chip.selected", $("#advice-filters"))?.dataset.filter || "Tout");
}

function wrapCanvasText(context, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    let remaining = word;
    while (remaining) {
      const candidate = line ? `${line} ${remaining}` : remaining;
      if (context.measureText(candidate).width <= maxWidth) {
        line = candidate;
        remaining = "";
        continue;
      }

      if (line) {
        lines.push(line);
        line = "";
        continue;
      }

      let splitAt = 1;
      while (splitAt < remaining.length && context.measureText(remaining.slice(0, splitAt + 1)).width <= maxWidth) {
        splitAt += 1;
      }
      lines.push(remaining.slice(0, splitAt));
      remaining = remaining.slice(splitAt);
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fitCanvasText(context, text, options) {
  const {
    fontFamily,
    fontWeight = "400",
    maxWidth,
    maxHeight,
    initialSize,
    minSize,
    lineHeightRatio = 1.3,
    maxLines = Infinity,
    truncate = true
  } = options;
  const normalizedText = text.trim().replace(/\s+/g, " ");
  for (let fontSize = initialSize; fontSize >= minSize; fontSize -= 1) {
    context.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    const lines = wrapCanvasText(context, normalizedText, maxWidth);
    const lineHeight = fontSize * lineHeightRatio;
    if (lines.length <= maxLines && lines.length * lineHeight <= maxHeight) {
      return { fontSize, lines, lineHeight };
    }
  }

  context.font = `${fontWeight} ${minSize}px ${fontFamily}`;
  const allLines = wrapCanvasText(context, normalizedText, maxWidth);
  const lineHeight = minSize * lineHeightRatio;
  if (!truncate) return { fontSize: minSize, lines: allLines, lineHeight };

  const visibleLineCount = Math.max(1, Math.min(maxLines, Math.floor(maxHeight / lineHeight)));
  const lines = allLines.slice(0, visibleLineCount);
  if (lines.length < allLines.length) {
    const lastLine = [...lines[lines.length - 1]];
    while (lastLine.length && context.measureText(`${lastLine.join("")}…`).width > maxWidth) lastLine.pop();
    lines[lines.length - 1] = `${lastLine.join("").trimEnd()}…`;
  }
  return { fontSize: minSize, lines, lineHeight };
}

function drawRoundedRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

function drawVerseCard(item, logo) {
  const canvas = $("#verse-card-canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Le navigateur ne permet pas de créer une image.");
  canvas.setAttribute("aria-label", `${item.reference}. ${item.verse} Pensée du jour : ${item.thought}`);

  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#10263d");
  background.addColorStop(1, "#294d67");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  context.strokeStyle = "rgb(211 177 111 / 22%)";
  context.lineWidth = 2;
  context.beginPath();
  context.arc(width / 2, height / 2, 580, 0, Math.PI * 2);
  context.stroke();
  context.beginPath();
  context.arc(width / 2, height / 2, 620, 0, Math.PI * 2);
  context.stroke();

  drawRoundedRect(context, 42, 42, width - 84, height - 84, 34);
  context.fillStyle = "#fffdf8";
  context.fill();
  context.strokeStyle = "#d8c49b";
  context.lineWidth = 2;
  context.stroke();

  context.save();
  context.beginPath();
  context.arc(width / 2, 138, 58, 0, Math.PI * 2);
  context.clip();
  const logoScale = Math.max(116 / logo.naturalWidth, 116 / logo.naturalHeight);
  const logoWidth = logo.naturalWidth * logoScale;
  const logoHeight = logo.naturalHeight * logoScale;
  context.drawImage(logo, width / 2 - logoWidth / 2, 138 - logoHeight / 2, logoWidth, logoHeight);
  context.restore();

  context.textAlign = "center";
  context.fillStyle = "#17334d";
  context.font = "700 44px Arial, sans-serif";
  context.fillText("MINISTÈRE CHRIST ROI", width / 2, 236);
  context.fillStyle = "#98722e";
  context.font = "500 36px Arial, sans-serif";
  context.letterSpacing = "3px";
  context.fillText("LA PAROLE AU CŒUR DE CHAQUE JOUR", width / 2, 278);
  context.letterSpacing = "0px";

  context.strokeStyle = "#e7dcc7";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(150, 320);
  context.lineTo(width - 150, 320);
  context.stroke();

  context.fillStyle = "#98722e";
  context.font = "700 38px Arial, sans-serif";
  context.fillText($("#daily-date").textContent.toLocaleUpperCase("fr"), width / 2, 370);
  context.fillStyle = "#778697";
  context.font = "700 34px Arial, sans-serif";
  context.fillText("LE VERSET DU JOUR", width / 2, 418);

  const verseTop = 446;
  const verseLayout = fitCanvasText(context, `« ${item.verse} »`, {
    fontFamily: "Georgia, serif",
    fontWeight: "500",
    maxWidth: 840,
    maxHeight: 370,
    initialSize: 56,
    minSize: 36,
    lineHeightRatio: 1.22,
    truncate: false
  });

  context.fillStyle = "#17334d";
  context.font = `500 ${verseLayout.fontSize}px Georgia, serif`;
  verseLayout.lines.forEach((line, index) => {
    context.fillText(line, width / 2, verseTop + verseLayout.fontSize + index * verseLayout.lineHeight);
  });
  const referenceY = verseTop + verseLayout.lines.length * verseLayout.lineHeight + 34;
  context.fillStyle = "#98722e";
  context.font = "700 32px Arial, sans-serif";
  context.fillText(`${item.reference} · LOUIS SEGOND 1910`, width / 2, referenceY);

  const reflectionDividerY = referenceY + 52;
  context.strokeStyle = "#e7dcc7";
  context.beginPath();
  context.moveTo(150, reflectionDividerY);
  context.lineTo(width - 150, reflectionDividerY);
  context.stroke();
  context.fillStyle = "#778697";
  context.font = "700 28px Arial, sans-serif";
  context.fillText("UNE PENSÉE POUR AUJOURD’HUI", width / 2, reflectionDividerY + 43);

  const titleTop = reflectionDividerY + 100;
  const titleLayout = fitCanvasText(context, item.title, {
    fontFamily: "Georgia, serif",
    fontWeight: "500",
    maxWidth: 820,
    maxHeight: 120,
    initialSize: 50,
    minSize: 36,
    lineHeightRatio: 1.16,
    maxLines: 2
  });
  context.fillStyle = "#17334d";
  context.font = `500 ${titleLayout.fontSize}px Georgia, serif`;
  titleLayout.lines.forEach((line, index) => {
    context.fillText(line, width / 2, titleTop + titleLayout.fontSize + index * titleLayout.lineHeight);
  });

  const thoughtTop = titleTop + titleLayout.lines.length * titleLayout.lineHeight + 22;
  const footerY = height - 64;
  const thoughtLayout = fitCanvasText(context, item.thought, {
    fontFamily: "Arial, sans-serif",
    maxWidth: 820,
    maxHeight: footerY - thoughtTop - 40,
    initialSize: 42,
    minSize: 36,
    lineHeightRatio: 1.32
  });
  context.fillStyle = "#536478";
  context.font = `400 ${thoughtLayout.fontSize}px Arial, sans-serif`;
  thoughtLayout.lines.forEach((line, index) => {
    context.fillText(line, width / 2, thoughtTop + thoughtLayout.fontSize + index * thoughtLayout.lineHeight);
  });

  context.fillStyle = "#98722e";
  context.font = "700 40px Arial, sans-serif";
  context.fillText("MINISTÈRE CHRIST ROI", width / 2, footerY);
}

function createVerseCardBlob() {
  return new Promise((resolve, reject) => {
    $("#verse-card-canvas").toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("La carte n’a pas pu être convertie en image."));
    }, "image/png");
  });
}

function updateReadingButton(isReading) {
  readVerseButton.setAttribute("aria-pressed", String(isReading));
  $("#read-verse-label").textContent = isReading ? "Arrêter la lecture" : "Écouter le verset";
  $("#read-verse-icon").textContent = isReading ? "■" : "▶";
}

function stopVerseReading(announce = false) {
  const wasReading = activeUtterance !== null;
  activeUtterance = null;
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  updateReadingButton(false);
  $("#audio-status").textContent = announce && wasReading ? "Lecture arrêtée." : "";
}

function loadSpeechVoices() {
  const speech = window.speechSynthesis;
  const voices = speech.getVoices();
  if (voices.length) return Promise.resolve(voices);

  return new Promise(resolve => {
    let timeout = 0;
    const finish = () => {
      window.clearTimeout(timeout);
      speech.removeEventListener("voiceschanged", finish);
      resolve(speech.getVoices());
    };
    speech.addEventListener("voiceschanged", finish, { once: true });
    timeout = window.setTimeout(finish, 1500);
  });
}

async function toggleVerseReading() {
  if (activeUtterance) {
    stopVerseReading(true);
    return;
  }
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
    $("#audio-status").textContent = "La lecture vocale n’est pas prise en charge par ce navigateur.";
    return;
  }

  readVerseButton.disabled = true;
  $("#audio-status").textContent = "Recherche d’une voix française…";
  try {
    const voices = await loadSpeechVoices();
    const voice = voices.find(item => /^fr[-_]?fr$/i.test(item.lang)) ||
      voices.find(item => /^fr(?:[-_]|$)/i.test(item.lang));
    if (!voice) {
      $("#audio-status").textContent = "Aucune voix française n’est disponible. Télécharge une voix française dans les paramètres vocaux de ton appareil pour écouter le verset, même hors connexion.";
      return;
    }

    const utterance = new SpeechSynthesisUtterance(activeDailyItem.verse);
    utterance.lang = voice.lang || "fr-FR";
    utterance.voice = voice;
    utterance.onend = () => {
      if (activeUtterance !== utterance) return;
      activeUtterance = null;
      updateReadingButton(false);
      $("#audio-status").textContent = "Lecture terminée.";
    };
    utterance.onerror = event => {
      if (activeUtterance !== utterance) return;
      activeUtterance = null;
      updateReadingButton(false);
      console.error("La lecture vocale du verset a échoué.", event.error);
      $("#audio-status").textContent = "La lecture n’a pas pu démarrer. Vérifie le volume et la disponibilité de la voix française.";
    };
    window.speechSynthesis.cancel();
    activeUtterance = utterance;
    window.speechSynthesis.speak(utterance);
    updateReadingButton(true);
    $("#audio-status").textContent = "Lecture du verset en cours.";
  } catch (error) {
    console.error("La lecture vocale du verset a échoué.", error);
    $("#audio-status").textContent = "La lecture n’a pas pu démarrer sur cet appareil.";
  } finally {
    readVerseButton.disabled = false;
  }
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
  if (view === "journal" || view === "advice") window.scrollTo(0, 0);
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
    const context = document.createElement("p");
    context.className = "advice-card-context";
    context.textContent = dailyAdvicePrompts[item.title](activeDailyItem);
    const mark = document.createElement("span");
    mark.className = "advice-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = item.symbol;
    card.append(tag, title, text, context, mark);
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
    .filter(note => (filter === "Toutes" || note.mood === filter) &&
      `${note.text} ${note.context || ""}`.toLocaleLowerCase("fr").includes(search))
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
    card.append(meta);
    if (note.context) {
      const context = document.createElement("div");
      context.className = "note-context";
      const label = document.createElement("span");
      label.textContent = "Question de méditation";
      const question = document.createElement("p");
      question.textContent = note.context;
      context.append(label, question);
      card.append(context);
    }
    card.append(text);
    list.append(card);
  });
}

function showProfileEditor() {
  const profile = appData.profile;
  $("#profile-form").reset();
  $("#profile-name-input").value = profile ? formatProfileName(profile.name) : "";
  $("#profile-age-band").value = profile ? profile.ageBand : "";
  $("#profile-title").textContent = profile ? "Ton espace, à ton image." : "Bienvenue dans ton espace.";
  $("#profile-submit").firstChild.textContent = profile ? "Enregistrer mes changements " : "Entrer dans mon espace ";
  $("#profile-cancel").hidden = !profile;
  $("#profile-delete").hidden = !profile;
  $("#profile-overlay").hidden = false;
  $("#profile-name-input").focus();
}

function openJournalWithPrompt(prompt) {
  showMeditationPrompt(prompt);
  setView("journal");
  $("#note-text").value = "";
  $("#note-text").focus();
}

function showMeditationPrompt(prompt) {
  activeMeditationQuestion = prompt.trim();
  $("#meditation-prompt-text").textContent = activeMeditationQuestion;
  $("#meditation-prompt").hidden = !activeMeditationQuestion;
  if (activeMeditationQuestion) $("#note-text").setAttribute("aria-describedby", "meditation-prompt-text");
  else $("#note-text").removeAttribute("aria-describedby");
}

function clearMeditationPrompt() {
  activeMeditationQuestion = "";
  $("#meditation-prompt-text").textContent = "";
  $("#meditation-prompt").hidden = true;
  $("#note-text").removeAttribute("aria-describedby");
}

$("#profile-form").addEventListener("submit", event => {
  event.preventDefault();
  const name = formatProfileName($("#profile-name-input").value);
  const ageBand = $("#profile-age-band").value;
  if (!name || !ageBands.includes(ageBand)) return;

  const previousProfile = appData.profile;
  appData.profile = { name, ageBand };
  if (!persistData()) {
    appData.profile = previousProfile;
    return;
  }
  renderProfileGreeting();
  renderDailyContent();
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
  renderDailyContent();
  renderNotes();
  showProfileEditor();
});

$$(".nav-item[data-view]").forEach(button => button.addEventListener("click", () => {
  if (button.dataset.view !== "daily") stopVerseReading();
  if (button.dataset.view === "journal") clearMeditationPrompt();
  setView(button.dataset.view);
}));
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
  const note = {
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    mood: selectedMood,
    text,
    createdAt: Date.now(),
    ...(activeMeditationQuestion ? { context: activeMeditationQuestion } : {})
  };
  appData.notes.push(note);
  if (!persistData()) {
    appData.notes.pop();
    return;
  }
  $("#note-text").value = "";
  clearMeditationPrompt();
  renderNotes();
});
$("#meditation-prompt-dismiss").addEventListener("click", clearMeditationPrompt);
$("#note-search").addEventListener("input", renderNotes);
$("#note-filter").addEventListener("change", () => {
  const previousFilter = appData.preferences.noteFilter || "Toutes";
  if (!savePreference("noteFilter", $("#note-filter").value)) {
    $("#note-filter").value = previousFilter;
    return;
  }
  renderNotes();
});
$("#install-dialog-close").addEventListener("click", () => installDialog.close());
$("#install-dialog-close-icon").addEventListener("click", () => installDialog.close());
profileInstallButton.addEventListener("click", requestInstall);
$("#install-banner-action").addEventListener("click", requestInstall);
$("#install-banner-dismiss").addEventListener("click", () => hideInstallBanner(true));
$("#morning-reminder-toggle").addEventListener("click", toggleMorningReminder);
$("#morning-reminder-save-time").addEventListener("click", saveMorningReminderTime);
morningReminderInitialization = initializeMorningReminder();
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallButton();
  if (installBanner.hidden) scheduleInstallBanner();
  else showInstallBanner();
});
window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  updateInstallButton();
  hideInstallBanner(true);
  $("#install-status").textContent = "Ministère Christ Roi est installée sur cet appareil.";
});
updateInstallButton();
standaloneDisplay.addEventListener("change", updateInstallButton);
document.addEventListener("keydown", event => {
  const entryDialog = $("#entry-screen").hidden ? null : $("#entry-screen");
  const profileDialog = $("#profile-overlay").hidden ? null : $(".profile-card", $("#profile-overlay"));
  const dialog = entryDialog || profileDialog;
  if (!dialog) return;

  if (event.key === "Escape") {
    if (entryDialog) closeEntryScreen();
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
  openJournalWithPrompt($("#daily-question").textContent);
});
readVerseButton.addEventListener("click", toggleVerseReading);
$("#create-verse-card").addEventListener("click", async () => {
  if (!activeDailyItem) return;
  verseCardDialog.showModal();
  verseCardBlob = null;
  $("#download-verse-card").disabled = true;
  $("#share-verse-card").hidden = true;
  $("#verse-card-status").textContent = "Préparation de ta carte…";
  try {
    const logo = $(".brand-logo");
    if (typeof logo.decode === "function") await logo.decode();
    if (!logo.naturalWidth) throw new Error("Le logo de l’église n’est pas disponible.");
    drawVerseCard(activeDailyItem, logo);
    verseCardBlob = await createVerseCardBlob();
    $("#download-verse-card").disabled = false;
  } catch (error) {
    console.error("La carte du verset n’a pas pu être créée.", error);
    $("#verse-card-status").textContent = "La carte n’a pas pu être créée. Vérifie que le logo est chargé, puis réessaie.";
    return;
  }

  const fileName = `carte-mcr-${$("#daily-date").dateTime}.png`;
  try {
    const file = new File([verseCardBlob], fileName, { type: "image/png" });
    $("#share-verse-card").hidden = typeof navigator.share !== "function" ||
      typeof navigator.canShare !== "function" ||
      !navigator.canShare({ files: [file] });
  } catch (error) {
    console.warn("Le partage direct de l’image n’est pas disponible.", error);
    $("#share-verse-card").hidden = true;
  }
  $("#verse-card-status").textContent = $("#share-verse-card").hidden
    ? "Ta carte est prête à être téléchargée et partagée."
    : "Ta carte est prête. Tu peux la télécharger ou la partager.";
});
verseCardDialog.addEventListener("click", event => {
  if (event.target === verseCardDialog) verseCardDialog.close();
});
$("#verse-card-close").addEventListener("click", () => verseCardDialog.close());
$("#download-verse-card").addEventListener("click", async event => {
  if (!verseCardBlob) {
    $("#verse-card-status").textContent = "La carte n’est pas encore prête. Réessaie dans un instant.";
    return;
  }
  const button = event.currentTarget;
  button.disabled = true;
  const fileName = `carte-mcr-${$("#daily-date").dateTime}.png`;
  try {
    if (isIOSDevice() && typeof navigator.share === "function" &&
      typeof navigator.canShare === "function") {
      const file = new File([verseCardBlob], fileName, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "Verset du jour — Ministère Christ Roi"
        });
        $("#verse-card-status").textContent = "Dans le menu de partage, choisis « Enregistrer l’image » pour la garder sur ton iPhone.";
        return;
      }
    }

    const url = URL.createObjectURL(verseCardBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    $("#verse-card-status").textContent = "Le téléchargement de la carte a commencé.";
  } catch (error) {
    if (error.name === "AbortError") {
      $("#verse-card-status").textContent = "Enregistrement annulé. Ta carte est toujours prête à être partagée.";
      return;
    }
    console.error("Le téléchargement de la carte a échoué.", error);
    $("#verse-card-status").textContent = "Le téléchargement n’a pas fonctionné. Réessaie depuis ton navigateur.";
  } finally {
    button.disabled = false;
  }
});
$("#share-verse-card").addEventListener("click", async () => {
  const button = $("#share-verse-card");
  if (!verseCardBlob || typeof navigator.share !== "function" || button.disabled) return;
  button.disabled = true;
  try {
    const file = new File([verseCardBlob], `carte-mcr-${$("#daily-date").dateTime}.png`, { type: "image/png" });
    await navigator.share({
      files: [file],
      title: "Verset du jour — Ministère Christ Roi",
      text: activeDailyItem ? `${activeDailyItem.reference} · Ministère Christ Roi` : "Ministère Christ Roi"
    });
    $("#verse-card-status").textContent = "Ta carte a été partagée.";
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error("Le partage de la carte a échoué.", error);
    $("#verse-card-status").textContent = "Le partage n’a pas fonctionné. Tu peux télécharger l’image à la place.";
  } finally {
    button.disabled = false;
  }
});
$("#share-day").addEventListener("click", async () => {
  if (!activeDailyItem) return;
  const shareText = `« ${activeDailyItem.verse} »\n${activeDailyItem.reference} · Louis Segond 1910\n\n${activeDailyItem.share}\n\nMinistère Christ Roi`;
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
  $("#connection-label").textContent = connected
    ? "Connecté"
    : (offlineReady || Capacitor.isNativePlatform() ? "Hors ligne prêt" : "Hors ligne");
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
  if (!document.hidden) renderDailyContent();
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
setView("daily");
function refreshToday() {
  renderDailyContent();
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
renderDailyContent();
renderNotes();
updateConnectionStatus();
updateEntryGreeting();
document.body.classList.add("is-welcoming");
$("#entry-greeting").focus();
entryScreenTimer = window.setTimeout(closeEntryScreen, 3200);
scheduleMidnightRefresh();

if ("serviceWorker" in navigator && !Capacitor.isNativePlatform()) {
  window.addEventListener("load", () => {
    let refreshingForUpdate = false;
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshingForUpdate) return;
        refreshingForUpdate = true;
        window.location.reload();
      });
    }

    navigator.serviceWorker.register("./sw.js")
      .then(registration => registration.update()
        .catch(error => {
          console.warn("La vérification de mise à jour de l’application a échoué.", error);
        })
        .then(() => navigator.serviceWorker.ready))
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
