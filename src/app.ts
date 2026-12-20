import { initClubTab } from "./club/clubTab";
import { loadPinyin } from "./club/nameSearch";
import { initDefensePage } from "./defense";
import { initEfficiencyTrainer } from "./efficiency";
import { initFuQuiz } from "./fuQuiz";
import { initLanguagePicker, t, translateStaticText } from "./i18n";
import { initJournalTab } from "./journal/journalTab";
import { initLiveTab } from "./live/liveTab";
import { initManualCalculator } from "./manualCalculator";
import { clubRules } from "./rules";
import { initScoreChart } from "./scoreChart";
import { searchEntries } from "./searchIndex";
import { initSiteSearch } from "./siteSearch";
import { initThemePicker } from "./theme";
import { initTileCalculator } from "./tileCalculator";
import { element } from "./ui";
import { initWaitCalculator } from "./waitCalculator";
import { yakuList } from "./yaku";
import { initYakuReference } from "./yakuReference";

const rules = clubRules;
const SECTION_STORAGE_KEY = "riichi-companion-section";
const GAMES_VIEW_STORAGE_KEY = "riichi-companion-games-view";
const TOOL_STORAGE_KEY = "riichi-companion-tool";
const SECTIONS = ["club", "games"];
const GAMES_VIEWS = ["live", "log", "calculator", "waits", "fuquiz", "efficiency", "defense"];
const TOOLS = ["tiles", "manual", "chart", "yaku"];

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (e.g. private browsing); the choice just won't be remembered.
  }
}

function recall(key: string, allowed: string[], fallback: string): string {
  try {
    const saved = localStorage.getItem(key);
    if (saved && allowed.includes(saved)) return saved;
  } catch {
    // Fall through to the default.
  }
  return fallback;
}

/** Shows the panel matching `chosen`: each button's `attribute` names its panel ("<name>-panel"). */
function showOne(attribute: string, chosen: string): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>(`[${attribute}]`)) {
    const name = button.getAttribute(attribute)!;
    button.setAttribute(attribute === "data-tab" ? "aria-selected" : "aria-pressed", String(name === chosen));
    element(`${name}-panel`).hidden = name !== chosen;
  }
}

/** Shows one top-level section (Club stats or My games). */
function showSection(section: string): void {
  showOne("data-tab", section);
  remember(SECTION_STORAGE_KEY, section);
  // "This is me" or linked accounts may have changed in Club stats since My games was drawn.
  if (section === "games") refreshGamesView();
}

/** Shows one part of My games: the live game, logged games, or the score calculator. */
function showGamesView(view: string): void {
  showOne("data-games-view", view);
  remember(GAMES_VIEW_STORAGE_KEY, view);
  // While Club stats is showing (as at startup), My games waits until it's opened.
  if (!element("games-panel").hidden) refreshGamesView();
}

function refreshGamesView(): void {
  const view = recall(GAMES_VIEW_STORAGE_KEY, GAMES_VIEWS, "live");
  if (view === "live") refreshLive();
  if (view === "log") refreshJournal();
}

/** Shows one calculator tool (from tiles, from yaku, the score chart, or the yaku list). */
function showTool(tool: string): void {
  showOne("data-tool", tool);
  remember(TOOL_STORAGE_KEY, tool);
}

// Ask the browser not to clear this site's saved games and settings when it's low on space or
// the site hasn't been opened for a while (phone browsers can otherwise do that).
void navigator.storage?.persist?.().catch(() => false);

// Which version of the app this is, so a page still showing an older copy is easy to spot.
element("app-version").textContent = t("App updated {time}. If a fix doesn't show yet, reload the page in a few minutes.", {
  time: new Date(__BUILD_TIME__).toLocaleString(document.documentElement.lang, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
});

translateStaticText();
initLanguagePicker(element<HTMLSelectElement>("language-select"));
initThemePicker(element<HTMLSelectElement>("theme-select"));
const club = initClubTab(element("club-panel"));
const refreshLive = initLiveTab(element("live-panel"), rules, () => {
  showGamesView("calculator");
  window.scrollTo({ top: 0 });
});
const refreshJournal = initJournalTab(element("log-panel"));
initTileCalculator(element("tiles-panel"), rules);
initManualCalculator(rules);
initScoreChart(element("chart-panel"), rules);
initWaitCalculator(element("waits-panel"), rules);
initYakuReference(element("yaku-panel"), yakuList);
initFuQuiz(element("fuquiz-panel"), rules);
initEfficiencyTrainer(element("efficiency-panel"));
initDefensePage(element("defense-panel"));
initSiteSearch(element<HTMLButtonElement>("search-button"), element("site-search"), () => searchEntries(club));
// Searching players by pinyin needs the dictionary: load it when search is first opened, then refresh the suggestions.
element("search-button").addEventListener("click", () => {
  void loadPinyin().then(() => element("site-search").querySelector("input")?.dispatchEvent(new Event("input")));
});

for (const tab of document.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
  tab.addEventListener("click", () => {
    showSection(tab.dataset.tab!);
    window.scrollTo({ top: 0 });
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-games-view]")) {
  button.addEventListener("click", () => showGamesView(button.dataset.gamesView!));
}
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-tool]")) {
  button.addEventListener("click", () => showTool(button.dataset.tool!));
}
showGamesView(recall(GAMES_VIEW_STORAGE_KEY, GAMES_VIEWS, "live"));
showTool(recall(TOOL_STORAGE_KEY, TOOLS, "tiles"));
showSection(recall(SECTION_STORAGE_KEY, SECTIONS, "club"));
