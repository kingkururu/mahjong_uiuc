/**
 * The yaku reference sheet: every yaku in Mahjong Soul ranked games, grouped by value, each with its
 * han (closed / open), what it needs, an example hand, and its value under the club rules and in
 * Mahjong Soul where those differ.
 */
import { tilesForCall, type Call, type CallType, type WinContext } from "./tileHand";
import { parseTiles, type TileCode } from "./tiles";
import { language, t } from "./i18n";
import { create, renderTile } from "./ui";
import type { Yaku } from "./yaku";
import { RULE_NOTES_TRANSLATED, TIMING_NOTES_TRANSLATED, YAKU_DESCRIPTIONS, YAKU_NAMES } from "./yakuText";

/** An example hand: closed tiles (before the win), any calls, and the winning tile. */
export interface ExampleHand {
  closed: string;
  calls?: [CallType, TileCode][];
  winning: TileCode;
  /** The situation the example needs (default: South seat, East round, ron, no riichi). */
  context?: Partial<WinContext>;
}

export interface ReferenceYaku {
  id: string;
  name: string;
  description: string;
  /** "1 han", "2 han (1 open)", "Closed only", "Yakuman" … */
  closedValue: number;
  openValue: number | null;
  isYakuman: boolean;
  /** Club and Mahjong Soul values when they differ (otherwise both are the han above). */
  club?: string;
  mahjongSoul?: string;
  /** A hand showing it, or null when the yaku is about timing, not tiles. */
  example: ExampleHand | null;
  /** For yaku about timing: when it happens. */
  timingNote?: string;
}

/** Example hands for the yaku the scoring engine knows, checked against it by the tests. */
const EXAMPLES: Record<string, ExampleHand | null> = {
  riichi: { closed: "234m567p345s78s99p", winning: "6s", context: { riichi: "riichi" } },
  ippatsu: null,
  menzen_tsumo: { closed: "234m567p345s78s99p", winning: "6s", context: { winType: "tsumo" } },
  pinfu: { closed: "234m567p345s78s99p", winning: "6s" },
  iipeikou: { closed: "112233m456p789s5p", winning: "5p" },
  tanyao: { closed: "234m567p345s66s78p", winning: "6p" },
  yakuhai_seat: { closed: "222z234m567p345s7p", winning: "7p" },
  yakuhai_round: { closed: "111z234m567p345s7p", winning: "7p" },
  yakuhai_haku: { closed: "555z234m567p345s7p", winning: "7p" },
  yakuhai_hatsu: { closed: "666z234m567p345s7p", winning: "7p" },
  yakuhai_chun: { closed: "777z234m567p345s7p", winning: "7p" },
  haitei: null,
  houtei: null,
  rinshan: null,
  chankan: null,
  double_riichi: null,
  chiitoitsu: { closed: "1155m2299p3388s7z", winning: "7z" },
  sanshoku: { closed: "123m123p123s55s78p", winning: "9p" },
  ittsu: { closed: "123456789m55p78s", winning: "9s" },
  chanta: { closed: "123m789m789p111z9s", winning: "9s" },
  toitoi: { closed: "999p555s22z33z", calls: [["pon", "1m"]], winning: "2z" },
  sanankou: { closed: "111m999p555s234s7z", winning: "7z" },
  sanshoku_doukou: { closed: "222m222p222s345s7z", winning: "7z" },
  sankantsu: { closed: "678p5z", calls: [["open_kan", "3m"], ["open_kan", "4p"], ["open_kan", "5s"]], winning: "5z" },
  honroutou: { closed: "111m999p111s99s11z", winning: "9s" },
  shousangen: { closed: "555z666z77z234m55p", winning: "5p" },
  honitsu: { closed: "123m345m678m111z5m", winning: "5m" },
  junchan: { closed: "123m789m123p789s1s", winning: "1s" },
  ryanpeikou: { closed: "112233m445566p7s", winning: "7s" },
  chinitsu: { closed: "123m345m567m789m5m", winning: "5m" },
  kokushi: { closed: "19m19p19s1234567z", winning: "1m" },
  suuankou: { closed: "111m222p333s44s55z", winning: "4s", context: { winType: "tsumo" } },
  daisangen: { closed: "555z666z777z234m5p", winning: "5p" },
  shousuushii: { closed: "111z222z333z44z23m", winning: "4m" },
  daisuushii: { closed: "111z222z333z444z5m", winning: "5m" },
  tsuuiisou: { closed: "111z222z555z666z7z", winning: "7z" },
  chinroutou: { closed: "111m999m111p999p1s", winning: "1s" },
  ryuuiisou: { closed: "234s234s666s88s66z", winning: "8s" },
  chuuren: { closed: "1112345678999m", winning: "5m" },
  suukantsu: { closed: "5z", calls: [["open_kan", "3m"], ["open_kan", "4p"], ["open_kan", "5s"], ["open_kan", "7s"]], winning: "5z" },
  tenhou: null,
  chiihou: null,
};

