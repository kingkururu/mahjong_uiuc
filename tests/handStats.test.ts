import { describe, expect, it } from "vitest";
import type { LiveRecord, LoggedGame } from "../src/journal/journalData";
import { handStats, SUMMARY_TEMPLATES } from "../src/journal/handStats";
import { LIVE_TEXT } from "../src/translations/live";

function tracked(seat: LoggedGame["seat"], place: LoggedGame["place"], live: LiveRecord, date = "2026-11-01"): LoggedGame {
  return {
    id: `${date}-${seat}`,
    date,
    source: "club",
    seat,
    place,
    score: 25000,
    riichi: { won: 0, dealtIn: 0, draw: 0, otherWon: 0 },
    ronWins: 0,
    tsumoWins: 0,
    dealIns: 0,
    handsWithCalls: 0,
    hands: live.hands.length,
    notes: "",
    live,
  };
}

// Saved with each hand's dealer and result. "Me" sits East (seat 0) and finishes 4th.
const detailed = tracked("east", 4, {
  players: ["Me", "Al", "Bo", "Cy"],
  scores: [23900, 31000, 27000, 18100],
  points: [-36.1, 11, -13, -1.9],
  hands: [
    { round: "East 1", honba: 0, summary: "Al ron from Me: Mangan, +8,000", changes: [-8000, 8000, 0, 0], dealer: 0, riichi: [], outcome: { kind: "win", winner: 1, from: 0 } },
    { round: "East 2", honba: 0, summary: "Me tsumo: 3 han 30 fu, +4,000", changes: [4000, -2000, -1000, -1000], dealer: 1, riichi: [], outcome: { kind: "win", winner: 0, from: null } },
    { round: "East 3", honba: 0, summary: "Draw (tenpai: Bo)", changes: [-1000, -1000, 3000, -1000], dealer: 2, riichi: [], outcome: { kind: "draw" } },
    { round: "East 4", honba: 1, summary: "Me ron from Cy: 3 han 30 fu, +3,900", changes: [3900, 0, 0, -3900], dealer: 3, riichi: [], outcome: { kind: "win", winner: 0, from: 3 } },
  ],
});

// Saved before hand details were kept: only the English summary and score changes. "Me" sits South (seat 1).
const olderEnglish = tracked("south", 1, {
  players: ["Al", "Me", "Bo", "Cy"],
  scores: [22700, 26500, 26100, 24700],
  points: [-17.3, 6.5, 21.1, -10.3],
  hands: [
    { round: "East 1", honba: 0, summary: "Me ron from Al: 2 han 30 fu, +2,000", changes: [-2000, 2000, 0, 0] },
    { round: "East 2", honba: 0, summary: "Bo tsumo: 1 han 30 fu, +1,100", changes: [-300, -500, 1100, -300] },
  ],
});

// Older, with summaries written in Japanese. "Me" sits West (seat 2).
const olderJapanese = tracked("west", 3, {
  players: ["Al", "Bo", "Me", "Cy"],
  scores: [25000, 28900, 21100, 25000],
  points: [5, 23.9, -18.9, -10],
  hands: [
    { round: "東1局", honba: 0, summary: "Bo Meからロン：3飜30符、+3,900", changes: [0, 3900, -3900, 0] },
    { round: "東2局", honba: 0, summary: "流局（全員ノーテン）", changes: [0, 0, 0, 0] },
  ],
});

const games = [detailed, olderEnglish, olderJapanese];

describe("handStats", () => {
  it("counts every hand from live-tracked games, old and new", () => {
    const stats = handStats(games)!;
    expect(stats.games).toBe(3);
    expect(stats.hands).toBe(8);
  });

  it("splits your points by where they came from", () => {
    expect(handStats(games)!.points).toEqual({ wins: 9900, dealIns: -11900, othersTsumo: -500, othersRon: 0, draws: -1000, chonbo: 0 });
  });

  it("compares your average win with your average deal-in", () => {
    const stats = handStats(games)!;
    expect(stats.averageWin).toBe(3300);
    expect(stats.averageDealIn).toBe(5950);
  });

  it("compares hands as dealer with hands as a non-dealer", () => {
    const stats = handStats(games)!;
    // Dealer from the round name: East 1 in the detailed game, East 2 in the older English one.
    expect(stats.asDealer).toEqual({ hands: 2, wins: 0, dealIns: 1, averageChange: -4250 });
    expect(stats.asNonDealer).toMatchObject({ hands: 6, wins: 3, dealIns: 1 });
    expect(stats.asNonDealer.averageChange).toBeCloseTo(5000 / 6);
  });

  it("names the hand that cost the most in each 4th place", () => {
    const stats = handStats(games)!;
    expect(stats.fourths).toEqual([{ date: "2026-11-01", round: "East 1", kind: "deal-in", against: "Al", loss: 8000 }]);
    expect(stats.bigDealInFourths).toBe(1);
  });

  it("skips a damaged hand instead of crashing", () => {
    const damaged = { ...olderEnglish, id: "damaged", live: { ...olderEnglish.live!, hands: [null, { round: "East 1", honba: 0, summary: "x" }, ...olderEnglish.live!.hands] } };
    const stats = handStats([damaged as never])!;
    expect(stats.hands).toBe(2);
    expect(stats.unread).toBe(2);
  });

  it("reads summaries with the same wording as the live tracker's translations", () => {
    for (const [english, translated] of Object.entries(SUMMARY_TEMPLATES)) expect(translated).toEqual(LIVE_TEXT[english]);
  });

  it("has nothing to show without live-tracked games", () => {
    expect(handStats([{ ...detailed, live: null }])).toBeNull();
  });
});
