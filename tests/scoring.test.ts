import { describe, expect, it } from "vitest";
import { clubRules, type Rules } from "../src/rules";
import { calculateScore, type Situation } from "../src/scoring";

const noKiriage: Rules = { ...clubRules, kiriageMangan: false };

function situation(overrides: Partial<Situation> = {}): Situation {
  return { isDealer: false, winType: "ron", honba: 0, riichiSticks: 0, ...overrides };
}

/** Points each payer pays, in the order the engine lists them. */
function amounts(han: number, fu: number, overrides: Partial<Situation> = {}, rules = clubRules): number[] {
  return calculateScore({ han, fu, yakumanCount: 0 }, situation(overrides), rules).payments.map(
    (payment) => payment.amount,
  );
}

// Expected values are the standard riichi score tables.
describe("non-dealer ron", () => {
  it.each([
    [1, 30, 1000],
    [2, 30, 2000],
    [3, 30, 3900],
    [2, 25, 1600],
    [4, 25, 6400],
    [3, 40, 5200],
    [1, 110, 3600],
    [3, 70, 8000],
  ])("%i han %i fu pays %i", (han, fu, expected) => {
    expect(amounts(han, fu)).toEqual([expected]);
  });
});

describe("non-dealer tsumo (dealer pays, then each non-dealer pays)", () => {
  it.each([
    [1, 30, 500, 300],
    [2, 20, 700, 400],
    [3, 20, 1300, 700],
    [4, 20, 2600, 1300],
    [3, 30, 2000, 1000],
    [4, 25, 3200, 1600],
  ])("%i han %i fu pays %i / %i", (han, fu, fromDealer, fromNonDealer) => {
    expect(amounts(han, fu, { winType: "tsumo" })).toEqual([fromDealer, fromNonDealer]);
  });
});

describe("dealer wins", () => {
  it.each([
    [1, 30, 1500],
    [2, 30, 2900],
    [3, 30, 5800],
    [3, 40, 7700],
  ])("dealer ron %i han %i fu pays %i", (han, fu, expected) => {
    expect(amounts(han, fu, { isDealer: true })).toEqual([expected]);
  });

  it.each([
    [1, 30, 500],
    [2, 20, 700],
    [3, 30, 2000],
    [4, 20, 2600],
  ])("dealer tsumo %i han %i fu pays %i all", (han, fu, each) => {
    expect(amounts(han, fu, { isDealer: true, winType: "tsumo" })).toEqual([each]);
  });
});

describe("kiriage mangan", () => {
  it("rounds 4 han 30 fu and 3 han 60 fu up to mangan when on", () => {
    expect(amounts(4, 30)).toEqual([8000]);
    expect(amounts(3, 60)).toEqual([8000]);
    expect(amounts(4, 30, { isDealer: true })).toEqual([12000]);
  });

  it("leaves them below mangan when off", () => {
    expect(amounts(4, 30, {}, noKiriage)).toEqual([7700]);
    expect(amounts(3, 60, {}, noKiriage)).toEqual([7700]);
    expect(amounts(4, 30, { isDealer: true }, noKiriage)).toEqual([11600]);
  });
});

describe("limit hands", () => {
  it.each([
    [5, "Mangan", 8000],
    [6, "Haneman", 12000],
    [8, "Baiman", 16000],
    [11, "Sanbaiman", 24000],
    [13, "Kazoe Yakuman", 32000],
  ])("%i han is %s worth %i on non-dealer ron", (han, limitName, expected) => {
    const result = calculateScore({ han, fu: 30, yakumanCount: 0 }, situation(), clubRules);
    expect(result.limitName).toBe(limitName);
    expect(result.payments[0].amount).toBe(expected);
  });

  it("treats 13 han as sanbaiman when kazoe yakuman is off", () => {
    const rules = { ...clubRules, kazoeYakuman: false };
    const result = calculateScore({ han: 13, fu: 30, yakumanCount: 0 }, situation(), rules);
    expect(result.limitName).toBe("Sanbaiman");
  });

  it("pays a dealer yakuman 16,000 all on tsumo", () => {
    const result = calculateScore(
      { han: 0, fu: 0, yakumanCount: 1 },
      situation({ isDealer: true, winType: "tsumo" }),
      clubRules,
    );
    expect(result.payments[0].amount).toBe(16000);
    expect(result.totalGained).toBe(48000);
  });

  it("stacks two yakuman only when multiple yakuman are allowed", () => {
    const stacked = calculateScore({ han: 0, fu: 0, yakumanCount: 2 }, situation(), clubRules);
    expect(stacked.payments[0].amount).toBe(64000);
    const single = calculateScore(
      { han: 0, fu: 0, yakumanCount: 2 },
      situation(),
      { ...clubRules, multipleYakuman: false },
    );
    expect(single.payments[0].amount).toBe(32000);
  });
});

describe("honba and riichi sticks", () => {
  it("adds 300 per honba to a ron", () => {
    expect(amounts(3, 30, { honba: 2 })).toEqual([4500]);
  });

  it("adds 100 per honba to each tsumo payment", () => {
    expect(amounts(1, 30, { winType: "tsumo", honba: 1 })).toEqual([600, 400]);
  });

  it("gives the winner the riichi sticks on the table", () => {
    const result = calculateScore({ han: 1, fu: 30, yakumanCount: 0 }, situation({ riichiSticks: 2 }), clubRules);
    expect(result.totalGained).toBe(3000);
  });
});
