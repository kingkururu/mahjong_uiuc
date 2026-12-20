import { t } from "./i18n";
import type { Rules } from "./rules";
import { calculateScore, type ScoreResult, type WinType } from "./scoring";
import {
  codeOfKind,
  doraFromIndicator,
  GREEN_DRAGON,
  isDragon,
  isHonor,
  isRedFive,
  isTerminalOrHonor,
  isWind,
  KIND_COUNT,
  kindOf,
  numberOf,
  plainCode,
  RED_DRAGON,
  suitOf,
  tileName,
  WHITE_DRAGON,
  windKind,
  type TileCode,
  type Wind,
} from "./tiles";
import { countHan, yakuList, type HanCount } from "./yaku";

export type CallType = "chi" | "pon" | "open_kan" | "closed_kan";

export interface Call {
  type: CallType;
  tiles: TileCode[];
}

export type RiichiStatus = "none" | "riichi" | "double";

export interface WinContext {
  winType: WinType;
  seatWind: Wind;
  roundWind: Wind;
  riichi: RiichiStatus;
  ippatsu: boolean;
  /** Won on the last tile of the wall (haitei on tsumo, houtei on ron). */
  lastTile: boolean;
  /** Won on the replacement tile after a kan. */
  rinshan: boolean;
  /** Won by robbing a tile added to a pon. */
  chankan: boolean;
  /** Won on the first draw with no calls before it (tenhou / chiihou). */
  firstDraw: boolean;
  honba: number;
  riichiSticks: number;
}

export interface TileHand {
  /** The closed tiles in the hand, not counting the winning tile. */
  closedTiles: TileCode[];
  winningTile: TileCode | null;
  calls: Call[];
  doraIndicators: TileCode[];
  uraIndicators: TileCode[];
}

export type WaitType = "ryanmen" | "kanchan" | "penchan" | "shanpon" | "tanki";

const WAIT_DESCRIPTIONS: Record<WaitType, string> = {
  ryanmen: t("two-sided wait (ryanmen)"),
  kanchan: t("middle wait (kanchan)"),
  penchan: t("edge wait (penchan)"),
  shanpon: t("pair-to-triplet wait (shanpon)"),
  tanki: t("pair wait (tanki)"),
};

type GroupKind = "sequence" | "triplet" | "quad" | "pair";

interface Group {
  kind: GroupKind;
  /** Kind of the group's first (lowest) tile. */
  firstTile: number;
  /** Called from another player (chi, pon, open kan). */
  isCalled: boolean;
}

/** One way of reading the hand: how its tiles split into groups and which group the winning tile completed. */
interface Reading {
  form: "standard" | "chiitoitsu" | "kokushi";
  groups: Group[];
  wait: WaitType;
  /** Index into groups of the group the winning tile completed, or -1. */
  winningGroup: number;
}

/** One piece of a hand's fu, for drawing it: what it is, its fu, and the tiles it's about. */
export interface FuPart {
  kind: "base" | "win" | "set" | "pair" | "wait" | "rounding" | "fixed";
  label: string;
  points: number;
  tiles: TileCode[];
}

export interface TileHandScore {
  han: HanCount;
  fu: number;
  fuLines: string[];
  /** The same fu as pieces (sequences included at 0), ending with the rounding. */
  fuParts: FuPart[];
  wait: string;
  score: ScoreResult;
}

/** A scored hand, or why it can't be scored; `noYaku` marks a complete hand that only lacks a yaku. */
export type TileHandResult = { ok: true; best: TileHandScore } | { ok: false; errors: string[]; noYaku?: boolean };

const MAX_CALLS = 4;
const MAX_INDICATORS = 5;
const GREEN_TILES = new Set([kindOf("2s"), kindOf("3s"), kindOf("4s"), kindOf("6s"), kindOf("8s"), GREEN_DRAGON]);

function repeatTile(code: TileCode, count: number): TileCode[] {
  // A red five in a pon or kan is one red tile plus normal fives.
  return Array.from({ length: count }, (_, index) => (index === 0 ? code : plainCode(code)));
}

