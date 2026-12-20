import { describe, expect, it } from "vitest";
import {
  deleteHand,
  finalResult,
  liveState,
  replaceHand,
  roundName,
  scoreProgression,
  toLoggedGame,
  typedPointsProblems,
  type LiveEvent,
  type LiveGame,
} from "../src/live/liveGame";
import { validateGame } from "../src/journal/journalData";
import { clubRules } from "../src/rules";

function game(events: LiveEvent[]): LiveGame {
  return {
    id: "test",
    date: "2026-10-16",
    source: "club",
    players: [{ name: "Ann", clubId: null }, { name: "Ben", clubId: null }, { name: "Cal", clubId: null }, { name: "Dee", clubId: null }],
    me: 0,
    events,
  };
}

const state = (events: LiveEvent[]) => liveState(game(events), clubRules);
const total = (events: LiveEvent[]) => {
  const current = state(events);
  return current.scores.reduce((sum, score) => sum + score, 0) + current.riichiSticks * 1000;
};
const ron = (winner: 0 | 1 | 2 | 3, from: 0 | 1 | 2 | 3, han: number, fu: number): LiveEvent => ({ type: "win", winner, from, han, fu, yakumanCount: 0 });
const tsumo = (winner: 0 | 1 | 2 | 3, han: number, fu: number): LiveEvent => ({ type: "win", winner, from: null, han, fu, yakumanCount: 0 });

describe("liveState", () => {
  it("starts at East 1 with everyone on 25,000", () => {
    const start = state([]);
    expect(roundName(start)).toBe("East 1");
    expect(start.dealer).toBe(0);
    expect(start.scores).toEqual([25000, 25000, 25000, 25000]);
  });

  it("pays a non-dealer ron and moves the dealer on", () => {
    const after = state([ron(2, 1, 3, 30)]);
    expect(after.scores).toEqual([25000, 21100, 28900, 25000]);
    expect(roundName(after)).toBe("East 2");
    expect(after.dealer).toBe(1);
    expect(after.honba).toBe(0);
  });

  it("collects riichi sticks for the winner", () => {
    const after = state([{ type: "riichi", player: 2 }, { type: "riichi", player: 3 }, ron(2, 3, 1, 30)]);
    // Cal: −1,000 riichi + 1,000 ron + 2,000 sticks. Dee: −1,000 riichi − 1,000 ron.
    expect(after.scores).toEqual([25000, 25000, 27000, 23000]);
    expect(after.riichiSticks).toBe(0);
    expect(after.hands[0].changes).toEqual([0, 0, 2000, -2000]);
  });

  it("repeats the hand with a honba when the dealer wins", () => {
    const after = state([tsumo(0, 1, 30), tsumo(0, 1, 30)]);
    // Dealer tsumo 1 han 30 fu is 500 all; the second time each pays 100 more for the honba.
    expect(after.scores).toEqual([25000 + 1500 + 1800, 25000 - 500 - 600, 25000 - 500 - 600, 25000 - 500 - 600]);
    expect(roundName(after)).toBe("East 1");
    expect(after.honba).toBe(2);
  });

  it("pays tenpai at a draw and moves on if the dealer is noten", () => {
    const after = state([{ type: "draw", tenpai: [1] }]);
    expect(after.scores).toEqual([24000, 28000, 24000, 24000]);
    expect(roundName(after)).toBe("East 2");
    expect(after.honba).toBe(1);
  });

  it("keeps the dealer after a draw where the dealer is tenpai, and leaves riichi sticks on the table", () => {
    const after = state([{ type: "riichi", player: 0 }, { type: "draw", tenpai: [0, 2] }]);
    expect(after.scores).toEqual([25500, 23500, 26500, 23500]);
    expect(after.riichiSticks).toBe(1);
    expect(roundName(after)).toBe("East 1");
  });

  it("charges a chonbo 3,000 to each player, returns riichi, and replays the hand", () => {
    const after = state([{ type: "riichi", player: 3 }, { type: "chonbo", player: 1 }]);
    expect(after.scores).toEqual([28000, 16000, 28000, 28000]);
    expect(after.riichiSticks).toBe(0);
    expect(roundName(after)).toBe("East 1");
    expect(after.honba).toBe(0);
  });

  it("always keeps 100,000 points between the scores and the table", () => {
    const events: LiveEvent[] = [
      { type: "riichi", player: 1 },
      tsumo(1, 2, 40),
      { type: "draw", tenpai: [0, 3] },
      { type: "riichi", player: 2 },
      ron(3, 0, 4, 30),
      { type: "chonbo", player: 2 },
    ];
    for (let count = 0; count <= events.length; count++) expect(total(events.slice(0, count))).toBe(100000);
  });

  it("ends after South 4 when the dealer doesn't win, but plays on while the South 4 dealer wins", () => {
    // Eight non-dealer wins take the game from East 1 through South 4.
    const toSouth4: LiveEvent[] = [ron(1, 2, 1, 30), ron(2, 3, 1, 30), ron(3, 0, 1, 30), ron(0, 1, 1, 30), ron(1, 2, 1, 30), ron(2, 3, 1, 30), ron(3, 0, 1, 30)];
    const atSouth4 = state(toSouth4);
    expect(roundName(atSouth4)).toBe("South 4");
    expect(atSouth4.dealer).toBe(3);
    expect(state([...toSouth4, ron(3, 0, 1, 30)]).finished).toBe(false); // dealer won: play on
    expect(state([...toSouth4, ron(0, 1, 1, 30)]).finished).toBe(true);
  });
});

