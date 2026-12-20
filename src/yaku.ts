import { language, t } from "./i18n";
import type { Rules } from "./rules";
import type { WinType } from "./scoring";
import { YAKU_NAMES } from "./yakuText";

export interface Yaku {
  id: string;
  name: string;
  /** Short plain-English description of what the hand needs. */
  description: string;
  /** Han when the hand is closed (or yakuman count for a yakuman). */
  closedValue: number;
  /** Han when the hand is open, or null if it must be closed. */
  openValue: number | null;
  isYakuman?: boolean;
  /** Only possible with this kind of win. */
  winType?: WinType;
  /** Only possible for the dealer (true) or a non-dealer (false). */
  dealerOnly?: boolean;
  /** Yaku that can't be combined with this one. */
  excludes?: string[];
}

export const yakuList: Yaku[] = [
  // 1 han
  { id: "riichi", name: "Riichi", description: "Declared riichi with a closed hand", closedValue: 1, openValue: null, excludes: ["double_riichi"] },
  { id: "ippatsu", name: "Ippatsu", description: "Won within one go-around after riichi, with no calls in between", closedValue: 1, openValue: null },
  { id: "menzen_tsumo", name: "Menzen Tsumo", description: "Self-drew the winning tile with a closed hand", closedValue: 1, openValue: null, winType: "tsumo" },
  { id: "pinfu", name: "Pinfu", description: "All sequences, a non-value pair, and a two-sided wait", closedValue: 1, openValue: null, excludes: ["chiitoitsu", "toitoi", "sanankou"] },
  { id: "iipeikou", name: "Iipeikou", description: "Two identical sequences in the same suit", closedValue: 1, openValue: null, excludes: ["ryanpeikou", "chiitoitsu"] },
  { id: "tanyao", name: "Tanyao", description: "Only tiles 2 through 8, no terminals or honors", closedValue: 1, openValue: 1 },
  { id: "yakuhai_seat", name: "Seat Wind", description: "Triplet of your own seat wind", closedValue: 1, openValue: 1 },
  { id: "yakuhai_round", name: "Round Wind", description: "Triplet of the round wind (East in East round)", closedValue: 1, openValue: 1 },
  { id: "yakuhai_haku", name: "Haku (White Dragon)", description: "Triplet of white dragons", closedValue: 1, openValue: 1 },
  { id: "yakuhai_hatsu", name: "Hatsu (Green Dragon)", description: "Triplet of green dragons", closedValue: 1, openValue: 1 },
  { id: "yakuhai_chun", name: "Chun (Red Dragon)", description: "Triplet of red dragons", closedValue: 1, openValue: 1 },
  { id: "haitei", name: "Haitei", description: "Won by self-drawing the very last tile of the wall", closedValue: 1, openValue: 1, winType: "tsumo" },
  { id: "houtei", name: "Houtei", description: "Won on the very last discard of the hand", closedValue: 1, openValue: 1, winType: "ron" },
  { id: "rinshan", name: "Rinshan Kaihou", description: "Won on the replacement tile drawn after a kan", closedValue: 1, openValue: 1, winType: "tsumo" },
  { id: "chankan", name: "Chankan", description: "Won by robbing a tile someone added to a pon to make a kan", closedValue: 1, openValue: 1, winType: "ron" },
  // 2 han
  { id: "double_riichi", name: "Double Riichi", description: "Declared riichi on your very first discard", closedValue: 2, openValue: null, excludes: ["riichi"] },
  { id: "chiitoitsu", name: "Chiitoitsu", description: "Seven different pairs (always 25 fu)", closedValue: 2, openValue: null, excludes: ["pinfu", "iipeikou", "ryanpeikou", "toitoi", "sanankou"] },
  { id: "sanshoku", name: "Sanshoku Doujun", description: "The same sequence in all three suits", closedValue: 2, openValue: 1 },
  { id: "ittsu", name: "Ittsu", description: "1-2-3, 4-5-6, 7-8-9 in one suit", closedValue: 2, openValue: 1 },
  { id: "chanta", name: "Chanta", description: "Every set and the pair include a terminal or honor", closedValue: 2, openValue: 1, excludes: ["junchan"] },
  { id: "toitoi", name: "Toitoi", description: "All triplets (or quads)", closedValue: 2, openValue: 2, excludes: ["pinfu", "chiitoitsu"] },
  { id: "sanankou", name: "Sanankou", description: "Three concealed triplets", closedValue: 2, openValue: 2, excludes: ["pinfu", "chiitoitsu"] },
  { id: "sanshoku_doukou", name: "Sanshoku Doukou", description: "The same triplet in all three suits", closedValue: 2, openValue: 2 },
  { id: "sankantsu", name: "Sankantsu", description: "Three quads", closedValue: 2, openValue: 2 },
  { id: "honroutou", name: "Honroutou", description: "Only terminals and honors", closedValue: 2, openValue: 2 },
  { id: "shousangen", name: "Shousangen", description: "Two dragon triplets and a pair of the third dragon", closedValue: 2, openValue: 2 },
  // 3+ han
  { id: "honitsu", name: "Honitsu", description: "One suit plus honors", closedValue: 3, openValue: 2, excludes: ["chinitsu"] },
  { id: "junchan", name: "Junchan", description: "Every set and the pair include a terminal, no honors", closedValue: 3, openValue: 2, excludes: ["chanta"] },
  { id: "ryanpeikou", name: "Ryanpeikou", description: "Two pairs of identical sequences", closedValue: 3, openValue: null, excludes: ["iipeikou", "chiitoitsu"] },
  { id: "chinitsu", name: "Chinitsu", description: "Only one suit, no honors", closedValue: 6, openValue: 5, excludes: ["honitsu"] },
  // Yakuman
  { id: "kokushi", name: "Kokushi Musou", description: "One of each terminal and honor, plus one duplicate", closedValue: 1, openValue: null, isYakuman: true },
  { id: "suuankou", name: "Suuankou", description: "Four concealed triplets", closedValue: 1, openValue: null, isYakuman: true },
  { id: "daisangen", name: "Daisangen", description: "Triplets of all three dragons", closedValue: 1, openValue: 1, isYakuman: true },
  { id: "shousuushii", name: "Shousuushii", description: "Three wind triplets and a pair of the fourth wind", closedValue: 1, openValue: 1, isYakuman: true },
  { id: "daisuushii", name: "Daisuushii", description: "Triplets of all four winds", closedValue: 1, openValue: 1, isYakuman: true, excludes: ["shousuushii"] },
  { id: "tsuuiisou", name: "Tsuuiisou", description: "Only honor tiles", closedValue: 1, openValue: 1, isYakuman: true },
  { id: "chinroutou", name: "Chinroutou", description: "Only 1s and 9s", closedValue: 1, openValue: 1, isYakuman: true },
  { id: "ryuuiisou", name: "Ryuuiisou", description: "Only green tiles: 2, 3, 4, 6, 8 sou and green dragon", closedValue: 1, openValue: 1, isYakuman: true },
  { id: "chuuren", name: "Chuuren Poutou", description: "1112345678999 in one suit plus any tile of that suit", closedValue: 1, openValue: null, isYakuman: true },
  { id: "suukantsu", name: "Suukantsu", description: "Four quads", closedValue: 1, openValue: 1, isYakuman: true },
  { id: "tenhou", name: "Tenhou", description: "Dealer wins on their starting hand", closedValue: 1, openValue: null, isYakuman: true, winType: "tsumo", dealerOnly: true },
  { id: "chiihou", name: "Chiihou", description: "Non-dealer wins on their first draw, with no calls before it", closedValue: 1, openValue: null, isYakuman: true, winType: "tsumo", dealerOnly: false },
];