/** The tiles of a call made by tapping `code` (for chi, its lowest tile), or why it can't be made. */
export function tilesForCall(type: CallType, code: TileCode): TileCode[] | string {
  if (type === "pon") return repeatTile(code, 3);
  if (type === "open_kan" || type === "closed_kan") return repeatTile(code, 4);
  const kind = kindOf(code);
  if (isHonor(kind)) return t("A chi needs number tiles, not honors.");
  const suit = code[1];
  if (isRedFive(code)) return [`3${suit}`, `4${suit}`, code];
  if (numberOf(kind) > 7) return t("Tap the lowest tile of the chi (1 to 7).");
  return [0, 1, 2].map((step) => `${numberOf(kind) + step}${suit}`);
}

// ---- Validation ----

export function closedTilesNeeded(callCount: number): number {
  return 13 - 3 * callCount;
}

function allTilesInPlay(hand: TileHand): TileCode[] {
  return [
    ...hand.closedTiles,
    ...(hand.winningTile ? [hand.winningTile] : []),
    ...hand.calls.flatMap((call) => call.tiles),
    ...hand.doraIndicators,
    ...hand.uraIndicators,
  ];
}

/** Problems with the tiles and situation that make the hand impossible to score. */
export function validateTileHand(hand: TileHand, context: WinContext, rules: Rules): string[] {
  const errors: string[] = [];
  const needed = closedTilesNeeded(hand.calls.length);
  if (hand.calls.length > MAX_CALLS) {
    errors.push(t("A hand can have at most 4 calls."));
  }
  if (hand.closedTiles.length !== needed) {
    errors.push(t("Add {needed} tiles to the hand (you have {count}).", { needed, count: hand.closedTiles.length }));
  }
  if (!hand.winningTile) {
    errors.push(t("Pick the winning tile."));
  }

  const copies = new Array<number>(KIND_COUNT).fill(0);
  const redFiveCodes: TileCode[] = [];
  for (const code of allTilesInPlay(hand)) {
    copies[kindOf(code)] += 1;
    if (isRedFive(code)) {
      if (redFiveCodes.includes(code)) {
        errors.push(t("There's only one {tile}.", { tile: tileName(code) }));
      }
      redFiveCodes.push(code);
    }
  }
  copies.forEach((count, kind) => {
    if (count > 4) {
      errors.push(t("There are only four {tile} tiles, but {count} are used.", { tile: tileName(codeOfKind(kind)), count }));
    }
  });
  const redFives = redFiveCodes.length;
  if (redFives > rules.redFives) {
    errors.push(t("These rules have only {count} red fives.", { count: rules.redFives }));
  }

  const isOpen = hand.calls.some((call) => call.type !== "closed_kan");
  if (context.riichi !== "none" && isOpen) {
    errors.push(t("You can't declare riichi with an open hand."));
  }
  if (context.ippatsu && context.riichi === "none") {
    errors.push(t("Ippatsu needs riichi."));
  }
  if (hand.uraIndicators.length > 0 && context.riichi === "none") {
    errors.push(t("Ura dora only count when you declared riichi."));
  }
  if (hand.doraIndicators.length > MAX_INDICATORS || hand.uraIndicators.length > MAX_INDICATORS) {
    errors.push(t("There are at most {count} dora indicators.", { count: MAX_INDICATORS }));
  }
  if (context.rinshan && (context.winType !== "tsumo" || !hand.calls.some((call) => call.type.endsWith("kan")))) {
    errors.push(t("A win after a kan needs a kan in the hand and a tsumo."));
  }
  if (context.chankan && context.winType !== "ron") {
    errors.push(t("Robbing a kan is always a ron."));
  }
  if (context.firstDraw && (context.winType !== "tsumo" || hand.calls.length > 0)) {
    errors.push(t("A first-draw win needs a tsumo and no calls."));
  }
  return errors;
}

// ---- Splitting the hand into groups ----

