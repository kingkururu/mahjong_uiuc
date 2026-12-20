import { describe, expect, it } from "vitest";
import type { ClubGame } from "../src/club/clubData";
import { rivalry } from "../src/club/rivalry";

function game(date: string, ...seats: [string, number][]): ClubGame {
  return {
    date,
    seats: seats.map(([name, score]) => ({ name, score, playerId: name, pointChange: null, pageRow: null })) as ClubGame["seats"],
  };
}

const games: ClubGame[] = [
  game("2026-09-01", ["Ann", 45000], ["Cal", 30000], ["Dee", 20000], ["Ben", 5000]),
  game("2026-09-02", ["Ben", 40000], ["Ann", 30000], ["Cal", 20000], ["Dee", 10000]),
  game("2026-09-03", ["Ann", 40000], ["Ben", 30000], ["Cal", 20000], ["Dee", 10000]),
  // Games apart: Ann without Ben, and Ben without Ann.
  game("2026-09-04", ["Cal", 40000], ["Dee", 30000], ["Ann", 20000], ["Eve", 10000]),
  game("2026-09-05", ["Ben", 40000], ["Cal", 30000], ["Dee", 20000], ["Eve", 10000]),
];

describe("rivalry", () => {
  const result = rivalry("Ann", "Ben", games)!;

  it("lists only their games together, oldest first, with the running lead", () => {
    expect(result.meetings.map((meeting) => meeting.date)).toEqual(["2026-09-01", "2026-09-02", "2026-09-03"]);
    expect(result.runningLead).toEqual([1, 0, 1]);
  });

  it("counts how their places pair up", () => {
    expect(result.grid[0][3]).toBe(1); // Ann 1st, Ben 4th
    expect(result.grid[1][0]).toBe(1); // Ann 2nd, Ben 1st
    expect(result.grid[0][1]).toBe(1); // Ann 1st, Ben 2nd
    expect(result.grid.flat().reduce((sum, count) => sum + count, 0)).toBe(3);
  });

  it("compares the share above each other with the ratings' odds", () => {
    expect(result.firstAboveShare).toBeCloseTo(2 / 3);
    // Their first game was between two newcomers: an even 50%.
    expect(result.expectedFirstAboveShare).toBeGreaterThan(0.3);
    expect(result.expectedFirstAboveShare).toBeLessThan(0.7);
  });

  it("gives each player's average place with and without the other", () => {
    expect(result.first).toEqual({ together: 4 / 3, apart: 3, apartGames: 1 });
    expect(result.second).toEqual({ together: (4 + 1 + 2) / 3, apart: 1, apartGames: 1 });
  });

  it("has nothing for players who never shared a table", () => {
    expect(rivalry("Ann", "Zed", games)).toBeNull();
  });
});
