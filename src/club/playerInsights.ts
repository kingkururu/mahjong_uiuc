/**
 * Written notes about a player: how they compare with the club's regulars, things that stand out
 * in their results, and what to work on. Every note is backed by the player's numbers.
 */
import { language, t } from "../i18n";
import type { ClubGame } from "./clubData";
import { CLOSE_FINISH, median, opponentRecords, playerStats, RECENT_GAMES, type PlayerStats } from "./clubStats";

export type InsightKind = "overall" | "strength" | "weakness" | "observation";

export interface Insight {
  kind: InsightKind;
  text: string;
  /** Suggested way to improve, for weaknesses. */
  tip?: string;
}

/** Players with at least this many games form the club comparison group. */
export const REGULAR_GAMES = 10;
const MAX_STRENGTHS = 2;
const MAX_WEAKNESSES = 2;
const MAX_OBSERVATIONS = 3;
/** A difference in average placement worth mentioning. */
const NOTABLE_PLACEMENT_GAP = 0.3;
const MIN_HEAD_TO_HEAD_GAMES = 8;

const TIPS = {
  placement:
    t("Placement matters more than score here: 1st to 4th is an 80-point swing in club points. Aim to avoid 4th first, then to turn 2nds into 1sts."),
  first:
    t("1st is worth 40 club points more than 2nd. When you're close to 1st in the South round, it can be worth going for a bigger hand (riichi, extra dora) instead of a quick cheap win."),
  fourth:
    t("Most 4th places come from dealing into big hands. With a slow or cheap hand, fold against a riichi or a dealer who looks ready, especially when you're not the dealer yourself."),
  bust:
    t("Going below 0 usually means paying into a mangan or bigger. Once you're behind, avoid pushing marginal hands against the dealer; a small loss is far cheaper than a big one."),
};

const percent = (share: number) => `${Math.round(share * 100)}%`;
const times = (count: number) => (count === 1 ? t("1 time") : t("{count} times", { count }));
const place = (value: number) => value.toFixed(2);

