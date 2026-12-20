import { describe, expect, it } from "vitest";
import type { PlayerGame } from "../src/club/clubStats";
import {
  changeLuck,
  defaultPeriodSize,
  firstAndRecent,
  gamesInMonth,
  monthsPlayed,
  statChanges,
  summarizePeriod,
} from "../src/club/selfComparison";

function game(date: string, place: number, score: number, points: number): PlayerGame {
  return { date, gameOfDay: 1, place, score, points, gapAbove: null, gapBelow: null, pageRow: null, opponents: [] };
}

// Started rough in September, better by November.
const played: PlayerGame[] = [
  game("2026-09-01", 4, 5000, -50),
  game("2026-09-03", 3, 20000, -20),
  game("2026-09-05", 4, 10000, -40),
  game("2026-09-08", 3, 22000, -18),
  game("2026-11-01", 1, 45000, 65),
  game("2026-11-02", 2, 30000, 10),
  game("2026-11-04", 1, 40000, 60),
  game("2026-11-06", 2, 32000, 12),
];
const ratings = [
  { date: "2026-09-08", rating: 1460, opponentRating: 1500 },
  { date: "2026-11-06", rating: 1540, opponentRating: 1500 },
];

describe("then vs now", () => {
  it("splits first and recent games without overlap", () => {
    const { then, now } = firstAndRecent(played, 10);
    expect(then.map((entry) => entry.date)).toEqual(["2026-09-01", "2026-09-03", "2026-09-05", "2026-09-08"]);
    expect(now.map((entry) => entry.date)).toEqual(["2026-11-01", "2026-11-02", "2026-11-04", "2026-11-06"]);
  });

  it("uses 10 games a side when there are 20 or more, else half", () => {
    expect(defaultPeriodSize(40)).toBe(10);
    expect(defaultPeriodSize(13)).toBe(6);
  });

  it("lists months played and the games in one", () => {
    expect(monthsPlayed(played)).toEqual(["2026-09", "2026-11"]);
    expect(gamesInMonth(played, "2026-11")).toHaveLength(4);
  });

  it("summarizes a period, with the rating after its last game", () => {
    const summary = summarizePeriod(played.slice(0, 4), ratings);
    expect(summary.averagePlacement).toBe(3.5);
    expect(summary.lastRate).toBe(0.5);
    expect(summary.topTwoRate).toBe(0);
    expect(summary.pointsPerGame).toBe(-32);
    expect(summary.ratingAtEnd).toBe(1460);
    expect(summarizePeriod(played.slice(0, 2), ratings).ratingAtEnd).toBeNull();
  });

  it("marks each stat better or worse, knowing lower is better for places", () => {
    const changes = statChanges(summarizePeriod(played.slice(0, 4), ratings), summarizePeriod(played.slice(4), ratings));
    const direction = (id: string) => changes.find((change) => change.id === id)!.direction;
    expect(direction("averagePlacement")).toBe("better");
    expect(direction("lastRate")).toBe("better");
    expect(direction("firstRate")).toBe("better");
    expect(direction("ratingAtEnd")).toBe("better");
    expect(direction("placementSpread")).toBe("same");
  });

  it("calls a big change real and a tiny one luck", () => {
    expect(changeLuck(played.slice(0, 4), played.slice(4), 1.1).verdict).toBe("likely-real");
    const flat = [game("2026-09-01", 2, 30000, 10), game("2026-09-02", 3, 25000, -15)];
    expect(changeLuck(flat, [...flat].reverse(), 1.1).verdict).toBe("could-be-luck");
  });
});
