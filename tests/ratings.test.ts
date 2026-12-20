import { describe, expect, it } from "vitest";
import type { ClubGame } from "../src/club/clubData";
import { fillRatesAfter, parsePlayerList, semesterOrder } from "../src/club/parseClubPages";
import { averageOpponentRating, clubRatings, expectedAbove, playStyle, ratingsBefore, START_RATING } from "../src/club/ratings";

/** A game where each seat is [name, score, Rate after, Rate change] as the club site gives them. */
function game(date: string, ...seats: [string, number, number?, number?][]): ClubGame {
  return {
    date,
    seats: seats.map(([name, score, rateAfter, rateChange]) => ({
      name,
      score,
      playerId: name,
      pointChange: null,
      pageRow: null,
      rateAfter: rateAfter ?? null,
      rateChange: rateChange ?? null,
    })) as ClubGame["seats"],
  };
}

describe("clubRatings (the club site's Rate)", () => {
  const games = [
    game("2026-09-02", ["Ann", 40000, 1530, 10], ["Ben", 30000, 1500, 2], ["Cal", 20000, 1480, -4], ["Dee", 10000, 1460, -8]),
    game("2026-09-01", ["Ann", 45000, 1520, 6], ["Ben", 30000, 1498, 1], ["Cal", 15000, 1484, -3], ["Dee", 10000, 1468, -4]),
  ];
  const ratings = clubRatings(games);

  it("uses the site's Rate after each game, not a calculation", () => {
    expect(ratings.get("Ann")!.rating).toBe(1530);
    expect(ratings.get("Dee")!.rating).toBe(1460);
    expect(ratings.get("Ann")!.history.map((point) => [point.date, point.rating])).toEqual([
      ["2026-09-01", 1520],
      ["2026-09-02", 1530],
    ]);
  });

  it("gets each game's starting Rates from the Rate after minus the change", () => {
    expect(ratingsBefore(games, games[0])).toEqual([1520, 1498, 1484, 1468]);
    // Ann's opponents averaged (1498 + 1484 + 1468) / 3 before the second game.
    expect(ratings.get("Ann")!.history[1].opponentRating).toBeCloseTo((1498 + 1484 + 1468) / 3);
  });

  it("keeps the last known Rate, or 1500, for seats the site gave no Rate", () => {
    const withGap = clubRatings([
      game("2026-09-02", ["Ann", 40000], ["New", 30000], ["Cal", 20000, 1480, -4], ["Dee", 10000, 1460, -8]),
      game("2026-09-01", ["Ann", 45000, 1520, 6], ["Ben", 30000, 1498, 1], ["Cal", 15000, 1484, -3], ["Dee", 10000, 1468, -4]),
    ]);
    expect(withGap.get("Ann")!.rating).toBe(1520);
    expect(withGap.get("New")!.rating).toBe(START_RATING);
  });

  it("splits meetings by whether the opponent's Rate was higher, against the odds", () => {
    const ann = ratings.get("Ann")!;
    // Ann was rated highest at both tables: six meetings with lower-rated players, all won.
    expect(ann.versusStronger.meetings).toBe(0);
    expect(ann.versusWeaker.meetings).toBe(6);
    expect(ann.versusWeaker.above).toBe(6);
    const dee = ratings.get("Dee")!;
    expect(dee.versusStronger.meetings).toBe(6);
    expect(dee.versusStronger.expected).toBeLessThan(3);
    expect(averageOpponentRating(ann.history)).toBeGreaterThan(1470);
    expect(averageOpponentRating([])).toBeNull();
  });

  it("gives an even chance between equal ratings", () => {
    expect(expectedAbove(1500, 1500)).toBe(0.5);
    expect(expectedAbove(1700, 1500)).toBeGreaterThan(0.7);
  });
});

describe("fillRatesAfter", () => {
  it("works back from today's Rate through later semesters, then newest game to oldest", () => {
    const [alice] = parsePlayerList(`<a class="player-card" href="/semester/fa26/player/111"><h3>Alice</h3>
      <span class="card-rank-rate"><span class="card-rank">九段</span><small>Rate 1591</small></span>
      <dl class="player-card-stats"><div><dt>Total PT</dt><dd>1</dd></div><div><dt>Games played</dt><dd>2</dd></div><div><dt>Avg. placement</dt><dd>2</dd></div></dl>
      <div class="placement-share"><strong>50%</strong></div><div class="placement-share"><strong>0%</strong></div><div class="placement-share"><strong>50%</strong></div><div class="placement-share"><strong>0%</strong></div></a>`);
    expect(alice.rate).toBe(1591);
    const seat = (pageRow: number, rateChange: number | null) => ({ name: "Alice", score: 0, playerId: "111", pointChange: 0, pageRow, rateChange, rateAfter: null });
    const other = { name: "X", score: 0, playerId: null, pointChange: null, pageRow: null };
    const older = { date: "2026-05-01", seats: [seat(1, 3), other, other, other] } as ClubGame;
    const newer = { date: "2026-05-02", seats: [seat(0, -2), other, other, other] } as ClubGame;
    const later = { date: "2026-09-01", seats: [seat(0, 5), other, other, other] } as ClubGame;
    fillRatesAfter({ players: [alice], games: [newer, older] }, [later]);
    // 1591 now, minus the +5 in a later semester: 1586 after the newest game here, 1588 after the older one.
    expect(newer.seats[0].rateAfter).toBe(1586);
    expect(older.seats[0].rateAfter).toBe(1588);
  });

  it("leaves Rates unknown once a change is missing", () => {
    const player = { id: "111", name: "A", points: 0, gamesPlayed: 1, averagePlacement: 1, placementPercents: [100, 0, 0, 0] as [number, number, number, number], rank: "", rate: 1500 };
    const seat = { name: "A", score: 0, playerId: "111", pointChange: 0, pageRow: 0, rateChange: 1, rateAfter: null };
    const other = { name: "X", score: 0, playerId: null, pointChange: null, pageRow: null };
    const here = { date: "2026-05-01", seats: [seat, other, other, other] } as ClubGame;
    fillRatesAfter({ players: [player], games: [here] }, [{ date: "2026-09-01", seats: [{ ...seat, rateChange: null }, other, other, other] } as ClubGame]);
    expect(here.seats[0].rateAfter).toBeNull();
  });

  it("orders semesters in time", () => {
    expect(["fa26", "sp26", "su26", "fa25"].sort((first, second) => semesterOrder(first) - semesterOrder(second))).toEqual(["fa25", "sp26", "su26", "fa26"]);
  });
});

describe("playStyle", () => {
  it("sorts players into four styles by 1sts and 4ths against the club's middle", () => {
    expect(playStyle(0.35, 0.15, 0.25, 0.25)).toBe("solid");
    expect(playStyle(0.35, 0.35, 0.25, 0.25)).toBe("aggressive");
    expect(playStyle(0.2, 0.15, 0.25, 0.25)).toBe("cautious");
    expect(playStyle(0.2, 0.35, 0.25, 0.25)).toBe("struggling");
  });
});
