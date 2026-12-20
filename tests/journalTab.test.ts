// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { initJournalTab } from "../src/journal/journalTab";
import { loadGames, saveGames } from "../src/journal/journalStorage";
import type { LoggedGame } from "../src/journal/journalData";

const game: LoggedGame = {
  id: "g1",
  date: "2026-10-14",
  source: "other",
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
};

function button(container: HTMLElement, text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find((element) => element.textContent === text);
  if (!found) throw new Error(`No "${text}" button`);
  return found;
}

describe("deleting a logged game", () => {
  beforeEach(() => {
    localStorage.clear();
    saveGames([game]);
    // Regression: some browsers block pop-up confirmations, which made confirm() return false
    // and Delete do nothing. Deleting must not depend on it.
    vi.stubGlobal("confirm", () => false);
  });

  it("asks on the page, then deletes", () => {
    const container = document.createElement("div");
    initJournalTab(container);
    button(container, "Delete").click();
    expect(container.textContent).toContain("Delete this game?");
    button(container, "Yes, delete").click();
    expect(loadGames()).toEqual([]);
    expect(container.textContent).toContain("Deleted the game from Oct 14");
  });

  it("keeps the game if you change your mind", () => {
    const container = document.createElement("div");
    initJournalTab(container);
    button(container, "Delete").click();
    button(container, "Keep it").click();
    expect(loadGames()).toHaveLength(1);
  });
});

describe("opening Logged games", () => {
  it("shows games saved by the live tracker after the tab was first drawn", () => {
    // Regression: the log kept the games it read at page load, so live-tracked games didn't appear.
    localStorage.clear();
    const container = document.createElement("div");
    const refresh = initJournalTab(container);
    expect(container.textContent).toContain("No games logged yet");
    saveGames([{ ...game, notes: "Tracked live with A, B, C." }]);
    refresh();
    expect(container.textContent).toContain("Tracked live with A, B, C.");
  });
});

describe("a logged game's details", () => {
  beforeEach(() => localStorage.clear());

  it("shows every field and the full notes when Details is tapped", () => {
    const notes = "Pushed too hard in South 3. ".repeat(10).trim();
    saveGames([{ ...game, riichi: { won: 1, dealtIn: 1, draw: 0, otherWon: 1 }, ronWins: 1, tsumoWins: 1, dealIns: 2, handsWithCalls: 3, hands: 10, notes }]);
    const container = document.createElement("div");
    initJournalTab(container);
    button(container, "Details").click();
    const details = container.querySelector(".game-details")!.textContent!;
    expect(details).toContain("3: 1 won, 1 dealt in, 0 draw, 1 someone else won");
    expect(details).toContain("2: 1 ron, 1 tsumo");
    expect(details).toContain("won 20%, dealt in 20%");
    // Calls aren't entered every game, so no call rate is shown.
    expect(details).not.toMatch(/call/i);
    expect(details).toContain("+11.2"); // 2nd with 31,200: 6.2 + 5
    expect(details).toContain(notes);
    button(container, "Hide details").click();
    expect(container.querySelector(".game-details")).toBeNull();
  });

  it("shows the whole table, the score chart, and every hand of a live-tracked game", () => {
    // The chart redraws when resized; jsdom has no ResizeObserver, so give it a stand-in.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    saveGames([
      {
        ...game,
        live: {
          players: ["Me", "Ann", "Ben", "Cal"],
          scores: [31200, 29000, 22000, 17800],
          points: [51.2, 9, -18, -42.2],
          hands: [{ round: "East 1", honba: 0, summary: "Me ron from Cal: 3 han 30 fu, +3,900", changes: [3900, 0, 0, -3900] }],
        },
      },
    ]);
    const container = document.createElement("div");
    initJournalTab(container);
    button(container, "Details").click();
    const details = container.querySelector(".game-details")!.textContent!;
    expect(details).toContain("Me (you)");
    expect(details).toContain("Cal");
    expect(details).toContain("Me ron from Cal: 3 han 30 fu");
    expect(details).toContain("Cal −3,900");
    const chart = container.querySelector(".game-details .progression [aria-label^='Score progression']");
    expect(chart?.getAttribute("aria-label")).toBe("Score progression: Me 28,900, Ann 25,000, Ben 25,000, Cal 21,100");
    vi.unstubAllGlobals();
  });

  it("explains why a game logged by hand has no score chart", () => {
    saveGames([game]);
    const container = document.createElement("div");
    initJournalTab(container);
    button(container, "Details").click();
    expect(container.querySelector(".game-details .progression")).toBeNull();
    expect(container.querySelector(".game-details")!.textContent).toContain("No score progression for this game");
  });
});