function callToGroup(call: Call): Group {
  const kinds = call.tiles.map(kindOf);
  const firstTile = Math.min(...kinds);
  switch (call.type) {
    case "chi":
      return { kind: "sequence", firstTile, isCalled: true };
    case "pon":
      return { kind: "triplet", firstTile, isCalled: true };
    case "open_kan":
      return { kind: "quad", firstTile, isCalled: true };
    case "closed_kan":
      return { kind: "quad", firstTile, isCalled: false };
  }
}

/** Every way to split `counts` into exactly `setCount` sets (sequences and triplets). */
function splitIntoSets(counts: number[], setCount: number): Group[][] {
  const first = counts.findIndex((count) => count > 0);
  if (first === -1) {
    return setCount === 0 ? [[]] : [];
  }
  if (setCount === 0) {
    return [];
  }
  const results: Group[][] = [];
  if (counts[first] >= 3) {
    counts[first] -= 3;
    for (const rest of splitIntoSets(counts, setCount - 1)) {
      results.push([{ kind: "triplet", firstTile: first, isCalled: false }, ...rest]);
    }
    counts[first] += 3;
  }
  const canStartSequence = !isHonor(first) && numberOf(first) <= 7;
  if (canStartSequence && counts[first + 1] > 0 && counts[first + 2] > 0) {
    counts[first] -= 1;
    counts[first + 1] -= 1;
    counts[first + 2] -= 1;
    for (const rest of splitIntoSets(counts, setCount - 1)) {
      results.push([{ kind: "sequence", firstTile: first, isCalled: false }, ...rest]);
    }
    counts[first] += 1;
    counts[first + 1] += 1;
    counts[first + 2] += 1;
  }
  return results;
}

function waitForGroup(group: Group, winningKind: number): WaitType {
  if (group.kind === "pair") return "tanki";
  if (group.kind !== "sequence") return "shanpon";
  const position = winningKind - group.firstTile;
  if (position === 1) return "kanchan";
  const startsAtOne = numberOf(group.firstTile) === 1;
  const startsAtSeven = numberOf(group.firstTile) === 7;
  if ((position === 0 && startsAtSeven) || (position === 2 && startsAtOne)) return "penchan";
  return "ryanmen";
}

function groupContains(group: Group, kind: number): boolean {
  if (group.kind === "sequence") {
    return kind >= group.firstTile && kind <= group.firstTile + 2;
  }
  return group.firstTile === kind;
}

/** All readings of a complete hand. Empty if the tiles don't form a winning hand. */
function findReadings(hand: TileHand): Reading[] {
  const winningKind = kindOf(hand.winningTile!);
  const counts = new Array<number>(KIND_COUNT).fill(0);
  for (const code of [...hand.closedTiles, hand.winningTile!]) {
    counts[kindOf(code)] += 1;
  }
  const readings: Reading[] = [];

  if (hand.calls.length === 0) {
    const kokushiKinds = counts.map((_, kind) => kind).filter(isTerminalOrHonor);
    if (kokushiKinds.every((kind) => counts[kind] >= 1) && kokushiKinds.some((kind) => counts[kind] === 2)) {
      readings.push({ form: "kokushi", groups: [], wait: "tanki", winningGroup: -1 });
    }
    if (counts.filter((count) => count === 2).length === 7) {
      const pairs = counts
        .map((count, kind) => ({ count, kind }))
        .filter(({ count }) => count === 2)
        .map(({ kind }): Group => ({ kind: "pair", firstTile: kind, isCalled: false }));
      readings.push({ form: "chiitoitsu", groups: pairs, wait: "tanki", winningGroup: -1 });
    }
  }

  const calledGroups = hand.calls.map(callToGroup);
  const setsNeeded = 4 - hand.calls.length;
  const seen = new Set<string>();
  for (let pairKind = 0; pairKind < KIND_COUNT; pairKind++) {
    if (counts[pairKind] < 2) continue;
    counts[pairKind] -= 2;
    for (const sets of splitIntoSets(counts, setsNeeded)) {
      const groups: Group[] = [...sets, { kind: "pair", firstTile: pairKind, isCalled: false }, ...calledGroups];
      groups.forEach((group, index) => {
        if (group.isCalled || group.kind === "quad" || !groupContains(group, winningKind)) return;
        const wait = waitForGroup(group, winningKind);
        const key = `${groups.map((g) => `${g.kind}${g.firstTile}`).sort().join()}|${group.kind}${group.firstTile}|${wait}`;
        if (seen.has(key)) return;
        seen.add(key);
        readings.push({ form: "standard", groups, wait, winningGroup: index });
      });
    }
    counts[pairKind] += 2;
  }
  return readings;
}

