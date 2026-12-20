/**
 * Site-wide search: pages and tools, yaku, club rules, stat explanations, and players, with
 * suggestions as you type and typo correction ("pinfo" finds Pinfu). What's searchable is built in
 * searchIndex.ts; this file matches and shows it.
 */
import { t } from "./i18n";
import { create } from "./ui";

export type SearchKind = "page" | "yaku" | "rule" | "term" | "player";

export interface SearchEntry {
  id: string;
  /** What the suggestion shows, e.g. "Pinfu". */
  title: string;
  /** Where it lives, e.g. "My games › Score calculator › Yaku list". */
  where: string;
  kind: SearchKind;
  /** Everything a search can match: names in each language, aliases, descriptions. */
  keys: string[];
  /** Goes to it. */
  open: () => void;
}

export interface SearchResult {
  entry: SearchEntry;
  score: number;
}

const MAX_RESULTS = 8;
/** Scores at or above this are real matches (exact, start of a word, inside the text); below are typo corrections. */
const DIRECT_MATCH = 70;
const KIND_ORDER: SearchKind[] = ["page", "yaku", "term", "rule", "player"];

/** Lowercased, Unicode-normalized, letters and digits only, so "Fu quiz" and "fuquiz" match. */
function normalize(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function words(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
}

/** Edits (insert, delete, change, or swap two neighbors) to turn one word into the other. */
function editDistance(first: string, second: string): number {
  const rows = first.length + 1;
  const columns = second.length + 1;
  const distance: number[][] = Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, column) => (row === 0 ? column : column === 0 ? row : 0)));
  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      const cost = first[row - 1] === second[column - 1] ? 0 : 1;
      distance[row][column] = Math.min(distance[row - 1][column] + 1, distance[row][column - 1] + 1, distance[row - 1][column - 1] + cost);
      if (row > 1 && column > 1 && first[row - 1] === second[column - 2] && first[row - 2] === second[column - 1]) {
        distance[row][column] = Math.min(distance[row][column], distance[row - 2][column - 2] + 1);
      }
    }
  }
  return distance[first.length][second.length];
}

/** Doubled letters as one ("riichi" → "richi", "ittsu" → "itsu"): romaji is often typed without them. */
function collapse(text: string): string {
  return text.replace(/(.)\1+/gu, "$1");
}

/** Keys longer than this are explanations, not names: they match words in them, but not typos. */
const MAX_NAME_LENGTH = 40;

/**
 * How well an entry matches: 100 exact, 95 the same with doubled letters ignored ("itsu" for
 * Ittsu), 90 starts with, 85 a word starts with, 70 contains. Below 70 it's a correction: 66 or 64
 * when it starts the name or a word with doubled letters ignored, then a typo or two away.
 */
function scoreEntry(entry: SearchEntry, query: string): number {
  let best = 0;
  const collapsedQuery = collapse(query);
  for (const key of entry.keys) {
    const normalized = normalize(key);
    if (normalized === query) return 100;
    if (key.length <= MAX_NAME_LENGTH && collapse(normalized) === collapsedQuery) best = Math.max(best, 95);
    else if (normalized.startsWith(query)) best = Math.max(best, 90);
    else if (words(key).some((word) => word.startsWith(query))) best = Math.max(best, 85);
    else if (normalized.includes(query)) best = Math.max(best, DIRECT_MATCH);
  }
  if (best > 0 || query.length < 3) return best;
  const names = entry.keys.filter((key) => key.length <= MAX_NAME_LENGTH);
  for (const key of names) {
    if (collapse(normalize(key)).startsWith(collapsedQuery)) best = Math.max(best, 66);
    else if (words(key).some((word) => collapse(word).startsWith(collapsedQuery))) best = Math.max(best, 64);
  }
  if (best > 0) return best;
  // A typo or two: one for short words, two from six letters on.
  const allowed = query.length >= 6 ? 2 : 1;
  for (const key of names) {
    const candidates = [normalize(key), ...words(key).filter((word) => word.length >= 3)];
    for (const candidate of candidates) {
      const whole = editDistance(query, candidate);
      if (whole <= allowed) best = Math.max(best, 60 - 10 * whole);
      // Still typing: compare with the start of the word.
      if (candidate.length > query.length) {
        const start = editDistance(query, candidate.slice(0, query.length));
        if (start <= allowed) best = Math.max(best, 55 - 10 * start);
      }
    }
  }
  return best;
}

