/** Statistics computed from imported club games. */
import { t } from "../i18n";
import { placements, rankedPoints, seatKey, type ClubGame } from "./clubData";
import { averageOpponentRating, clubRatings, START_RATING, type RatingPoint, type Versus } from "./ratings";

/** One game from a single player's point of view. */
export interface PlayerGame {
  date: string;
  /** 1 for the player's first game that day, 2 for the second, and so on. */
  gameOfDay: number;
  place: number;
  score: number;
  points: number;
  /** Points behind the player one place up (null when 1st) and ahead of the one below (null when 4th). */
  gapAbove: number | null;
  gapBelow: number | null;
  /** Position on the player's own page (0 = newest), used to order games on the same day. */
  pageRow: number | null;
  /** The other three players at the table. */
  opponents: { key: string; name: string; place: number; score: number }[];
}

export interface PlayerStats {
  games: number;
  /** Club rating (Elo-style, starting at 1500) after all these games. */
  rating: number;
  /** The rating after each game, oldest first. */
  ratingHistory: RatingPoint[];
  /** The average rating of the opponents faced: how tough the tables were. */
  opponentRating: number | null;
  /** Meetings with opponents rated higher, and lower, before the game. */
  versusStronger: Versus;
  versusWeaker: Versus;
  /** Games finished 1st, 2nd, 3rd, 4th (tied players share the better place). */
  placementCounts: [number, number, number, number];
  averagePlacement: number;
  averageScore: number;
  totalPoints: number;
  /** Share of games finished 1st or 2nd. */
  topTwoRate: number;
  /** Share of games ending below zero points. */
  bustRate: number;
  best: PlayerGame | null;
  worst: PlayerGame | null;
  /** Most games in a row without finishing 4th. */
  longestStreakWithoutLast: number;
  /** Average placement over the most recent games (up to RECENT_GAMES). */
  recentAveragePlacement: number;
  longestFirstStreak: number;
  longestLastStreak: number;
  /** Games since the last 4th place. */
  currentRunWithoutLast: number;
  /** Average final score in games finished 1st, 2nd, 3rd, 4th (null if never). */
  averageScoreByPlace: (number | null)[];
  /** Share of games finished with 50,000 or more. */
  bigWinRate: number;
  /** Of games not finished 1st: share within CLOSE_FINISH points of the place above. */
  nearlyHigherRate: number;
  /** Of games not finished 4th: share within CLOSE_FINISH points of the place below. */
  nearlyLowerRate: number;
  /** Average placement over the last (up to) RECENT_GAMES games, after each game. */
  rollingPlacement: number[];
  /** Games per week (weeks start on Monday), oldest first. */
  byWeek: { weekStart: string; games: number; averagePlacement: number }[];
  /** Average placement in the 1st, 2nd, 3rd, and 4th-or-later game of a day. */
  byGameOfDay: { label: string; games: number; averagePlacement: number }[];
  /** Average placement against tougher, middle, and easier tables (by opponents' own averages). */
  byTableStrength: { label: string; games: number; averagePlacement: number; opponentsAverage: number }[];
  /** How much placements vary from game to game (standard deviation; lower is steadier). */
  placementSpread: number;
  /** Standard deviation of final scores. */
  scoreSpread: number;
  /** Standard deviation of club points per game. */
  pointsSpread: number;
  /** Count of final scores in each SCORE_BUCKETS range. */
  scoreBuckets: { label: string; games: number }[];
  /** Games, average placement, and club points per calendar month ("2026-09"), oldest first. */
  byMonth: { month: string; games: number; averagePlacement: number; points: number }[];
  /** Oldest first, with a running points total. */
  timeline: (PlayerGame & { runningPoints: number })[];
  byWeekday: { weekday: string; games: number; averagePlacement: number }[];
}

export interface OpponentRecord {
  key: string;
  name: string;
  gamesTogether: number;
  /** This player's average placement in games with the opponent. */
  averagePlacement: number;
  /** The opponent's average placement in those games. */
  opponentAveragePlacement: number;
  /** Games where this player finished above / below the opponent. */
  finishedAbove: number;
  finishedBelow: number;
  /** This player's points in games with the opponent. */
  points: number;
}