// ---- Yaku and fu for one reading ----

function tilesOfGroup(group: Group): number[] {
  switch (group.kind) {
    case "sequence":
      return [group.firstTile, group.firstTile + 1, group.firstTile + 2];
    case "pair":
      return [group.firstTile, group.firstTile];
    case "triplet":
      return [group.firstTile, group.firstTile, group.firstTile];
    case "quad":
      return [group.firstTile, group.firstTile, group.firstTile, group.firstTile];
  }
}

function isSetOfThree(group: Group): boolean {
  return group.kind === "triplet" || group.kind === "quad";
}

/** A triplet completed by ron counts as open, even though it was in a closed hand. */
function isConcealedTriplet(group: Group, index: number, reading: Reading, winType: WinType): boolean {
  if (!isSetOfThree(group) || group.isCalled) return false;
  return !(winType === "ron" && index === reading.winningGroup);
}

function isValuePairTile(kind: number, context: WinContext): boolean {
  return isDragon(kind) || kind === windKind(context.seatWind) || kind === windKind(context.roundWind);
}

function detectYaku(
  reading: Reading,
  hand: TileHand,
  context: WinContext,
  rules: Rules,
  isOpen: boolean,
): string[] {
  const isDealer = context.seatWind === "east";
  const tsumo = context.winType === "tsumo";
  const situational: string[] = [];
  if (context.riichi === "riichi") situational.push("riichi");
  if (context.riichi === "double") situational.push("double_riichi");
  if (context.ippatsu) situational.push("ippatsu");
  if (!isOpen && tsumo) situational.push("menzen_tsumo");
  if (context.lastTile) situational.push(tsumo ? "haitei" : "houtei");
  if (context.rinshan) situational.push("rinshan");
  if (context.chankan) situational.push("chankan");

  const yakuman: string[] = [];
  if (context.firstDraw) yakuman.push(isDealer ? "tenhou" : "chiihou");
  if (reading.form === "kokushi") {
    return [...yakuman, "kokushi"];
  }

  const allKinds = reading.groups.flatMap(tilesOfGroup);
  const suits = new Set(allKinds.filter((kind) => !isHonor(kind)).map(suitOf));
  const hasHonor = allKinds.some(isHonor);
  const allHonors = allKinds.every(isHonor);
  const allTerminals = allKinds.every((kind) => !isHonor(kind) && isTerminalOrHonor(kind));
  const allTerminalsOrHonors = allKinds.every(isTerminalOrHonor);
  if (allHonors) yakuman.push("tsuuiisou");
  if (allTerminals) yakuman.push("chinroutou");
  if (allKinds.every((kind) => GREEN_TILES.has(kind))) yakuman.push("ryuuiisou");

  const regular: string[] = [];
  if (allKinds.every((kind) => !isTerminalOrHonor(kind)) && (!isOpen || rules.kuitan)) regular.push("tanyao");
  if (suits.size === 1 && hasHonor) regular.push("honitsu");
  if (suits.size === 1 && !hasHonor) regular.push("chinitsu");
  if (allTerminalsOrHonors && !allHonors && !allTerminals) regular.push("honroutou");

  if (reading.form === "chiitoitsu") {
    regular.push("chiitoitsu");
  } else {
    const sets = reading.groups.filter((group) => group.kind !== "pair");
    const pair = reading.groups.find((group) => group.kind === "pair")!;
    const sequences = sets.filter((group) => group.kind === "sequence");
    const triplets = sets.filter(isSetOfThree);
    const quads = sets.filter((group) => group.kind === "quad");
    const tripletKinds = triplets.map((group) => group.firstTile);
    const concealedTriplets = reading.groups.filter((group, index) =>
      isConcealedTriplet(group, index, reading, context.winType),
    ).length;

    if (tripletKinds.includes(WHITE_DRAGON)) regular.push("yakuhai_haku");
    if (tripletKinds.includes(GREEN_DRAGON)) regular.push("yakuhai_hatsu");
    if (tripletKinds.includes(RED_DRAGON)) regular.push("yakuhai_chun");
    if (tripletKinds.includes(windKind(context.seatWind))) regular.push("yakuhai_seat");
    if (tripletKinds.includes(windKind(context.roundWind))) regular.push("yakuhai_round");

    if (!isOpen && sequences.length === 4 && !isValuePairTile(pair.firstTile, context) && reading.wait === "ryanmen") {
      regular.push("pinfu");
    }

    if (!isOpen) {
      const sequenceCounts = new Map<number, number>();
      for (const sequence of sequences) {
        sequenceCounts.set(sequence.firstTile, (sequenceCounts.get(sequence.firstTile) ?? 0) + 1);
      }
      const identicalPairs = [...sequenceCounts.values()].reduce((sum, count) => sum + Math.floor(count / 2), 0);
      if (identicalPairs === 2) regular.push("ryanpeikou");
      if (identicalPairs === 1) regular.push("iipeikou");
    }

    const sequenceStarts = new Set(sequences.map((group) => group.firstTile));
    const tripletSet = new Set(tripletKinds);
    for (let number = 0; number < 9; number++) {
      if ([0, 9, 18].every((offset) => sequenceStarts.has(offset + number))) regular.push("sanshoku");
      if ([0, 9, 18].every((offset) => tripletSet.has(offset + number))) regular.push("sanshoku_doukou");
    }
    for (const offset of [0, 9, 18]) {
      if ([0, 3, 6].every((start) => sequenceStarts.has(offset + start))) regular.push("ittsu");
    }

    const everyGroupHasTerminalOrHonor = reading.groups.every((group) =>
      tilesOfGroup(group).some(isTerminalOrHonor),
    );
    if (everyGroupHasTerminalOrHonor && sequences.length > 0) {
      regular.push(hasHonor ? "chanta" : "junchan");
    }

    if (triplets.length === 4) regular.push("toitoi");
    if (concealedTriplets === 4) yakuman.push("suuankou");
    if (concealedTriplets === 3) regular.push("sanankou");
    if (quads.length === 4) yakuman.push("suukantsu");
    if (quads.length === 3) regular.push("sankantsu");

    const dragonTriplets = tripletKinds.filter(isDragon).length;
    if (dragonTriplets === 3) yakuman.push("daisangen");
    if (dragonTriplets === 2 && isDragon(pair.firstTile)) regular.push("shousangen");
    const windTriplets = tripletKinds.filter(isWind).length;
    if (windTriplets === 4) yakuman.push("daisuushii");
    if (windTriplets === 3 && isWind(pair.firstTile)) yakuman.push("shousuushii");

    if (hand.calls.length === 0 && suits.size === 1 && !hasHonor) {
      const suitStart = Math.floor(allKinds[0] / 9) * 9;
      const counts = new Array<number>(9).fill(0);
      for (const kind of allKinds) counts[kind - suitStart] += 1;
      if (counts[0] >= 3 && counts[8] >= 3 && counts.slice(1, 8).every((count) => count >= 1)) {
        yakuman.push("chuuren");
      }
    }
  }

  const detected = yakuman.length > 0 ? yakuman : [...situational, ...regular];
  return detected.sort((first, second) => yakuOrder.indexOf(first) - yakuOrder.indexOf(second));
}

