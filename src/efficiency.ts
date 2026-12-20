/**
 * Tile efficiency trainer: deals a closed 14-tile hand and plays it turn by turn until it's ready
 * (tenpai). Each turn asks which tile to discard, then lists every possible discard with how far it
 * leaves the hand from ready (shanten) and every tile that would bring it closer, with the copies
 * still unseen. The best discards are the ones that leave the hand closest to ready, then the most
 * tiles that improve it.
 */
import { t } from "./i18n";
import { codeOfKind, isTerminalOrHonor, KIND_COUNT, kindOf, sortTiles, tileName, type TileCode } from "./tiles";
import { create, renderTile } from "./ui";

/** How many tiles the hand is from a normal hand of 4 sets and a pair (-1 = complete). */
function standardShanten(counts: number[]): number {
  let best = 8;
  let sets = 0;
  let partials = 0;
  let pair = 0;
  /** `left` is how many tiles from `start` on haven't been placed yet. */
  const scan = (start: number, left: number) => {
    // Every 3 tiles still to place can lower the shanten by at most 2, so stop if even that can't beat the best.
    if (8 - 2 * sets - Math.min(partials, 4 - sets) - pair - Math.ceil((2 * left) / 3) >= best) return;
    let index = start;
    while (index < KIND_COUNT && counts[index] === 0) index += 1;
    if (index >= KIND_COUNT) {
      // Only four sets-or-partials can count toward a hand.
      best = Math.min(best, 8 - 2 * sets - Math.min(partials, 4 - sets) - pair);
      return;
    }
    const suited = index < 27;
    const number = index % 9;
    const tryShape = (tiles: number[], kind: "set" | "partial" | "pair") => {
      for (const tile of tiles) counts[tile] -= 1;
      if (kind === "set") sets += 1;
      else if (kind === "partial") partials += 1;
      else pair = 1;
      scan(index, left - tiles.length);
      if (kind === "set") sets -= 1;
      else if (kind === "partial") partials -= 1;
      else pair = 0;
      for (const tile of tiles) counts[tile] += 1;
    };
    if (counts[index] >= 3) tryShape([index, index, index], "set");
    if (suited && number <= 6 && counts[index + 1] > 0 && counts[index + 2] > 0) tryShape([index, index + 1, index + 2], "set");
    if (counts[index] >= 2 && pair === 0) tryShape([index, index], "pair");
    if (counts[index] >= 2) tryShape([index, index], "partial");
    if (suited && number <= 7 && counts[index + 1] > 0) tryShape([index, index + 1], "partial");
    if (suited && number <= 6 && counts[index + 2] > 0) tryShape([index, index + 2], "partial");
    // Or leave the remaining copies as lone tiles. Shapes using some of them were tried above
    // (each try scans this tile again with fewer copies), so this covers every split.
    scan(index + 1, left - counts[index]);
  };
  scan(
    0,
    counts.reduce((sum, count) => sum + count, 0),
  );
  return best;
}

function sevenPairsShanten(counts: number[]): number {
  const pairs = counts.filter((count) => count >= 2).length;
  const kinds = counts.filter((count) => count > 0).length;
  return 6 - pairs + Math.max(0, 7 - kinds);
}

function thirteenOrphansShanten(counts: number[]): number {
  const orphans = counts.map((count, kind) => (isTerminalOrHonor(kind) ? count : 0));
  return 13 - orphans.filter((count) => count > 0).length - (orphans.some((count) => count >= 2) ? 1 : 0);
}

/** Shanten from tile counts (34 kinds), without checking that the tiles it needs can be drawn. */
export function shantenOfCounts(counts: number[]): number {
  return Math.min(standardShanten(counts), sevenPairsShanten(counts), thirteenOrphansShanten(counts));
}

export function countsOf(tiles: TileCode[]): number[] {
  const counts = new Array<number>(KIND_COUNT).fill(0);
  for (const tile of tiles) counts[kindOf(tile)] += 1;
  return counts;
}

