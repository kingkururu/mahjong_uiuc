import { describe, expect, it } from "vitest";
import type { ClubGame, ClubPlayer, ClubSemester } from "../src/club/clubData";
import { validateGame, type LoggedGame } from "../src/journal/journalData";
import { findClubMatch, myClubGames } from "../src/journal/clubSync";

function game(date: string, ...seats: [string, number][]): ClubGame {
  return {
    date,
    seats: seats.map(([id, score]) => ({ name: id.toUpperCase(), score, playerId: id, pointChange: null, pageRow: null })) as ClubGame["seats"],
  };
}

function player(id: string): ClubPlayer {
  return { id, name: id.toUpperCase(), points: 0, gamesPlayed: 0, averagePlacement: 0, placementPercents: [0, 0, 0, 0], rank: "" };
}

// "me" and "alt" are one person's two accounts.
const data: ClubSemester = {
  semester: "fa26",
  importedAt: "2026-10-15T00:00:00Z",
  players: ["me", "alt", "x", "y", "z"].map(player),
  games: [
    game("2026-10-01", ["x", 40000], ["me", 30000], ["y", 20000], ["z", 10000]),
    game("2026-10-14", ["y", 35000], ["x", 30000], ["alt", 26400], ["z", 8600]),
    game("2026-10-14", ["x", 50000], ["y", 30000], ["z", 15000], ["w", 5000]),
  ],
};

describe("myClubGames", () => {
  it("finds my games on every linked account, newest first, with the rest of the table", () => {
    const games = myClubGames(data, "me", [["me", "alt"]]);
    expect(games.map((entry) => [entry.date, entry.place, entry.score])).toEqual([
      ["2026-10-14", 3, 26400],
      ["2026-10-01", 2, 30000],
    ]);
    expect(games[0].others).toEqual([
      { name: "Y", score: 35000 },
      { name: "X", score: 30000 },
      { name: "Z", score: 8600 },
    ]);
  });

  it("finds nothing for someone who isn't in the data", () => {
    expect(myClubGames(data, "nobody", [])).toEqual([]);
  });
});

describe("findClubMatch", () => {
  const games = myClubGames(data, "me", [["me", "alt"]]);

  it("matches a hand-entered game with the same date, place, and score", () => {
    expect(findClubMatch(games, "2026-10-14", 3, 26400)?.others).toHaveLength(3);
  });

  it("doesn't match when anything differs", () => {
    expect(findClubMatch(games, "2026-10-14", 2, 26400)).toBeNull();
    expect(findClubMatch(games, "2026-10-13", 3, 26400)).toBeNull();
  });
});

describe("linked games", () => {
  const link = myClubGames(data, "me", [["me", "alt"]])[0];
  const logged: LoggedGame = {
    id: "g",
    date: "2026-10-14",
    source: "club",
    seat: "west",
    place: 3,
    score: 26400,
    riichi: { won: 0, dealtIn: 0, draw: 0, otherWon: 0 },
    ronWins: 0,
    tsumoWins: 0,
    dealIns: 0,
    handsWithCalls: 0,
    hands: null,
    notes: "",
    clubGame: link,
  };

  it("accepts a game that matches its linked result", () => {
    expect(validateGame(logged)).toEqual([]);
  });

  it("rejects a game whose score no longer matches its linked result", () => {
    expect(validateGame({ ...logged, score: 30000 })[0]).toMatch(/match the linked club result/);
  });
});
