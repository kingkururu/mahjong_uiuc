import { describe, expect, it } from "vitest";
import type { ClubGame } from "../src/club/clubData";
import { luckCheck, playerAdvice } from "../src/club/playerAdvice";

type Seat = [name: string, score: number];

/** A game where seats are listed in finishing order; pageRow 1 is the older game of the day. */
function game(date: string, pageRow: number, ...seats: Seat[]): ClubGame {
  return {
    date,
    seats: seats.map(([name, score]) => ({ name, score, playerId: name, pointChange: null, pageRow })) as ClubGame["seats"],
  };
}

const day = (index: number) => `2026-09-${String(index + 1).padStart(2, "0")}`;

// "Me" plays two games a day for 16 days: always 4th in the first game, always 1st in the second.
const streaky: ClubGame[] = Array.from({ length: 16 }, (_, index) => [
  game(day(index), 1, ["Cy", 45000], ["Al", 30000], ["Bo", 20000], ["Me", 5000]),
  game(day(index), 0, ["Me", 45000], ["Al", 30000], ["Bo", 20000], ["Di", 5000]),
]).flat();

// "Even" finishes each place 8 times in an order where no game of the day, weekday, or game right
// after a 1st or 4th differs from their 2.50 average by 0.3 or more, so nothing stands out.
const evenPlaces = [4, 4, 4, 1, 2, 4, 2, 3, 1, 1, 4, 3, 1, 3, 2, 1, 4, 1, 4, 2, 2, 3, 3, 3, 2, 3, 1, 1, 2, 3, 4, 2];
const steady: ClubGame[] = evenPlaces.map((placeNumber, index) => {
  const seats: Seat[] = [["Al", 40000], ["Bo", 30000], ["Cy", 20000]];
  seats.splice(placeNumber - 1, 0, ["Even", 0]);
  return game(day(Math.floor(index / 2)), index % 2 === 0 ? 1 : 0, ...seats.map(([name], seat): Seat => [name, 40000 - seat * 10000]));
});

describe("playerAdvice", () => {
  it("finds the contexts where a player does worse, with a tip for each", () => {
    const advice = playerAdvice("Me", streaky);
    expect(advice.overall).toBe(2.5);
    const firstGame = advice.weaker.find((item) => item.id === "game-of-day-1");
    expect(firstGame).toMatchObject({ games: 16, averagePlacement: 4 });
    expect(firstGame?.text).toBe("In the first game of the day: average placement 4.00 over 16 games, vs 2.50 overall.");
    expect(firstGame?.situation).toBe("In the first game of the day");
    expect(advice.weaker.every((item) => item.tip)).toBe(true);
  });

  it("finds the contexts where a player does better", () => {
    const advice = playerAdvice("Me", streaky);
    expect(advice.stronger.find((item) => item.id === "game-of-day-2")).toMatchObject({ games: 16, averagePlacement: 1 });
    // Every 4th is followed by a 1st later that day.
    expect(advice.stronger.find((item) => item.id === "after-4th")).toMatchObject({ averagePlacement: 1 });
  });

  it("shows at most three of each, biggest differences first", () => {
    const advice = playerAdvice("Me", streaky);
    expect(advice.weaker.length).toBeLessThanOrEqual(3);
    expect(advice.stronger.length).toBeLessThanOrEqual(3);
    const gaps = advice.weaker.map((item) => item.averagePlacement - advice.overall);
    expect(gaps).toEqual([...gaps].sort((first, second) => second - first));
  });

  it("marks a big gap over many games as likely real", () => {
    // Always 4th in the first game of the day over 16 of 32 games is no accident.
    const firstGame = playerAdvice("Me", streaky).weaker.find((item) => item.id === "game-of-day-1")!;
    expect(firstGame.luck.verdict).toBe("likely-real");
    expect(firstGame.luck.text).toMatch(/^Likely a real pattern/);
  });

  it("marks a modest gap over a few games as could be luck, with the odds", () => {
    // 6 of 40 games, half a place worse, for a player whose places usually vary by 1.1.
    const luck = luckCheck({ games: 6, averagePlacement: 3.0 }, 2.5, 1.1, 40);
    expect(luck.verdict).toBe("could-be-luck");
    expect(luck.chance).toBeCloseTo(0.23, 2);
    expect(luck.text).toBe("Could be luck: a gap this big happens by chance about 1 in 4 times over 6 games.");
  });

  it("puts a middling gap in between", () => {
    expect(luckCheck({ games: 12, averagePlacement: 3.1 }, 2.5, 1.1, 40).verdict).toBe("might-be-real");
  });

  it("says nothing stands out for a player who places the same everywhere", () => {
    const advice = playerAdvice("Even", steady);
    expect(advice.stronger).toEqual([]);
    expect(advice.weaker).toEqual([]);
  });

  it("gives no advice for a player with no games", () => {
    expect(playerAdvice("Nobody", streaky)).toEqual({ overall: 0, stronger: [], weaker: [] });
  });
});