describe("finalResult", () => {
  it("gives leftover riichi sticks to 1st and works out club points", () => {
    const end = state([{ type: "riichi", player: 1 }, ron(0, 2, 3, 30)]);
    // Ann is the dealer: ron 3 han 30 fu is 5,800, plus Ben's riichi stick.
    // Ann 31,800, Ben 24,000, Cal 19,200, Dee 25,000; no sticks left after the win.
    const result = finalResult(end, clubRules);
    expect(result.scores).toEqual([31800, 24000, 19200, 25000]);
    expect(result.order).toEqual([0, 3, 1, 2]);
    expect(result.places).toEqual([1, 3, 4, 2]);
    expect(result.points[0]).toBe(51.8); // 6.8 + 45
  });

  it("adds sticks still on the table to 1st place", () => {
    const end = state([{ type: "riichi", player: 2 }, { type: "draw", tenpai: [2] }]);
    const result = finalResult(end, clubRules);
    expect(result.scores[2]).toBe(25000 - 1000 + 3000 + 1000);
  });
});

describe("toLoggedGame", () => {
  it("turns a finished game into a log entry from my seat", () => {
    const events: LiveEvent[] = [
      { type: "riichi", player: 0 },
      tsumo(0, 3, 30), // my riichi wins (dealer tsumo)
      { type: "riichi", player: 0 },
      ron(2, 0, 2, 30), // my riichi deals in
      { type: "riichi", player: 0 },
      { type: "draw", tenpai: [0] }, // my riichi draws
      ron(3, 1, 1, 30), // someone else wins, I'm not in riichi
    ];
    const current = state(events);
    const logged = toLoggedGame(game(events), current, clubRules)!;
    expect(logged.seat).toBe("east");
    expect(logged.riichi).toEqual({ won: 1, dealtIn: 1, draw: 1, otherWon: 0 });
    expect([logged.ronWins, logged.tsumoWins, logged.dealIns, logged.hands]).toEqual([0, 1, 1, 4]);
    expect(logged.score).toBe(finalResult(current, clubRules).scores[0]);
    expect(validateGame(logged)).toEqual([]);
  });

  it("keeps each hand's dealer, riichi, and result for the hand-by-hand stats", () => {
    const events: LiveEvent[] = [{ type: "riichi", player: 0 }, tsumo(0, 3, 30), ron(2, 0, 2, 30), { type: "draw", tenpai: [0] }];
    const logged = toLoggedGame(game(events), state(events), clubRules)!;
    expect(logged.live!.hands.map(({ dealer, riichi, outcome }) => ({ dealer, riichi, outcome }))).toEqual([
      { dealer: 0, riichi: [0], outcome: { kind: "win", winner: 0, from: null } },
      { dealer: 0, riichi: [], outcome: { kind: "win", winner: 2, from: 0 } },
      { dealer: 1, riichi: [], outcome: { kind: "draw" } },
    ]);
  });

  it("leaves the hand count empty for a game ended before any hand", () => {
    // Regression: it saved 0 hands, which the log rejected, so the game never appeared there.
    const logged = toLoggedGame(game([]), state([]), clubRules)!;
    expect(logged.hands).toBeNull();
    expect(validateGame(logged)).toEqual([]);
  });

  it("isn't possible when I'm not one of the players", () => {
    expect(toLoggedGame({ ...game([]), me: null }, state([]), clubRules)).toBeNull();
  });
});

