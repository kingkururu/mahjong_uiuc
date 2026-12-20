import { describe, expect, it } from "vitest";
import { clubRules } from "../src/rules";
import { tilesForCall, type Call, type CallType, type WinContext } from "../src/tileHand";
import { parseTiles } from "../src/tiles";
import { findWaits } from "../src/waits";

const context = (riichi: WinContext["riichi"] = "riichi"): Omit<WinContext, "winType"> => ({
  seatWind: "south",
  roundWind: "east",
  riichi,
  ippatsu: false,
  lastTile: false,
  rinshan: false,
  chankan: false,
  firstDraw: false,
  honba: 0,
  riichiSticks: 0,
});

const waitTiles = (tiles: string, dora = "") => findWaits(parseTiles(tiles), [], dora ? parseTiles(dora) : [], context(), clubRules).map((wait) => wait.tile);

describe("findWaits", () => {
  it("finds both sides of a two-sided wait", () => {
    expect(waitTiles("123m456p23789s99p")).toEqual(["1s", "4s"]);
  });

  it("scores each wait by ron and tsumo", () => {
    const [oneSou] = findWaits(parseTiles("123m456p23789s99p"), [], [], context(), clubRules);
    // Riichi + pinfu: 2 han 30 fu = 2,000 ron; with menzen tsumo, 3 han 20 fu = 700 / 1,300.
    expect(oneSou.ron.ok && oneSou.ron.best.score.payments[0].amount).toBe(2000);
    expect(oneSou.tsumo.ok && oneSou.tsumo.best.score.payments.map((payment) => payment.amount)).toEqual([1300, 700]);
  });

  it("counts unseen copies, leaving out tiles in your hand and the dora indicators", () => {
    const waits = findWaits(parseTiles("123m456p23789s99p"), [], parseTiles("4s"), context(), clubRules);
    expect(waits.map((wait) => [wait.tile, wait.unseen])).toEqual([
      ["1s", 4],
      ["4s", 3],
    ]);
  });

  it("finds the single wait of seven pairs", () => {
    expect(waitTiles("1155m2299p3388s7z")).toEqual(["7z"]);
  });

  it("finds every tile of a many-sided wait", () => {
    // 2345678s: waits on 2, 5, and 8 sou (plus 3/6 via other readings is not possible here).
    expect(waitTiles("111m222p2345678s")).toEqual(["2s", "5s", "8s"]);
  });

  it("returns nothing for a hand that isn't one tile from winning", () => {
    expect(waitTiles("159m159p159s1234z")).toEqual([]);
  });

  it("keeps a wait that has no yaku, and says why it can't win", () => {
    // East pair with East round wind, no riichi: no pinfu, no yaku on ron.
    const [fourPin] = findWaits(parseTiles("123m789p789s11z56p"), [], [], context("none"), clubRules);
    expect(fourPin.tile).toBe("4p");
    expect(fourPin.ron.ok).toBe(false);
    expect(fourPin.ron.ok ? "" : fourPin.ron.errors.join(" ")).toContain("no yaku");
    // Menzen tsumo is a yaku, so the same wait wins by tsumo.
    expect(fourPin.tsumo.ok).toBe(true);
  });

  describe("with calls", () => {
    const call = (type: CallType, tile: string): Call => ({ type, tiles: tilesForCall(type, tile) as string[] });

    it("finds waits for an open hand, with open-hand yaku only", () => {
      // Pon of white dragon, chi 234m; 7 closed tiles waiting on 3p / 6p.
      const [threePin, sixPin] = findWaits(parseTiles("678m45p99s"), [call("pon", "5z"), call("chi", "2m")], [], context("none"), clubRules);
      expect([threePin.tile, sixPin.tile]).toEqual(["3p", "6p"]);
      // Haku: 1 han. Open: no menzen tsumo, no pinfu. 1 han 30 fu = 1,000 ron, 300/500 tsumo.
      expect(threePin.ron.ok && threePin.ron.best.score.payments[0].amount).toBe(1000);
      expect(threePin.tsumo.ok && threePin.tsumo.best.han.lines.join()).not.toContain("Menzen");
    });

    it("says an open hand with no yaku can't win", () => {
      // Chi 123m with no yakuhai, tanyao, or anything else.
      const waits = findWaits(parseTiles("456p789s11z23s"), [call("chi", "1m")], [], context("none"), clubRules);
      expect(waits.map((wait) => wait.tile)).toEqual(["1s", "4s"]);
      expect(waits.every((wait) => !wait.ron.ok && !wait.tsumo.ok)).toBe(true);
    });

    it("needs the right number of closed tiles for the calls", () => {
      expect(findWaits(parseTiles("123m456p23789s99p"), [call("pon", "5z")], [], context("none"), clubRules)).toEqual([]);
    });

    it("counts called tiles as seen", () => {
      // A pon of 4s uses three of them, so one 4s is left to win on.
      const waits = findWaits(parseTiles("123m456p23s99p"), [call("pon", "4s")], [], context("none"), clubRules);
      expect(waits.map((wait) => [wait.tile, wait.unseen])).toEqual([
        ["1s", 4],
        ["4s", 1],
      ]);
    });
  });
});
