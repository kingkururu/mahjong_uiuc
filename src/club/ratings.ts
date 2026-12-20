/**
 * Club rating and play style.
 *
 * Rating: the club site's own Rate, not calculated here. The importer reads each player's Rate and
 * each game's Rate change from the site and works out the Rate after every game (Seat.rateAfter);
 * this file only puts those numbers in order. A seat without them (an older data file, or a player
 * the site has no page for) keeps the player's last known Rate, or 1500 when none is known.
 *
 * Play style: where a player sits by how often they finish 1st and how often 4th, compared with
 * the club's middle.
 */
import { seatKey, placements, type ClubGame } from "./clubData";

/** The site's starting Rate, used when a player's Rate isn't known. */
export const START_RATING = 1500;

export interface RatingPoint {
  date: string;
  /** The rating after this game. */
  rating: number;
  /** The average rating of the three opponents before the game. */
  opponentRating: number;
}

/** Meetings with one kind of opponent: how often the player finished above them, against the ratings' odds. */
export interface Versus {
  /** Opponents met (each opponent in each game is one meeting). */
  meetings: number;
  /** Finished above them (a tie counts half). */
  above: number;
  /** How many the ratings expected the player to finish above. */
  expected: number;
}

export interface PlayerRating {
  rating: number;
  games: number;
  /** The rating after each of the player's games, oldest first. */
  history: RatingPoint[];
  /** Against opponents rated higher, and lower, than the player before the game. */
  versusStronger: Versus;
  versusWeaker: Versus;
}

/**
 * The chance (0–1) that a player rated `rating` finishes above one rated `other`: the standard Elo
 * odds, used only to judge results against the club's Rates (the Rates themselves come from the site).
 */
export function expectedAbove(rating: number, other: number): number {
  return 1 / (1 + Math.pow(10, (other - rating) / 400));
}

const cache = new WeakMap<ClubGame[], Map<string, PlayerRating>>();
/** Each game's four ratings just before it was played, seat by seat. */
const beforeCache = new WeakMap<ClubGame[], Map<ClubGame, number[]>>();

/** Every player's club Rate after all these games, in date order (same-day games in the order given, oldest first). */
export function clubRatings(games: ClubGame[]): Map<string, PlayerRating> {
  const cached = cache.get(games);
  if (cached) return cached;
  const ratings = new Map<string, PlayerRating>();
  const beforeGame = new Map<ClubGame, number[]>();
  /** Each player's points with their row on their own club page (0 = newest), to order same-day games. */
  const rows = new Map<string, { date: string; pageRow: number | null; point: RatingPoint }[]>();
  const get = (key: string) => {
    let entry = ratings.get(key);
    if (!entry) {
      entry = { rating: START_RATING, games: 0, history: [], versusStronger: { meetings: 0, above: 0, expected: 0 }, versusWeaker: { meetings: 0, above: 0, expected: 0 } };
      ratings.set(key, entry);
    }
    return entry;
  };
  // Games are stored newest first; within a day the site's own order is newest first too.
  const ordered = games.map((game, index) => ({ game, index })).sort((first, second) => first.game.date.localeCompare(second.game.date) || second.index - first.index);
  for (const { game } of ordered) {
    const keys = game.seats.map(seatKey);
    const places = placements(game.seats.map((seat) => seat.score));
    const known = (seat: ClubGame["seats"][number]) => seat.rateAfter != null && seat.rateChange != null;
    const before = game.seats.map((seat, index) => (known(seat) ? seat.rateAfter! - seat.rateChange! : get(keys[index]).rating));
    beforeGame.set(game, before);
    for (let first = 0; first < 4; first += 1) {
      for (let second = 0; second < 4; second += 1) {
        if (first === second || before[second] === before[first]) continue;
        const actual = places[first] < places[second] ? 1 : places[first] === places[second] ? 0.5 : 0;
        const versus = before[second] > before[first] ? get(keys[first]).versusStronger : get(keys[first]).versusWeaker;
        versus.meetings += 1;
        versus.above += actual;
        versus.expected += expectedAbove(before[first], before[second]);
      }
    }
    game.seats.forEach((seat, index) => {
      const entry = get(keys[index]);
      entry.rating = known(seat) ? seat.rateAfter! : before[index];
      entry.games += 1;
      const opponentRating = before.filter((_, other) => other !== index).reduce((sum, rating) => sum + rating, 0) / 3;
      const point = { date: game.date, rating: entry.rating, opponentRating };
      entry.history.push(point);
      rows.set(keys[index], [...(rows.get(keys[index]) ?? []), { date: game.date, pageRow: seat.pageRow, point }]);
    });
  }
  // Same-day games in the order the player's own club page lists them, so the last point is today's Rate.
  for (const [key, list] of rows) {
    if (list.some((row) => row.pageRow === null)) continue;
    list.sort((first, second) => first.date.localeCompare(second.date) || second.pageRow! - first.pageRow!);
    const entry = get(key);
    entry.history = list.map((row) => row.point);
    entry.rating = entry.history.at(-1)!.rating;
  }
  cache.set(games, ratings);
  beforeCache.set(games, beforeGame);
  return ratings;
}

/** The four ratings just before `game` was played, in seat order (`game` must be one of `games`). */
export function ratingsBefore(games: ClubGame[], game: ClubGame): number[] {
  clubRatings(games);
  return beforeCache.get(games)!.get(game) ?? game.seats.map(() => START_RATING);
}

export type PlayStyle = "solid" | "aggressive" | "cautious" | "struggling";

/**
 * Play style from 1st and 4th rates against the club's middle: many 1sts and few 4ths is solid,
 * many of both aggressive, few of both cautious, few 1sts and many 4ths struggling.
 */
export function playStyle(firstRate: number, fourthRate: number, clubFirst: number, clubFourth: number): PlayStyle {
  const winsMore = firstRate >= clubFirst;
  const losesLess = fourthRate <= clubFourth;
  if (winsMore) return losesLess ? "solid" : "aggressive";
  return losesLess ? "cautious" : "struggling";
}

/** The average rating of the opponents a player faced: how tough their tables were. */
export function averageOpponentRating(history: RatingPoint[]): number | null {
  if (history.length === 0) return null;
  return history.reduce((sum, point) => sum + point.opponentRating, 0) / history.length;
}
