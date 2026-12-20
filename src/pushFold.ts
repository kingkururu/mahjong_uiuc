/**
 * Rules of thumb for the danger side of push or fold, used by the best-discard advisor: how often
 * pushing deals in, what a threat's hand is worth, what folding still risks, and club points (so
 * South 4 can count changes of place). The app doesn't see the other players' tiles or discards.
 */
import { CLUB_RETURN_POINTS, CLUB_UMA } from "./club/clubData";

export type HandState = "ready" | "one" | "far";
export type Turn = "early" | "middle" | "late";
export type Threat = "none" | "riichi" | "open";

/** Chance to deal in while pushing against one riichi; further from ready means more dangerous tiles to push. */
const DEAL_IN_READY: Record<Turn, number> = { early: 0.2, middle: 0.16, late: 0.1 };
const EXTRA_DEAL_IN: Record<HandState, number> = { ready: 0, one: 0.08, far: 0.12 };
/** Against open calls instead of a riichi, fewer tiles are dangerous. */
const OPEN_HAND_DANGER = 0.6;
/** With two or more threats, more tiles are dangerous. */
const TWO_THREAT_DANGER = 1.7;
/** Average value of the threat's hand: a riichi is often around 6,500 with ura dora; a dealer's 1.5×. */
const THREAT_VALUES: Record<Exclude<Threat, "none">, number> = { riichi: 6500, open: 8000 };

/** Folding isn't perfectly safe: the chance of dealing in anyway. */
export const FOLD_RISK = 0.03;

/** Club points for every seat (seats in any order): (score − 25,000) / 1,000 plus placement points, ties splitting them. */
export function clubPoints(scores: number[]): number[] {
  const order = scores.map((score, seat) => ({ score, seat })).sort((first, second) => second.score - first.score);
  const points = new Array<number>(scores.length).fill(0);
  for (const { score, seat } of order) {
    const tied = order.map((entry, rank) => ({ ...entry, rank })).filter((entry) => entry.score === score);
    const uma = tied.reduce((sum, entry) => sum + CLUB_UMA[entry.rank], 0) / tied.length;
    points[seat] = (score - CLUB_RETURN_POINTS) / 1000 + uma;
  }
  return points;
}

/** Chance of dealing in while pushing, by how far from ready, the turn, and the threat. */
export function dealInRisk(hand: HandState, turn: Turn, threat: Exclude<Threat, "none">, threats: number): number {
  let chance = DEAL_IN_READY[turn] + EXTRA_DEAL_IN[hand];
  if (threat === "open") chance *= OPEN_HAND_DANGER;
  if (threats >= 2) chance = Math.min(0.6, chance * TWO_THREAT_DANGER);
  return chance;
}

/** What dealing into the threat costs on average, rounded to 100. */
export function threatValue(threat: Exclude<Threat, "none">, isDealer: boolean): number {
  return Math.round((THREAT_VALUES[threat] * (isDealer ? 1.5 : 1)) / 100) * 100;
}
