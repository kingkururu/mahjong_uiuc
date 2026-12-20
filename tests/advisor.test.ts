import { describe, expect, it } from "vitest";
import { adviseDiscard, type AdvisorSituation, type Opponent, type OpponentStatus } from "../src/advisor";
import { clubRules } from "../src/rules";
import { parseTiles } from "../src/tiles";

const quiet: Opponent = { status: "none", shows: { dora: false, dragons: false, oneSuit: false }, guess: "auto" };
/** The other players (right, across, left), quiet unless given. */
function players(right: Partial<Opponent> = {}, across: Partial<Opponent> = {}, left: Partial<Opponent> = {}): Opponent[] {
  return [right, across, left].map((overrides) => ({ ...quiet, ...overrides }));
}
const riichiAcross = () => players({}, { status: "riichi" as OpponentStatus });

/** Non-dealer in the East round, mid-game, dora indicator 1 pin (so 2 pin is dora), nobody threatening. */
function situation(overrides: Partial<AdvisorSituation> = {}): AdvisorSituation {
  return {
    seatWind: "south",
    roundWind: "east",
    doraIndicators: parseTiles("1p"),
    turn: "middle",
    opponents: players(),
    scores: null,
    allLast: false,
    goal: "points",
    ...overrides,
  };
}

const advise = (hand: string, overrides: Partial<AdvisorSituation> = {}) => adviseDiscard(parseTiles(hand), situation(overrides), clubRules);

