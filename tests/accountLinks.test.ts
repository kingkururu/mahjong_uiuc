import { describe, expect, it } from "vitest";
import { applyAccountLinks, linkAccounts, linkProblem, unlinkAccount } from "../src/club/accountLinks";
import type { ClubGame, ClubPlayer, ClubSemester } from "../src/club/clubData";
import { playerStats } from "../src/club/clubStats";

function game(date: string, ...seats: [string, number][]): ClubGame {
  return {
    date,
    seats: seats.map(([id, score]) => ({ name: id.toUpperCase(), score, playerId: id, pointChange: null, pageRow: null })) as ClubGame["seats"],
  };
}

function player(id: string, gamesPlayed: number, rank: string): ClubPlayer {
  return { id, name: id.toUpperCase(), points: 0, gamesPlayed, averagePlacement: 0, placementPercents: [0, 0, 0, 0], rank };
}

// "main" and "alt" are one person; "main" and "x" share a table.
const semester: ClubSemester = {
  semester: "fa26",
  importedAt: "2026-10-14T00:00:00Z",
  players: [player("main", 2, "八段"), player("alt", 1, "二段"), player("x", 3, "初段"), player("y", 3, "1级"), player("z", 3, "2级")],
  games: [
    game("2026-10-01", ["main", 40000], ["x", 30000], ["y", 20000], ["z", 10000]),
    game("2026-10-02", ["x", 40000], ["main", 30000], ["y", 20000], ["z", 10000]),
    game("2026-10-03", ["alt", 40000], ["x", 30000], ["y", 20000], ["z", 10000]),
  ],
};

describe("account links", () => {
  it("combines linked accounts into one player", () => {
    const linked = applyAccountLinks(semester, linkAccounts([], "main", "alt"));
    const combined = linked.players.find((entry) => entry.id === "main")!;
    expect(combined.name).toBe("MAIN + ALT");
    expect(combined.gamesPlayed).toBe(3);
    expect(combined.rank).toBe("八段 / 二段");
    expect(linked.players.some((entry) => entry.id === "alt")).toBe(false);
    expect(playerStats("main", linked.games).placementCounts).toEqual([2, 1, 0, 0]);
  });

  it("refuses to link accounts that played at the same table", () => {
    expect(linkProblem(semester, [], "main", "x")).toMatch(/same table 2 time/);
    expect(linkProblem(semester, [], "main", "alt")).toBeNull();
  });

  it("checks every account in a group before linking", () => {
    // alt is linked to main, and main sat with x, so x can't join the group through alt.
    expect(linkProblem(semester, [["main", "alt"]], "alt", "x")).toMatch(/same table/);
  });

  it("unlinks accounts, dropping groups of one", () => {
    expect(unlinkAccount([["main", "alt"]], "alt")).toEqual([]);
    expect(unlinkAccount([["a", "b", "c"]], "b")).toEqual([["a", "c"]]);
  });

  it("leaves data unchanged when nothing is linked", () => {
    expect(applyAccountLinks(semester, [])).toBe(semester);
  });
});