/**
 * Tiles (kinds) that would lower a 13-tile hand's shanten from `raw` and can still be drawn:
 * `live[kind]` is how many copies are unseen (not in your hand or discards).
 */
function liveImprovements(counts: number[], live: number[], raw: number, firstOnly = false): number[] {
  const kinds: number[] = [];
  for (let kind = 0; kind < KIND_COUNT; kind += 1) {
    if (live[kind] <= 0) continue;
    const near = nearTheHand(counts, kind);
    counts[kind] += 1;
    const better = sevenPairsShanten(counts) < raw || thirteenOrphansShanten(counts) < raw || (near && standardShanten(counts) < raw);
    counts[kind] -= 1;
    if (better) {
      kinds.push(kind);
      if (firstOnly) break;
    }
  }
  return kinds;
}

/**
 * Shanten counting only progress a real tile can make. A hand "ready" only on a tile you hold all
 * four of, or whose every copy is already discarded, can't win, so it's one more away.
 */
function effectiveShanten(counts: number[], live: number[]): number {
  const raw = shantenOfCounts(counts);
  if (raw < 0) return raw;
  // One drawable tile that helps is enough to know.
  return liveImprovements(counts, live, raw, true).length > 0 ? raw : raw + 1;
}

const unseen = (inHand: number[], seen: number[]) => inHand.map((count, kind) => 4 - count - seen[kind]);

/**
 * How many tiles a closed hand is from ready: 0 = ready (tenpai), -1 = complete. A 14-tile hand
 * counts after its best discard.
 */
export function shanten(tiles: TileCode[]): number {
  const counts = countsOf(tiles);
  const live = unseen(counts, new Array<number>(KIND_COUNT).fill(0));
  if (tiles.length < 14) return effectiveShanten(counts, live);
  if (shantenOfCounts(counts) < 0) return -1;
  let best = Infinity;
  for (let discard = 0; discard < KIND_COUNT; discard += 1) {
    if (counts[discard] === 0) continue;
    counts[discard] -= 1;
    best = Math.min(best, effectiveShanten(counts, live));
    counts[discard] += 1;
  }
  return best;
}

export interface DiscardOption {
  discard: TileCode;
  /** Shanten of the 13 tiles left after the discard. */
  shanten: number;
  /** Tiles that would lower the shanten, with the copies you haven't seen (in your hand or discards). */
  improving: { tile: TileCode; left: number }[];
  total: number;
  /** One of the best discards: lowest shanten, then the most improving tiles. */
  best: boolean;
}

/**
 * Whether drawing `kind` could lower the normal-hand shanten: only a tile already in the hand or
 * within two of one in the same suit can join a set or partial set. (Seven pairs and thirteen
 * orphans are cheap to check for every tile, so they aren't limited this way.)
 */
function nearTheHand(counts: number[], kind: number): boolean {
  if (counts[kind] > 0) return true;
  if (kind >= 27) return false;
  const suitStart = kind - (kind % 9);
  for (let other = Math.max(suitStart, kind - 2); other <= Math.min(suitStart + 8, kind + 2); other += 1) if (counts[other] > 0) return true;
  return false;
}