export interface PairRecord {
  firstName: string;
  secondName: string;
  gamesTogether: number;
  /** Games where the first player finished above / below the second. */
  firstAbove: number;
  secondAbove: number;
}

export const RECENT_GAMES = 10;
/** Final-score ranges for the score distribution: [label, lowest score in the range]. */
export const SCORE_BUCKETS: [label: string, from: number][] = [
  ["Below 0", -Infinity],
  ["0–10k", 0],
  ["10–20k", 10000],
  ["20–30k", 20000],
  ["30–40k", 30000],
  ["40–50k", 40000],
  ["50k+", 50000],
];
export const CLOSE_FINISH = 2000;
export const BIG_WIN_SCORE = 50000;
/** Opponents with fewer games than this count as average (2.50) when judging table strength. */
const MIN_GAMES_FOR_STRENGTH = 5;
/** Indexed by Date.getUTCDay(), so Sunday comes first. */
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAYS_MONDAY_FIRST = [...WEEKDAYS.slice(1), WEEKDAYS[0]];

/** Population standard deviation: the typical distance from the average (its square is the variance). */
export function standardDeviation(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

/** The middle value (average of the two middle values for an even count). */
export function median(values: number[]): number {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const average = (values: number[]) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);

/** The games a player was in, oldest first, from their point of view. */
export function gamesFor(playerKey: string, games: ClubGame[]): PlayerGame[] {
  const result: PlayerGame[] = [];
  for (const game of games) {
    const index = game.seats.findIndex((seat) => seatKey(seat) === playerKey);
    if (index === -1) continue;
    const scores = game.seats.map((seat) => seat.score);
    const places = placements(scores);
    result.push({
      date: game.date,
      gameOfDay: 0,
      place: places[index],
      score: scores[index],
      points: rankedPoints(scores)[index],
      gapAbove: index > 0 ? scores[index - 1] - scores[index] : null,
      gapBelow: index < 3 ? scores[index] - scores[index + 1] : null,
      pageRow: game.seats[index].pageRow,
      opponents: game.seats
        .map((seat, seatIndex) => ({ key: seatKey(seat), name: seat.name, place: places[seatIndex], score: seat.score }))
        .filter((_, seatIndex) => seatIndex !== index),
    });
  }
  // Oldest first. Within a day, a higher row on the player's page is older.
  result.sort(
    (first, second) => first.date.localeCompare(second.date) || (second.pageRow ?? 0) - (first.pageRow ?? 0),
  );
  result.forEach((game, index) => {
    const previous = result[index - 1];
    game.gameOfDay = previous && previous.date === game.date ? previous.gameOfDay + 1 : 1;
  });
  return result;
}

/** Every player's average placement and game count. */
const averagePlacementsCache = new WeakMap<ClubGame[], Map<string, { averagePlacement: number; games: number }>>();

/**
 * Remembered per set of games: every player's stats use it (to judge table strength), and working
 * it out again for each of 100+ players made the first Leaderboards visit slow.
 */
export function averagePlacements(games: ClubGame[]): Map<string, { averagePlacement: number; games: number }> {
  const cached = averagePlacementsCache.get(games);
  if (cached) return cached;
  const places = new Map<string, number[]>();
  for (const game of games) {
    const gamePlaces = placements(game.seats.map((seat) => seat.score));
    game.seats.forEach((seat, index) => {
      const key = seatKey(seat);
      const list = places.get(key);
      if (list) list.push(gamePlaces[index]);
      else places.set(key, [gamePlaces[index]]);
    });
  }
  const result = new Map([...places].map(([key, list]) => [key, { averagePlacement: average(list), games: list.length }]));
  averagePlacementsCache.set(games, result);
  return result;
}

/** The Monday on or before a "YYYY-MM-DD" date, in the same format. */
export function weekStartOf(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const daysSinceMonday = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() - daysSinceMonday);
  return utc.toISOString().slice(0, 10);
}

