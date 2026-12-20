import { t } from "./i18n";
import type { Rules } from "./rules";

export type WinType = "ron" | "tsumo";

export interface HandValue {
  /** Han from yaku and dora. Ignored when yakumanCount > 0. */
  han: number;
  fu: number;
  /** Number of yakuman in the hand (0 for a regular hand). */
  yakumanCount: number;
}

export interface Situation {
  isDealer: boolean;
  winType: WinType;
  honba: number;
  riichiSticks: number;
}

export interface Payment {
  /** Who pays, e.g. "Discarder", "Dealer", "Each other player". */
  payer: string;
  /** Points paid by each player described by `payer`. */
  amount: number;
  /** How many players pay this amount. */
  count: number;
}

export interface ScoreResult {
  basicPoints: number;
  /** Limit hand name such as "Mangan", or null for a hand below mangan. */
  limitName: string | null;
  payments: Payment[];
  /** Everything the winner gains, including honba and riichi sticks. */
  totalGained: number;
  /** Step-by-step explanation of how the score was calculated. */
  steps: string[];
}

const MANGAN_BASIC_POINTS = 2000;
const YAKUMAN_BASIC_POINTS = 8000;

/**
 * A limit name ("Mangan", "Haneman", "2x Yakuman" …) in the chosen language. Inside the engine they
 * stay English, because code compares them; they're translated only when shown.
 */
export function limitLabel(name: string): string;
export function limitLabel(name: string | null): string | null;
export function limitLabel(name: string | null): string | null {
  if (name === null) return null;
  const multiple = name.match(/^(\d+)x Yakuman$/);
  if (multiple) return t("{count}x Yakuman", { count: multiple[1] });
  return t(name);
}

export function formatPoints(points: number): string {
  return points.toLocaleString("en-US");
}

function roundUpToHundred(points: number): number {
  return Math.ceil(points / 100) * 100;
}

/** Basic points before the dealer/non-dealer multiplier, plus the limit name. */
export function basicPoints(
  hand: HandValue,
  rules: Rules,
): { basicPoints: number; limitName: string | null; steps: string[] } {
  if (hand.yakumanCount > 0) {
    const count = rules.multipleYakuman ? hand.yakumanCount : 1;
    const limitName = count === 1 ? "Yakuman" : `${count}x Yakuman`;
    return {
      basicPoints: YAKUMAN_BASIC_POINTS * count,
      limitName,
      steps: [t("{limit}: {points} basic points", { limit: limitLabel(limitName), points: formatPoints(YAKUMAN_BASIC_POINTS * count) })],
    };
  }

  const limits: [minHan: number, name: string, points: number][] = [
    [13, "Kazoe Yakuman", 8000],
    [11, "Sanbaiman", 6000],
    [8, "Baiman", 4000],
    [6, "Haneman", 3000],
    [5, "Mangan", 2000],
  ];
  for (const [minHan, name, points] of limits) {
    if (name === "Kazoe Yakuman" && !rules.kazoeYakuman) {
      continue;
    }
    if (hand.han >= minHan) {
      return {
        basicPoints: points,
        limitName: name,
        steps: [t("{han} han is {limit}: {points} basic points (fu don't matter)", { han: hand.han, limit: limitLabel(name), points: formatPoints(points) })],
      };
    }
  }

  const raw = hand.fu * 2 ** (hand.han + 2);
  const steps = [t("{fu} fu × 2^({han} han + 2) = {points} basic points", { fu: hand.fu, han: hand.han, points: formatPoints(raw) })];
  if (raw >= MANGAN_BASIC_POINTS) {
    steps.push(t("That's over {points}, so it is capped at Mangan", { points: formatPoints(MANGAN_BASIC_POINTS) }));
    return { basicPoints: MANGAN_BASIC_POINTS, limitName: "Mangan", steps };
  }
  // 4 han 30 fu and 3 han 60 fu both give 1,920 basic points.
  if (rules.kiriageMangan && raw === 1920) {
    steps.push(t("Kiriage mangan rule: 1,920 is rounded up to Mangan (2,000)"));
    return { basicPoints: MANGAN_BASIC_POINTS, limitName: "Mangan", steps };
  }
  return { basicPoints: raw, limitName: null, steps };
}

/** Calculates who pays the winner what for a hand. */
export function calculateScore(hand: HandValue, situation: Situation, rules: Rules): ScoreResult {
  const base = basicPoints(hand, rules);
  const steps = [...base.steps];
  const { isDealer, winType, honba, riichiSticks } = situation;
  const payments: Payment[] = [];

  if (winType === "ron") {
    const multiplier = isDealer ? 6 : 4;
    const handPoints = roundUpToHundred(base.basicPoints * multiplier);
    steps.push(
      (isDealer
        ? t("Dealer ron: {basic} × {multiplier} = {points} (rounded up to the nearest 100), all paid by the discarder", {
            basic: formatPoints(base.basicPoints),
            multiplier,
            points: formatPoints(handPoints),
          })
        : t("Non-dealer ron: {basic} × {multiplier} = {points} (rounded up to the nearest 100), all paid by the discarder", {
            basic: formatPoints(base.basicPoints),
            multiplier,
            points: formatPoints(handPoints),
          })),
    );
    payments.push({ payer: "Discarder", amount: handPoints + honba * rules.honbaPoints, count: 1 });
  } else {
    const honbaEach = (honba * rules.honbaPoints) / 3;
    const dealerShare = roundUpToHundred(base.basicPoints * 2);
    if (isDealer) {
      steps.push(
        t("Dealer tsumo: each player pays {basic} × 2 = {points} (rounded up to the nearest 100)", {
          basic: formatPoints(base.basicPoints),
          points: formatPoints(dealerShare),
        }),
      );
      payments.push({ payer: "Each other player", amount: dealerShare + honbaEach, count: 3 });
    } else {
      const nonDealerShare = roundUpToHundred(base.basicPoints);
      steps.push(
        t("Non-dealer tsumo: the dealer pays {basic} × 2 = {dealer}, each non-dealer pays {basic} × 1 = {nonDealer} (rounded up to the nearest 100)", {
          basic: formatPoints(base.basicPoints),
          dealer: formatPoints(dealerShare),
          nonDealer: formatPoints(nonDealerShare),
        }),
      );
      payments.push({ payer: "Dealer", amount: dealerShare + honbaEach, count: 1 });
      payments.push({ payer: "Each non-dealer", amount: nonDealerShare + honbaEach, count: 2 });
    }
  }

  if (honba > 0) {
    steps.push(
      winType === "ron"
        ? t("{count} honba: the discarder pays {points} more", { count: honba, points: formatPoints(honba * rules.honbaPoints) })
        : t("{count} honba: each payer pays {points} more", { count: honba, points: formatPoints((honba * rules.honbaPoints) / 3) }),
    );
  }
  const stickPoints = riichiSticks * rules.riichiStickPoints;
  if (riichiSticks > 0) {
    steps.push(t("{count} riichi stick(s) on the table: the winner collects {points}", { count: riichiSticks, points: formatPoints(stickPoints) }));
  }

  const paid = payments.reduce((sum, payment) => sum + payment.amount * payment.count, 0);
  return {
    basicPoints: base.basicPoints,
    limitName: base.limitName,
    payments,
    totalGained: paid + stickPoints,
    steps,
  };
}
