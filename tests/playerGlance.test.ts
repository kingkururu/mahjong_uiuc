import { describe, expect, it } from "vitest";
import type { ClubGame } from "../src/club/clubData";
import { playerRows } from "../src/club/clubComparison";
import { playerGlance } from "../src/club/playerGlance";

function game(date: string, ...seats: [string, number][]): ClubGame {
  return {
    date,
    seats: seats.map(([name, score]) => ({ name, score, playerId: name, pointChange: null, pageRow: null })) as ClubGame["seats"],
  };
}

// Ann usually wins; Dee usually finishes last.
const games: ClubGame[] = [
  game("2026-09-09", ["Ann", 42700], ["Ben", 29900], ["Cal", 22900], ["Dee", 4500]),
  game("2026-09-10", ["Ann", 45000], ["Cal", 30000], ["Ben", 20000], ["Dee", 5000]),
  game("2026-09-11", ["Ben", 40000], ["Ann", 35000], ["Cal", 20000], ["Dee", 5000]),
  game("2026-09-12", ["Ann", 50000], ["Ben", 25000], ["Dee", 15000], ["Cal", 10000]),
];
const rows = playerRows(
  ["Ann", "Ben", "Cal", "Dee"].map((name) => ({ key: name, name })),
  games,
);

describe("playerGlance", () => {
  it("shows the headline stats as tiles, placed among the regulars", () => {
    const glance = playerGlance("Ann", rows, 1);
    expect(glance.tiles.map((tile) => tile.metric.id)).toEqual(["rating", "average-placement", "points-per-game", "first-rate"]);
    // Ann's average placement beats every other regular. (These games carry no club Rates, so everyone's rating is the same.)
    expect(glance.tiles[1].betterThan).toBe(1);
  });

  it("sorts strengths first and weaknesses last, leaning right when better than the club", () => {
    const ann = playerGlance("Ann", rows, 1);
    expect(ann.bars[0].lean).toBeGreaterThan(0);
    expect(ann.bars.map((bar) => bar.lean)).toEqual([...ann.bars.map((bar) => bar.lean)].sort((first, second) => second - first));
    const dee = playerGlance("Dee", rows, 1);
    expect(dee.bars.find((bar) => bar.metric.id === "average-placement")!.lean).toBe(-0.5);
    expect(dee.bars.find((bar) => bar.metric.id === "fourth-rate")!.label).toBe("Avoiding 4th");
  });

  it("leaves out stats where neither direction is better", () => {
    const ids = playerGlance("Ann", rows, 1).bars.map((bar) => bar.metric.id);
    expect(ids).not.toContain("second-rate");
    expect(ids).not.toContain("games");
  });

  it("warns when the player has fewer games than a regular", () => {
    expect(playerGlance("Ann", rows, 10).fewGames).toBe(true);
    expect(playerGlance("Ann", rows, 4).fewGames).toBe(false);
  });
});