/** Games per week (weeks start on Monday), from the first week to the last, with quiet weeks as 0. */
export function gamesPerWeek(games: ClubGame[]): { week: string; count: number }[] {
  if (games.length === 0) return [];
  const counts = new Map<string, number>();
  for (const game of games) counts.set(weekStartOf(game.date), (counts.get(weekStartOf(game.date)) ?? 0) + 1);
  const weeks = [...counts.keys()].sort();
  const result: { week: string; count: number }[] = [];
  const day = new Date(`${weeks[0]}T00:00:00Z`);
  const last = weeks.at(-1)!;
  for (let week = weeks[0]; week <= last; day.setUTCDate(day.getUTCDate() + 7), week = day.toISOString().slice(0, 10)) {
    result.push({ week, count: counts.get(week) ?? 0 });
  }
  return result;
}

/** Longest run of consecutive games where `matches` is true. */
function longestRun(games: PlayerGame[], matches: (game: PlayerGame) => boolean): number {
  let longest = 0;
  let run = 0;
  for (const game of games) {
    run = matches(game) ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

function summarize<T>(groups: [T, PlayerGame[]][]): { key: T; games: number; averagePlacement: number }[] {
  return groups
    .filter(([, list]) => list.length > 0)
    .map(([key, list]) => ({ key, games: list.length, averagePlacement: average(list.map((game) => game.place)) }));
}

/** "2026-10-09" → "Friday", without time zone surprises. */
export function weekdayOf(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

const statsCache = new WeakMap<ClubGame[], Map<string, PlayerStats>>();

/**
 * A player's stats in a set of games. Results are remembered per set of games, since every view
 * asks for the same players' stats again and again. The returned object must not be changed.
 */
export function playerStats(playerKey: string, games: ClubGame[]): PlayerStats {
  let cache = statsCache.get(games);
  if (!cache) {
    cache = new Map();
    statsCache.set(games, cache);
  }
  let stats = cache.get(playerKey);
  if (!stats) {
    stats = computePlayerStats(playerKey, games);
    cache.set(playerKey, stats);
  }
  return stats;
}

function computePlayerStats(playerKey: string, games: ClubGame[]): PlayerStats {
  const played = gamesFor(playerKey, games);
  const placementCounts: [number, number, number, number] = [0, 0, 0, 0];
  for (const game of played) placementCounts[game.place - 1] += 1;

  let runningPoints = 0;
  const timeline = played.map((game) => {
    runningPoints += game.points;
    return { ...game, runningPoints: Math.round(runningPoints * 10) / 10 };
  });

  const longestStreakWithoutLast = longestRun(played, (game) => game.place !== 4);
  const lastFourth = played.map((game) => game.place).lastIndexOf(4);

  const notFirst = played.filter((game) => game.gapAbove !== null);
  const notLast = played.filter((game) => game.gapBelow !== null);
  const rollingPlacement = played.map((_, index) =>
    average(played.slice(Math.max(0, index + 1 - RECENT_GAMES), index + 1).map((game) => game.place)),
  );

  const weeks = new Map<string, PlayerGame[]>();
  for (const game of played) {
    const week = weekStartOf(game.date);
    weeks.set(week, [...(weeks.get(week) ?? []), game]);
  }

  const gameOfDayGroups: [string, PlayerGame[]][] = [
    ["1st game of the day", played.filter((game) => game.gameOfDay === 1)],
    ["2nd game", played.filter((game) => game.gameOfDay === 2)],
    ["3rd game", played.filter((game) => game.gameOfDay === 3)],
    ["4th game or later", played.filter((game) => game.gameOfDay >= 4)],
  ];

  // Table strength: the average of the three opponents' own average placements (lower = tougher).
  const everyone = averagePlacements(games);
  const strengthOf = (game: PlayerGame) =>
    average(
      game.opponents.map((opponent) => {
        const record = everyone.get(opponent.key);
        return record && record.games >= MIN_GAMES_FOR_STRENGTH ? record.averagePlacement : 2.5;
      }),
    );
  const byStrength = [...played].sort((first, second) => strengthOf(first) - strengthOf(second));
  const third = Math.ceil(byStrength.length / 3);
  const strengthGroups: [string, PlayerGame[]][] = [
    ["Tougher tables", byStrength.slice(0, third)],
    ["Middle tables", byStrength.slice(third, 2 * third)],
    ["Easier tables", byStrength.slice(2 * third)],
  ];

  const byPoints = [...played].sort((first, second) => second.points - first.points);
  const byWeekday = WEEKDAYS_MONDAY_FIRST.map((weekday) => {
    const onDay = played.filter((game) => weekdayOf(game.date) === weekday);
    return { weekday, games: onDay.length, averagePlacement: average(onDay.map((game) => game.place)) };
  }).filter((day) => day.games > 0);

  const count = Math.max(1, played.length);
  const placementSpread = standardDeviation(played.map((game) => game.place));
  const scoreBuckets = SCORE_BUCKETS.map(([label, from], index) => {
    const to = SCORE_BUCKETS[index + 1]?.[1] ?? Infinity;
    return { label, games: played.filter((game) => game.score >= from && game.score < to).length };
  });
  const months = new Map<string, PlayerGame[]>();
  for (const game of played) {
    const month = game.date.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), game]);
  }
  const byMonth = [...months].map(([month, list]) => ({
    month,
    games: list.length,
    averagePlacement: average(list.map((game) => game.place)),
    points: Math.round(list.reduce((sum, game) => sum + game.points, 0) * 10) / 10,
  }));
  const rated = clubRatings(games).get(playerKey);
  return {
    games: played.length,
    rating: rated?.rating ?? START_RATING,
    ratingHistory: rated?.history ?? [],
    opponentRating: averageOpponentRating(rated?.history ?? []),
    versusStronger: rated?.versusStronger ?? { meetings: 0, above: 0, expected: 0 },
    versusWeaker: rated?.versusWeaker ?? { meetings: 0, above: 0, expected: 0 },
    placementCounts,
    averagePlacement: average(played.map((game) => game.place)),
    averageScore: average(played.map((game) => game.score)),
    totalPoints: Math.round(played.reduce((sum, game) => sum + game.points, 0) * 10) / 10,
    topTwoRate: (placementCounts[0] + placementCounts[1]) / count,
    bustRate: played.filter((game) => game.score < 0).length / count,
    best: byPoints[0] ?? null,
    worst: byPoints.at(-1) ?? null,
    longestStreakWithoutLast,
    recentAveragePlacement: average(played.slice(-RECENT_GAMES).map((game) => game.place)),
    longestFirstStreak: longestRun(played, (game) => game.place === 1),
    longestLastStreak: longestRun(played, (game) => game.place === 4),
    currentRunWithoutLast: played.length - 1 - lastFourth,
    averageScoreByPlace: [1, 2, 3, 4].map((place) => {
      const scores = played.filter((game) => game.place === place).map((game) => game.score);
      return scores.length > 0 ? average(scores) : null;
    }),
    bigWinRate: played.filter((game) => game.score >= BIG_WIN_SCORE).length / count,
    nearlyHigherRate: notFirst.filter((game) => game.gapAbove! <= CLOSE_FINISH).length / Math.max(1, notFirst.length),
    nearlyLowerRate: notLast.filter((game) => game.gapBelow! <= CLOSE_FINISH).length / Math.max(1, notLast.length),
    rollingPlacement,
    timeline,
    byWeekday,
    placementSpread,
    scoreSpread: standardDeviation(played.map((game) => game.score)),
    pointsSpread: standardDeviation(played.map((game) => game.points)),
    scoreBuckets,
    byMonth,
    byWeek: summarize([...weeks]).map(({ key, ...rest }) => ({ weekStart: key, ...rest })),
    byGameOfDay: summarize(gameOfDayGroups).map(({ key, ...rest }) => ({ label: key, ...rest })),
    byTableStrength: summarize(strengthGroups).map(({ key, games: groupGames, averagePlacement }) => {
      const group = strengthGroups.find(([label]) => label === key)![1];
      return { label: key, games: groupGames, averagePlacement, opponentsAverage: average(group.map(strengthOf)) };
    }),
  };
}

