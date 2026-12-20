import { describe, expect, it } from "vitest";
import { checkTypedPayment } from "../src/live/paymentCheck";
import { clubRules } from "../src/rules";

describe("checkTypedPayment", () => {
  it("rejects a payment no hand can make, with the closest real ones", () => {
    const check = checkTypedPayment({ ron: 200 }, "ron", false, clubRules);
    expect(check.valid).toBe(false);
    // The smallest non-dealer ron is 1,000 (1 han 30 fu).
    expect(check.suggestions[0]).toBe("1,000");
  });

  it("accepts a real ron and lists the hands that pay it", () => {
    const check = checkTypedPayment({ ron: 3900 }, "ron", false, clubRules);
    expect(check.valid).toBe(true);
    expect(check.hands).toContain("3 han 30 fu");
    expect(check.hands).toContain("2 han 60 fu");
  });

  it("knows dealer payments differ", () => {
    // 7,700 is a dealer's 3 han 40 fu; a non-dealer can't pay exactly 7,700 under kiriage mangan.
    expect(checkTypedPayment({ ron: 7700 }, "ron", true, clubRules).hands).toContain("3 han 40 fu");
    expect(checkTypedPayment({ ron: 7700 }, "ron", false, clubRules).valid).toBe(false);
  });

  it("checks both amounts of a non-dealer tsumo together", () => {
    expect(checkTypedPayment({ dealer: 2000, nonDealer: 1000 }, "tsumo", false, clubRules).hands).toContain("3 han 30 fu");
    const swapped = checkTypedPayment({ dealer: 1000, nonDealer: 2000 }, "tsumo", false, clubRules);
    expect(swapped.valid).toBe(false);
    // The amounts were typed into the wrong boxes; the swapped pair is suggested first.
    expect(swapped.suggestions[0]).toBe("1,000 / 2,000");
  });

  it("accepts dealer tsumo payments from everyone and limit hands", () => {
    expect(checkTypedPayment({ all: 4000 }, "tsumo", true, clubRules).hands).toContain("Mangan");
    expect(checkTypedPayment({ ron: 32000 }, "ron", false, clubRules).hands).toContain("Yakuman");
  });

  it("counts kiriage mangan under the club rules", () => {
    expect(checkTypedPayment({ ron: 8000 }, "ron", false, clubRules).hands).toContain("4 han 30 fu (Mangan)");
    expect(checkTypedPayment({ ron: 7700 }, "ron", false, clubRules).valid).toBe(false);
    expect(checkTypedPayment({ ron: 7700 }, "ron", false, { ...clubRules, kiriageMangan: false }).valid).toBe(true);
  });
});
