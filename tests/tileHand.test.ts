import { describe, expect, it } from "vitest";
import { clubRules } from "../src/rules";
import { scoreTileHand, type Call, type TileHand, type TileHandScore, type WinContext } from "../src/tileHand";
import { doraFromIndicator, kindOf, parseTiles } from "../src/tiles";

function context(overrides: Partial<WinContext> = {}): WinContext {
  return {
    winType: "ron",
    seatWind: "south",
    roundWind: "east",
    riichi: "none",
    ippatsu: false,
    lastTile: false,
    rinshan: false,
    chankan: false,
    firstDraw: false,
    honba: 0,
    riichiSticks: 0,
    ...overrides,
  };
}

function hand(closed: string, winning: string, extra: Partial<TileHand> = {}): TileHand {
  return {
    closedTiles: parseTiles(closed),
    winningTile: parseTiles(winning)[0],
    calls: [],
    doraIndicators: [],
    uraIndicators: [],
    ...extra,
  };
}

function call(type: Call["type"], tiles: string): Call {
  return { type, tiles: parseTiles(tiles) };
}

function score(tiles: TileHand, win: Partial<WinContext> = {}): TileHandScore {
  const result = scoreTileHand(tiles, context(win), clubRules);
  if (!result.ok) {
    throw new Error(result.errors.join(" "));
  }
  return result.best;
}

function yakuNames(result: TileHandScore): string[] {
  return result.han.lines.map((line) => line.split(":")[0]);
}

function errorsFor(tiles: TileHand, win: Partial<WinContext> = {}): string[] {
  const result = scoreTileHand(tiles, context(win), clubRules);
  return result.ok ? [] : result.errors;
}

describe("scoreTileHand", () => {
  it("scores the finish-line hand: riichi pinfu tanyao, 3 han 30 fu, 3,900", () => {
    const result = score(hand("234m567m345p67s55s", "8s"), { riichi: "riichi" });
    expect(yakuNames(result)).toEqual(["Riichi", "Pinfu", "Tanyao"]);
    expect(result.han.han).toBe(3);
    expect(result.fu).toBe(30);
    expect(result.score.payments[0].amount).toBe(3900);
  });

  it("adds 2 fu for a middle wait: riichi only, 1 han 40 fu, 1,300", () => {
    const result = score(hand("123m456p789p13s99s", "2s"), { riichi: "riichi" });
    expect(yakuNames(result)).toEqual(["Riichi"]);
    expect(result.fu).toBe(40);
    expect(result.score.payments[0].amount).toBe(1300);
  });

  it("counts a triplet finished by ron as open: toitoi + chun, 3 han 40 fu, 5,200", () => {
    const tiles = hand("222m444p99s66s", "6s", { calls: [call("pon", "777z")] });
    const result = score(tiles);
    expect(yakuNames(result).sort()).toEqual(["Chun (Red Dragon)", "Toitoi"]);
    expect(result.fu).toBe(40);
    expect(result.score.payments[0].amount).toBe(5200);
  });

  it("counts that same triplet as concealed on tsumo: sanankou makes it mangan", () => {
    const tiles = hand("222m444p99s66s", "6s", { calls: [call("pon", "777z")] });
    const result = score(tiles, { winType: "tsumo" });
    expect(yakuNames(result)).toContain("Sanankou");
    expect(result.score.limitName).toBe("Mangan");
    expect(result.score.payments.map((payment) => payment.amount)).toEqual([4000, 2000]);
  });

  it("scores seven pairs at 25 fu", () => {
    const result = score(hand("11m33m55p77p22s88s6z", "6z"), { winType: "tsumo", riichi: "riichi" });
    expect(yakuNames(result)).toEqual(["Riichi", "Menzen Tsumo", "Chiitoitsu"]);
    expect(result.fu).toBe(25);
    expect(result.score.payments.map((payment) => payment.amount)).toEqual([3200, 1600]);
  });

  it("picks ryanpeikou over seven pairs when it pays more", () => {
    const result = score(hand("223344m556677p9s", "9s"));
    expect(yakuNames(result)).toEqual(["Ryanpeikou"]);
    expect(result.score.payments[0].amount).toBe(5200);
  });

  it("recognizes kokushi as a yakuman", () => {
    const result = score(hand("19m19p19s1234567z", "1m"));
    expect(result.han.yakumanCount).toBe(1);
    expect(result.score.payments[0].amount).toBe(32000);
  });

  it("gives a double wind pair 4 fu for the dealer in the East round", () => {
    const result = score(hand("234m456p789s567s1z", "1z"), { seatWind: "east", riichi: "riichi" });
    expect(result.fuLines).toContain("Pair of East (seat wind + round wind): +4");
    // 20 + 10 closed ron + 4 pair + 2 pair wait = 36, rounded to 40.
    expect(result.fu).toBe(40);
  });

  it("counts dora from indicators, including red fives", () => {
    const result = score(hand("234m567m340p67s55s", "8s", { doraIndicators: ["4p"] }), { riichi: "riichi" });
    expect(result.han.lines).toContain("Dora: 1 han");
    expect(result.han.lines).toContain("Red fives: 1 han");
    expect(result.han.han).toBe(5);
  });

  it("counts ura dora only with riichi", () => {
    expect(errorsFor(hand("234m567m345p67s55s", "8s", { uraIndicators: ["1m"] }), { winType: "tsumo" })).toContain(
      "Ura dora only count when you declared riichi.",
    );
  });

  it("rejects an open hand with no yaku", () => {
    const tiles = hand("234p567s345s2s", "2s", { calls: [call("chi", "789m")] });
    expect(errorsFor(tiles)[0]).toMatch(/no yaku/);
  });

  it("allows open tanyao under the club's kuitan rule", () => {
    const tiles = hand("234p567s345s2s", "2s", { calls: [call("chi", "678m")] });
    expect(yakuNames(score(tiles))).toEqual(["Tanyao"]);
    expect(score(tiles).fu).toBe(30);
  });

  it("rejects tiles that don't form a winning hand", () => {
    expect(errorsFor(hand("1357m2468p13579s", "1z"))[0]).toMatch(/aren't a winning hand/);
  });

  it("rejects a fifth copy of a tile", () => {
    expect(errorsFor(hand("1111m234p567s789s", "1m"))[0]).toMatch(/only four 1 man/);
  });

  it("asks for the right number of tiles", () => {
    expect(errorsFor(hand("234m", "8s"))).toContain("Add 13 tiles to the hand (you have 3).");
  });
});

describe("doraFromIndicator", () => {
  it("wraps 9 to 1, North to East, and Red Dragon to White Dragon", () => {
    expect(doraFromIndicator(kindOf("9p"))).toBe(kindOf("1p"));
    expect(doraFromIndicator(kindOf("4z"))).toBe(kindOf("1z"));
    expect(doraFromIndicator(kindOf("7z"))).toBe(kindOf("5z"));
    expect(doraFromIndicator(kindOf("3s"))).toBe(kindOf("4s"));
  });
});
