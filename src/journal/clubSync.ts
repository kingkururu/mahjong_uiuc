/** Connects logged games to the official results imported from the club site. */
import { applyAccountLinks, linkedAccounts, type AccountGroups } from "../club/accountLinks";
import type { ClubSemester } from "../club/clubData";
import { allResults } from "../club/records";

/** The official result a logged game is linked to. */
export interface ClubGameLink {
  /** Identifies the game: its date and the four final scores in order. */
  key: string;
  date: string;
  place: number;
  score: number;
  /** The other three players and their final scores. */
  others: { name: string; score: number }[];
}

/** Every game "me" (with linked accounts) played in the data, newest first. */
export function myClubGames(data: ClubSemester, myId: string, groups: AccountGroups): ClubGameLink[] {
  const linked = applyAccountLinks(data, groups);
  const myKey = [myId, ...linkedAccounts(groups, myId)].find((id) => linked.players.some((player) => player.id === id));
  if (!myKey) return [];
  return allResults(linked.games)
    .filter((result) => result.key === myKey)
    .map((result) => ({
      key: `${result.date}|${result.table.map((seat) => seat.score).join(",")}`,
      date: result.date,
      place: result.place,
      score: result.score,
      others: result.table.filter((seat) => seat.key !== myKey).map((seat) => ({ name: seat.name, score: seat.score })),
    }))
    .sort((first, second) => second.date.localeCompare(first.date));
}

/** The single official game with this date, place, and score, or null if there's none or more than one. */
export function findClubMatch(games: ClubGameLink[], date: string, place: number, score: number): ClubGameLink | null {
  const matches = games.filter((game) => game.date === date && game.place === place && game.score === score);
  return matches.length === 1 ? matches[0] : null;
}