const TIMING_NOTES: Record<string, string> = {
  ippatsu: "Win within one go-around after declaring riichi, before anyone calls.",
  haitei: "Self-draw the very last tile of the wall.",
  houtei: "Ron the very last discard of the hand.",
  rinshan: "Self-draw the replacement tile after calling a kan.",
  chankan: "Ron a tile another player adds to their pon to make a kan.",
  double_riichi: "Declare riichi on your very first discard, before anyone calls.",
  tenhou: "As dealer, your starting 14 tiles are already a winning hand.",
  chiihou: "As a non-dealer, win on your first draw, before anyone calls.",
};

/** Where the club and Mahjong Soul ranked score a yaku differently. */
const DIFFERENCES: Record<string, { club: string; mahjongSoul: string }> = {
  kokushi: { club: "Yakuman (1×), even on a 13-sided wait", mahjongSoul: "Yakuman; 13-sided wait is double yakuman (2×)" },
  suuankou: { club: "Yakuman (1×), even on a single-tile wait", mahjongSoul: "Yakuman; single-tile wait is double yakuman (2×)" },
  chuuren: { club: "Yakuman (1×), even the pure 9-sided wait", mahjongSoul: "Yakuman; pure 9-sided wait is double yakuman (2×)" },
  daisuushii: { club: "Yakuman (1×)", mahjongSoul: "Double yakuman (2×)" },
};

/** Mahjong Soul has Nagashi Mangan, which the club doesn't use (and the calculators don't score). */
const NAGASHI: ReferenceYaku = {
  id: "nagashi",
  name: "Nagashi Mangan",
  description: "At an exhaustive draw, all your discards are terminals and honors and none were called",
  closedValue: 5,
  openValue: null,
  isYakuman: false,
  club: "Not used",
  mahjongSoul: "Paid as a mangan (instead of tenpai payments)",
  example: null,
  timingNote: "Happens at an exhaustive draw; it's about your discards, not your hand.",
};

/** Every yaku in Mahjong Soul ranked games, cheapest first. */
export function referenceYaku(yakuList: Yaku[]): ReferenceYaku[] {
  const entries = yakuList.map((yaku): ReferenceYaku => ({
    id: yaku.id,
    name: yaku.name,
    description: yaku.description,
    closedValue: yaku.closedValue,
    openValue: yaku.openValue,
    isYakuman: yaku.isYakuman ?? false,
    ...DIFFERENCES[yaku.id],
    example: EXAMPLES[yaku.id] ?? null,
    timingNote: TIMING_NOTES[yaku.id],
  }));
  // Nagashi Mangan is worth a mangan, so it goes after the 3-han yaku and before chinitsu.
  const beforeChinitsu = entries.findIndex((entry) => entry.id === "chinitsu");
  entries.splice(beforeChinitsu, 0, NAGASHI);
  return entries;
}

/** The example hand's tiles, as the scoring engine takes them. */
export function exampleTiles(example: ExampleHand): { closedTiles: TileCode[]; calls: Call[] } {
  return {
    closedTiles: parseTiles(example.closed),
    calls: (example.calls ?? []).map(([type, tile]) => ({ type, tiles: tilesForCall(type, tile) as TileCode[] })),
  };
}

/** The value tier, which sets the badge color and the group. */
type Tier = "1" | "2" | "3" | "mangan" | "yakuman";

function tierOf(entry: ReferenceYaku): Tier {
  if (entry.isYakuman) return "yakuman";
  if (entry.id === "nagashi" || entry.closedValue >= 5) return "mangan";
  return String(entry.closedValue) as Tier;
}

