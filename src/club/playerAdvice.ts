/**
 * Advice from a player's own history: the situations where they place better or worse than their
 * own average (game of the day, day of the week, table strength, right after a 1st or 4th, and
 * specific opponents), with a tip for each weak spot.
 */
import { t } from "../i18n";
import type { ClubGame } from "./clubData";
import { opponentRecords, playerStats, type PlayerGame } from "./clubStats";

export interface AdviceItem {
  /** Stable id for the situation, e.g. "game-of-day-1" or "opponent-<key>". */
  id: string;
  /** The situation on its own, e.g. "On Fridays" (for a heading next to a chart of the numbers). */
  situation: string;
  text: string;
  games: number;
  averagePlacement: number;
  /** How to do better, for weak spots. */
  tip?: string;
  /** Whether the gap could just be luck. */
  luck: LuckCheck;
}

export type LuckVerdict = "likely-real" | "might-be-real" | "could-be-luck";

export interface LuckCheck {
  verdict: LuckVerdict;
  /** How often a gap at least this big would appear by chance (two-sided, 0–1). */
  chance: number;
  text: string;
}

export interface PlayerAdvice {
  overall: number;
  /** Situations where the player places better than their own average, biggest gap first. */
  stronger: AdviceItem[];
  /** Situations where they place worse, biggest gap first. */
  weaker: AdviceItem[];
}

/** A situation needs this many games before it can count. */
export const MIN_SITUATION_GAMES = 5;
const MIN_OPPONENT_GAMES = 8;
/** A difference in average placement (in places) worth pointing out. */
const NOTABLE_GAP = 0.3;
/** "Tougher" and "easier" tables only count when their opponents really differ by this much. */
const MIN_TABLE_STRENGTH_GAP = 0.2;
const MAX_ITEMS = 3;

interface Situation {
  id: string;
  /** How the situation reads at the start of a sentence, e.g. "On Fridays". */
  label: string;
  games: number;
  averagePlacement: number;
  /** Tip for when the player does worse here. */
  tip: string;
  minimumGames?: number;
}

/**
 * Gaps at least this many standard errors from the player's average count as likely real or might
 * be real. Strict on purpose: Advice tests many situations and shows the biggest gaps, which
 * favors flukes.
 */
const LIKELY_REAL_Z = 2.5;
const MIGHT_BE_REAL_Z = 1.5;

/** Standard normal cumulative distribution (Abramowitz and Stegun 7.1.26, error under 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const k = 1 / (1 + 0.3275911 * x);
  const erf = 1 - k * (0.254829592 + k * (-0.284496736 + k * (1.421413741 + k * (-1.453152027 + k * 1.061405429)))) * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/**
 * Could this situation's gap be luck? If the player's placements were shuffled at random, a group
 * of `games` of their `total` games would average `overall` give or take a standard error of
 * spread / sqrt(games), shrunk because the group is part of the whole (finite population
 * correction). The chance is how often a gap at least this big appears that way.
 */
