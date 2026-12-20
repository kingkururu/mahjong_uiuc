/**
 * Records and highlights: best and worst games, deeper per-player analysis, and week / month
 * highlights for the club.
 */
import { placements, rankedPoints, seatKey, type ClubGame } from "./clubData";
import { weekStartOf, type PlayerGame, type PlayerStats } from "./clubStats";

/** One player's result in one game, with the whole table for context. */
export interface GameResult {
  key: string;
  name: string;
  date: string;
  place: number;
  score: number;
  points: number;
  /** Everyone at the table in finishing order (including this player). */
  table: { key: string; name: string; score: number }[];
}

/** Every player's result in every game. */
export function allResults(games: ClubGame[]): GameResult[] {
  return games.flatMap((game) => {
    const scores = game.seats.map((seat) => seat.score);
    const places = placements(scores);
    const points = rankedPoints(scores);
    const table = game.seats.map((seat) => ({ key: seatKey(seat), name: seat.name, score: seat.score }));
    return game.seats.map((seat, index) => ({
      key: seatKey(seat),
      name: seat.name,
      date: game.date,
      place: places[index],
      score: seat.score,
      points: points[index],
      table,
    }));
  });
}

export type RecordMeasure = "points" | "score";

/** The best (or worst) results by club points or final score, newest first among ties. */
export function topResults(results: GameResult[], measure: RecordMeasure, best: boolean, limit: number): GameResult[] {
  const direction = best ? -1 : 1;
  return [...results]
    .sort((first, second) => direction * (first[measure] - second[measure]) || second.date.localeCompare(first.date))
    .slice(0, limit);
}

// ---- Deeper per-player analysis ----

export interface PlayerAnalysis {
  /** Club points earned from all 1sts, 2nds, 3rds, and 4ths. */
  pointsByPlace: number[];
  /** Average placement in the game right after finishing 1st / 4th (null if it never happened). */
  afterFirst: { games: number; averagePlacement: number } | null;
  afterFourth: { games: number; averagePlacement: number } | null;
  /** Average lead over 2nd when finishing 1st, and average gap to 3rd when finishing 4th. */
  winningMargin: number | null;
  losingMargin: number | null;
  /** Club points lost to 4th places compared with finishing 3rd in those games instead. */
  costOfFourths: number;
}

function averageOf(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Placements in the game right after each game finished in `place`. */
function nextGameAfter(timeline: PlayerGame[], place: number): { games: number; averagePlacement: number } | null {
  const following = timeline.filter((_, index) => index > 0 && timeline[index - 1].place === place).map((game) => game.place);
  const average = averageOf(following);
  return average === null ? null : { games: following.length, averagePlacement: average };
}

export function analyzePlayer(stats: PlayerStats): PlayerAnalysis {
  const timeline = stats.timeline;
  const pointsByPlace = [1, 2, 3, 4].map(
    (place) => Math.round(timeline.filter((game) => game.place === place).reduce((sum, game) => sum + game.points, 0) * 10) / 10,
  );
  // A 4th instead of a 3rd costs the 20-point placement difference (−35 vs −15).
  const costOfFourths = stats.placementCounts[3] * 20;
  return {
    pointsByPlace,
    afterFirst: nextGameAfter(timeline, 1),
    afterFourth: nextGameAfter(timeline, 4),
    winningMargin: averageOf(timeline.filter((game) => game.place === 1 && game.gapBelow !== null).map((game) => game.gapBelow!)),
    losingMargin: averageOf(timeline.filter((game) => game.place === 4 && game.gapAbove !== null).map((game) => game.gapAbove!)),
    costOfFourths,
  };
}

// ---- Week and month highlights ----

export type PeriodKind = "week" | "month";

/** "2026-10-12" (Monday) for a week, "2026-10" for a month. */
export function periodOf(date: string, kind: PeriodKind): string {
  return kind === "week" ? weekStartOf(date) : date.slice(0, 7);
}

/** Every week or month that has games, newest first. */
export function periodsWithGames(games: ClubGame[], kind: PeriodKind): string[] {
  return [...new Set(games.map((game) => periodOf(game.date, kind)))].sort().reverse();
}

export interface PlayerPeriod {
  key: string;
  name: string;
  games: number;
  averagePlacement: number;
  points: number;
  firsts: number;
}

export interface PeriodHighlights {
  games: number;
  players: number;
  /** Each player's results in the period, most games first. */
  table: PlayerPeriod[];
  mostGames: PlayerPeriod | null;
  /** Best average placement among players with at least `minGames` games in the period. */
  bestAverage: PlayerPeriod | null;
  mostPoints: PlayerPeriod | null;
  mostFirsts: PlayerPeriod | null;
  biggestGame: GameResult | null;
  toughestGame: GameResult | null;
}

/** What stood out in one week or month. */
export function periodHighlights(games: ClubGame[], kind: PeriodKind, period: string, minGames: number): PeriodHighlights {
  const inPeriod = games.filter((game) => periodOf(game.date, kind) === period);
  const results = allResults(inPeriod);
  const byPlayer = new Map<string, GameResult[]>();
  for (const result of results) {
    byPlayer.set(result.key, [...(byPlayer.get(result.key) ?? []), result]);
  }
  const table: PlayerPeriod[] = [...byPlayer.values()]
    .map((list) => ({
      key: list[0].key,
      name: list[0].name,
      games: list.length,
      averagePlacement: list.reduce((sum, result) => sum + result.place, 0) / list.length,
      points: Math.round(list.reduce((sum, result) => sum + result.points, 0) * 10) / 10,
      firsts: list.filter((result) => result.place === 1).length,
    }))
    .sort((first, second) => second.games - first.games || first.name.localeCompare(second.name));
  const pick = (candidates: PlayerPeriod[], compare: (first: PlayerPeriod, second: PlayerPeriod) => number) =>
    [...candidates].sort((first, second) => compare(first, second) || second.games - first.games)[0] ?? null;
  const qualified = table.filter((player) => player.games >= minGames);
  return {
    games: inPeriod.length,
    players: table.length,
    table,
    mostGames: table[0] ?? null,
    bestAverage: pick(qualified, (first, second) => first.averagePlacement - second.averagePlacement),
    mostPoints: pick(table, (first, second) => second.points - first.points),
    mostFirsts: pick(
      table.filter((player) => player.firsts > 0),
      (first, second) => second.firsts - first.firsts,
    ),
    biggestGame: topResults(results, "points", true, 1)[0] ?? null,
    toughestGame: topResults(results, "points", false, 1)[0] ?? null,
  };
}
