// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { LoggedGame } from "../src/journal/journalData";
import { loadGames, saveGames, unreadableGameCount } from "../src/journal/journalStorage";

const STORAGE_KEY = "riichi-companion-logged-games";

const game = (id: string, date = "2026-10-14"): LoggedGame => ({
  id,
  date,
  source: "club",
  seat: "east",
  place: 2,
  score: 31200,
  riichi: { won: 0, dealtIn: 0, draw: 0, otherWon: 0 },
  ronWins: 0,
  tsumoWins: 0,
  dealIns: 0,
  handsWithCalls: 0,
  hands: null,
  notes: "",
});

describe("saved logged games", () => {
  beforeEach(() => localStorage.clear());

  it("are all still there after the page reloads", () => {
    saveGames([game("a"), game("b", "2026-10-15")]);
    // A reload starts from storage only.
    expect(loadGames().map((saved) => saved.id)).toEqual(["b", "a"]);
  });

  it("keeps a stored game this version can't read instead of overwriting it", () => {
    // An entry the checks reject (score not in hundreds), as an older version might have saved.
    const odd = { ...game("odd"), score: 31250 };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, games: [game("a"), odd] }));
    expect(loadGames().map((saved) => saved.id)).toEqual(["a"]);
    expect(unreadableGameCount()).toBe(1);

    // Saving (here: deleting "a" and adding "c") must not drop the unreadable entry.
    saveGames([game("c")]);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!).games.map((entry: { id: string }) => entry.id);
    expect(stored).toEqual(["c", "odd"]);
  });

  it("still deletes a readable game when asked", () => {
    saveGames([game("a"), game("b")]);
    saveGames([game("b")]);
    expect(loadGames().map((saved) => saved.id)).toEqual(["b"]);
    expect(unreadableGameCount()).toBe(0);
  });
});
