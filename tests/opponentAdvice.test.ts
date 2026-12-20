import { describe, expect, it } from "vitest";
import type { ClubGame } from "../src/club/clubData";
import { opponentAdvice } from "../src/club/opponentAdvice";

type Seat = [name: string, score: number];

function game(date: string, pageRow: number, ...seats: Seat[]): ClubGame {
  return {
    date,
    seats: seats.map(([name, score]) => ({ name, score, playerId: name, pointChange: null, pageRow })) as ClubGame["seats"],
  };
}

const day = (index: number) => `2026-09-${String(index + 1).padStart(2, "0")}`;

// "Me" always finishes 4th when Cy is at the table (Cy wins every time) and 1st when Di is there.
const games: ClubGame[] = Array.from({ length: 16 }, (_, index) => [
  game(day(index), 1, ["Cy", 45000], ["Al", 30000], ["Bo", 20000], ["Me", 5000]),
  game(day(index), 0, ["Me", 45000], ["Al", 30000], ["Bo", 20000], ["Di", -2000]),
]).flat();

describe("opponentAdvice", () => {
  it("names the opponents to watch out for, with how they play and what to do", () => {
    const [cy] = opponentAdvice("Me", games).watchOut;
    expect(cy).toMatchObject({ name: "Cy", games: 16, averagePlacement: 4, above: 0, below: 16 });
    expect(cy.tip).toMatch(/Cy takes 1st in 100% of your games together/);
    expect(cy.luck.verdict).toBe("likely-real");
  });

  it("names the opponents who make good tables", () => {
    const [di] = opponentAdvice("Me", games).playWith;
    expect(di).toMatchObject({ name: "Di", averagePlacement: 1, above: 16, below: 0 });
    // Di ends below 0 in every shared game, so there are points to take.
    expect(di.tip).toMatch(/Di goes below 0 in 100%/);
  });

  it("leaves out opponents who are at every table", () => {
    const named = [...opponentAdvice("Me", games).playWith, ...opponentAdvice("Me", games).watchOut].map((note) => note.name);
    expect(named).not.toContain("Al");
  });
});
