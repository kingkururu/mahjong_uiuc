/**
 * Then vs now: a player compared with themselves, between two stretches of their own games (their
 * first games against their most recent, or one month against another).
 */
import { t } from "../i18n";
import { standardDeviation, type PlayerGame } from "./clubStats";
import { normalCdf, type LuckCheck } from "./playerAdvice";
import type { RatingPoint } from "./ratings";

/** Fewest games on each side for a comparison worth showing. */
export const MIN_PERIOD_GAMES = 2;
/** Games on each side when comparing first and recent games, if the player has enough. */
export const DEFAULT_PERIOD_GAMES = 10;
/**
 * One planned comparison (not the biggest of many, as in Advice), so the usual 95% line counts as
 * likely real, and one standard error as might be real.
 */
const LIKELY_REAL_Z = 1.96;
const MIGHT_BE_REAL_Z = 1;

export interface PeriodSummary {
  games: number;
  firstDate: string;
  lastDate: string;
  averagePlacement: number;
  firstRate: number;
  lastRate: number;
  topTwoRate: number;
  averageScore: number;
  pointsPerGame: number;
  /** Standard deviation of placements (lower is steadier). */
  placementSpread: number;
  /** Club rating after the period's last game (null when unknown). */
  ratingAtEnd: number | null;
}

export interface StatChange {
  id: "averagePlacement" | "firstRate" | "lastRate" | "topTwoRate" | "averageScore" | "pointsPerGame" | "placementSpread" | "ratingAtEnd";
  then: number;
  now: number;
  /** Whether "now" is better, worse, or about the same as "then". */
  direction: "better" | "worse" | "same";
}

/** Stats where a lower number is better. */
export const LOWER_IS_BETTER_STATS = new Set<StatChange["id"]>(["averagePlacement", "lastRate", "placementSpread"]);
/** Changes smaller than this count as about the same. */
const SAME_WITHIN: Record<StatChange["id"], number> = {
  averagePlacement: 0.05,
  firstRate: 0.01,
  lastRate: 0.01,
  topTwoRate: 0.01,
  averageScore: 500,
  pointsPerGame: 0.5,
  placementSpread: 0.05,
  ratingAtEnd: 5,
};

const average = (values: number[]) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);

export function summarizePeriod(games: PlayerGame[], ratingHistory: RatingPoint[]): PeriodSummary {
  const count = Math.max(1, games.length);
  const lastDate = games.at(-1)?.date ?? "";
  const ratingPoint = ratingHistory.filter((point) => point.date <= lastDate).at(-1);
  return {
    games: games.length,
    firstDate: games[0]?.date ?? "",
    lastDate,
    averagePlacement: average(games.map((game) => game.place)),
    firstRate: games.filter((game) => game.place === 1).length / count,
    lastRate: games.filter((game) => game.place === 4).length / count,
    topTwoRate: games.filter((game) => game.place <= 2).length / count,
    averageScore: average(games.map((game) => game.score)),
    pointsPerGame: average(games.map((game) => game.points)),
    placementSpread: standardDeviation(games.map((game) => game.place)),
    ratingAtEnd: ratingPoint?.rating ?? null,
  };
}

/** Each stat then and now, and whether it got better. */
export function statChanges(then: PeriodSummary, now: PeriodSummary): StatChange[] {
  const ids: StatChange["id"][] = ["averagePlacement", "firstRate", "lastRate", "topTwoRate", "averageScore", "pointsPerGame", "placementSpread", "ratingAtEnd"];
  return ids.flatMap((id) => {
    const before = then[id];
    const after = now[id];
    if (before === null || after === null) return [];
    const difference = LOWER_IS_BETTER_STATS.has(id) ? before - after : after - before;
    const direction = Math.abs(difference) < SAME_WITHIN[id] ? "same" : difference > 0 ? "better" : "worse";
    return [{ id, then: before, now: after, direction }];
  });
}

/** Games per side for "first vs recent": 10 when there are at least 20 games, else half of them. */
export function defaultPeriodSize(totalGames: number): number {
  return Math.min(DEFAULT_PERIOD_GAMES, Math.floor(totalGames / 2));
}

/** The first and the most recent `size` games (oldest first in each), never overlapping. */
export function firstAndRecent(played: PlayerGame[], size: number): { then: PlayerGame[]; now: PlayerGame[] } {
  const each = Math.min(size, Math.floor(played.length / 2));
  return { then: played.slice(0, each), now: played.slice(played.length - each) };
}

/** Months ("2026-09") the player has games in, oldest first. */
export function monthsPlayed(played: PlayerGame[]): string[] {
  return [...new Set(played.map((game) => game.date.slice(0, 7)))].sort();
}

export function gamesInMonth(played: PlayerGame[], month: string): PlayerGame[] {
  return played.filter((game) => game.date.startsWith(month));
}

/**
 * Could the change in average placement be luck? If the player's placements were dealt at random
 * between the two periods, the difference would be about 0, give or take
 * spread × √(1/then + 1/now), where spread is the player's usual game-to-game spread.
 */
export function changeLuck(then: PlayerGame[], now: PlayerGame[], spread: number): LuckCheck {
  const standardError = spread * Math.sqrt(1 / Math.max(1, then.length) + 1 / Math.max(1, now.length));
  const gap = Math.abs(average(then.map((game) => game.place)) - average(now.map((game) => game.place)));
  const z = standardError === 0 ? 0 : gap / standardError;
  const chance = Math.min(1, 2 * (1 - normalCdf(z)));
  const odds = Math.max(2, Math.round(1 / Math.max(chance, 1e-9)));
  if (z >= LIKELY_REAL_Z) {
    return {
      verdict: "likely-real",
      chance,
      text:
        odds > 1000
          ? t("Likely a real change: a difference this big would happen by chance less than 1 in 1,000 times.")
          : t("Likely a real change: a difference this big would happen by chance only about 1 in {odds} times.", { odds }),
    };
  }
  if (z >= MIGHT_BE_REAL_Z) {
    return { verdict: "might-be-real", chance, text: t("Might be a real change: a difference this big happens by chance about 1 in {odds} times.", { odds }) };
  }
  return { verdict: "could-be-luck", chance, text: t("Could be luck: a difference this big happens by chance about 1 in {odds} times.", { odds }) };
}
