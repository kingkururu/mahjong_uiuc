/** Small DOM helpers shared by the calculator tabs. */
import { dateLocale, t } from "./i18n";
import { formatPoints, limitLabel, type ScoreResult } from "./scoring";
import { tileFace } from "./tileArt";
import { isRedFive, kindOf, suitOf, tileName, type TileCode } from "./tiles";

export function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`Missing element #${id}`);
  }
  return found as T;
}

export function create<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  if (className) created.className = className;
  if (text) created.textContent = text;
  return created;
}

export function renderList(items: string[]): HTMLUListElement {
  const list = create("ul");
  for (const item of items) {
    list.append(create("li", "", item));
  }
  return list;
}

// ---- Counters ----

export interface CounterSpec {
  label: string;
  max: number;
  get: () => number;
  set: (value: number) => void;
}

/** A "label − value +" row. Returns a function that refreshes it from the state. */
export function buildCounter(container: HTMLElement, spec: CounterSpec, onChange: () => void): () => void {
  const row = create("div", "counter");
  const value = create("output");
  value.setAttribute("aria-label", spec.label);
  const minus = create("button", "", "−");
  minus.type = "button";
  minus.setAttribute("aria-label", t("Fewer: {label}", { label: spec.label }));
  const plus = create("button", "", "+");
  plus.type = "button";
  plus.setAttribute("aria-label", t("More: {label}", { label: spec.label }));
  minus.addEventListener("click", () => {
    spec.set(Math.max(0, spec.get() - 1));
    onChange();
  });
  plus.addEventListener("click", () => {
    spec.set(Math.min(spec.max, spec.get() + 1));
    onChange();
  });
  row.append(create("span", "counter-label", spec.label), minus, value, plus);
  container.append(row);
  return () => {
    value.textContent = String(spec.get());
    minus.disabled = spec.get() === 0;
    plus.disabled = spec.get() === spec.max;
  };
}

// ---- Segmented choices ----

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/** A row of radio buttons styled as segments. Returns a function that refreshes it from the state. */
let segmentedCount = 0;

export function buildSegmented<T extends string>(
  container: HTMLElement,
  label: string,
  options: SegmentOption<T>[],
  get: () => T,
  set: (value: T) => void,
  onChange: () => void,
  compact = false,
): () => void {
  // Numbered so groups with the same label on different screens stay separate radio groups.
  const name = `segment-${label.toLowerCase().replace(/\W+/g, "-")}-${++segmentedCount}`;
  const row = create("div", "choice-row");
  const group = create("div", compact ? "segmented segmented-compact" : "segmented");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", label);
  const inputs = options.map((option) => {
    const optionLabel = create("label");
    const input = create("input");
    input.type = "radio";
    input.name = name;
    input.value = option.value;
    input.addEventListener("change", () => {
      set(option.value);
      onChange();
    });
    optionLabel.append(input, ` ${option.label}`);
    group.append(optionLabel);
    return input;
  });
  row.append(create("span", "choice-label", label), group);
  container.append(row);
  return () => {
    for (const input of inputs) {
      input.checked = input.value === get();
    }
  };
}

// ---- Tiles ----

/** A tile drawn like a real one (see tileArt.ts). Pass `onClick` to make it a button. */
export function renderTile(code: TileCode, onClick?: () => void, extraClass = ""): HTMLElement {
  const kind = kindOf(code);
  const suit = suitOf(kind);
  const tile = onClick ? create("button") : create("span");
  if (tile instanceof HTMLButtonElement) {
    tile.type = "button";
    tile.addEventListener("click", onClick!);
  }
  tile.className = `tile tile-${suit} ${isRedFive(code) ? "tile-red" : ""} ${extraClass}`.trim();
  tile.setAttribute("aria-label", tileName(code));
  tile.title = tileName(code);
  // The face is fixed markup from tileArt.ts (no user input), so setting it as HTML is safe.
  tile.innerHTML = tileFace(code);
  return tile;
}

// ---- Result bar ----

export function showMessage(bar: HTMLElement, kind: "empty" | "error", text: string): void {
  bar.className = `result-bar ${kind}`;
  bar.textContent = text;
}