const TIER_NAMES: Record<Tier, string> = { "1": "1 han", "2": "2 han", "3": "3 han", mangan: "Mangan and up", yakuman: "Yakuman" };

/** The big badge on the left: the han number, or 満/役満 style words for the top tiers. */
function badge(entry: ReferenceYaku): HTMLElement {
  const element = create("span", `ysheet-badge ysheet-tier-${tierOf(entry)}`);
  element.setAttribute("aria-hidden", "true");
  if (entry.isYakuman) element.append(create("span", "ysheet-badge-word", t("Yakuman")));
  else if (entry.id === "nagashi") element.append(create("span", "ysheet-badge-word", t("Mangan")));
  else element.append(create("strong", "", String(entry.closedValue)), create("span", "", t("{count} han", { count: "" }).trim()));
  return element;
}

/** Small value notes on the right: "Closed only" or the open value, and whether the rules differ. */
function valueNotes(entry: ReferenceYaku): HTMLElement {
  const notes = create("span", "ysheet-notes");
  if (entry.openValue === null && entry.id !== "nagashi") notes.append(create("span", "ysheet-pill ysheet-pill-closed", t("Closed only")));
  else if (entry.openValue !== null && !entry.isYakuman && entry.openValue < entry.closedValue) {
    notes.append(create("span", "ysheet-pill", t("{count} open", { count: t("{count} han", { count: entry.openValue }) })));
  }
  if (entry.club || entry.mahjongSoul) notes.append(create("span", "ysheet-pill ysheet-pill-differs", t("Rules differ")));
  return notes;
}

/** The yaku's name in the current language, with the romaji name under it when that's different. */
function names(entry: ReferenceYaku): HTMLElement {
  const element = create("span", "ysheet-names");
  const translated = language() === "en" ? null : YAKU_NAMES[entry.id]?.[language() as "ja" | "ko" | "zh"];
  element.append(create("strong", "ysheet-name", translated ?? entry.name));
  if (translated) element.append(create("span", "ysheet-romaji", entry.name));
  return element;
}

function translated(english: string, table: Record<string, { ja: string; ko: string; zh: string }>, id: string): string {
  return language() === "en" ? english : (table[id]?.[language() as "ja" | "ko" | "zh"] ?? english);
}

function exampleRow(example: ExampleHand): HTMLElement {
  const row = create("div", "ysheet-example");
  const { closedTiles, calls } = exampleTiles(example);
  const tiles = create("div", "ysheet-example-tiles");
  tiles.append(...closedTiles.map((code) => renderTile(code)));
  for (const call of calls) {
    const group = create("span", "ysheet-example-call");
    group.append(...call.tiles.map((code) => renderTile(code)));
    tiles.append(group);
  }
  const winning = create("span", "ysheet-example-win");
  winning.append(renderTile(example.winning, undefined, "tile-winning"));
  tiles.append(winning);
  const how = [example.context?.winType === "tsumo" ? t("Tsumo") : t("Ron"), example.context?.riichi === "riichi" ? t("with riichi") : ""].filter(Boolean);
  const note = [...how, ...(calls.length > 0 ? [t("calls after the hand")] : []), t("winning tile last")].join(" · ");
  row.append(create("span", "ysheet-detail-label", t("Example hand")), tiles, create("span", "ysheet-example-note", note));
  return row;
}

