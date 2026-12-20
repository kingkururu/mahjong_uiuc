import { describe, expect, it } from "vitest";
import type { ClubGame } from "../src/club/clubData";
import { gamesPerWeek, leaderboards, opponentRecords, playerStats, topPairs, weekdayOf } from "../src/club/clubStats";

/** A game with seats listed in finishing order; ids are the names. */
function game(date: string, ...seats: [string, number][]): ClubGame {
  return {
    date,
    seats: seats.map(([name, score]) => ({ name, score, playerId: name, pointChange: null, pageRow: null })) as ClubGame["seats"],
  };
}

const games: ClubGame[] = [
  game("2026-10-09", ["Ann", 42700], ["Ben", 39900], ["Cal", 12900], ["Dee", 4500]),
  game("2026-10-10", ["Ben", 50000], ["Cal", 30000], ["Dee", 25000], ["Ann", -5000]),
  game("2026-10-11", ["Ann", 35000], ["Eve", 30000], ["Ben", 20000], ["Dee", 15000]),
];

describe("playerStats", () => {
  const ann = playerStats("Ann", games);

  it("counts placements and averages", () => {
    expect(ann.games).toBe(3);
    expect(ann.placementCounts).toEqual([2, 0, 0, 1]);
    expect(ann.averagePlacement).toBe(2);
    expect(ann.topTwoRate).toBeCloseTo(2 / 3);
    expect(ann.bustRate).toBeCloseTo(1 / 3);
  });

  it("totals club points and builds the running timeline oldest first", () => {
    // +62.7, then (−5000 − 25000)/1000 − 35 = −65, then 10 + 45 = +55.
    expect(ann.totalPoints).toBe(52.7);
    expect(ann.timeline.map((entry) => entry.runningPoints)).toEqual([62.7, -2.3, 52.7]);
    expect(ann.best?.points).toBe(62.7);
    expect(ann.worst?.points).toBe(-65);
  });

  it("finds the longest run without a 4th place", () => {
    expect(ann.longestStreakWithoutLast).toBe(1);
    expect(playerStats("Ben", games).longestStreakWithoutLast).toBe(3);
  });

  it("groups games by weekday", () => {
    expect(weekdayOf("2026-10-09")).toBe("Friday");
    expect(ann.byWeekday.map((day) => day.weekday)).toEqual(["Friday", "Saturday", "Sunday"]);
  });

  it("returns empty stats for someone with no games", () => {
    const nobody = playerStats("Zed", games);
    expect(nobody.games).toBe(0);
    expect(nobody.best).toBeNull();
  });
});

describe("opponentRecords", () => {
  it("lists opponents by games together with the head-to-head record", () => {
    const records = opponentRecords("Ann", games);
    expect(records.map((record) => record.name)).toEqual(["Ben", "Dee", "Cal", "Eve"]);
    const ben = records[0];
    expect(ben.gamesTogether).toBe(3);
    expect(ben.finishedAbove).toBe(2);
    expect(ben.finishedBelow).toBe(1);
    expect(ben.opponentAveragePlacement).toBeCloseTo(2);
  });
});

describe("topPairs", () => {
  it("ranks pairs by shared tables", () => {
    const [top] = topPairs(games, 1);
    expect(top.gamesTogether).toBe(3);
    expect([top.firstName, top.secondName].sort()).toEqual(["Ann", "Ben"].sort());
  });
});

