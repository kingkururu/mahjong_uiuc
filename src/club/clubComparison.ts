/**
 * Stats that can be compared between players: the club comparison on a player's page, the full
 * player table, and the side-by-side comparison all use this one list.
 */
import { t } from "../i18n";
import { placements, rankedPoints, seatKey, type ClubGame } from "./clubData";
import { BIG_WIN_SCORE, CLOSE_FINISH, median, MIN_UPSET_MEETINGS, playerStats, RECENT_GAMES, upsetRate, type PlayerStats } from "./clubStats";

export type MetricFormat = "placement" | "points" | "points-plain" | "score" | "percent" | "count" | "spread" | "rating";

/** Whether a higher value is better, lower is better, or neither (e.g. 2nd-place rate). */
export type MetricDirection = "higher" | "lower" | "neutral";

export interface Metric {
  id: string;
  label: string;
  /** Short column heading for tables. */
  short: string;
  format: MetricFormat;
  direction: MetricDirection;
  description: string;
  /** The player's value, or null if it doesn't apply (e.g. recent form with few games). */
  value: (stats: PlayerStats) => number | null;
}

const rate = (stats: PlayerStats, place: number) => stats.placementCounts[place - 1] / stats.games;

export const METRICS: Metric[] = [
  { id: "games", label: t("Games played"), short: t("Games"), format: "count", direction: "neutral", description: t("Ranked games played."), value: (stats) => stats.games },
  { id: "rating", label: t("Rating"), short: t("Rating"), format: "rating", direction: "higher", description: t("The club site's Rate after these games, taken from the club site."), value: (stats) => stats.rating },
  { id: "upset-rate", label: t("Above stronger players"), short: t("Upsets"), format: "percent", direction: "higher", description: t("How often they finished above an opponent rated higher than them (at least {count} meetings).", { count: MIN_UPSET_MEETINGS }), value: upsetRate },
  { id: "opponent-rating", label: t("Opponents' rating"), short: t("Opp. rating"), format: "rating", direction: "neutral", description: t("Average rating of the opponents faced: higher means tougher tables."), value: (stats) => stats.opponentRating },
  { id: "average-placement", label: t("Average placement"), short: t("Avg place"), format: "placement", direction: "lower", description: t("Average finishing place; 2.50 is the middle."), value: (stats) => stats.averagePlacement },
  { id: "points-per-game", label: t("Club points per game"), short: t("Pts/game"), format: "points", direction: "higher", description: t("Average club points earned each game."), value: (stats) => stats.totalPoints / stats.games },
  { id: "points", label: t("Total club points"), short: t("Points"), format: "points", direction: "higher", description: t("All club points earned."), value: (stats) => stats.totalPoints },
  { id: "first-rate", label: t("1st place"), short: t("1st"), format: "percent", direction: "higher", description: t("Share of games finished 1st."), value: (stats) => rate(stats, 1) },
  { id: "second-rate", label: t("2nd place"), short: t("2nd"), format: "percent", direction: "neutral", description: t("Share of games finished 2nd."), value: (stats) => rate(stats, 2) },
  { id: "third-rate", label: t("3rd place"), short: t("3rd"), format: "percent", direction: "neutral", description: t("Share of games finished 3rd."), value: (stats) => rate(stats, 3) },
  { id: "fourth-rate", label: t("4th place"), short: t("4th"), format: "percent", direction: "lower", description: t("Share of games finished last."), value: (stats) => rate(stats, 4) },
  { id: "top-two-rate", label: t("1st or 2nd"), short: t("Top 2"), format: "percent", direction: "higher", description: t("Share of games finished in the top two."), value: (stats) => stats.topTwoRate },
  { id: "average-score", label: t("Average final score"), short: t("Avg score"), format: "score", direction: "higher", description: t("Average points on the table at the end of a game."), value: (stats) => stats.averageScore },
  { id: "bust-rate", label: t("Ended below 0"), short: t("Below 0"), format: "percent", direction: "lower", description: t("Share of games ending with negative points."), value: (stats) => stats.bustRate },
  { id: "big-win-rate", label: t("Finished {count}k+", { count: BIG_WIN_SCORE / 1000 }), short: `${BIG_WIN_SCORE / 1000}k+`, format: "percent", direction: "higher", description: t("Share of games ending with {score} or more.", { score: BIG_WIN_SCORE.toLocaleString("en-US") }), value: (stats) => stats.bigWinRate },
  { id: "nearly-higher", label: t("Nearly placed higher"), short: t("Near up"), format: "percent", direction: "neutral", description: t("Games within {points} of the place above (not counting 1sts).", { points: CLOSE_FINISH.toLocaleString("en-US") }), value: (stats) => stats.nearlyHigherRate },
  { id: "recent-form", label: t("Last {count} games", { count: RECENT_GAMES }), short: t("Form"), format: "placement", direction: "lower", description: t("Average placement over the last {count} games.", { count: RECENT_GAMES }), value: (stats) => (stats.games >= RECENT_GAMES ? stats.recentAveragePlacement : null) },
  { id: "spread", label: t("Placement std. dev."), short: t("Place SD"), format: "spread", direction: "lower", description: t("Standard deviation of placement: how far a typical game lands from the player's average place. Lower is steadier."), value: (stats) => stats.placementSpread },
  { id: "score-sd", label: t("Final score std. dev."), short: t("Score SD"), format: "score", direction: "lower", description: t("Standard deviation of final score: how far a typical game's score lands from the player's average score. Lower is steadier."), value: (stats) => stats.scoreSpread },
  { id: "points-sd", label: t("Club points std. dev."), short: t("Pts SD"), format: "points-plain", direction: "lower", description: t("Standard deviation of club points per game. Lower is steadier."), value: (stats) => stats.pointsSpread },
  { id: "streak-without-fourth", label: t("Longest run without 4th"), short: t("No-4th run"), format: "count", direction: "higher", description: t("Most games in a row without finishing last."), value: (stats) => stats.longestStreakWithoutLast },
];