/** Yaku are listed in the same order as the yaku list, so breakdowns always read the same way. */
const yakuOrder = yakuList.map((yaku) => yaku.id);

/** The tiles of one group, for drawing it. */
function groupTiles(group: Group): TileCode[] {
  if (group.kind === "sequence") return [0, 1, 2].map((step) => codeOfKind(group.firstTile + step));
  const size = group.kind === "pair" ? 2 : group.kind === "quad" ? 4 : 3;
  return new Array<TileCode>(size).fill(codeOfKind(group.firstTile));
}

function calculateFu(
  reading: Reading,
  context: WinContext,
  isOpen: boolean,
  isPinfu: boolean,
): { fu: number; lines: string[]; parts: FuPart[] } {
  if (reading.form === "chiitoitsu") {
    const line = t("Chiitoitsu: always 25 fu");
    return { fu: 25, lines: [line], parts: [{ kind: "fixed", label: line, points: 25, tiles: [] }] };
  }
  if (reading.form === "kokushi") {
    return { fu: 0, lines: [], parts: [] };
  }
  if (isPinfu) {
    const line = context.winType === "tsumo" ? t("Pinfu tsumo: always 20 fu") : t("Pinfu ron: 20 fu + 10 for a closed ron = 30 fu");
    const fu = context.winType === "tsumo" ? 20 : 30;
    return { fu, lines: [line], parts: [{ kind: "fixed", label: line, points: fu, tiles: [] }] };
  }

  const lines = [t("Base: 20 fu")];
  const parts: FuPart[] = [{ kind: "base", label: t("Base: 20 fu"), points: 20, tiles: [] }];
  let fu = 20;
  if (!isOpen && context.winType === "ron") {
    fu += 10;
    lines.push(t("Closed hand won by ron: +10"));
    parts.push({ kind: "win", label: t("Closed hand won by ron: +10"), points: 10, tiles: [] });
  }
  if (context.winType === "tsumo") {
    fu += 2;
    lines.push(t("Tsumo: +2"));
    parts.push({ kind: "win", label: t("Tsumo: +2"), points: 2, tiles: [] });
  }

  reading.groups.forEach((group, index) => {
    if (group.kind === "sequence") {
      parts.push({ kind: "set", label: t("Sequence: +0"), points: 0, tiles: groupTiles(group) });
      return;
    }
    if (!isSetOfThree(group)) return;
    const concealed = isConcealedTriplet(group, index, reading, context.winType);
    const terminalOrHonor = isTerminalOrHonor(group.firstTile);
    const points = 2 * (terminalOrHonor ? 2 : 1) * (concealed ? 2 : 1) * (group.kind === "quad" ? 4 : 1);
    fu += points;
    const group_ = group.kind === "quad" ? (concealed ? t("Closed kan") : t("Open kan")) : concealed ? t("Closed triplet") : t("Open triplet");
    const tile = tileName(codeOfKind(group.firstTile));
    const line = terminalOrHonor
      ? t("{group} of {tile} (terminal/honor): +{points}", { group: group_, tile, points })
      : t("{group} of {tile}: +{points}", { group: group_, tile, points });
    lines.push(line);
    parts.push({ kind: "set", label: line, points, tiles: groupTiles(group) });
  });

  const pair = reading.groups.find((group) => group.kind === "pair")!;
  const pairReasons: string[] = [];
  if (isDragon(pair.firstTile)) pairReasons.push(t("dragon"));
  if (pair.firstTile === windKind(context.seatWind)) pairReasons.push(t("seat wind"));
  if (pair.firstTile === windKind(context.roundWind)) pairReasons.push(t("round wind"));
  if (pairReasons.length > 0) {
    fu += 2 * pairReasons.length;
    const line = t("Pair of {tile} ({reasons}): +{points}", { tile: tileName(codeOfKind(pair.firstTile)), reasons: pairReasons.join(" + "), points: 2 * pairReasons.length });
    lines.push(line);
    parts.push({ kind: "pair", label: line, points: 2 * pairReasons.length, tiles: groupTiles(pair) });
  } else {
    parts.push({ kind: "pair", label: t("Pair: +0"), points: 0, tiles: groupTiles(pair) });
  }

  if (reading.wait === "kanchan" || reading.wait === "penchan" || reading.wait === "tanki") {
    fu += 2;
    const line = t("Winning on a {wait}: +2", { wait: WAIT_DESCRIPTIONS[reading.wait] });
    lines.push(line);
    parts.push({ kind: "wait", label: line, points: 2, tiles: [] });
  }

  let rounded = Math.ceil(fu / 10) * 10;
  if (isOpen && rounded === 20) {
    rounded = 30;
    lines.push(t("An open hand with no extra fu counts as 30 fu"));
    parts.push({ kind: "rounding", label: t("An open hand with no extra fu counts as 30 fu"), points: rounded - fu, tiles: [] });
  } else {
    lines.push(t("Total {fu} fu, rounded up to {rounded}", { fu, rounded }));
    parts.push({ kind: "rounding", label: t("Total {fu} fu, rounded up to {rounded}", { fu, rounded }), points: rounded - fu, tiles: [] });
  }
  return { fu: rounded, lines, parts };
}

