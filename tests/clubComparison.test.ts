import { describe, expect, it } from "vitest";
import type { ClubGame } from "../src/club/clubData";
import {
  binIndexOf,
  compareWithClub,
  findMetric,
  headToHead,
  histogram,
  isBetter,
  playerRows,
  shareBetterThan,
} from "../src/club/clubComparison";
import { playerStats } from "../src/club/clubStats";

function game(date: string, ...seats: [string, number][]): ClubGame {
  return {
    date,
    seats: seats.map(([name, score]) => ({ name, score, playerId: name, pointChange: null, pageRow: null })) as ClubGame["seats"],
  };
}

const games: ClubGame[] = [
  game("2026-09-09", ["Ann", 42700], ["Ben", 39900], ["Cal", 12900], ["Dee", 4500]),
  game("2026-10-10", ["Ben", 50000], ["Cal", 30000], ["Dee", 25000], ["Ann", -5000]),
  game("2026-10-11", ["Ann", 35000], ["Eve", 30000], ["Ben", 20000], ["Dee", 15000]),
];
const players = ["Ann", "Ben", "Cal", "Dee", "Eve"].map((name) => ({ key: name, name }));

describe("metrics", () => {
  it("knows which direction is better", () => {
    expect(isBetter(findMetric("average-placement"), 1.5, 2.5)).toBe(true);
    expect(isBetter(findMetric("first-rate"), 0.2, 0.4)).toBe(false);
    expect(isBetter(findMetric("second-rate"), 0.5, 0.1)).toBe(false);
  });

  it("ranks a value against others, counting ties as half", () => {
    const placement = findMetric("average-placement");
    expect(shareBetterThan(placement, 2, [3, 2, 1, 4])).toBe(0.625);
    expect(shareBetterThan(findMetric("second-rate"), 0.3, [0.1])).toBeNull();
  });
});

describe("new per-player stats", () => {
  const ann = playerStats("Ann", games);

  it("buckets final scores", () => {
    const counts = Object.fromEntries(ann.scoreBuckets.map((bucket) => [bucket.label, bucket.games]));
    expect(counts["Below 0"]).toBe(1);
    expect(counts["30–40k"]).toBe(1);
    expect(counts["40–50k"]).toBe(1);
  });

  it("measures how much placements swing", () => {
    // Places 1, 4, 1: mean 2, deviations 1, 2, 1 → sqrt(6 / 3).
    expect(ann.placementSpread).toBeCloseTo(Math.sqrt(2));
  });

  it("splits results by month", () => {
    expect(ann.byMonth.map((month) => [month.month, month.games])).toEqual([
      ["2026-09", 1],
      ["2026-10", 2],
    ]);
  });
});

describe("compareWithClub", () => {
  it("compares a player with everyone else who has enough games", () => {
    const rows = playerRows(players, games);
    const comparisons = compareWithClub("Ann", rows, 2);
    const placement = comparisons.find((comparison) => comparison.metric.id === "average-placement")!;
    // Ann 2.00 vs Ben 2.00, Cal 2.50, Dee 3.67 (Eve has only 1 game).
    expect(placement.betterThan).toBeCloseTo(2.5 / 3);
    expect(placement.clubMedian).toBe(2.5);
  });
});

describe("headToHead", () => {
  it("lists shared games newest first with the record between two players", () => {
    const record = headToHead("Ann", "Ben", games);
    expect(record.games.map((shared) => shared.date)).toEqual(["2026-10-11", "2026-10-10", "2026-09-09"]);
    expect(record.firstAbove).toBe(2);
    expect(record.secondAbove).toBe(1);
    expect(record.firstAveragePlacement).toBe(2);
  });

  it("is empty for players who never met", () => {
    expect(headToHead("Cal", "Eve", games).games).toEqual([]);
  });
});

describe("histogram", () => {
  it("uses round bin edges and puts every value in exactly one bin", () => {
    const values = [2.05, 2.15, 2.18, 2.49, 2.5, 3.1].map((value, index) => ({ label: `P${index}`, value }));
    const bins = histogram(values, 10);
    expect(bins[0].from).toBe(2);
    // A range of 1.05 split into about 10 bins rounds up to 0.2-wide bins: 2.0, 2.2, ... 3.0.
    expect(bins.map((bin) => bin.from)).toEqual([2, 2.2, 2.4, 2.6, 2.8, 3]);
    expect(bins.reduce((sum, bin) => sum + bin.items.length, 0)).toBe(values.length);
    expect(bins[binIndexOf(bins, 2.5)].items).toContain("P4");
  });

  it("supports a fixed width, like 5,000-point score ranges", () => {
    const bins = histogram([{ label: "a", value: -3000 }, { label: "b", value: 25000 }, { label: "c", value: 51000 }], 10, 5000);
    expect(bins[0].from).toBe(-5000);
    expect(bins.at(-1)!.from).toBe(50000);
    expect(bins[binIndexOf(bins, 25000)].items).toEqual(["b"]);
  });

  it("handles every value being the same", () => {
    const bins = histogram([{ label: "a", value: 0.25 }, { label: "b", value: 0.25 }]);
    expect(bins).toHaveLength(1);
    expect(bins[0].items).toEqual(["a", "b"]);
  });
});

describe("variance", () => {
  it("measures how much final scores and points swing", () => {
    // Ann's scores 42,700, -5,000, 35,000: mean 24,233.3.
    const ann = playerStats("Ann", games);
    const mean = (42700 - 5000 + 35000) / 3;
    const expected = Math.sqrt(((42700 - mean) ** 2 + (-5000 - mean) ** 2 + (35000 - mean) ** 2) / 3);
    expect(ann.scoreSpread).toBeCloseTo(expected);
    expect(ann.pointsSpread).toBeGreaterThan(0);
  });
});
