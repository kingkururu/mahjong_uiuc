/** Keeps the game in progress in this browser, so closing or reloading the page doesn't lose it. */
import type { LiveGame } from "./liveGame";

const STORAGE_KEY = "riichi-companion-live-game";

export function loadLiveGame(): LiveGame | null {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return null;
    const game = JSON.parse(text) as LiveGame;
    const looksRight = Array.isArray(game?.players) && game.players.length === 4 && Array.isArray(game.events);
    return looksRight ? game : null;
  } catch {
    return null;
  }
}

/** Saves the game (or clears it with null). Returns false if the browser wouldn't save. */
export function saveLiveGame(game: LiveGame | null): boolean {
  try {
    if (game) localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
    else localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
