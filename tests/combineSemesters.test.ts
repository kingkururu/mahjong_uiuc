import { describe, expect, it } from "vitest";
import type { ClubGame, ClubPlayer, ClubSemester } from "../src/club/clubData";
import { combineSemesters } from "../src/club/combineSemesters";

function game(date: string, ...seats: [string, number][]): ClubGame {
  return {
    date,
    seats: seats.map(([id, score]) => ({ name: id, score, playerId: id, pointChange: null, pageRow: null })) as ClubGame["seats"],
  };
}

function player(id: string, name: string, rank: string): ClubPlayer {
  return { id, name, points: 0, gamesPlayed: 0, averagePlacement: 0, placementPercents: [0, 0, 0, 0], rank };
}

const spring: ClubSemester = {
  semester: "sp26",
  importedAt: "2026-05-10T00:00:00Z",
  players: ["a", "b", "c", "d"].map((id) => player(id, `old-${id}`, "初段")),
  games: [game("2026-03-01", ["a", 40000], ["b", 30000], ["c", 20000], ["d", 10000])],
};
const fall: ClubSemester = {
  semester: "fa26",
  importedAt: "2026-10-14T00:00:00Z",
  players: ["a", "b", "c", "e"].map((id) => player(id, `new-${id}`, "二段")),
  games: [game("2026-09-01", ["b", 40000], ["a", 30000], ["e", 20000], ["c", 10000])],
};

describe("combineSemesters", () => {
  const combined = combineSemesters([fall, spring]);

  it("includes every game, newest first", () => {
    expect(combined.games.map((entry) => entry.date)).toEqual(["2026-09-01", "2026-03-01"]);
  });

  it("totals each player's games across semesters", () => {
    const a = combined.players.find((entry) => entry.id === "a")!;
    expect(a.gamesPlayed).toBe(2);
    expect(a.averagePlacement).toBe(1.5);
    // +60 (1st with 40,000) and +10 (2nd with 30,000).
    expect(a.points).toBe(70);
  });

  it("uses each player's most recent name and rank", () => {
    const a = combined.players.find((entry) => entry.id === "a")!;
    expect(a.name).toBe("new-a");
    expect(a.rank).toBe("二段");
    // d only played in the spring, so their spring name stays.
    expect(combined.players.find((entry) => entry.id === "d")!.name).toBe("old-d");
  });

  it("works in whatever order the semesters are given", () => {
    expect(combineSemesters([spring, fall]).players.find((entry) => entry.id === "a")!.name).toBe("new-a");
  });
});
