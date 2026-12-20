/** Saves logged games in this browser. A backup file (export/import) moves them between devices. */
import { parseBackup, sortGames, type LoggedGame } from "./journalData";

const STORAGE_KEY = "riichi-companion-logged-games";

/** The saved games, newest first; empty if nothing is saved or storage can't be read. */
export function loadGames(): LoggedGame[] {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return [];
    const result = parseBackup(text);
    return "error" in result ? [] : sortGames(result.games);
  } catch {
    return [];
  }
}

/**
 * Stored entries this version of the app can't read (e.g. saved by an older version with a field it
 * now rejects). They're kept on every save, so a later fix can still recover them.
 */
function unreadableEntries(keepingIds: Set<string>): unknown[] {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return [];
    const list = (JSON.parse(text) as { games?: unknown }).games;
    if (!Array.isArray(list)) return [];
    const readable = parseBackup(JSON.stringify({ games: list }));
    const readableIds = new Set("error" in readable ? [] : readable.games.map((game) => game.id));
    return list.filter((entry) => {
      const id = (entry as { id?: unknown })?.id;
      return !(typeof id === "string" && (readableIds.has(id) || keepingIds.has(id)));
    });
  } catch {
    return [];
  }
}

/** How many stored entries can't be read (shown so nothing disappears without a word). */
export function unreadableGameCount(): number {
  return unreadableEntries(new Set()).length;
}

/** Saves the games. Returns false if the browser wouldn't save them (e.g. private browsing). */
export function saveGames(games: LoggedGame[]): boolean {
  try {
    const kept = unreadableEntries(new Set(games.map((game) => game.id)));
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, games: [...games, ...kept] }));
    return true;
  } catch {
    return false;
  }
}
