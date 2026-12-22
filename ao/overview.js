const video = document.querySelector("video");
const cover = document.querySelector(".cover");
const play = document.querySelector(".play");
const chapters = [...document.querySelectorAll(".chapters button")];
const languages = document.querySelector(".languages");
const translations = [...document.querySelectorAll("[data-ru]")].map(node => [node, node.textContent]);

function setLanguage(lang) {
  document.documentElement.lang = lang;
  for (const [node, en] of translations) node.textContent = lang === "ru" ? node.dataset.ru : en;
  for (const button of languages.children) button.setAttribute("aria-pressed", button.lang === lang);
  cover.setAttribute("aria-label", lang === "ru" ? "Смотреть демо" : "Play demo");
  document.title = "Agent Orchestrator · " + (lang === "ru" ? "100 сессий, 2 вопроса" : "100 sessions, 2 questions");
}

const requested = new URL(location.href).searchParams.get("lang") || navigator.language;
setLanguage(requested.startsWith("ru") ? "ru" : "en");
languages.hidden = false;
for (const button of languages.children) {
  button.addEventListener("click", () => {
    setLanguage(button.lang);
    const current = new URL(location.href);
    current.searchParams.set("lang", button.lang);
    history.replaceState(null, "", current);
  });
}

function updateChapter() {
  const active = chapters.findLast(button => Number(button.dataset.at) <= video.currentTime);
  for (const button of chapters) {
    if (button === active) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
}

function start(at) {
  cover.hidden = true;
  video.controls = true;
  if (at !== undefined) video.currentTime = at;
  video.play().catch(() => {
    // The browser may require a second gesture, e.g. after a network interruption.
    if (video.paused && !video.error) cover.hidden = false;
  });
  const rect = video.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > innerHeight) video.scrollIntoView({block: "center"});
}

if (video.canPlayType("video/mp4")) {
  video.controls = false;
  cover.hidden = false;
  cover.addEventListener("click", () => {
    start();
    video.focus({preventScroll: true});
  });
  play.addEventListener("click", event => {
    event.preventDefault();
    start();
  });
  document.querySelector(".chapters").hidden = false;
  for (const button of chapters) button.addEventListener("click", () => start(Number(button.dataset.at)));
  video.addEventListener("timeupdate", updateChapter);
  updateChapter();
}