describe("new stats", () => {
  const ann = playerStats("Ann", games);

  it("measures score size and close finishes", () => {
    expect(ann.averageScoreByPlace).toEqual([38850, null, null, -5000]);
    expect(ann.bigWinRate).toBe(0);
    // Ann's only non-1st game: 4th, 30,000 behind 3rd.
    expect(ann.nearlyHigherRate).toBe(0);
    // Ann's non-4th games: 2,800 and 5,000 ahead of 2nd.
    expect(ann.nearlyLowerRate).toBe(0);
    const cal = playerStats("Cal", games);
    // Cal's 2nd place on Oct 10 was 5,000 ahead of Dee; 3rd on Oct 9 was 27,000 behind Ben.
    expect(cal.nearlyLowerRate).toBe(0);
  });

  it("counts finishes within 2,000 points of the next place", () => {
    const close = [game("2026-10-12", ["Ben", 40000], ["Ann", 31000], ["Cal", 30000], ["Dee", -1000])];
    const stats = playerStats("Ann", close);
    expect(stats.nearlyLowerRate).toBe(1); // 1,000 ahead of 3rd
    expect(stats.nearlyHigherRate).toBe(0); // 9,000 behind 1st
    expect(playerStats("Cal", close).nearlyHigherRate).toBe(1);
  });

  it("tracks streaks and the rolling average placement", () => {
    expect(ann.longestFirstStreak).toBe(1);
    expect(ann.longestLastStreak).toBe(1);
    expect(ann.currentRunWithoutLast).toBe(1);
    expect(ann.rollingPlacement).toEqual([1, 2.5, 2]);
  });

  it("groups games by week starting Monday", () => {
    // Oct 9–11, 2026 are Friday to Sunday of the week starting Monday Oct 5.
    expect(ann.byWeek).toEqual([{ weekStart: "2026-10-05", games: 3, averagePlacement: 2 }]);
  });

  it("orders games on the same day using the player's page", () => {
    const sameDay: ClubGame[] = [
      { ...game("2026-10-09", ["Ann", 40000], ["Ben", 30000], ["Cal", 20000], ["Dee", 10000]) },
      { ...game("2026-10-09", ["Ben", 40000], ["Cal", 30000], ["Dee", 20000], ["Ann", 10000]) },
    ];
    // On Ann's page the 4th place is row 0 (newest) and the 1st place is row 1 (older).
    sameDay[0].seats[0].pageRow = 1;
    sameDay[1].seats[3].pageRow = 0;
    const stats = playerStats("Ann", sameDay);
    expect(stats.timeline.map((entry) => [entry.place, entry.gameOfDay])).toEqual([
      [1, 1],
      [4, 2],
    ]);
    expect(stats.byGameOfDay.map((group) => group.label)).toEqual(["1st game of the day", "2nd game"]);
  });

  it("splits games into tougher, middle, and easier tables", () => {
    const ben = playerStats("Ben", games);
    expect(ben.byTableStrength.reduce((sum, group) => sum + group.games, 0)).toBe(3);
  });
});

describe("leaderboards", () => {
  const players = ["Ann", "Ben", "Cal", "Dee", "Eve"].map((name) => ({ key: name, name }));
  const board = (id: string, minGames = 1) => leaderboards(players, games, minGames, 10).find((entry) => entry.id === id)!;

  it("ranks average placement with the lowest first", () => {
    // Ann, Ben, and Eve all average 2.00 and share 1st; then Cal 2.50 and Dee 3.67.
    const entries = board("average-placement").entries;
    expect(entries.map((entry) => entry.rank)).toEqual([1, 1, 1, 4, 5]);
    expect(entries.at(-1)!.name).toBe("Dee");
  });

  it("says which way is better, so the bars can grow toward the leader", () => {
    expect(board("average-placement").lowerIsBetter).toBe(true);
    expect(board("fourth-rate").lowerIsBetter).toBe(true);
    expect(board("points").lowerIsBetter).toBe(false);
    expect(board("first-rate").lowerIsBetter).toBe(false);
  });

  it("leaves players with too few games off every board", () => {
    // Eve has 1 game, so a 3-game minimum removes her from averages and totals alike.
    expect(board("average-placement", 3).entries.map((entry) => entry.name)).not.toContain("Eve");
    expect(board("games", 3).entries.map((entry) => entry.name)).not.toContain("Eve");
    expect(board("biggest-game", 3).entries.map((entry) => entry.name)).not.toContain("Eve");
  });

  it("finds the biggest single game and when it was", () => {
    const [top] = board("biggest-game").entries;
    expect(top).toMatchObject({ name: "Ben", value: 50000, detail: "2026-10-10" });
  });

  it("only lists players who have done the thing at least once", () => {
    // Nobody reached 50,000+ except Ben's 50,000 game.
    expect(board("big-wins").entries.map((entry) => entry.name)).toEqual(["Ben"]);
  });
});

describe("gamesPerWeek", () => {
  const game = (date: string) => ({ date, seats: [] }) as unknown as ClubGame;

  it("counts games by week, with quiet weeks in between as 0", () => {
    // Monday Sep 7 and Wednesday Sep 9 share a week; Sep 21 is two weeks later.
    expect(gamesPerWeek([game("2026-09-07"), game("2026-09-09"), game("2026-09-21")])).toEqual([
      { week: "2026-09-07", count: 2 },
      { week: "2026-09-14", count: 0 },
      { week: "2026-09-21", count: 1 },
    ]);
  });

  it("is empty with no games", () => {
    expect(gamesPerWeek([])).toEqual([]);
  });
});