const yakuById = new Map(yakuList.map((yaku) => [yaku.id, yaku]));

/** A yaku's name in the chosen language (its usual name there), or the romaji name in English. */
export function yakuDisplayName(yaku: Yaku): string {
  const lang = language();
  return lang === "en" ? yaku.name : (YAKU_NAMES[yaku.id]?.[lang] ?? yaku.name);
}

export function findYaku(id: string): Yaku {
  const yaku = yakuById.get(id);
  if (!yaku) {
    throw new Error(`Unknown yaku: ${id}`);
  }
  return yaku;
}

export interface HandConditions {
  isOpen: boolean;
  isDealer: boolean;
  winType: WinType;
}

/** Why this yaku can't be chosen in these conditions, or null if it can. */
export function unavailableReason(yaku: Yaku, conditions: HandConditions, rules: Rules): string | null {
  if (conditions.isOpen && yaku.openValue === null) {
    return t("needs a closed hand");
  }
  if (conditions.isOpen && yaku.id === "tanyao" && !rules.kuitan) {
    return t("open tanyao is off in these rules");
  }
  if (yaku.winType && yaku.winType !== conditions.winType) {
    return yaku.winType === "tsumo" ? t("only on tsumo") : t("only on ron");
  }
  if (yaku.dealerOnly === true && !conditions.isDealer) {
    return t("dealer only");
  }
  if (yaku.dealerOnly === false && conditions.isDealer) {
    return t("non-dealer only");
  }
  return null;
}

