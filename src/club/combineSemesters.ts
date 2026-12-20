/** Combining several semesters of club data into one, for "All semesters" stats. */
import { summarizePlayer, type ClubPlayer, type ClubSemester } from "./clubData";

export const ALL_SEMESTERS = "all";

/**
 * One data set with every semester's games. Each player keeps the name and rank from their most
 * recent semester, and their totals are rebuilt from all of their games.
 */
export function combineSemesters(semesters: ClubSemester[]): ClubSemester {
  const games = semesters
    .flatMap((semester) => semester.games)
    .sort((first, second) => second.date.localeCompare(first.date));

  // The latest semester a player appears in decides their name and rank.
  const latest = new Map<string, ClubPlayer>();
  const newestFirst = [...semesters].sort((first, second) =>
    (second.games[0]?.date ?? "").localeCompare(first.games[0]?.date ?? ""),
  );
  for (const semester of newestFirst) {
    for (const player of semester.players) {
      if (!latest.has(player.id)) latest.set(player.id, player);
    }
  }

  return {
    semester: ALL_SEMESTERS,
    importedAt: semesters.map((semester) => semester.importedAt).sort().at(-1) ?? new Date().toISOString(),
    players: [...latest.values()].map((player) => summarizePlayer(games, new Set([player.id]), player.id, player.name, player.rank)),
    games,
  };
}