export function findMetric(id: string): Metric {
  const metric = METRICS.find((candidate) => candidate.id === id);
  if (!metric) throw new Error(`Unknown metric: ${id}`);
  return metric;
}

/** Whether `first` is better than `second` for this metric (false for neutral metrics or ties). */
export function isBetter(metric: Metric, first: number, second: number): boolean {
  if (metric.direction === "higher") return first > second;
  if (metric.direction === "lower") return first < second;
  return false;
}

export interface PlayerRow {
  key: string;
  name: string;
  stats: PlayerStats;
}

const rowCache = new WeakMap<ClubGame[], Map<string, PlayerRow>>();

/** Stats for every player with at least one game, computed once per set of games. */
export function playerRows(players: { key: string; name: string }[], games: ClubGame[]): PlayerRow[] {
  let cache = rowCache.get(games);
  if (!cache) {
    cache = new Map();
    rowCache.set(games, cache);
  }
  const rows: PlayerRow[] = [];
  for (const player of players) {
    let row = cache.get(player.key);
    if (!row || row.name !== player.name) {
      row = { ...player, stats: playerStats(player.key, games) };
      cache.set(player.key, row);
    }
    if (row.stats.games > 0) rows.push(row);
  }
  return rows;
}

/**
 * Where a value ranks among other players: the share of them it is better than (0–1),
 * counting ties as half. Null for neutral metrics or when there's nobody to compare with.
 */
export function shareBetterThan(metric: Metric, value: number, others: number[]): number | null {
  if (metric.direction === "neutral" || others.length === 0) return null;
  let score = 0;
  for (const other of others) {
    if (isBetter(metric, value, other)) score += 1;
    else if (value === other) score += 0.5;
  }
  return score / others.length;
}

export interface ClubComparison {
  metric: Metric;
  value: number;
  /** Median among the club's regulars. */
  clubMedian: number;
  /** Share of regulars this player is better than, or null for neutral metrics. */
  betterThan: number | null;
}

/** How a player compares with the regulars (players with `minGames`+ games) on every metric. */
export function compareWithClub(key: string, rows: PlayerRow[], minGames: number): ClubComparison[] {
  const player = rows.find((row) => row.key === key);
  if (!player) return [];
  const regulars = rows.filter((row) => row.key !== key && row.stats.games >= minGames);
  const comparisons: ClubComparison[] = [];
  for (const metric of METRICS) {
    const value = metric.value(player.stats);
    if (value === null) continue;
    const others = regulars.map((row) => metric.value(row.stats)).filter((other): other is number => other !== null);
    if (others.length === 0) continue;
    comparisons.push({ metric, value, clubMedian: median(others), betterThan: shareBetterThan(metric, value, others) });
  }
  return comparisons;
}

