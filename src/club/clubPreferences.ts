/** Club settings remembered in this browser: which player is "me", and linked accounts. */
import type { AccountGroups } from "./accountLinks";

export const MY_PLAYER_KEY = "riichi-companion-my-club-player";
export const LINKED_ACCOUNTS_KEY = "riichi-companion-linked-accounts";

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (e.g. private browsing); the choice just won't be remembered.
  }
}

/** Linked-account groups saved in this browser (empty if none or unreadable). */
export function readAccountGroups(): AccountGroups {
  try {
    const parsed: unknown = JSON.parse(readStorage(LINKED_ACCOUNTS_KEY) ?? "[]");
    const isValid =
      Array.isArray(parsed) && parsed.every((group) => Array.isArray(group) && group.every((id) => typeof id === "string"));
    return isValid ? (parsed as AccountGroups) : [];
  } catch {
    return [];
  }
}

/** The player id set with "This is me", or null. */
export function readMyPlayerId(): string | null {
  return readStorage(MY_PLAYER_KEY);
}