/** Every different discard from a 14-tile hand, best first. `seen` are other visible tiles, e.g. your discards. */
export function discardOptions(hand: TileCode[], seen: TileCode[] = []): DiscardOption[] {
  const inHand = countsOf(hand);
  const seenCounts = countsOf(seen);
  const counts = [...inHand];
  const options: DiscardOption[] = [];
  // Unseen copies: not in the 14-tile hand (the discard is about to be seen too) or the discards.
  const live = unseen(inHand, seenCounts);
  for (const discard of [...new Set(hand.map(kindOf))].sort((first, second) => first - second)) {
    counts[discard] -= 1;
    const raw = shantenOfCounts(counts);
    let improvingKinds = raw < 0 ? [] : liveImprovements(counts, live, raw);
    // No drawable tile helps (e.g. ready only on a tile you hold all four of): really one more away.
    const after = raw < 0 || improvingKinds.length > 0 ? raw : raw + 1;
    if (after !== raw) {
      // Ready (or close) only on tiles that can't be drawn: a tile helps if, after drawing it and
      // making the best discard, the hand is really closer. Rare, so the slower check is fine.
      improvingKinds = [];
      for (let kind = 0; kind < KIND_COUNT; kind += 1) {
        if (live[kind] <= 0) continue;
        counts[kind] += 1;
        const liveAfterDraw = live.map((count, other) => (other === kind ? count - 1 : count));
        let bestAfterDraw = Infinity;
        for (let next = 0; next < KIND_COUNT; next += 1) {
          if (counts[next] === 0) continue;
          counts[next] -= 1;
          bestAfterDraw = Math.min(bestAfterDraw, effectiveShanten(counts, liveAfterDraw));
          counts[next] += 1;
        }
        counts[kind] -= 1;
        if (bestAfterDraw < after) improvingKinds.push(kind);
      }
    }
    const improving = improvingKinds.map((kind) => ({ tile: codeOfKind(kind), left: live[kind] }));
    counts[discard] += 1;
    options.push({ discard: codeOfKind(discard), shanten: after, improving, total: improving.reduce((sum, entry) => sum + entry.left, 0), best: false });
  }
  options.sort((first, second) => first.shanten - second.shanten || second.total - first.total || kindOf(first.discard) - kindOf(second.discard));
  for (const option of options) option.best = option.shanten === options[0].shanten && option.total === options[0].total;
  return options;
}

/** A shuffled set of all 136 tiles. */
function shuffledWall(random: () => number): TileCode[] {
  const wall: TileCode[] = [];
  for (let kind = 0; kind < KIND_COUNT; kind += 1) for (let copy = 0; copy < 4; copy += 1) wall.push(codeOfKind(kind));
  for (let index = wall.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [wall[index], wall[other]] = [wall[other], wall[index]];
  }
  return wall;
}

/** A closed 14-tile hand one to three tiles from ready, and the rest of the wall to draw from. */
function deal(random: () => number): { hand: TileCode[]; wall: TileCode[] } {
  for (;;) {
    const wall = shuffledWall(random);
    const hand = sortTiles(wall.splice(0, 14));
    // A 14-tile hand's shanten is what's left after its best discard.
    const best = shanten(hand);
    if (best >= 1 && best <= 3) return { hand, wall };
  }
}

/** A random closed 14-tile hand, one to three tiles from ready. */
export function randomTrainingHand(random: () => number = Math.random): TileCode[] {
  return deal(random).hand;
}

/** Draws in a hand of riichi: about how many a player gets before the wall runs out. */
export const MAX_DRAWS = 18;

export function shantenLabel(value: number): string {
  return value === 0 ? t("Ready (tenpai)") : t("{count} away from ready", { count: value });
}

/** The tiles that would improve the hand after a discard, each with ×copies unseen. */
export function improvingTiles(option: DiscardOption): HTMLElement {
  const improving = create("div", "eff-improving");
  if (option.improving.length === 0) improving.append(create("span", "eff-none", t("Nothing improves the hand after this discard.")));
  for (const entry of option.improving) {
    const item = create("span", "eff-improving-tile");
    item.append(renderTile(entry.tile), create("span", "eff-left", `×${entry.left}`));
    improving.append(item);
  }
  return improving;
}

/**
 * How good a discard is on the 1–7 color scale shared with Defense: 1 for the best, 7 for one that
 * leaves the hand further from ready, and 2–6 by how many improving tiles it keeps compared with the best.
 */
export function discardQuality(option: DiscardOption, best: DiscardOption): number {
  if (option.best) return 1;
  if (option.shanten > best.shanten) return 7;
  const share = best.total === 0 ? 1 : option.total / best.total;
  return share >= 0.9 ? 2 : share >= 0.75 ? 3 : share >= 0.6 ? 4 : share >= 0.45 ? 5 : 6;
}