/** 1st, 2nd, 3rd, 4th, ... 11th, 12th, 13th, ... 21st in English; other languages put the counter in the sentence. */
function ordinal(rank: number): string {
  if (language() !== "en") return String(rank);
  const lastTwo = rank % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${rank}th`;
  return `${rank}${["th", "st", "nd", "rd"][rank % 10] ?? "th"}`;
}

/** Share of `others` that `value` is better than (0–1). */
function shareBeaten(value: number, others: number[], lowerIsBetter: boolean): number {
  if (others.length === 0) return 0.5;
  const beaten = others.filter((other) => (lowerIsBetter ? value < other : value > other)).length;
  return beaten / others.length;
}

interface ClubBaseline {
  averagePlacements: number[];
  firstRates: number[];
  fourthRates: number[];
  bustRates: number[];
  pointsPerGame: number[];
  nearlyHigherRates: number[];
}

const baselineCache = new WeakMap<ClubGame[], Map<number, ClubBaseline>>();

/** Stats for every regular (at least `regularGames` games), computed once per set of games and minimum. */
function clubBaseline(playerKeys: string[], games: ClubGame[], regularGames: number): ClubBaseline {
  const byMinimum = baselineCache.get(games) ?? new Map<number, ClubBaseline>();
  baselineCache.set(games, byMinimum);
  const cached = byMinimum.get(regularGames);
  if (cached) return cached;
  const regulars = playerKeys.map((key) => playerStats(key, games)).filter((stats) => stats.games >= regularGames);
  const baseline: ClubBaseline = {
    averagePlacements: regulars.map((stats) => stats.averagePlacement),
    firstRates: regulars.map((stats) => stats.placementCounts[0] / stats.games),
    fourthRates: regulars.map((stats) => stats.placementCounts[3] / stats.games),
    bustRates: regulars.map((stats) => stats.bustRate),
    pointsPerGame: regulars.map((stats) => stats.totalPoints / stats.games),
    nearlyHigherRates: regulars.map((stats) => stats.nearlyHigherRate),
  };
  byMinimum.set(regularGames, baseline);
  return baseline;
}

/** Where the player ranks among the club's regulars by average placement, shown for every regular. */
function overallNote(stats: PlayerStats, baseline: ClubBaseline): Insight {
  const regulars = baseline.averagePlacements.length;
  const rank = 1 + baseline.averagePlacements.filter((other) => other < stats.averagePlacement).length;
  const othersBeaten = baseline.averagePlacements.filter((other) => other > stats.averagePlacement).length;
  const shareOfOthers = regulars > 1 ? othersBeaten / (regulars - 1) : 0;
  return {
    kind: "overall",
    text: t("Ranks {rank} of {count} regulars by average placement ({value}; the club median is {median}), better than {percent} of them.", {
      rank: ordinal(rank),
      count: regulars,
      value: place(stats.averagePlacement),
      median: place(median(baseline.averagePlacements)),
      percent: percent(shareOfOthers),
    }),
  };
}

/** A notable item with a score, so the most striking ones can be picked. */
type Candidate = Insight & { weight: number };

function comparisonNotes(stats: PlayerStats, baseline: ClubBaseline): Candidate[] {
  const notes: Candidate[] = [];
  const firstRate = stats.placementCounts[0] / stats.games;
  const fourthRate = stats.placementCounts[3] / stats.games;
  const pointsPerGame = stats.totalPoints / stats.games;

  const placementRank = shareBeaten(stats.averagePlacement, baseline.averagePlacements, true);
  if (placementRank >= 0.75) {
    notes.push({
      kind: "strength",
      weight: placementRank,
      text: t("Average placement of {value} is better than {percent} of the club's regulars.", { value: place(stats.averagePlacement), percent: percent(placementRank) }),
    });
  } else if (placementRank <= 0.25) {
    notes.push({
      kind: "weakness",
      weight: 1 - placementRank,
      text: t("Average placement of {value} is better than only {percent} of the club's regulars (the club median is {median}).", {
        value: place(stats.averagePlacement),
        percent: percent(placementRank),
        median: place(median(baseline.averagePlacements)),
      }),
      tip: TIPS.placement,
    });
  }

  const firstRank = shareBeaten(firstRate, baseline.firstRates, false);
  if (firstRank >= 0.75) {
    notes.push({
      kind: "strength",
      weight: firstRank,
      text: t("Finishes 1st in {rate} of games, more often than {percent} of regulars.", { rate: percent(firstRate), percent: percent(firstRank) }),
    });
  } else if (firstRank <= 0.25 && stats.topTwoRate >= 0.45) {
    notes.push({
      kind: "weakness",
      weight: 1 - firstRank + 0.1,
      text: t("Often in the top two ({topTwo}) but only {rate} 1st places, so many games end in 2nd.", { topTwo: percent(stats.topTwoRate), rate: percent(firstRate) }),
      tip: TIPS.first,
    });
  }

  const fourthRank = shareBeaten(fourthRate, baseline.fourthRates, true);
  if (fourthRank >= 0.75) {
    notes.push({
      kind: "strength",
      weight: fourthRank,
      text: t("Rarely finishes last: {rate} 4th places, fewer than {percent} of regulars.", { rate: percent(fourthRate), percent: percent(fourthRank) }),
    });
  } else if (fourthRank <= 0.25) {
    notes.push({
      kind: "weakness",
      weight: 1 - fourthRank + 0.15,
      text: t("Finishes 4th in {rate} of games, more than {percent} of regulars. Each 4th costs at least 35 club points.", { rate: percent(fourthRate), percent: percent(1 - fourthRank) }),
      tip: TIPS.fourth,
    });
  }

  const bustRank = shareBeaten(stats.bustRate, baseline.bustRates, true);
  if (bustRank <= 0.2 && stats.bustRate >= 0.1) {
    notes.push({
      kind: "weakness",
      weight: 1 - bustRank,
      text: t("Ends below 0 points in {rate} of games, one of the highest rates in the club.", { rate: percent(stats.bustRate) }),
      tip: TIPS.bust,
    });
  }

  const pointsRank = shareBeaten(pointsPerGame, baseline.pointsPerGame, false);
  if (pointsRank >= 0.85) {
    notes.push({
      kind: "strength",
      weight: pointsRank - 0.05,
      text: t("Earns {points} club points per game, more than {percent} of regulars.", { points: `${pointsPerGame > 0 ? "+" : ""}${pointsPerGame.toFixed(1)}`, percent: percent(pointsRank) }),
    });
  }

  if (firstRate >= 0.3 && fourthRate >= 0.25) {
    notes.push({
      kind: "observation",
      weight: 0.8,
      text: t("An all-or-nothing style: lots of 1sts ({firsts}) and lots of 4ths ({fourths}), with fewer games in the middle.", { firsts: percent(firstRate), fourths: percent(fourthRate) }),
      tip: t("When you're already in 1st late in the game, playing safer protects the +45 instead of risking a fall."),
    });
  }

  const nearlyRank = shareBeaten(stats.nearlyHigherRate, baseline.nearlyHigherRates, false);
  if (nearlyRank >= 0.75 && stats.nearlyHigherRate >= 0.15) {
    notes.push({
      kind: "observation",
      weight: nearlyRank - 0.1,
      text: t("In {rate} of games that weren't 1st, they finished within {points} of the place above, more often than most players.", {
        rate: percent(stats.nearlyHigherRate),
        points: CLOSE_FINISH.toLocaleString("en-US"),
      }),
      tip: t("Check the score gaps before the last hand (orasu). A cheap win or a tenpai payment is often enough to move up a place."),
    });
  }
  return notes;
}

function patternNotes(stats: PlayerStats): Candidate[] {
  const notes: Candidate[] = [];

  if (stats.games > RECENT_GAMES * 1.5) {
    const change = stats.averagePlacement - stats.recentAveragePlacement;
    if (Math.abs(change) >= NOTABLE_PLACEMENT_GAP) {
      notes.push({
        kind: "observation",
        weight: 0.6 + Math.abs(change),
        text:
          change > 0
            ? t("On the rise: the last {count} games average {recent}, better than {overall} overall.", { count: RECENT_GAMES, recent: place(stats.recentAveragePlacement), overall: place(stats.averagePlacement) })
            : t("In a dip: the last {count} games average {recent}, worse than {overall} overall.", { count: RECENT_GAMES, recent: place(stats.recentAveragePlacement), overall: place(stats.averagePlacement) }),
      });
    }
  }

  const firstGames = stats.byGameOfDay.find((group) => group.label === "1st game of the day");
  const laterGames = stats.byGameOfDay.filter((group) => group !== firstGames);
  const laterCount = laterGames.reduce((sum, group) => sum + group.games, 0);
  if (firstGames && firstGames.games >= 5 && laterCount >= 5) {
    const laterAverage = laterGames.reduce((sum, group) => sum + group.averagePlacement * group.games, 0) / laterCount;
    const difference = firstGames.averagePlacement - laterAverage;
    if (Math.abs(difference) >= NOTABLE_PLACEMENT_GAP) {
      notes.push({
        kind: "observation",
        weight: 0.5 + Math.abs(difference),
        text:
          difference > 0
            ? t("Warms up during a session: the first game of the day averages {first}, later games {later}.", { first: place(firstGames.averagePlacement), later: place(laterAverage) })
            : t("Starts strong: the first game of the day averages {first}, later games {later}.", { first: place(firstGames.averagePlacement), later: place(laterAverage) }),
        tip:
          difference > 0
            ? t("A slow first game is common. Playing a little more carefully until you've settled in can save a costly early 4th.")
            : t("Results drop in later games, which can be tiredness. Taking a break between games may help."),
      });
    }
  }

  const tougher = stats.byTableStrength.find((group) => group.label === "Tougher tables");
  const easier = stats.byTableStrength.find((group) => group.label === "Easier tables");
  if (tougher && easier && tougher.games >= 5 && easier.games >= 5) {
    const difference = tougher.averagePlacement - easier.averagePlacement;
    if (difference <= 0) {
      notes.push({
        kind: "strength",
        weight: 0.7,
        text: t("Plays up to strong opposition: averages {tougher} at tougher tables, no worse than at easier ones ({easier}).", { tougher: place(tougher.averagePlacement), easier: place(easier.averagePlacement) }),
      });
    } else if (difference >= 0.5) {
      notes.push({
        kind: "observation",
        weight: 0.4 + difference / 2,
        text: t("Results depend a lot on the table: {easier} at easier tables but {tougher} at tougher ones.", { easier: place(easier.averagePlacement), tougher: place(tougher.averagePlacement) }),
      });
    }
  }

  const bestDay = [...stats.byWeekday].filter((day) => day.games >= 5).sort((first, second) => first.averagePlacement - second.averagePlacement)[0];
  if (bestDay && stats.averagePlacement - bestDay.averagePlacement >= NOTABLE_PLACEMENT_GAP) {
    notes.push({
      kind: "observation",
      weight: 0.4,
      text: t("Best day of the week is {day}: {value} average over {games} games.", { day: t(bestDay.weekday), value: place(bestDay.averagePlacement), games: bestDay.games }),
    });
  }
  return notes;
}

function opponentNotes(key: string, games: ClubGame[]): Candidate[] {
  const regulars = opponentRecords(key, games).filter((record) => record.gamesTogether >= MIN_HEAD_TO_HEAD_GAMES);
  if (regulars.length === 0) return [];
  const margin = (record: (typeof regulars)[number]) => (record.finishedAbove - record.finishedBelow) / record.gamesTogether;
  const sorted = [...regulars].sort((first, second) => margin(second) - margin(first));
  const notes: Candidate[] = [];
  const best = sorted[0];
  const worst = sorted.at(-1)!;
  if (margin(best) >= 0.25) {
    notes.push({
      kind: "observation",
      weight: 0.45 + margin(best) / 2,
      text: t("Does best against {name}: placed higher {above} and lower {below} in {games} games.", {
        name: best.name,
        above: times(best.finishedAbove),
        below: times(best.finishedBelow),
        games: best.gamesTogether,
      }),
    });
  }
  if (worst !== best && margin(worst) <= -0.25) {
    notes.push({
      kind: "observation",
      weight: 0.45 + -margin(worst) / 2,
      text: t("Toughest regular opponent is {name}: placed higher {above} and lower {below} in {games} games.", {
        name: worst.name,
        above: times(worst.finishedAbove),
        below: times(worst.finishedBelow),
        games: worst.gamesTogether,
      }),
    });
  }
  return notes;
}

/**
 * The player's weakest area compared with the club, for players without a clear weakness, so
 * most players get something to work on. Null when they're at or better than the median everywhere.
 */
function weakestArea(stats: PlayerStats, baseline: ClubBaseline): Insight | null {
  const firstRate = stats.placementCounts[0] / stats.games;
  const fourthRate = stats.placementCounts[3] / stats.games;
  const areas = [
    {
      worseThanMedian: stats.averagePlacement > median(baseline.averagePlacements),
      rank: shareBeaten(stats.averagePlacement, baseline.averagePlacements, true),
      text: t("average placement ({value}; the club median is {median})", { value: place(stats.averagePlacement), median: place(median(baseline.averagePlacements)) }),
      tip: TIPS.placement,
    },
    {
      worseThanMedian: firstRate < median(baseline.firstRates),
      rank: shareBeaten(firstRate, baseline.firstRates, false),
      text: t("winning 1st place ({rate} of games; the club median is {median})", { rate: percent(firstRate), median: percent(median(baseline.firstRates)) }),
      tip: TIPS.first,
    },
    {
      worseThanMedian: fourthRate > median(baseline.fourthRates),
      rank: shareBeaten(fourthRate, baseline.fourthRates, true),
      text: t("avoiding 4th place ({rate} of games; the club median is {median})", { rate: percent(fourthRate), median: percent(median(baseline.fourthRates)) }),
      tip: TIPS.fourth,
    },
    {
      worseThanMedian: stats.bustRate > median(baseline.bustRates),
      rank: shareBeaten(stats.bustRate, baseline.bustRates, true),
      text: t("staying above 0 points (below 0 in {rate} of games; the club median is {median})", { rate: percent(stats.bustRate), median: percent(median(baseline.bustRates)) }),
      tip: TIPS.bust,
    },
  ];
  const weakest = areas.filter((area) => area.worseThanMedian).sort((first, second) => first.rank - second.rank)[0];
  return weakest ? { kind: "weakness", text: t("Most room to improve: {area}.", { area: weakest.text }), tip: weakest.tip } : null;
}

function pickTop(candidates: Candidate[], kind: InsightKind, limit: number): Insight[] {
  return candidates
    .filter((candidate) => candidate.kind === kind)
    .sort((first, second) => second.weight - first.weight)
    .slice(0, limit)
    .map(({ weight: _weight, ...insight }) => insight);
}

/** Notes for one player: where they rank overall, strengths, things to work on (with tips), then observations. */
export function playerInsights(key: string, playerKeys: string[], games: ClubGame[], regularGames = REGULAR_GAMES): Insight[] {
  const stats = playerStats(key, games);
  if (stats.games === 0) return [];
  if (stats.games < regularGames) {
    return [
      {
        kind: "observation",
        text: t("Only {games} game(s), under the {minimum}-game minimum for comparisons with the club, so there are no comparison notes.", { games: stats.games, minimum: regularGames }),
      },
    ];
  }
  const baseline = clubBaseline(playerKeys, games, regularGames);
  const candidates = [
    ...comparisonNotes(stats, baseline),
    ...patternNotes(stats),
    ...opponentNotes(key, games),
  ];
  const weaknesses = pickTop(candidates, "weakness", MAX_WEAKNESSES);
  const fallback = weaknesses.length === 0 ? weakestArea(stats, baseline) : null;
  const insights = [
    overallNote(stats, baseline),
    ...pickTop(candidates, "strength", MAX_STRENGTHS),
    ...weaknesses,
    ...(fallback ? [fallback] : []),
    ...pickTop(candidates, "observation", MAX_OBSERVATIONS),
  ];
  return insights;
}