function countDora(hand: TileHand, context: WinContext): { dora: number; redFives: number; uraDora: number } {
  const handTiles = [...hand.closedTiles, hand.winningTile!, ...hand.calls.flatMap((call) => call.tiles)];
  const handKinds = handTiles.map(kindOf);
  const countFrom = (indicators: TileCode[]) =>
    indicators.reduce((sum, indicator) => {
      const doraKind = doraFromIndicator(kindOf(indicator));
      return sum + handKinds.filter((kind) => kind === doraKind).length;
    }, 0);
  return {
    dora: countFrom(hand.doraIndicators),
    redFives: handTiles.filter(isRedFive).length,
    uraDora: context.riichi === "none" ? 0 : countFrom(hand.uraIndicators),
  };
}

/** Whether the hand plus its winning tile forms a complete hand (4 sets and a pair, seven pairs, or kokushi), yaku or not. */
export function isCompleteHand(hand: TileHand): boolean {
  return hand.winningTile !== null && findReadings(hand).length > 0;
}

// ---- Putting it together ----

/** Scores a hand from its tiles, picking the reading that pays the most. */
export function scoreTileHand(hand: TileHand, context: WinContext, rules: Rules): TileHandResult {
  const errors = validateTileHand(hand, context, rules);
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  const readings = findReadings(hand);
  if (readings.length === 0) {
    return {
      ok: false,
      errors: [t("These tiles aren't a winning hand. A hand needs 4 sets and a pair, seven pairs, or kokushi.")],
    };
  }

  const isOpen = hand.calls.some((call) => call.type !== "closed_kan");
  const isDealer = context.seatWind === "east";
  const dora = countDora(hand, context);
  let best: TileHandScore | null = null;
  for (const reading of readings) {
    const yakuIds = detectYaku(reading, hand, context, rules, isOpen);
    if (yakuIds.length === 0) continue;
    const han = countHan(yakuIds, { isOpen, isDealer, winType: context.winType }, dora, rules);
    const { fu, lines, parts } = calculateFu(reading, context, isOpen, yakuIds.includes("pinfu"));
    const score = calculateScore(
      { han: han.han, fu, yakumanCount: han.yakumanCount },
      { isDealer, winType: context.winType, honba: context.honba, riichiSticks: context.riichiSticks },
      rules,
    );
    const candidate: TileHandScore = { han, fu, fuLines: lines, fuParts: parts, wait: WAIT_DESCRIPTIONS[reading.wait], score };
    const isBetter =
      best === null ||
      candidate.score.totalGained > best.score.totalGained ||
      (candidate.score.totalGained === best.score.totalGained && candidate.han.han > best.han.han);
    if (isBetter) best = candidate;
  }

  if (best === null) {
    return { ok: false, noYaku: true, errors: [t("This hand has no yaku, so it can't win. Dora alone don't count as a yaku.")] };
  }
  return { ok: true, best };
}
