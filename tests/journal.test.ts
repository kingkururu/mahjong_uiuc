import { describe, expect, it } from "vitest";
import { backupText, mergeLoggedGames, parseBackup, validateGame, type LoggedGame } from "../src/journal/journalData";
import { averageProgression, journalStats, liveOpponents } from "../src/journal/journalStats";

function logged(overrides: Partial<LoggedGame> = {}): LoggedGame {
  return {
    id: "g1",
    date: "2026-10-16",
    source: "club",
    seat: "east",
    place: 2,
    score: 31200,
    riichi: { won: 1, dealtIn: 0, draw: 1, otherWon: 0 },
    ronWins: 1,
    tsumoWins: 1,
    dealIns: 1,
    handsWithCalls: 2,
    hands: 10,
    notes: "",
    ...overrides,
  };
}

describe("validateGame", () => {
  // Regression: a game with a damaged live-tracker hand was accepted, then crashed the Logged games screen.
  it.each([
    ["a hand with no score changes", { round: "East 1", honba: 0, summary: "x" }],
    ["a hand that isn't an object", null],
    ["a hand with no summary", { round: "East 1", honba: 0, changes: [1000, -1000, 0, 0] }],
    ["score changes that aren't four numbers", { round: "East 1", honba: 0, summary: "x", changes: [1000, -1000] }],
  ])("rejects a live record with %s", (_, hand) => {
    const live = { players: ["Me", "A", "B", "C"], scores: [25000, 25000, 25000, 25000], points: [0, 0, 0, 0], hands: [hand] };
    expect(validateGame(logged({ live: live as never }))).toContain("The live-tracker record of this game is damaged.");
  });

  it("rejects a live record without four final scores and club points, which the game details show", () => {
    const hands = [{ round: "East 1", honba: 0, summary: "x", changes: [1000, -1000, 0, 0] }];
    const missing = { players: ["Me", "A", "B", "C"], hands };
    expect(validateGame(logged({ live: missing as never }))).toContain("The live-tracker record of this game is damaged.");
    const complete = { ...missing, scores: [26000, 24000, 25000, 25000], points: [21, -11, -5, -5] };
    expect(validateGame(logged({ live: complete }))).toEqual([]);
  });

  it("accepts a normal game", () => {
    expect(validateGame(logged())).toEqual([]);
  });

  it("asks for a score in hundreds", () => {
    expect(validateGame(logged({ score: 31250 }))[0]).toMatch(/hundreds/);
  });

  it("catches riichi results that don't fit the totals", () => {
    const problems = validateGame(logged({ riichi: { won: 3, dealtIn: 2, draw: 0, otherWon: 0 }, ronWins: 1, tsumoWins: 0, dealIns: 1 }));
    expect(problems).toContain("Riichi that won can't be more than your total wins.");
    expect(problems).toContain("Riichi that dealt in can't be more than your total deal-ins.");
  });

  it("checks wins and deal-ins against hands played", () => {
    expect(validateGame(logged({ hands: 2 }))).toContain("Wins plus deal-ins can't be more than the number of hands.");
    expect(validateGame(logged({ hands: null }))).toEqual([]);
  });
});

describe("backup files", () => {
  it("round-trips games through a backup file", () => {
    const result = parseBackup(backupText([logged(), logged({ id: "g2", place: 1 })]));
    expect("games" in result && result.games.map((game) => game.id)).toEqual(["g1", "g2"]);
  });

  it("rejects files that aren't backups and skips broken games", () => {
    expect(parseBackup("not json")).toEqual({ error: "That file isn't a game backup (it isn't valid JSON)." });
    expect(parseBackup('{"other": 1}')).toEqual({ error: "That file isn't a game backup from this app." });
    const result = parseBackup(JSON.stringify({ games: [logged(), { id: "broken" }] }));
    expect(result).toMatchObject({ skipped: 1 });
  });

  it("treats games logged as Mahjong Soul (no longer a choice) as Other", () => {
    const result = parseBackup(JSON.stringify({ games: [{ ...logged(), source: "mahjong-soul" }] }));
    expect("games" in result && result.games[0].source).toBe("other");
  });

  it("repairs games saved with 0 hands instead of dropping them", () => {
    const result = parseBackup(JSON.stringify({ games: [{ ...logged(), hands: 0 }] }));
    expect("games" in result && result.games[0].hands).toBeNull();
  });

  it("doesn't import a game twice", () => {
    const merged = mergeLoggedGames([logged()], [logged(), logged({ id: "g2", date: "2026-10-20" })]);
    expect(merged.added).toBe(1);
    expect(merged.games.map((game) => game.id)).toEqual(["g2", "g1"]);
  });
});

