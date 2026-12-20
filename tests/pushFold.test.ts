import { describe, expect, it } from "vitest";
import { clubPoints, dealInRisk } from "../src/pushFold";

describe("clubPoints", () => {
  it("adds placement points, so a higher score always earns more", () => {
    const points = clubPoints([40000, 30000, 20000, 10000]);
    expect(points[0]).toBeGreaterThan(points[1]);
    expect(points[1]).toBeGreaterThan(points[2]);
    expect(points[2]).toBeGreaterThan(points[3]);
  });

  it("splits the placement points between tied players", () => {
    const points = clubPoints([25000, 25000, 25000, 25000]);
    expect(new Set(points).size).toBe(1);
  });
});

describe("dealInRisk", () => {
  it("is higher when pushing a hand further from ready, and against two threats", () => {
    expect(dealInRisk("far", "middle", "riichi", 1)).toBeGreaterThan(dealInRisk("ready", "middle", "riichi", 1));
    expect(dealInRisk("ready", "middle", "riichi", 2)).toBeGreaterThan(dealInRisk("ready", "middle", "riichi", 1));
    expect(dealInRisk("ready", "middle", "open", 1)).toBeLessThan(dealInRisk("ready", "middle", "riichi", 1));
  });
});
