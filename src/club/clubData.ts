/** Data imported from the UIUC Riichi club site (uiucriichi.web.illinois.edu). */

/** A player's summary from the club's ranking page. */
export interface ClubPlayer {
  /** The club site's player id (from the profile link). */
  id: string;
  name: string;
  points: number;
  gamesPlayed: number;
  averagePlacement: number;
  /** Percent of games finished 1st, 2nd, 3rd, 4th. */
  placementPercents: [number, number, number, number];
  /** Club rank, e.g. "九段" or "5级". */
  rank: string;
  /** The club site's all-time Rate (missing in data imported before December 2026). */
  rate?: number | null;
}

export interface Seat {
  name: string;
  /** Final points at the end of the game. */
  score: number;
  /** Club player id, when this seat appeared highlighted on a player's page. */
  playerId: string | null;
  /** Ranked points gained or lost, as shown on the club site. */
  pointChange: number | null;
  /**
   * Where this game appears on the player's own page (0 = newest). The site gives only dates,
   * so this is how games on the same day are put in order.
   */
  pageRow: number | null;
  /** The club site's Rate change for this game ("Your Rate" on the player's page). */
  rateChange?: number | null;
  /** The player's club Rate just after this game, worked back from their current Rate at import. */
  rateAfter?: number | null;
}

export interface ClubGame {
  /** "YYYY-MM-DD" */
  date: string;
  /** The four seats in finishing order, 1st first. */
  seats: [Seat, Seat, Seat, Seat];
}

export interface ClubSemester {
  semester: string;
  /** ISO timestamp of when the data was downloaded. */
  importedAt: string;
  players: ClubPlayer[];
  /** Newest first. */
  games: ClubGame[];
}

/** A stable key for a seat: the player id when known, otherwise the name. */
export function seatKey(seat: Seat): string {
  return seat.playerId ?? `name:${seat.name}`;
}

/** Placement points from the club rules: +45 / +5 / −15 / −35, split evenly between tied players. */
export const CLUB_UMA = [45, 5, -15, -35];
export const CLUB_RETURN_POINTS = 25000;

/** Ranked points for every seat: (score − 25,000) / 1000 plus placement points, ties splitting them. */
export function rankedPoints(scores: number[]): number[] {
  return scores.map((score) => {
    const tiedPlaces = scores
      .map((other, index) => ({ other, index }))
      .filter(({ other }) => other === score)
      .map(({ index }) => index);
    const placementPoints = tiedPlaces.reduce((sum, index) => sum + CLUB_UMA[index], 0) / tiedPlaces.length;
    return Math.round(((score - CLUB_RETURN_POINTS) / 1000 + placementPoints) * 10) / 10;
  });
}

/** 1-4 finishing place for each seat; tied scores share the better place. */
export function placements(scores: number[]): number[] {
  return scores.map((score) => scores.findIndex((other) => other === score) + 1);
}

/** A ranking-page style summary for one player (or several linked accounts), built from games. */
export function summarizePlayer(games: ClubGame[], memberIds: Set<string>, id: string, name: string, rank: string): ClubPlayer {
  const places: number[] = [];
  let points = 0;
  for (const game of games) {
    const index = game.seats.findIndex((seat) => seat.playerId !== null && memberIds.has(seat.playerId));
    if (index === -1) continue;
    const scores = game.seats.map((seat) => seat.score);
    places.push(placements(scores)[index]);
    points += rankedPoints(scores)[index];
  }
  const share = (place: number) => Math.round((places.filter((other) => other === place).length / Math.max(1, places.length)) * 1000) / 10;
  return {
    id,
    name,
    points: Math.round(points * 10) / 10,
    gamesPlayed: places.length,
    averagePlacement: places.reduce((sum, place) => sum + place, 0) / Math.max(1, places.length),
    placementPercents: [share(1), share(2), share(3), share(4)],
    rank,
  };
}