describe("adviseDiscard", () => {
  it("gives up a little speed to keep all simples (tanyao)", () => {
    const result = advise("234m3456p567s4489s");
    expect(result.fastest.discard).toBe("4s");
    expect(result.best.discard).toBe("9s");
    expect(result.best.likelyYaku).toContain("Tanyao");
  });

  it("takes a ready hand that keeps a dora triplet over waiting for a better shape", () => {
    // 222p is three dora. Throwing 9p is ready now (a mangan with tanyao), though another discard has more tiles that help.
    const result = advise("234m567m345s2228p9p");
    expect(result.best.discard).toBe("9p");
    expect(result.best.shanten).toBe(0);
    expect(result.best.averageWin).toBeGreaterThanOrEqual(8000);
  });

  it("says which tiles a ready discard waits on, and how many are left", () => {
    // Throwing 9 man leaves 2234567 sou: 5 or 8 sou (pair 22), or 2 sou (22 + 234 + 567).
    // Left to draw: 2 sou 2 (two in hand), 5 sou 3 (one in hand), 8 sou 4.
    const plan = advise("234m567p345s2267s9m").plans.find((option) => option.discard === "9m")!;
    expect(plan.waits).toEqual(["2s", "5s", "8s"]);
    expect(plan.waitsLeft).toBe(9);
    expect(advise("234m567p345s2267s9m").plans.find((option) => option.shanten > 0)!.waits).toEqual([]);
  });

  it("agrees with the fastest discard when value makes no real difference", () => {
    const result = advise("8m9m1p3p7p9p1s1s6s6s9s4z6z7z");
    expect(result.best.discard).toBe(result.fastest.discard);
  });

  it("says to fold a hand far from ready against a riichi", () => {
    const result = advise("147m258p369s12345z", { opponents: riichiAcross() });
    expect(result.fold).toBe(true);
    expect(result.best.danger).toBeGreaterThan(0);
  });

  it("doesn't fold a good ready hand against a riichi", () => {
    // Ready on 5 or 8 sou (a two-sided wait) with tanyao and pinfu.
    expect(advise("234m567p345s2267s9m", { opponents: riichiAcross() }).fold).toBe(false);
  });

  it("in South 4, measures a win by the club points and place it brings", () => {
    const plain = advise("234m567p345s2288s9m");
    // 3rd, 1,000 behind 2nd: a win that moves you up to 2nd is worth the placement bonus too.
    const allLast = advise("234m567p345s2288s9m", { scores: [24000, 40000, 25000, 11000], allLast: true });
    expect(allLast.best.expected).toBeGreaterThan(plain.best.expected);
  });

  describe("the other players", () => {
    it("rates a dealer's riichi as more dangerous than a non-dealer's", () => {
      // You sit South: the player on your left is East, the dealer.
      const dealerRiichi = advise("234m567p345s2288s9m", { opponents: players({}, {}, { status: "riichi" }) });
      const otherRiichi = advise("234m567p345s2288s9m", { opponents: players({ status: "riichi" }) });
      expect(dealerRiichi.opponents[2].isDealer).toBe(true);
      expect(dealerRiichi.opponents[2].value).toBeGreaterThan(otherRiichi.opponents[0].value);
      expect(dealerRiichi.best.danger).toBeGreaterThan(otherRiichi.best.danger);
    });

    it("uses your guess of how expensive their hand is instead of the estimate", () => {
      const estimated = advise("234m567p345s2267s9m", { opponents: riichiAcross() });
      const mangan = advise("234m567p345s2267s9m", { opponents: players({}, { status: "riichi", guess: "mangan" }) });
      expect(estimated.opponents[1]).toMatchObject({ value: 6500, guessed: false });
      expect(mangan.opponents[1]).toMatchObject({ value: 8000, guessed: true });
      expect(mangan.best.danger).toBeGreaterThan(estimated.best.danger);
      expect(mangan.best.expected).toBeLessThan(estimated.best.expected);
      // The dealer (on your left, sitting South) pays and gets 1.5×.
      expect(advise("234m567p345s2267s9m", { opponents: players({}, {}, { status: "riichi", guess: "mangan" }) }).opponents[2].value).toBe(12000);
    });

    it("values calls by what they show", () => {
      const plain = advise("234m567p345s2288s9m", { opponents: players({ status: "calls" }) });
      const big = advise("234m567p345s2288s9m", { opponents: players({ status: "calls", shows: { dora: true, dragons: true, oneSuit: false } }) });
      expect(big.opponents[0].value).toBeGreaterThanOrEqual(7700);
      expect(big.opponents[0].value).toBeGreaterThan(plain.opponents[0].value);
      expect(big.best.expected).toBeLessThan(plain.best.expected);
    });

    it("folds a weak hand sooner against two threats than one", () => {
      const oneThreat = advise("234m579p1s379s1245z", { turn: "early", opponents: riichiAcross() });
      const twoThreats = advise("234m579p1s379s1245z", { turn: "early", opponents: players({ status: "calls", shows: { dora: true, dragons: false, oneSuit: true } }, { status: "riichi" }) });
      expect(twoThreats.best.danger).toBeGreaterThan(oneThreat.best.danger);
      expect(twoThreats.fold).toBe(true);
    });

    it("counts a deal-in as points paid to that player, so it can drop your place", () => {
      // 2nd on 30,000; across is 3rd on 22,000, and the player on the right is 4th on 8,000.
      const scores = [30000, 8000, 22000, 40000];
      const riichiFromThird = advise("234m567p345s2288s9m", { scores, goal: 2, opponents: riichiAcross() });
      const riichiFromFourth = advise("234m567p345s2288s9m", { scores, goal: 2, opponents: players({ status: "riichi" }) });
      // Paying 3rd 6,500 swaps your places (23,500 vs 28,500); paying 4th leaves you 2nd.
      expect(riichiFromThird.best.expected).toBeLessThan(riichiFromFourth.best.expected);
    });
  });

  describe("with a place goal", () => {
    // 4th on 12,000; 3rd is on 25,000, and 1st on 33,000.
    const scores = [12000, 30000, 33000, 25000];

    it("aims for a hand big enough to reach the place, not the one with the most points on average", () => {
      const points = advise("234m3456p567s4489s", { scores, allLast: true, goal: "points" });
      const third = advise("234m3456p567s4489s", { scores, allLast: true, goal: 3 });
      expect(points.best.discard).toBe("9s");
      expect(third.best.discard).toBe("8s");
      expect(third.goalOutOfReach).toBe(false);
      // The fast but cheap ready hand can't lift you to 3rd.
      expect(third.plans.find((plan) => plan.discard === "4s")!.expected).toBe(0);
    });

    it("says when no discard can reach the goal", () => {
      const first = advise("234m3456p567s4489s", { scores, allLast: true, goal: 1 });
      expect(first.goalOutOfReach).toBe(true);
    });

    it("gives the chance of reaching the goal", () => {
      const third = advise("234m3456p567s4489s", { scores, allLast: true, goal: 3 });
      expect(third.goalChance(third.best)).toBeGreaterThan(0);
      expect(third.goalChance(third.best)).toBeLessThan(1);
    });
  });

  it("is quick enough for a phone", () => {
    const start = performance.now();
    advise("234m3456p567s4489s");
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