/** Everyone this player has shared a table with, most games first. */
export function opponentRecords(playerKey: string, games: ClubGame[]): OpponentRecord[] {
  const records = new Map<string, OpponentRecord & { places: number[]; opponentPlaces: number[] }>();
  for (const game of gamesFor(playerKey, games)) {
    for (const opponent of game.opponents) {
      const record = records.get(opponent.key) ?? {
        key: opponent.key,
        name: opponent.name,
        gamesTogether: 0,
        averagePlacement: 0,
        opponentAveragePlacement: 0,
        finishedAbove: 0,
        finishedBelow: 0,
        points: 0,
        places: [],
        opponentPlaces: [],
      };
      record.gamesTogether += 1;
      record.places.push(game.place);
      record.opponentPlaces.push(opponent.place);
      if (game.place < opponent.place) record.finishedAbove += 1;
      if (game.place > opponent.place) record.finishedBelow += 1;
      record.points += game.points;
      records.set(opponent.key, record);
    }
  }
  return [...records.values()]
    .map(({ places, opponentPlaces, ...record }) => ({
      ...record,
      averagePlacement: average(places),
      opponentAveragePlacement: average(opponentPlaces),
      points: Math.round(record.points * 10) / 10,
    }))
    .sort((first, second) => second.gamesTogether - first.gamesTogether || first.name.localeCompare(second.name));
}