export interface SharedGame {
  date: string;
  firstPlace: number;
  firstScore: number;
  secondPlace: number;
  secondScore: number;
}

export interface HeadToHead {
  games: SharedGame[];
  firstAbove: number;
  secondAbove: number;
  firstAveragePlacement: number;
  secondAveragePlacement: number;
  firstPoints: number;
  secondPoints: number;
}

/** Every game two players played at the same table, newest first, and their record against each other. */
export function headToHead(firstKey: string, secondKey: string, games: ClubGame[]): HeadToHead {
  const shared: SharedGame[] = [];
  let firstPoints = 0;
  let secondPoints = 0;
  for (const game of games) {
    const firstIndex = game.seats.findIndex((seat) => seatKey(seat) === firstKey);
    const secondIndex = game.seats.findIndex((seat) => seatKey(seat) === secondKey);
    if (firstIndex === -1 || secondIndex === -1) continue;
    const scores = game.seats.map((seat) => seat.score);
    const places = placements(scores);
    const points = rankedPoints(scores);
    firstPoints += points[firstIndex];
    secondPoints += points[secondIndex];
    shared.push({
      date: game.date,
      firstPlace: places[firstIndex],
      firstScore: scores[firstIndex],
      secondPlace: places[secondIndex],
      secondScore: scores[secondIndex],
    });
  }
  shared.sort((first, second) => second.date.localeCompare(first.date));
  const averageOf = (values: number[]) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);
  return {
    games: shared,
    firstAbove: shared.filter((game) => game.firstPlace < game.secondPlace).length,
    secondAbove: shared.filter((game) => game.secondPlace < game.firstPlace).length,
    firstAveragePlacement: averageOf(shared.map((game) => game.firstPlace)),
    secondAveragePlacement: averageOf(shared.map((game) => game.secondPlace)),
    firstPoints: Math.round(firstPoints * 10) / 10,
    secondPoints: Math.round(secondPoints * 10) / 10,
  };
}

// ---- Distributions ----

export interface HistogramBin {
  /** Inclusive lower edge. */
  from: number;
  /** Exclusive upper edge (the last bin also includes its upper edge). */
  to: number;
  /** Names of the players (or count of items) in this bin. */
  items: string[];
}

/** A round step size giving roughly `targetBins` bins across `range`. */
export function niceBinWidth(range: number, targetBins: number): number {
  if (range <= 0) return 1;
  const rough = range / targetBins;
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((step) => step >= rough)!;
}

/**
 * Splits labeled values into equal-width bins with round edges. `width` can be fixed
 * (e.g. 5,000 for scores); otherwise about `targetBins` bins are used.
 */
export function histogram(values: { label: string; value: number }[], targetBins = 10, width?: number): HistogramBin[] {
  if (values.length === 0) return [];
  const numbers = values.map((entry) => entry.value);
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  const binWidth = width ?? niceBinWidth(max - min, targetBins);
  // Round edges to avoid floating-point noise like 0.30000000000000004.
  const round = (value: number) => Math.round(value * 1e9) / 1e9;
  const start = round(Math.floor(min / binWidth) * binWidth);
  const count = Math.max(1, Math.floor(round((max - start) / binWidth)) + 1);
  const bins: HistogramBin[] = Array.from({ length: count }, (_, index) => ({
    from: round(start + index * binWidth),
    to: round(start + (index + 1) * binWidth),
    items: [],
  }));
  for (const { label, value } of values) {
    const index = Math.min(count - 1, Math.floor(round((value - start) / binWidth)));
    bins[index].items.push(label);
  }
  return bins;
}

/** Index of the bin a value falls in, or -1. */
export function binIndexOf(bins: HistogramBin[], value: number): number {
  return bins.findIndex((bin, index) => value >= bin.from && (value < bin.to || index === bins.length - 1));
}
