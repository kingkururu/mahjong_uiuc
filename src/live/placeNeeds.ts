/**
 * "What it takes": the smallest hand one player needs to pass another, by tsumo, by ron directly off
 * that player, or by ron off someone else, counting the current honba and riichi sticks.
 */
import type { Rules } from "../rules";
import { t } from "../i18n";
import { calculateScore, limitLabel, type WinType } from "../scoring";
import { winPayments, type LiveState, type SeatIndex } from "./liveGame";
import { candidateHands, type CandidateHand } from "./paymentCheck";

/** How the win happens: tsumo, ron off the player being passed, or ron off one of the other two. */
export type WinWay = "tsumo" | "direct" | "other";
export const WIN_WAYS: WinWay[] = ["tsumo", "direct", "other"];

export interface HandNeeded {
  /** The cheapest hands that are enough, e.g. ["2 han 40 fu", "1 han 70 fu"], or [] if none is. */
  hands: string[];
  /** What that hand pays before honba, e.g. "2,600", "700 / 1,300", "1,300 all". */
  payment: string;
  /**
   * How big the hand is: 1 below mangan, 2 mangan, 3 haneman, 4 baiman, 5 sanbaiman or more;
   * 0 when no hand is enough.
   */
  size: number;
}

/** Hand size from basic points (2,000 is mangan, 3,000 haneman, 4,000 baiman, 6,000 sanbaiman). */
export function handSize(basic: number): number {
  return basic < 2000 ? 1 : basic < 3000 ? 2 : basic < 4000 ? 3 : basic < 6000 ? 4 : 5;
}

export interface PassTarget {
  /** The player who wins the hand. */
  chaser: SeatIndex;
  /** The player they want to pass. */
  target: SeatIndex;
  /** How far the target is ahead of the chaser. */
  gap: number;
  needs: Record<WinWay, HandNeeded>;
}

const thousands = (value: number) => value.toLocaleString("en-US");

/** Basic points decide a hand's value, so hands with the same basic points pay the same. */
function basicPoints(hand: CandidateHand, rules: Rules): number {
  return calculateScore(hand, { isDealer: false, winType: "ron", honba: 0, riichiSticks: 0 }, rules).basicPoints;
}

/** How a hand pays before honba, written the way a score chart writes it. */
function paymentText(hand: CandidateHand, winType: WinType, winnerIsDealer: boolean, rules: Rules): string {
  const { payments } = calculateScore(hand, { isDealer: winnerIsDealer, winType, honba: 0, riichiSticks: 0 }, rules);
  if (winType === "ron") return thousands(payments[0].amount);
  if (winnerIsDealer) return t("{points} all", { points: thousands(payments[0].amount) });
  // The engine lists the dealer's payment first; charts write non-dealer / dealer.
  return `${thousands(payments[1].amount)} / ${thousands(payments[0].amount)}`;
}

/** The scores after `chaser` wins this hand in the given way. */
function scoresAfterWin(
  state: LiveState,
  chaser: SeatIndex,
  target: SeatIndex,
  way: WinWay,
  hand: CandidateHand,
  rules: Rules,
): number[] {
  const otherSeat = ([0, 1, 2, 3] as SeatIndex[]).find((seat) => seat !== chaser && seat !== target)!;
  const from = way === "tsumo" ? null : way === "direct" ? target : otherSeat;
  const event = { type: "win" as const, winner: chaser, from, han: hand.han, fu: hand.fu, yakumanCount: hand.yakumanCount };
  const payments = winPayments(event, chaser === state.dealer, state.dealer, state.honba, rules);
  const scores = state.scores.map((score, seat) => score - payments[seat]);
  scores[chaser] += payments.reduce((sum, payment) => sum + payment, 0) + state.riichiSticks * rules.riichiStickPoints;
  return scores;
}

/**
 * The smallest hand that leaves `chaser` strictly ahead of `target` (a tie isn't passing: the club
 * splits tied places). Lists every hand of that value, fewest han first.
 */
export function handNeeded(state: LiveState, chaser: SeatIndex, target: SeatIndex, way: WinWay, rules: Rules): HandNeeded {
  const winType: WinType = way === "tsumo" ? "tsumo" : "ron";
  const hands = candidateHands(winType, rules)
    .map((hand) => ({ hand, value: basicPoints(hand, rules) }))
    .sort((first, second) => first.value - second.value || first.hand.han - second.hand.han);
  const enough = hands.find(({ hand }) => {
    const scores = scoresAfterWin(state, chaser, target, way, hand, rules);
    return scores[chaser] > scores[target];
  });
  if (!enough) return { hands: [], payment: "", size: 0 };
  const sameValue = hands.filter(({ value }) => value === enough.value).map(({ hand }) => hand);
  // A limit hand reached by several han/fu combinations is just called by its limit name.
  const names = [...new Set(sameValue.map((hand) => (hand.limit ? limitLabel(hand.limit) : hand.name)))];
  return { hands: names, payment: paymentText(enough.hand, winType, chaser === state.dealer, rules), size: handSize(enough.value) };
}

function passTarget(state: LiveState, chaser: SeatIndex, target: SeatIndex, rules: Rules): PassTarget {
  const needs = Object.fromEntries(WIN_WAYS.map((way) => [way, handNeeded(state, chaser, target, way, rules)])) as Record<
    WinWay,
    HandNeeded
  >;
  return { chaser, target, gap: state.scores[target] - state.scores[chaser], needs };
}

/**
 * For `me`: what I need to pass each player at or above my score (closest first), and what each
 * player below me needs to pass me (closest first).
 */
export function whatItTakes(state: LiveState, me: SeatIndex, rules: Rules): { toPass: PassTarget[]; toPassMe: PassTarget[] } {
  const others = ([0, 1, 2, 3] as SeatIndex[]).filter((seat) => seat !== me);
  const byDistance = (first: SeatIndex, second: SeatIndex) =>
    Math.abs(state.scores[first] - state.scores[me]) - Math.abs(state.scores[second] - state.scores[me]);
  const ahead = others.filter((seat) => state.scores[seat] >= state.scores[me]).sort(byDistance);
  const behind = others.filter((seat) => state.scores[seat] < state.scores[me]).sort(byDistance);
  return {
    toPass: ahead.map((seat) => passTarget(state, me, seat, rules)),
    toPassMe: behind.map((seat) => passTarget(state, seat, me, rules)),
  };
}