/** The pairs of players who have shared the most tables, with their head-to-head record. */
export function topPairs(games: ClubGame[], limit: number): PairRecord[] {
  const pairs = new Map<string, PairRecord>();
  for (const game of games) {
    const places = placements(game.seats.map((seat) => seat.score));
    for (let first = 0; first < 4; first++) {
      for (let second = first + 1; second < 4; second++) {
        const [a, b] = [first, second].sort((x, y) => seatKey(game.seats[x]).localeCompare(seatKey(game.seats[y])));
        const key = `${seatKey(game.seats[a])}|${seatKey(game.seats[b])}`;
        const pair = pairs.get(key) ?? {
          firstName: game.seats[a].name,
          secondName: game.seats[b].name,
          gamesTogether: 0,
          firstAbove: 0,
          secondAbove: 0,
        };
        pair.gamesTogether += 1;
        if (places[a] < places[b]) pair.firstAbove += 1;
        if (places[b] < places[a]) pair.secondAbove += 1;
        pairs.set(key, pair);
      }
    }
  }
  return [...pairs.values()].sort((first, second) => second.gamesTogether - first.gamesTogether).slice(0, limit);
}

// ---- Leaderboards ----

/** Meetings with stronger opponents needed before the upset rate means much. */
export const MIN_UPSET_MEETINGS = 10;

/** How often a player finished above higher-rated opponents, or null with too few meetings. */
export function upsetRate(stats: PlayerStats): number | null {
  const { meetings, above } = stats.versusStronger;
  return meetings >= MIN_UPSET_MEETINGS ? above / meetings : null;
}

export type LeaderboardFormat = "placement" | "points" | "score" | "percent" | "count" | "rating";

export interface LeaderboardEntry {
  /** 1-based rank; tied values share a rank. */
  rank: number;
  key: string;
  name: string;
  value: number;
  games: number;
  /** Extra context, e.g. the date of a best game. */
  detail: string;
}

export interface Leaderboard {
  id: string;
  title: string;
  description: string;
  format: LeaderboardFormat;
  /** Lower values rank higher (e.g. average placement). */
  lowerIsBetter: boolean;
  entries: LeaderboardEntry[];
}

interface LeaderboardSpec {
  id: string;
  title: string;
  description: string;
  format: LeaderboardFormat;
  /** Lower values rank higher (e.g. average placement). */
  lowerIsBetter?: boolean;
  /** The player's value, or null to leave them off this board. */
  value: (stats: PlayerStats) => number | null;
  detail?: (stats: PlayerStats) => string;
}