/** Who pays, as shown: the engine names payers in English ("Discarder", "Dealer" …). */
export function payerLabel(payer: string): string {
  const labels: Record<string, string> = {
    Discarder: t("Discarder"),
    Dealer: t("Dealer"),
    "Each other player": t("Each other player"),
    "Each non-dealer": t("Each non-dealer"),
  };
  return labels[payer] ?? payer;
}

/** Shows the total (big), the headline with the limit as a pill, and who pays what as chips. */
export function showScore(bar: HTMLElement, headline: string, score: ScoreResult): void {
  bar.className = "result-bar result-score";
  const total = create("div", "result-total");
  total.append(create("strong", "result-total-points", formatPoints(score.totalGained)), create("span", "result-total-label", t("Winner gains")));
  const details = create("div", "result-details");
  const head = create("div", "result-headline");
  const limit = limitLabel(score.limitName);
  const handText = limit && headline.endsWith(limit) ? headline.slice(0, -limit.length).replace(/ · $/, "") : headline;
  if (handText) head.append(create("span", "", handText));
  if (limit) head.append(create("span", "result-limit", limit));
  const payments = create("div", "result-payments");
  payments.append(...score.payments.map((payment) => create("span", "result-payment", t("{payer} pays {points}", { payer: payerLabel(payment.payer), points: formatPoints(payment.amount) }))));
  details.append(head, payments);
  bar.replaceChildren(total, details);
  bar.setAttribute("aria-label", `${headline}. ${t("Winner gains {points}", { points: formatPoints(score.totalGained) })}`);
}

/** "3 han 30 fu · Mangan", or just "Yakuman". */
export function scoreHeadline(han: number, fu: number, yakumanCount: number, limitName: string | null): string {
  const handName = yakumanCount > 0 ? "" : t("{han} han {fu} fu", { han, fu });
  return [handName, limitLabel(limitName)].filter(Boolean).join(" · ");
}

/** Headed lists for the "How it's scored" breakdown. */
export function showBreakdown(container: HTMLElement, sections: [heading: string, lines: string[]][]): void {
  container.replaceChildren();
  for (const [heading, lines] of sections) {
    if (lines.length > 0) {
      container.append(create("h3", "", heading), renderList(lines));
    }
  }
}

// ---- Downloads ----

/** Starts a download of `blob` named `fileName`. */
export function saveFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start the download before releasing the file.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---- Cards, tiles, and tables ----

/** "Oct 14", or "Aug 29, 2025" for dates outside the current year (e.g. with all semesters combined). */
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(dateLocale(), {
    month: "short",
    day: "numeric",
    year: year === new Date().getFullYear() ? undefined : "numeric",
    timeZone: "UTC",
  });
}

export function statTile(label: string, value: string, note = ""): HTMLElement {
  const tile = create("div", "stat-tile");
  tile.append(create("span", "stat-label", label), create("span", "stat-value", value));
  if (note) tile.append(create("span", "stat-note", note));
  return tile;
}

export function tiles(...items: HTMLElement[]): HTMLElement {
  const grid = create("div", "stat-tiles");
  grid.append(...items);
  return grid;
}

/** A card; pass an empty title for a card without a heading. */
export function card(title: string, ...content: (HTMLElement | string)[]): HTMLElement {
  const section = create("section", "card");
  if (title) section.append(create("h2", "", title));
  section.append(...content);
  return section;
}

/** A table with a header row; columns from `numericFrom` on are right-aligned numbers. */
export function table(headings: string[], rows: (string | HTMLElement)[][], numericFrom = 1): HTMLElement {
  const wrapper = create("div", "table-scroll");
  const element = create("table", "data-table");
  const head = create("tr");
  head.append(...headings.map((heading, index) => create("th", index >= numericFrom ? "numeric" : "", heading)));
  element.append(create("thead"));
  element.tHead!.append(head);
  const body = create("tbody");
  for (const row of rows) {
    const tableRow = create("tr");
    row.forEach((cell, index) => {
      const tableCell = create("td", index >= numericFrom ? "numeric" : "");
      tableCell.append(cell);
      tableRow.append(tableCell);
    });
    body.append(tableRow);
  }
  element.append(body);
  wrapper.append(element);
  return wrapper;
}