/** Steps from ready as a track: 3+ away, 2, 1, Ready, with where the hand is now highlighted. */
export function readyTrack(shanten: number): HTMLElement {
  const track = create("div", "eff-track");
  track.setAttribute("role", "img");
  track.setAttribute("aria-label", shantenLabel(shanten));
  const steps: [number, string][] = [
    [3, t("3+ away")],
    [2, t("2 away")],
    [1, t("1 away")],
    [0, t("Ready")],
  ];
  for (const [step, label] of steps) {
    const here = step === 0 ? shanten <= 0 : step === 3 ? shanten >= 3 : shanten === step;
    // Steps further from ready than the hand is now are behind it.
    const done = step === 3 ? shanten < 3 : step > Math.max(0, shanten);
    track.append(create("span", `eff-step${here ? " eff-step-here" : ""}${done ? " eff-step-done" : ""}`, label));
  }
  return track;
}

/** Every discard, best first, with the best ones (and the player's pick, if any) marked. */
export function optionList(options: DiscardOption[], chosen: TileCode | null = null): HTMLElement {
  const list = create("ol", "eff-options");
  for (const option of options) {
    const row = create("li", `eff-option${option.best ? " eff-option-best" : ""}${option.discard === chosen ? " eff-option-chosen" : ""}`);
    const head = create("div", "eff-option-head");
    const discardTile = create("span", "eff-discard");
    discardTile.append(renderTile(option.discard));
    const tags: string[] = [];
    if (option.best) tags.push(t("Best"));
    if (option.discard === chosen) tags.push(t("Your pick"));
    head.append(
      discardTile,
      create("span", "eff-option-shanten", shantenLabel(option.shanten)),
      create("span", "eff-option-total", t("{count} tiles", { count: option.total })),
      ...tags.map((tag) => create("span", "eff-tag", tag)),
    );
    // A bar for the improving tiles kept, compared with the best discard, in its quality color.
    const quality = discardQuality(option, options[0]);
    const bar = create("div", `eff-bar defense-rank-${quality}`);
    const fill = create("span", "eff-bar-fill");
    fill.style.width = `${options[0].total === 0 ? 100 : Math.max(4, (option.total / options[0].total) * 100)}%`;
    bar.append(fill);
    row.classList.add(`defense-rank-${quality}`);
    row.append(head, bar, improvingTiles(option));
    list.append(row);
  }
  return list;
}