describe("journalStats", () => {
  const games = [
    logged(),
    logged({ id: "g2", seat: "south", place: 4, score: 5000, riichi: { won: 0, dealtIn: 1, draw: 0, otherWon: 1 }, ronWins: 0, tsumoWins: 0, dealIns: 2, hands: null }),
  ];
  const stats = journalStats(games);

  it("adds up riichi results", () => {
    expect(stats.riichi).toEqual({ total: 4, perGame: 2, won: 1, dealtIn: 1, draw: 1, otherWon: 1 });
  });

  it("counts wins and deal-ins per game", () => {
    expect(stats.wins).toEqual({ total: 2, perGame: 1, ron: 1, tsumo: 1 });
    expect(stats.dealIns).toEqual({ total: 3, perGame: 1.5 });
  });

  it("uses only games with counted hands for per-hand rates", () => {
    expect(stats.perHand).toMatchObject({ games: 1, hands: 10, winRate: 0.2, dealInRate: 0.1, riichiRate: 0.2 });
  });

  it("averages placement by starting seat", () => {
    expect(stats.bySeat.map((seat) => [seat.seat, seat.games, seat.averagePlacement])).toEqual([
      ["east", 1, 2],
      ["south", 1, 4],
      ["west", 0, null],
      ["north", 0, null],
    ]);
  });

  it("handles no games", () => {
    expect(journalStats([]).games).toBe(0);
    expect(journalStats([]).perHand).toBeNull();
  });
});

describe("averageProgression", () => {
  /** A live-tracked game; `changes` are each hand's score changes in seat order (East first). */
  const tracked = (seat: LoggedGame["seat"], players: string[], changes: number[][]): LoggedGame =>
    logged({
      seat,
      live: {
        players,
        scores: [25000, 25000, 25000, 25000],
        points: [0, 0, 0, 0],
        hands: changes.map((change, index) => ({ round: `East ${index + 1}`, honba: 0, summary: "", changes: change })),
      },
    });

  // You're East in one game (+8,000 then −3,900) and South in another (−2,000 in its only hand).
  const games = [
    tracked("east", ["Me", "Ann", "Ben", "Cal"], [
      [8000, -8000, 0, 0],
      [-3900, 0, 3900, 0],
    ]),
    tracked("south", ["Ann", "Me", "Dee", "Cal"], [[2000, -2000, 0, 0]]),
    logged(), // logged by hand: no hand-by-hand scores, so left out
  ];

  it("measures every game from start to end, so a 2-hand and a 1-hand game line up", () => {
    const points = averageProgression(games);
    expect(points).toHaveLength(11);
    expect(points[0]).toMatchObject({ progress: 0, me: 25000 });
    // Halfway: the 2-hand game is after its first hand (33,000), the 1-hand game halfway through it (24,000).
    expect(points[5].me).toBe((33000 + 24000) / 2);
    // The end: 29,100 and 23,000.
    expect(points[10]).toMatchObject({ progress: 1, me: (29100 + 23000) / 2 });
    // Opponents' scores always balance yours: the four scores add up to 100,000.
    expect(points[10].opponents).toBeCloseTo((100000 - 26050) / 3);
  });

  it("keeps your line the same whoever you compare with", () => {
    // Regression: comparing used to switch your line to only the games played with that person.
    const alone = averageProgression(games).map((point) => point.me);
    expect(averageProgression(games, "Dee").map((point) => point.me)).toEqual(alone);
    expect(averageProgression(games, "Ann").map((point) => point.me)).toEqual(alone);
  });

  it("gives the compared player a line from start to end of the games they played", () => {
    // Regression: the compared line used to stop at the last hand of their (shorter) games.
    const withAnn = averageProgression(games, "Ann");
    expect(withAnn.every((point) => point.compare !== null)).toBe(true);
    expect(withAnn[10].compare).toBe((17000 + 27000) / 2);
    expect(averageProgression(games, "Dee").map((point) => point.compare)).toEqual(Array(11).fill(25000));
    expect(averageProgression(games).every((point) => point.compare === null)).toBe(true);
  });

  it("lists the players you've played, most games first", () => {
    expect(liveOpponents(games)).toEqual([
      { name: "Ann", games: 2 },
      { name: "Cal", games: 2 },
      { name: "Ben", games: 1 },
      { name: "Dee", games: 1 },
    ]);
  });

  it("has nothing to show without live-tracked games", () => {
    expect(averageProgression([logged()])).toEqual([]);
  });
});