/** One yaku: a row with badge, name, description, and value notes; tapping it shows the example and rules. */
function yakuRow(entry: ReferenceYaku): HTMLElement {
  const item = create("li", "ysheet-item");
  item.dataset.yaku = entry.id;
  const details = create("details", "ysheet-row");
  const summary = create("summary");
  const text = create("span", "ysheet-text");
  text.append(names(entry), create("span", "ysheet-description", translated(entry.description, YAKU_DESCRIPTIONS, entry.id)));
  summary.append(badge(entry), text, valueNotes(entry));
  const body = create("div", "ysheet-details");
  if (entry.example) body.append(exampleRow(entry.example));
  else if (entry.timingNote) {
    body.append(create("span", "ysheet-detail-label", t("When it happens")), create("p", "ysheet-timing", translated(entry.timingNote, TIMING_NOTES_TRANSLATED, entry.id)));
  }
  if (entry.club || entry.mahjongSoul) {
    const notes = RULE_NOTES_TRANSLATED[entry.id];
    const lang = language() === "en" ? null : (language() as "ja" | "ko" | "zh");
    const rules = create("dl", "ysheet-rules");
    rules.append(
      create("dt", "", t("Club")),
      create("dd", "", (lang && notes?.club[lang]) || entry.club || ""),
      create("dt", "", t("Mahjong Soul")),
      create("dd", "", (lang && notes?.mahjongSoul[lang]) || entry.mahjongSoul || ""),
    );
    body.append(rules);
  }
  details.append(summary, body);
  item.append(details);
  // Search matches the English and translated name and description.
  item.dataset.search = [entry.name, entry.description, item.textContent].join(" ").toLowerCase();
  return item;
}

export function initYakuReference(container: HTMLElement, yakuList: Yaku[]): void {
  const entries = referenceYaku(yakuList);
  const tiers: Tier[] = ["1", "2", "3", "mangan", "yakuman"];

  const intro = create("section", "card ysheet-intro");
  intro.append(
    create("h2", "", t("Yaku list")),
    create(
      "p",
      "hint",
      t("Every yaku in Mahjong Soul ranked games ({count}), cheapest first. Tap a yaku to see an example hand and how the club and Mahjong Soul score it.", {
        count: entries.length,
      }),
    ),
  );
  const search = create("input", "ysheet-search");
  search.type = "search";
  search.placeholder = t("Search, e.g. ittsu or dragon");
  search.setAttribute("aria-label", t("Search yaku"));
  const jumps = create("nav", "ysheet-jumps");
  jumps.setAttribute("aria-label", t("Jump to"));
  for (const tier of tiers) {
    const link = create("a", `ysheet-jump ysheet-tier-${tier}`, t(TIER_NAMES[tier]));
    link.href = `#ysheet-group-${tier}`;
    link.addEventListener("click", (event) => {
      event.preventDefault();
      document.getElementById(`ysheet-group-${tier}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    jumps.append(link);
  }
  // The rule differences are reference, so they're folded away until wanted.
  const differences = create("details", "ysheet-differences");
  const differencesList = create("dl", "ysheet-rules");
  differencesList.append(
    create("dt", "", t("Both")),
    create("dd", "", t("Open tanyao counts (kuitan). 13+ han is a yakuman (kazoe). Different yakuman in one hand add up.")),
    create("dt", "", t("Club")),
    create("dd", "", t("4 han 30 fu and 3 han 60 fu count as mangan (kiriage). No nagashi mangan. No double yakuman: those hands are 1×.")),
    create("dt", "", t("Mahjong Soul")),
    create("dd", "", t("No kiriage mangan. Nagashi mangan is a mangan. Four hands are double yakuman (2×).")),
  );
  differences.append(create("summary", "", t("How the club and Mahjong Soul rules differ")), differencesList);
  intro.append(search, jumps, differences);

  const empty = create("p", "card hint", t("No yaku match that search."));
  empty.hidden = true;

  const groups = tiers.map((tier) => {
    const inTier = entries.filter((entry) => tierOf(entry) === tier);
    const section = create("section", `card ysheet-group ysheet-group-${tier}`);
    section.id = `ysheet-group-${tier}`;
    const heading = create("h2", "ysheet-group-heading");
    heading.append(create("span", "", t(TIER_NAMES[tier])), create("span", "ysheet-group-count", t("{count} yaku", { count: inTier.length })));
    const list = create("ul", "ysheet-list");
    list.append(...inTier.map(yakuRow));
    section.append(heading, list);
    return section;
  });

  search.addEventListener("input", () => {
    const query = search.value.trim().toLowerCase();
    let shown = 0;
    for (const group of groups) {
      let groupShown = 0;
      for (const item of group.querySelectorAll<HTMLElement>(".ysheet-item")) {
        item.hidden = query !== "" && !item.dataset.search!.includes(query);
        if (!item.hidden) groupShown += 1;
      }
      group.hidden = groupShown === 0;
      shown += groupShown;
    }
    empty.hidden = shown > 0;
  });

  container.append(intro, empty, ...groups);
}