export interface Dora {
  dora: number;
  redFives: number;
  uraDora: number;
}

export interface HanCount {
  han: number;
  yakumanCount: number;
  /** One line per yaku or dora that counted, e.g. "Riichi: 1 han". */
  lines: string[];
  /** Problems that make the hand invalid; empty if the hand is valid. */
  errors: string[];
}

/** Adds up han (or yakuman) from the chosen yaku and dora. */
export function countHan(
  selectedIds: string[],
  conditions: HandConditions,
  dora: Dora,
  rules: Rules,
): HanCount {
  const selected = selectedIds.map(findYaku);
  const errors: string[] = [];
  const conflictsReported = new Set<string>();

  for (const yaku of selected) {
    const reason = unavailableReason(yaku, conditions, rules);
    if (reason) {
      errors.push(t("{yaku} {reason}.", { yaku: yakuDisplayName(yaku), reason }));
    }
    for (const otherId of yaku.excludes ?? []) {
      const pairKey = [yaku.id, otherId].sort().join("+");
      if (selectedIds.includes(otherId) && !conflictsReported.has(pairKey)) {
        conflictsReported.add(pairKey);
        errors.push(t("{yaku} and {other} can't be combined.", { yaku: yakuDisplayName(yaku), other: yakuDisplayName(findYaku(otherId)) }));
      }
    }
  }
  const hasRiichi = selectedIds.includes("riichi") || selectedIds.includes("double_riichi");
  if (selectedIds.includes("ippatsu") && !hasRiichi) {
    errors.push(t("Ippatsu needs Riichi or Double Riichi."));
  }
  if (dora.uraDora > 0 && !hasRiichi) {
    errors.push(t("Ura dora only count when you declared riichi."));
  }
  if (dora.redFives > rules.redFives) {
    errors.push(t("There are only {count} red fives in these rules.", { count: rules.redFives }));
  }

  const yakuman = selected.filter((yaku) => yaku.isYakuman);
  if (yakuman.length > 0) {
    return {
      han: 0,
      yakumanCount: yakuman.length,
      lines: [
        ...yakuman.map((yaku) => t("{yaku}: yakuman", { yaku: yakuDisplayName(yaku) })),
        t("Regular yaku and dora don't count on top of a yakuman"),
      ],
      errors,
    };
  }

  if (selected.length === 0) {
    errors.push(t("Choose at least one yaku. Dora alone don't count as a yaku."));
  }

  const lines: string[] = [];
  let han = 0;
  for (const yaku of selected) {
    const value = (conditions.isOpen ? yaku.openValue : yaku.closedValue) ?? 0;
    han += value;
    const lessWhenOpen = conditions.isOpen && value < yaku.closedValue;
    lines.push(
      lessWhenOpen
        ? t("{yaku}: {count} han (1 less when open)", { yaku: yakuDisplayName(yaku), count: value })
        : t("{yaku}: {count} han", { yaku: yakuDisplayName(yaku), count: value }),
    );
  }
  const doraParts: [count: number, label: string][] = [
    [dora.dora, t("Dora")],
    [dora.redFives, t("Red fives")],
    [dora.uraDora, t("Ura dora")],
  ];
  for (const [count, label] of doraParts) {
    if (count > 0) {
      han += count;
      lines.push(t("{yaku}: {count} han", { yaku: label, count }));
    }
  }
  return { han, yakumanCount: 0, lines, errors };
}

/**
 * Fu fixed by the yaku chosen, or null if the player has to pick it.
 * Chiitoitsu is always 25; pinfu is 20 on tsumo and 30 on ron.
 */
export function fixedFu(selectedIds: string[], winType: WinType): number | null {
  if (selectedIds.includes("chiitoitsu")) {
    return 25;
  }
  if (selectedIds.includes("pinfu")) {
    return winType === "tsumo" ? 20 : 30;
  }
  return null;
}
