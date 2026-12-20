import { describe, expect, it } from "vitest";
import type { ClubGame } from "../src/club/clubData";
import { playerStats } from "../src/club/clubStats";
import { allResults, analyzePlayer, periodHighlights, periodOf, periodsWithGames, topResults } from "../src/club/records";

function game(date: string, ...seats: [string, number][]): ClubGame {
  return {
    date,
    seats: seats.map(([name, score]) => ({ name, score, playerId: name, pointChange: null, pageRow: null })) as ClubGame["seats"],
  };
}

const games: ClubGame[] = [
  game("2026-09-28", ["Ann", 60000], ["Ben", 25000], ["Cal", 10000], ["Dee", 5000]),
  game("2026-10-01", ["Ben", 40000], ["Cal", 30000], ["Dee", 20000], ["Ann", 10000]),
  game("2026-10-02", ["Ann", 32000], ["Cal", 30000], ["Ben", 28000], ["Dee", 10000]),
  game("2026-10-03", ["Cal", 45000], ["Ann", 30000], ["Dee", 15000], ["Ben", 10000]),
];

describe("records", () => {
  it("lists every player's result in every game", () => {
    expect(allResults(games)).toHaveLength(16);
  });

  it("finds the best and worst games by club points", () => {
    const results = allResults(games);
    const [best] = topResults(results, "points", true, 1);
    expect(best).toMatchObject({ name: "Ann", date: "2026-09-28", points: 80 }); // 35 + 45
    const [worst] = topResults(results, "points", false, 1);
    expect(worst).toMatchObject({ name: "Dee", date: "2026-09-28", points: -55 }); // −20 − 35
  });

  it("finds the highest final score and shows the whole table", () => {
    const [top] = topResults(allResults(games), "score", true, 1);
    expect(top.score).toBe(60000);
    expect(top.table.map((seat) => seat.name)).toEqual(["Ann", "Ben", "Cal", "Dee"]);
  });
});

describe("analyzePlayer", () => {
  const ann = analyzePlayer(playerStats("Ann", games));

  it("adds up club points by place", () => {
    // 1sts: +80 and +52; 2nd: +10; 4th: −50.
    expect(ann.pointsByPlace).toEqual([132, 10, 0, -50]);
  });

  it("checks results right after a 1st and a 4th", () => {
    // After the Sep 28 1st came a 4th; after the Oct 1 4th came a 1st; after the Oct 2 1st, a 2nd.
    expect(ann.afterFirst).toEqual({ games: 2, averagePlacement: 3 });
    expect(ann.afterFourth).toEqual({ games: 1, averagePlacement: 1 });
  });

  it("measures margins and the cost of 4ths", () => {
    expect(ann.winningMargin).toBe((35000 + 2000) / 2);
    expect(ann.losingMargin).toBe(10000);
    expect(ann.costOfFourths).toBe(20);
  });
});

describe("period highlights", () => {
  it("groups games into weeks (starting Monday) and months", () => {
    expect(periodOf("2026-09-28", "week")).toBe("2026-09-28");
    expect(periodOf("2026-10-03", "week")).toBe("2026-09-28");
    expect(periodsWithGames(games, "month")).toEqual(["2026-10", "2026-09"]);
  });

  it("picks out the standouts of a month", () => {
    const october = periodHighlights(games, "month", "2026-10", 2);
    expect(october.games).toBe(3);
    expect(october.mostGames?.games).toBe(3);
    expect(october.biggestGame).toMatchObject({ name: "Cal", points: 65 }); // 20 + 45
    expect(october.mostFirsts?.firsts).toBe(1);
  });

  it("only gives best average placement to players with enough games", () => {
    expect(periodHighlights(games, "month", "2026-09", 2).bestAverage).toBeNull();
  });
});