/** The best matches for a search, and whether they're typo corrections rather than direct matches. */
export function searchSite(text: string, entries: SearchEntry[]): { results: SearchResult[]; corrected: boolean } {
  const query = normalize(text);
  if (query === "") return { results: [], corrected: false };
  // Equally good matches keep the order the site lists them in (sort is stable).
  const results = entries
    .map((entry) => ({ entry, score: scoreEntry(entry, query) }))
    .filter((result) => result.score > 0)
    .sort((first, second) => second.score - first.score || KIND_ORDER.indexOf(first.entry.kind) - KIND_ORDER.indexOf(second.entry.kind))
    .slice(0, MAX_RESULTS);
  return { results, corrected: results.length > 0 && results[0].score < DIRECT_MATCH };
}

const KIND_LABELS: Record<SearchKind, string> = {
  page: t("Page"),
  yaku: t("Yaku"),
  rule: t("Club rule"),
  term: t("Stat"),
  player: t("Player"),
};

/**
 * The search bar: `button` opens it in `panel`; suggestions update as you type. Arrow keys move,
 * Enter or a tap opens the suggestion, Escape closes. `entries` is read on every keystroke (it's
 * cheap), so new club data and pinyin for Chinese names are included as soon as they arrive.
 */
export function initSiteSearch(button: HTMLButtonElement, panel: HTMLElement, entries: () => SearchEntry[]): void {
  let current: SearchEntry[] = [];
  let results: SearchResult[] = [];
  let selected = 0;

  const input = create("input", "site-search-input");
  input.type = "search";
  input.placeholder = t("Search pages, yaku, rules, players…");
  input.setAttribute("aria-label", t("Search the site"));
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.autocomplete = "off";
  const list = create("ul", "site-search-results");
  list.id = "site-search-results";
  list.setAttribute("role", "listbox");
  input.setAttribute("aria-controls", list.id);
  const note = create("p", "site-search-note");
  note.setAttribute("aria-live", "polite");
  const close = create("button", "site-search-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", t("Close search"));
  const row = create("div", "site-search-row");
  row.append(input, close);
  panel.replaceChildren(row, note, list);
  panel.hidden = true;
  button.setAttribute("aria-expanded", "false");

  const render = () => {
    current = entries();
    const found = searchSite(input.value, current);
    results = found.results;
    selected = Math.min(selected, Math.max(0, results.length - 1));
    if (input.value.trim() === "") note.textContent = t("Type a page, tool, yaku, club rule, or player.");
    else if (results.length === 0) note.textContent = t("No matches. Try another word, like a yaku, a page, or a player's name.");
    else if (found.corrected) note.textContent = t("No exact match. Showing results for “{title}”.", { title: results[0].entry.title });
    else note.textContent = "";
    list.replaceChildren(
      ...results.map(({ entry }, index) => {
        const item = create("li", "site-search-result");
        item.id = `site-search-option-${index}`;
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(index === selected));
        const text = create("span", "site-search-text");
        text.append(create("span", "site-search-title", entry.title), create("span", "site-search-where", entry.where));
        item.append(create("span", "site-search-kind", KIND_LABELS[entry.kind]), text);
        item.addEventListener("click", () => choose(index));
        return item;
      }),
    );
    if (results.length > 0) input.setAttribute("aria-activedescendant", `site-search-option-${selected}`);
    else input.removeAttribute("aria-activedescendant");
  };

  const show = () => {
    input.value = "";
    selected = 0;
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    render();
    input.focus();
  };

  const hide = () => {
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
  };

  const choose = (index: number) => {
    const result = results[index];
    if (!result) return;
    hide();
    result.entry.open();
  };

  button.addEventListener("click", () => (panel.hidden ? show() : hide()));
  close.addEventListener("click", () => {
    hide();
    button.focus();
  });
  input.addEventListener("input", () => {
    selected = 0;
    render();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" && results.length > 0) {
      selected = (selected + 1) % results.length;
      render();
      event.preventDefault();
    } else if (event.key === "ArrowUp" && results.length > 0) {
      selected = (selected - 1 + results.length) % results.length;
      render();
      event.preventDefault();
    } else if (event.key === "Enter" && !event.isComposing) {
      choose(selected);
      event.preventDefault();
    } else if (event.key === "Escape") {
      hide();
      button.focus();
    }
  });
}
