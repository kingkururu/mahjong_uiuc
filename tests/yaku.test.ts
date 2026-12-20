import { describe, expect, it } from "vitest";
import { clubRules } from "../src/rules";
import { calculateScore } from "../src/scoring";
import { countHan, fixedFu, type HandConditions } from "../src/yaku";

const closedRon: HandConditions = { isOpen: false, isDealer: false, winType: "ron" };
const closedTsumo: HandConditions = { ...closedRon, winType: "tsumo" };
const openRon: HandConditions = { ...closedRon, isOpen: true };
const noDora = { dora: 0, redFives: 0, uraDora: 0 };

describe("countHan", () => {
  it("scores riichi, tsumo, pinfu with one dora as 4 han 20 fu: 1,300 / 2,600", () => {
    const selected = ["riichi", "menzen_tsumo", "pinfu"];
    const count = countHan(selected, closedTsumo, { ...noDora, dora: 1 }, clubRules);
    expect(count.errors).toEqual([]);
    expect(count.han).toBe(4);
    const fu = fixedFu(selected, "tsumo");
    expect(fu).toBe(20);
    const result = calculateScore(
      { han: count.han, fu: fu ?? 0, yakumanCount: 0 },
      { isDealer: false, winType: "tsumo", honba: 0, riichiSticks: 0 },
      clubRules,
    );
    expect(result.payments.map((payment) => payment.amount)).toEqual([2600, 1300]);
  });

  it("counts one less han for open honitsu", () => {
    expect(countHan(["honitsu"], openRon, noDora, clubRules).han).toBe(2);
    expect(countHan(["honitsu"], closedRon, noDora, clubRules).han).toBe(3);
  });

  it("allows open tanyao under the club's kuitan rule but not without it", () => {
    expect(countHan(["tanyao"], openRon, noDora, clubRules).errors).toEqual([]);
    expect(countHan(["tanyao"], openRon, noDora, { ...clubRules, kuitan: false }).errors).toHaveLength(1);
  });

  it("rejects a hand with only dora", () => {
    const count = countHan([], closedRon, { ...noDora, dora: 3 }, clubRules);
    expect(count.errors[0]).toMatch(/at least one yaku/);
  });

  it("rejects closed-only yaku in an open hand", () => {
    expect(countHan(["pinfu"], openRon, noDora, clubRules).errors[0]).toMatch(/closed hand/);
  });

  it("rejects ippatsu and ura dora without riichi", () => {
    const count = countHan(["tanyao", "ippatsu"], closedRon, { ...noDora, uraDora: 1 }, clubRules);
    expect(count.errors).toHaveLength(2);
  });

  it("reports each conflicting pair once", () => {
    const count = countHan(["chiitoitsu", "pinfu"], closedRon, noDora, clubRules);
    expect(count.errors).toEqual(["Chiitoitsu and Pinfu can't be combined."]);
  });

  it("rejects more red fives than the rules have", () => {
    const count = countHan(["tanyao"], closedRon, { ...noDora, redFives: 4 }, clubRules);
    expect(count.errors[0]).toMatch(/only 3 red fives/);
  });

  it("counts yakuman and ignores regular yaku alongside them", () => {
    const count = countHan(["tsuuiisou", "daisangen", "toitoi"], openRon, noDora, clubRules);
    expect(count.yakumanCount).toBe(2);
    expect(count.han).toBe(0);
  });
});

describe("fixedFu", () => {
  it("fixes chiitoitsu at 25 and pinfu at 20 tsumo / 30 ron", () => {
    expect(fixedFu(["chiitoitsu"], "ron")).toBe(25);
    expect(fixedFu(["pinfu"], "tsumo")).toBe(20);
    expect(fixedFu(["pinfu"], "ron")).toBe(30);
    expect(fixedFu(["tanyao"], "ron")).toBeNull();
  });
});