export function luckCheck(situation: { games: number; averagePlacement: number }, overall: number, spread: number, total: number): LuckCheck {
  const { games } = situation;
  const standardError = games >= total || spread === 0 ? 0 : (spread / Math.sqrt(games)) * Math.sqrt((total - games) / (total - 1));
  const z = standardError === 0 ? 0 : Math.abs(situation.averagePlacement - overall) / standardError;
  const chance = Math.min(1, 2 * (1 - normalCdf(z)));
  const odds = Math.max(2, Math.round(1 / Math.max(chance, 1e-9)));
  if (z >= LIKELY_REAL_Z) {
    return {
      verdict: "likely-real",
      chance,
      text:
        odds > 1000
          ? t("Likely a real pattern: a gap this big would happen by chance less than 1 in 1,000 times.")
          : t("Likely a real pattern: a gap this big would happen by chance only about 1 in {odds} times.", { odds }),
    };
  }
  if (z >= MIGHT_BE_REAL_Z) {
    return { verdict: "might-be-real", chance, text: t("Might be real: a gap this big happens by chance about 1 in {odds} times over {games} games.", { odds, games }) };
  }
  return { verdict: "could-be-luck", chance, text: t("Could be luck: a gap this big happens by chance about 1 in {odds} times over {games} games.", { odds, games }) };
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const place = (value: number) => value.toFixed(2);

function gameOfDaySituations(played: PlayerGame[]): Situation[] {
  const groups: [number, string, (game: PlayerGame) => boolean, string][] = [
    [
      1,
      t("In the first game of the day"),
      (game) => game.gameOfDay === 1,
      t("Your first game tends to go worst. Play a little more carefully until you've settled in: fold more readily against an early riichi."),
    ],
    [2, t("In the 2nd game of the day"), (game) => game.gameOfDay === 2, t("Take a short break between games and check the table's scores before each hand.")],
    [3, t("In the 3rd game of the day"), (game) => game.gameOfDay === 3, t("Results slip later in a session, which can be tiredness. A break before a third game may help.")],
    [
      4,
      t("In the 4th game of the day or later"),
      (game) => game.gameOfDay >= 4,
      t("Long sessions cost you places. Consider stopping after three games, or taking a longer break first."),
    ],
  ];
  return groups.map(([number, label, matches, tip]) => {
    const games = played.filter(matches);
    return { id: `game-of-day-${number}`, label, games: games.length, averagePlacement: games.length ? average(games.map((game) => game.place)) : 0, tip };
  });
}

function afterResultSituations(played: PlayerGame[]): Situation[] {
  const after = (previousPlace: number) => played.filter((_, index) => index > 0 && played[index - 1].place === previousPlace);
  const afterFirst = after(1);
  const afterFourth = after(4);
  return [
    {
      id: "after-1st",
      label: t("Right after a 1st"),
      games: afterFirst.length,
      averagePlacement: afterFirst.length ? average(afterFirst.map((game) => game.place)) : 0,
      tip: t("A win can make you loosen up. Keep the same careful defense in the next game."),
    },
    {
      id: "after-4th",
      label: t("Right after a 4th"),
      games: afterFourth.length,
      averagePlacement: afterFourth.length ? average(afterFourth.map((game) => game.place)) : 0,
      tip: t("A 4th tends to carry into the next game. Take a short break, and avoid forcing big hands to win the points back."),
    },
  ];
}

export function playerAdvice(key: string, games: ClubGame[]): PlayerAdvice {
  const stats = playerStats(key, games);
  if (stats.games === 0) return { overall: 0, stronger: [], weaker: [] };
  const played = stats.timeline;
  const overall = stats.averagePlacement;

  const situations: Situation[] = [...gameOfDaySituations(played), ...afterResultSituations(played)];

  for (const day of stats.byWeekday) {
    situations.push({
      id: `weekday-${day.weekday}`,
      label: t("On {day}", { day: t(day.weekday) }),
      games: day.games,
      averagePlacement: day.averagePlacement,
      tip: t("Results on this day are weaker. Notice who usually plays then and how long those sessions run."),
    });
  }

  const tougher = stats.byTableStrength.find((group) => group.label === "Tougher tables");
  const easier = stats.byTableStrength.find((group) => group.label === "Easier tables");
  if (tougher && easier && easier.opponentsAverage - tougher.opponentsAverage >= MIN_TABLE_STRENGTH_GAP) {
    situations.push(
      {
        id: "table-tougher",
        label: t("At tougher tables"),
        games: tougher.games,
        averagePlacement: tougher.averagePlacement,
        tip: t("Against strong players, aim to avoid 4th rather than win big: fold more against riichi and take cheap, fast wins."),
      },
      {
        id: "table-easier",
        label: t("At easier tables"),
        games: easier.games,
        averagePlacement: easier.averagePlacement,
        tip: t("At easier tables, push for value: riichi more and go for bigger hands, since others deal in more often."),
      },
    );
  }

  for (const record of opponentRecords(key, games)) {
    situations.push({
      id: `opponent-${record.key}`,
      label: t("When {name} is at the table", { name: record.name }),
      games: record.gamesTogether,
      averagePlacement: record.averagePlacement,
      tip: t("Look through your games together under Who they play with: how {name} wins against you is worth noticing.", { name: record.name }),
      minimumGames: MIN_OPPONENT_GAMES,
    });
  }

  // A situation needs enough games, and can't be every game the player played.
  const counted = situations.filter((situation) => situation.games >= (situation.minimumGames ?? MIN_SITUATION_GAMES) && situation.games < stats.games);
  const toItem = (situation: Situation, withTip: boolean): AdviceItem => ({
    id: situation.id,
    situation: situation.label,
    text: t("{situation}: average placement {value} over {games} games, vs {overall} overall.", {
      situation: situation.label,
      value: place(situation.averagePlacement),
      games: situation.games,
      overall: place(overall),
    }),
    games: situation.games,
    averagePlacement: situation.averagePlacement,
    ...(withTip ? { tip: situation.tip } : {}),
    luck: luckCheck(situation, overall, stats.placementSpread, stats.games),
  });
  const gap = (situation: Situation) => situation.averagePlacement - overall;
  const byGapThenGames = (first: Situation, second: Situation) => Math.abs(gap(second)) - Math.abs(gap(first)) || second.games - first.games;

  return {
    overall,
    stronger: counted
      .filter((situation) => gap(situation) <= -NOTABLE_GAP)
      .sort(byGapThenGames)
      .slice(0, MAX_ITEMS)
      .map((situation) => toItem(situation, false)),
    weaker: counted
      .filter((situation) => gap(situation) >= NOTABLE_GAP)
      .sort(byGapThenGames)
      .slice(0, MAX_ITEMS)
      .map((situation) => toItem(situation, true)),
  };
}
