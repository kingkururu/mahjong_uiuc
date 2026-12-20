/**
 * Checks typed win payments against every payment a real hand can make under the rules, so a typo
 * like 200 (no hand pays that) is caught, and a valid amount shows which hands it could be.
 */
import type { Rules } from "../rules";
import { t } from "../i18n";
import { calculateScore, limitLabel, type WinType } from "../scoring";
import type { TypedPoints } from "./liveGame";

const FU_VALUES = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];
/** Han that reach each limit (5 mangan, 6 haneman, 8 baiman, 11 sanbaiman, 13 kazoe yakuman). */
const LIMIT_HAN = [5, 6, 8, 11, 13];
const MAX_YAKUMAN = 3;

/**
 * Whether a han/fu pair can actually happen: 20 fu only comes from pinfu tsumo (2+ han with menzen
 * tsumo), and 25 fu only from chiitoitsu (2+ han, 3+ on tsumo).
 */
function isPossible(han: number, fu: number, winType: WinType): boolean {
  if (fu === 20) return winType === "tsumo" && han >= 2;
  if (fu === 25) return winType === "ron" ? han >= 2 : han >= 3;
  return true;
}

/** The payment as a key: "3900" for ron or dealer tsumo, "1000/2000" (non-dealer / dealer) for a non-dealer tsumo. */
function paymentKey(amounts: number[]): string {
  return amounts.length === 2 ? `${amounts[1]}/${amounts[0]}` : String(amounts[0]);
}

/** A hand a player can win with, by han and fu (or yakuman count), and its name. */
export interface CandidateHand {
  han: number;
  fu: number;
  yakumanCount: number;
  name: string;
  /** The limit ("Mangan", "Haneman" …, in English as the engine names it), or null below mangan. */
  limit: string | null;
}

/**
 * Every distinct hand value that can actually happen on this kind of win, from 1 han up to
 * stacked yakuman (limit hands once each).
 */
export function candidateHands(winType: WinType, rules: Rules): CandidateHand[] {
  const hands: CandidateHand[] = [];
  const limitName = (han: number, fu: number) =>
    calculateScore({ han, fu, yakumanCount: 0 }, { isDealer: false, winType, honba: 0, riichiSticks: 0 }, rules).limitName;
  for (let han = 1; han <= 4; han++) {
    for (const fu of FU_VALUES) {
      if (!isPossible(han, fu, winType)) continue;
      const limit = limitName(han, fu);
      const value = t("{han} han {fu} fu", { han, fu });
      hands.push({ han, fu, yakumanCount: 0, limit, name: limit ? `${value} (${limitLabel(limit)})` : value });
    }
  }
  for (const han of LIMIT_HAN) {
    const limit = limitName(han, 30);
    hands.push({ han, fu: 30, yakumanCount: 0, limit, name: limitLabel(limit) ?? t("{count} han", { count: han }) });
  }
  for (let count = 1; count <= (rules.multipleYakuman ? MAX_YAKUMAN : 1); count++) {
    const limit = count === 1 ? "Yakuman" : `${count}x Yakuman`;
    hands.push({ han: 13, fu: 0, yakumanCount: count, limit, name: limitLabel(limit) });
  }
  return hands;
}

const cache = new Map<string, Map<string, string[]>>();

/** Every possible payment for this kind of win, with the hands that make it. */
export function possiblePayments(winType: WinType, winnerIsDealer: boolean, rules: Rules): Map<string, string[]> {
  const cacheKey = `${winType}|${winnerIsDealer}|${JSON.stringify(rules)}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  const options = new Map<string, string[]>();
  for (const hand of candidateHands(winType, rules)) {
    const result = calculateScore(hand, { isDealer: winnerIsDealer, winType, honba: 0, riichiSticks: 0 }, rules);
    const key = paymentKey(result.payments.map((payment) => payment.amount));
    options.set(key, [...(options.get(key) ?? []), hand.name]);
  }
  cache.set(cacheKey, options);
  return options;
}

export interface PaymentCheck {
  /** Whether a real hand pays exactly this. */
  valid: boolean;
  /** Hands that make this payment (when valid). */
  hands: string[];
  /** The nearest real payments (when not valid), e.g. ["1,000 / 2,000"]. */
  suggestions: string[];
}

const format = (key: string) =>
  key
    .split("/")
    .map((amount) => Number(amount).toLocaleString("en-US"))
    .join(" / ");

/**
 * Checks typed payments. For a non-dealer tsumo, both amounts are checked together
 * (what each non-dealer pays / what the dealer pays). Honba aren't included.
 */
export function checkTypedPayment(points: TypedPoints, winType: WinType, winnerIsDealer: boolean, rules: Rules): PaymentCheck {
  const typed =
    winType === "ron"
      ? [points.ron ?? 0]
      : winnerIsDealer
        ? [points.all ?? 0]
        : [points.dealer ?? 0, points.nonDealer ?? 0];
  const key = paymentKey(typed);
  const options = possiblePayments(winType, winnerIsDealer, rules);
  const hands = options.get(key);
  if (hands) return { valid: true, hands: [...new Set(hands)], suggestions: [] };
  // Closest by total paid; for a non-dealer tsumo, by both amounts.
  const distance = (candidate: string) => {
    const amounts = candidate.split("/").map(Number);
    const target = key.split("/").map(Number);
    return amounts.reduce((sum, amount, index) => sum + Math.abs(amount - (target[index] ?? 0)), 0);
  };
  const nearest = [...options.keys()].sort((first, second) => distance(first) - distance(second));
  // Mixing up the dealer's and non-dealers' amounts is an easy slip, so a valid swapped pair comes first.
  const swapped = typed.length === 2 ? paymentKey([typed[1], typed[0]]) : null;
  const ordered = swapped && options.has(swapped) ? [swapped, ...nearest.filter((option) => option !== swapped)] : nearest;
  return { valid: false, hands: [], suggestions: ordered.slice(0, 3).map(format) };
}
