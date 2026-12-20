/**
 * The winning tile calculator's logic: which tiles complete a hand (closed tiles plus any chi, pon, or
 * kan), how many of each are still unseen, and what the hand is worth on each by ron and by tsumo.
 */
import type { Rules } from "./rules";
import { closedTilesNeeded, isCompleteHand, scoreTileHand, type Call, type TileHand, type TileHandResult, type WinContext } from "./tileHand";
import { codeOfKind, KIND_COUNT, kindOf, type TileCode } from "./tiles";

export interface Wait {
  tile: TileCode;
  /** Copies not in your hand, your calls, or the dora indicators (other players' tiles can't be seen). */
  unseen: number;
  ron: TileHandResult;
  tsumo: TileHandResult;
}

/**
 * Every tile that completes the hand, in tile order. `closedTiles` must be the right count for the
 * calls (13, 10, 7, 4, or 1). A tile you already hold all four of can't be drawn, so it isn't a wait.
 * `context` is everything about the win except ron or tsumo.
 */
export function findWaits(
  closedTiles: TileCode[],
  calls: Call[],
  doraIndicators: TileCode[],
  context: Omit<WinContext, "winType">,
  rules: Rules,
  /** Ura dora indicators, counted when riichi wins (they're hidden until then, so not "seen"). */
  uraIndicators: TileCode[] = [],
): Wait[] {
  if (closedTiles.length !== closedTilesNeeded(calls.length)) return [];
  const seen = [...closedTiles, ...calls.flatMap((call) => call.tiles), ...doraIndicators];
  const waits: Wait[] = [];
  for (let kind = 0; kind < KIND_COUNT; kind++) {
    const tile = codeOfKind(kind);
    const unseen = 4 - seen.filter((code) => kindOf(code) === kind).length;
    // Holding all four yourself (in hand or calls) means there's no fifth to win on.
    const yours = [...closedTiles, ...calls.flatMap((call) => call.tiles)];
    if (yours.filter((code) => kindOf(code) === kind).length >= 4) continue;
    const hand: TileHand = { closedTiles, winningTile: tile, calls, doraIndicators, uraIndicators };
    if (!isCompleteHand(hand)) continue;
    waits.push({
      tile,
      unseen: Math.max(0, unseen),
      ron: scoreTileHand(hand, { ...context, winType: "ron" }, rules),
      tsumo: scoreTileHand(hand, { ...context, winType: "tsumo" }, rules),
    });
  }
  return waits;
}
