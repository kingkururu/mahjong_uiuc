import { describe, expect, it } from "vitest";
import type { LiveState } from "../src/live/liveGame";
import { handNeeded, handSize, whatItTakes } from "../src/live/placeNeeds";
import { clubRules } from "../src/rules";

/** A hand in progress with seat 0 as dealer and no honba or sticks unless given. */
function state(scores: [number, number, number, number], extra: Partial<LiveState> = {}): LiveState {
  return { round: 0, handNumber: 1, dealer: 0, honba: 0, riichiSticks: 0, scores, riichiThisHand: [], hands: [], finished: false, ...extra };
}

describe("handNeeded", () => {
  // Seat 1 (non-dealer) is 8,000 behind seat 2 (non-dealer).
  const behind = state([25000, 20000, 28000, 27000]);

  it("needs more than the gap when ronning someone else", () => {
    // A mangan (8,000) only ties, and ties don't pass.
    expect(handNeeded(behind, 1, 2, "other", clubRules)).toEqual({ hands: ["Haneman"], payment: "12,000", size: 3 });
  });

  it("counts a direct ron twice: the target loses what you gain", () => {
    // Needs more than 4,000: 2 han 60 fu (3,900) falls short, 2 han 70 fu (4,500) is enough.
    expect(handNeeded(behind, 1, 2, "direct", clubRules)).toEqual({ hands: ["2 han 70 fu"], payment: "4,500", size: 1 });
  });

  it("counts the target's share of a tsumo", () => {
    // 1,600 / 3,200 gains 6,400 and costs the target 1,600: exactly 8,000, a tie.
    // 1,800 / 3,600 gains 7,200 and costs the target 1,800: 9,000, enough.
    expect(handNeeded(behind, 1, 2, "tsumo", clubRules)).toEqual({ hands: ["2 han 110 fu"], payment: "1,800 / 3,600", size: 1 });
  });

  it("counts honba and riichi sticks on the table", () => {
    const withSticks = state([25000, 20000, 27400, 27600], { honba: 2, riichiSticks: 2 });
    // Gap 7,400; a ron off someone else gains P + 600 honba + 2,000 sticks, so P must be more than 4,800.
    expect(handNeeded(withSticks, 1, 2, "other", clubRules).payment).toBe("5,200");
  });

  it("says when no hand is enough", () => {
    expect(handNeeded(state([25000, -50000, 150000, 25000]), 1, 2, "other", clubRules)).toEqual({ hands: [], payment: "", size: 0 });
  });

  it("sizes hands from below mangan up to sanbaiman and yakuman", () => {
    expect([1999, 2000, 3000, 4000, 6000, 8000].map(handSize)).toEqual([1, 2, 3, 4, 5, 5]);
  });

  it("uses dealer payments when the dealer wins", () => {
    // Dealer (seat 0) tied with seat 1: the smallest dealer tsumo, 1 han 30 fu, is enough.
    expect(handNeeded(state([25000, 25000, 25000, 25000]), 0, 1, "tsumo", clubRules)).toEqual({ hands: ["1 han 30 fu"], payment: "500 all", size: 1 });
  });
});

describe("whatItTakes", () => {
  it("splits players into those I need to pass and those who could pass me, closest first", () => {
    const { toPass, toPassMe } = whatItTakes(state([40000, 26000, 20000, 14000]), 1, clubRules);
    expect(toPass.map((need) => need.target)).toEqual([0]);
    expect(toPass[0].gap).toBe(14000);
    expect(toPassMe.map((need) => need.chaser)).toEqual([2, 3]);
    expect(toPassMe[0].gap).toBe(6000);
  });
});