const LEADERBOARD_SPECS: LeaderboardSpec[] = [
  {
    id: "rating",
    title: t("Highest rating"),
    description: t("The club site's Rate after these games, taken from the club site."),
    format: "rating",
    value: (stats) => stats.rating,
  },
  {
    id: "upset-rate",
    title: t("Giant killer"),
    description: t("Most often finishes above higher-rated opponents (at least {count} meetings).", { count: MIN_UPSET_MEETINGS }),
    format: "percent",
    value: upsetRate,
  },
  {
    id: "opponent-rating",
    title: t("Toughest tables"),
    description: t("Highest average rating of the opponents faced."),
    format: "rating",
    value: (stats) => stats.opponentRating,
  },
  {
    id: "average-placement",
    title: t("Best average placement"),
    description: t("Lowest average finishing place."),
    format: "placement",
    lowerIsBetter: true,
    value: (stats) => stats.averagePlacement,
  },
  {
    id: "points",
    title: t("Most club points"),
    description: t("Total club points earned."),
    format: "points",
    value: (stats) => stats.totalPoints,
  },
  {
    id: "average-score",
    title: t("Highest average final score"),
    description: t("Average points on the table at the end of a game."),
    format: "score",
    value: (stats) => stats.averageScore,
  },
  {
    id: "first-rate",
    title: t("Most 1st places"),
    description: t("Share of games finished 1st."),
    format: "percent",
    value: (stats) => stats.placementCounts[0] / stats.games,
  },
  {
    id: "top-two-rate",
    title: t("Most often 1st or 2nd"),
    description: t("Share of games finished in the top two."),
    format: "percent",
    value: (stats) => stats.topTwoRate,
  },
  {
    id: "fourth-rate",
    title: t("Fewest 4th places"),
    description: t("Share of games finished last. Lower is better."),
    format: "percent",
    lowerIsBetter: true,
    value: (stats) => stats.placementCounts[3] / stats.games,
  },
  {
    id: "recent-form",
    title: t("Best recent form"),
    description: t("Average placement over each player's last {count} games.", { count: RECENT_GAMES }),
    format: "placement",
    lowerIsBetter: true,
    value: (stats) => (stats.games >= RECENT_GAMES ? stats.recentAveragePlacement : null),
  },
  {
    id: "biggest-game",
    title: t("Biggest single game"),
    description: t("Highest final score in one game."),
    format: "score",
    value: (stats) => Math.max(...stats.timeline.map((game) => game.score)),
    detail: (stats) => stats.timeline.reduce((best, game) => (game.score > best.score ? game : best)).date,
  },
  {
    id: "big-wins",
    title: t("Most {score}+ finishes", { score: BIG_WIN_SCORE.toLocaleString("en-US") }),
    description: t("Games ended with {score} points or more.", { score: BIG_WIN_SCORE.toLocaleString("en-US") }),
    format: "count",
    value: (stats) => stats.timeline.filter((game) => game.score >= BIG_WIN_SCORE).length || null,
  },
  {
    id: "games",
    title: t("Most games played"),
    description: t("Ranked games played."),
    format: "count",
    value: (stats) => stats.games,
  },
  {
    id: "streak-without-fourth",
    title: t("Longest run without a 4th"),
    description: t("Most games in a row without finishing last."),
    format: "count",
    value: (stats) => stats.longestStreakWithoutLast,
  },
  {
    id: "first-streak",
    title: t("Longest run of 1sts"),
    description: t("Most 1st places in a row."),
    format: "count",
    value: (stats) => stats.longestFirstStreak || null,
  },
];

/** Club-wide rankings, counting only players with at least `minGames` games. */
export function leaderboards(
  players: { key: string; name: string }[],
  games: ClubGame[],
  minGames: number,
  limit: number,
): Leaderboard[] {
  const everyone = players
    .map((player) => ({ ...player, stats: playerStats(player.key, games) }))
    .filter((player) => player.stats.games > 0);

  return LEADERBOARD_SPECS.map((spec) => {
    const direction = spec.lowerIsBetter ? 1 : -1;
    const sorted = everyone
      .filter((player) => player.stats.games >= minGames)
      .map((player) => ({ player, value: spec.value(player.stats) }))
      .filter((entry): entry is { player: (typeof everyone)[number]; value: number } => entry.value !== null)
      .sort(
        (first, second) =>
          direction * (first.value - second.value) ||
          second.player.stats.games - first.player.stats.games ||
          first.player.name.localeCompare(second.player.name),
      );
    const entries: LeaderboardEntry[] = [];
    for (const [index, { player, value }] of sorted.entries()) {
      const previous = entries[index - 1];
      // Equal values share a rank (1, 2, 2, 4...).
      const tied = previous && Math.abs(previous.value - value) < 1e-9;
      const rank = tied ? previous.rank : index + 1;
      if (rank > limit) break;
      entries.push({
        rank,
        key: player.key,
        name: player.name,
        value,
        games: player.stats.games,
        detail: spec.detail?.(player.stats) ?? "",
      });
    }
    return { id: spec.id, title: spec.title, description: spec.description, format: spec.format, lowerIsBetter: spec.lowerIsBetter ?? false, entries };
  });
}