describe("typed points", () => {
  it("pays a typed ron plus honba and riichi sticks", () => {
    const after = state([
      { type: "draw", tenpai: [0] }, // dealer tenpai: 1 honba, dealer stays
      { type: "riichi", player: 2 },
      { type: "win", winner: 1, from: 2, han: 0, fu: 0, yakumanCount: 0, points: { ron: 5200 } },
    ]);
    // Ben gets 5,200 + 300 honba + Cal's riichi stick.
    expect(after.scores[1]).toBe(25000 - 1000 + 5200 + 300 + 1000);
    expect(after.hands.at(-1)!.summary).toContain("5,200 (typed)");
  });

  it("pays a typed non-dealer tsumo with the dealer's share", () => {
    const after = state([{ type: "win", winner: 2, from: null, han: 0, fu: 0, yakumanCount: 0, points: { dealer: 2000, nonDealer: 1000 } }]);
    expect(after.scores).toEqual([23000, 24000, 29000, 24000]);
  });

  it("pays a typed dealer tsumo from everyone", () => {
    const after = state([{ type: "win", winner: 0, from: null, han: 0, fu: 0, yakumanCount: 0, points: { all: 4000 } }]);
    expect(after.scores).toEqual([37000, 21000, 21000, 21000]);
  });

  it("asks for the right amounts", () => {
    expect(typedPointsProblems({ ron: 3950 }, "ron", false)).toHaveLength(1);
    expect(typedPointsProblems({ dealer: 2000 }, "tsumo", false)).toEqual(["Enter what each non-dealer pays in hundreds (for example 3900)."]);
    expect(typedPointsProblems({ all: 2000 }, "tsumo", true)).toEqual([]);
  });
});

describe("scoreProgression", () => {
  it("lists everyone's score at the start and after each hand", () => {
    const progression = scoreProgression(state([ron(2, 1, 3, 30), { type: "draw", tenpai: [0] }, { type: "riichi", player: 3 }]));
    expect(progression.map((point) => point.label)).toEqual(["Start", "East 1", "East 2", "Now"]);
    expect(progression[1].scores).toEqual([25000, 21100, 28900, 25000]);
    expect(progression[3].scores[3]).toBe(25000 - 1000 - 1000);
  });
});

describe("editing a recorded hand", () => {
  // East 1: Ben riichi, Ann (dealer) wins by ron from Ben. East 1-1: Cal tsumo. East 2: Dee ron from Ann.
  const events: LiveEvent[] = [{ type: "riichi", player: 1 }, ron(0, 1, 3, 30), tsumo(2, 2, 30), ron(3, 0, 1, 30)];

  it("knows which events each hand came from", () => {
    expect(state(events).hands.map((hand) => [hand.firstEvent, hand.lastEvent])).toEqual([
      [0, 1],
      [2, 2],
      [3, 3],
    ]);
  });

  it("replaces a hand's riichi and result, and replays later hands", () => {
    const original = game(events);
    const [first] = liveState(original, clubRules).hands;
    // Ann's win was really Cal's ron from Ben, and nobody declared riichi.
    const edited = liveState(replaceHand(original, first, [], ron(2, 1, 3, 30)), clubRules);
    expect(edited.hands[0].riichi).toEqual([]);
    expect(edited.hands[0].changes).toEqual([0, -3900, 3900, 0]);
    // Cal wasn't the dealer, so the deal moved on: the next hand is East 2 with Ben dealing.
    expect(edited.hands[1].round).toBe("East 2");
    expect(edited.hands[1].dealer).toBe(1);
    expect(edited.hands).toHaveLength(3);
    expect(edited.scores.reduce((sum, score) => sum + score, 0)).toBe(100000);
  });

  it("deletes a hand with its riichi declarations", () => {
    const original = game(events);
    const [first] = liveState(original, clubRules).hands;
    const after = liveState(deleteHand(original, first), clubRules);
    expect(after.hands).toHaveLength(2);
    expect(after.hands[0].summary).toContain("Cal tsumo");
    expect(after.hands[0].honba).toBe(0);
    expect(after.riichiSticks).toBe(0);
  });

  it("flags typed points that no longer fit after the dealer changes", () => {
    // Dee wins (deal moves to Ben), Ben wins as dealer (Ben repeats), then Cal's typed non-dealer tsumo.
    const typed: LiveEvent = { type: "win", winner: 2, from: null, han: 0, fu: 0, yakumanCount: 0, points: { dealer: 2000, nonDealer: 1000 } };
    const original = game([ron(3, 0, 1, 30), ron(1, 0, 1, 30), typed]);
    const hands = liveState(original, clubRules).hands;
    expect(hands[2].problem).toBeUndefined();
    // If the second hand was really Dee's win, the deal moves to Cal, so Cal's tsumo is now a dealer tsumo.
    const edited = liveState(replaceHand(original, hands[1], [], ron(3, 0, 1, 30)), clubRules);
    expect(edited.hands[2].dealer).toBe(2);
    expect(edited.hands[2].problem).toContain("Cal is the dealer");
  });
});

describe("saving a live game to the log", () => {
  it("keeps the whole table and every hand", () => {
    const tracked = game([ron(0, 3, 3, 30), tsumo(1, 1, 30)]);
    const logged = toLoggedGame(tracked, liveState(tracked, clubRules), clubRules)!;
    expect(logged.live?.players).toEqual(["Ann", "Ben", "Cal", "Dee"]);
    expect(logged.live?.hands.map((hand) => hand.round)).toEqual(["East 1", "East 1"]);
    expect(logged.live?.hands[0].changes).toEqual([5800, 0, 0, -5800]);
    expect(validateGame(logged)).toEqual([]);
  });
});