/** The trainer screen: play one hand turn by turn, comparing every discard, until it's ready. */
export function initEfficiencyTrainer(container: HTMLElement, random: () => number = Math.random): void {
  let wall: TileCode[] = [];
  /** The 13 tiles kept from last turn (sorted), and the tile just drawn (null on the first turn). */
  let kept: TileCode[] = [];
  let drawn: TileCode | null = null;
  let river: TileCode[] = [];
  let draws = 0;
  let bestPicks = 0;

  const newHand = () => {
    const dealt = deal(random);
    wall = dealt.wall;
    kept = dealt.hand;
    drawn = null;
    river = [];
    draws = 0;
    bestPicks = 0;
    showTurn();
  };

  const showTurn = () => {
    const hand = drawn ? [...kept, drawn] : kept;
    const options = discardOptions(hand, river);
    const handRow = create("div", "eff-hand");
    handRow.setAttribute("role", "group");
    handRow.setAttribute("aria-label", t("Tap the tile to discard"));
    const result = create("div", "eff-result");
    result.setAttribute("aria-live", "polite");
    const turn = river.length + 1;
    const riverRow = create("div", "eff-river");
    const showRiver = () => {
      riverRow.hidden = river.length === 0;
      riverRow.replaceChildren(
        create("span", "eff-river-label", t("Your discards")),
        ...river.map((tile) => {
          const shown = renderTile(tile);
          shown.dataset.tile = tile;
          return shown;
        }),
      );
    };

    const answer = (discard: TileCode, index: number) => {
      const chosen = options.find((option) => option.discard === discard)!;
      const best = options[0];
      if (chosen.best) bestPicks += 1;
      // Color the whole hand: each tile by how good discarding it is, with its improving-tile count.
      for (const button of handRow.querySelectorAll<HTMLButtonElement>("button")) {
        button.disabled = true;
        const option = options.find((candidate) => candidate.discard === button.dataset.tile)!;
        button.classList.add(`defense-rank-${discardQuality(option, best)}`);
        button.append(create("span", "defense-rank-badge", String(option.total)));
      }
      handRow.children[index]?.classList.add("eff-picked");
      const verdictText = chosen.best
        ? t("One of the best discards: {count} tiles improve your hand.", { count: chosen.total })
        : chosen.shanten > best.shanten
          ? t("Not the best: discarding {tile} leaves you {away}, but the best discards leave you {best}.", { tile: tileName(discard), away: shantenLabel(chosen.shanten).toLowerCase(), best: shantenLabel(best.shanten).toLowerCase() })
          : t("Not the best: discarding {tile} leaves {count} tiles that improve your hand; the best discards leave {best}.", { tile: tileName(discard), count: chosen.total, best: best.total });
      const verdict = create("p", `eff-verdict ${chosen.best ? "eff-verdict-right" : "eff-verdict-wrong"}`, verdictText);

      const list = optionList(options, discard);

      // Play the discard: the rest of the hand carries on to the next turn.
      const rest = [...hand];
      rest.splice(index, 1);
      kept = sortTiles(rest);
      drawn = null;
      river = [...river, discard];
      showRiver();

      const parts: HTMLElement[] = [verdict];
      if (chosen.shanten === 0) {
        const waits = create("div", "eff-waits");
        waits.append(improvingTiles(chosen));
        parts.push(
          create("p", "eff-done eff-done-ready", t("Tenpai! Your hand is ready after {turns} discard(s), {best} of them the best. You're waiting on:", { turns: river.length, best: bestPicks })),
          waits,
          newHandButton(),
        );
      } else if (draws >= MAX_DRAWS || wall.length === 0) {
        parts.push(create("p", "eff-done", t("No tenpai within {count} draws, about as many as a real hand allows. {best} of {turns} discards were the best.", { count: MAX_DRAWS, best: bestPicks, turns: river.length })), newHandButton());
      } else {
        const draw = create("button", "eff-draw", t("Draw next tile"));
        draw.type = "button";
        draw.addEventListener("click", () => {
          drawn = wall.shift()!;
          draws += 1;
          showTurn();
        });
        parts.push(draw);
      }
      parts.push(
        create("p", "hint", t("Your hand is now colored by how good each discard is (green best, red worst); the number is how many tiles would improve it. Below, every discard, best first, with the tiles that would bring you closer (×copies you haven't seen).")),
        list,
      );
      result.replaceChildren(...parts);
      (result.querySelector<HTMLButtonElement>(".eff-draw, .eff-new-hand") ?? result).focus();
    };

    hand.forEach((tile, index) => {
      const button = renderTile(tile, () => answer(tile, index), drawn !== null && index === hand.length - 1 ? "eff-drawn" : "");
      button.dataset.tile = tile;
      handRow.append(button);
    });

    const parts: HTMLElement[] = [
      create("p", "subtitle", t("Practice tile efficiency: play this closed hand until it's ready (tenpai). Each turn, tap the tile you'd discard; the best discard keeps you closest to ready with the most tiles that improve the hand.")),
      create("p", "eff-situation", t("Turn {turn}: this hand is {away} after the best discard.", { turn, away: shantenLabel(options[0].shanten).toLowerCase() })),
      readyTrack(options[0].shanten),
      handRow,
    ];
    if (drawn) parts.push(create("p", "eff-drawn-note", t("Just drawn: {tile} (on the right).", { tile: tileName(drawn) })));
    showRiver();
    parts.push(riverRow, result);
    container.replaceChildren(...parts);
  };

  const newHandButton = () => {
    const button = create("button", "eff-new-hand", t("New hand"));
    button.type = "button";
    button.addEventListener("click", newHand);
    return button;
  };

  newHand();
}
