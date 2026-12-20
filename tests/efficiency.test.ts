// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { discardOptions, discardQuality, initEfficiencyTrainer, randomTrainingHand, shanten } from "../src/efficiency";
import { seededRandom } from "../src/fuQuiz";
import { parseTiles } from "../src/tiles";

describe("shanten", () => {
  it("is -1 for a complete hand and 0 for a ready one", () => {
    expect(shanten(parseTiles("123m456p789s111z22z"))).toBe(-1);
    expect(shanten(parseTiles("123m456p789s111z2z"))).toBe(0);
  });

  it("counts seven pairs and thirteen orphans", () => {
    expect(shanten(parseTiles("1122m3344p5566s7z"))).toBe(0);
    expect(shanten(parseTiles("19m19p19s1234567z"))).toBe(0);
  });

  it("takes the best of the three shapes for a scattered hand", () => {
    // Nothing connects: 6 from seven pairs beats 8 for a normal hand and 7 for thirteen orphans.
    expect(shanten(parseTiles("147m258p369s1234z"))).toBe(6);
  });
});

describe("hands that look ready but can't win", () => {
  // Regression: Sunmyoung saw "tenpai" on hands that weren't.
  it("isn't ready when the only wait is a tile you already hold all four of", () => {
    expect(shanten(parseTiles("1111m234p567s789s"))).toBe(1);
    expect(shanten(parseTiles("1111m345p678s999s"))).toBe(1);
  });

  it("still finds the real ready discard in such a hand", () => {
    const best = discardOptions(parseTiles("1111m234p567s789s9p"))[0];
    expect(best).toMatchObject({ discard: "1m", shanten: 0 });
    expect(best.improving).toEqual([{ tile: "9p", left: 3 }]);
  });

  it("isn't ready when every winning tile is already discarded", () => {
    // Waiting only on 9 pin, with all three other copies already in the discards.
    const hand = parseTiles("123m456p789s111z9p2z");
    const options = discardOptions(hand, parseTiles("9p9p9p"));
    const keepNine = options.find((option) => option.discard === "2z")!;
    expect(keepNine.shanten).toBe(1);
    expect(options.every((option) => option.shanten > 0 || option.total > 0)).toBe(true);
  });
});

describe("discardOptions", () => {
  // Three sets, a pair of East, and three lone honors.
  const hand = parseTiles("123m456p789s11z235z");
  const options = discardOptions(hand);

  it("lists each different tile once, best first", () => {
    expect(options.map((option) => option.discard)).toHaveLength(new Set(hand).size);
    expect(options.slice(0, 3).map((option) => option.discard).sort()).toEqual(["2z", "3z", "5z"]);
  });

  it("names every tile that brings the hand closer to ready, with the copies left", () => {
    const best = options.find((option) => option.discard === "5z")!;
    expect(best.shanten).toBe(1);
    // A second South or West makes a pair; a third East completes a fourth set.
    expect(best.improving).toEqual([
      { tile: "1z", left: 2 },
      { tile: "2z", left: 3 },
      { tile: "3z", left: 3 },
    ]);
    expect(best.total).toBe(8);
  });

  it("counts your own discards as seen when saying how many copies are left", () => {
    const withRiver = discardOptions(hand, parseTiles("2z3z"));
    expect(withRiver.find((option) => option.discard === "5z")!.improving).toEqual([
      { tile: "1z", left: 2 },
      { tile: "2z", left: 2 },
      { tile: "3z", left: 2 },
    ]);
  });

  it("marks breaking up a finished set as worse", () => {
    const breakSet = options.find((option) => option.discard === "1m")!;
    expect(breakSet.shanten).toBeGreaterThan(1);
    expect(options.filter((option) => option.best).map((option) => option.discard).sort()).toEqual(["2z", "3z", "5z"]);
  });
});

describe("randomTrainingHand", () => {
  it("deals 14 tiles, no more than four of a kind, one to three away from ready", () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const hand = randomTrainingHand(seededRandom(seed));
      expect(hand).toHaveLength(14);
      const counts = new Map<string, number>();
      for (const tile of hand) counts.set(tile, (counts.get(tile) ?? 0) + 1);
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(4);
      const best = discardOptions(hand)[0].shanten;
      expect(best).toBeGreaterThanOrEqual(1);
      expect(best).toBeLessThanOrEqual(3);
    }
  });
});

describe("discardQuality", () => {
  it("ranks the best discard 1, a step backwards 7, and the rest by improving tiles kept", () => {
    const options = discardOptions(parseTiles("123m456p789s11z2399m"), []);
    const best = options[0];
    expect(discardQuality(best, best)).toBe(1);
    for (const option of options) {
      const quality = discardQuality(option, best);
      if (option.shanten > best.shanten) expect(quality).toBe(7);
      else if (!option.best) expect(quality).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("the tile efficiency screen", () => {
  function start(seed = 3) {
    const container = document.createElement("div");
    initEfficiencyTrainer(container, seededRandom(seed));
    return container;
  }
  /** The hand tile to tap for one of the best discards, worked out from the tiles on screen. */
  const bestDiscard = (container: HTMLElement) => {
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".eff-hand button.tile")];
    const river = [...container.querySelectorAll<HTMLElement>(".eff-river .tile")].map((tile) => tile.dataset.tile!);
    const best = discardOptions(tiles.map((tile) => tile.dataset.tile!), river)[0].discard;
    return tiles.find((tile) => tile.dataset.tile === best)!;
  };

  it("shows a 14-tile hand to discard from", () => {
    expect(start().querySelectorAll(".eff-hand button.tile")).toHaveLength(14);
  });

  it("shows how far the hand is from ready as a track, with the current step highlighted", () => {
    const container = start();
    expect(container.querySelectorAll(".eff-track .eff-step")).toHaveLength(4);
    expect(container.querySelectorAll(".eff-track .eff-step-here")).toHaveLength(1);
  });

  it("after a discard, colors every tile in the hand by how good discarding it is, best in green", () => {
    const container = start();
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".eff-hand button.tile")];
    const best = bestDiscard(container);
    best.click();
    expect(tiles.every((tile) => /defense-rank-[1-7]/.test(tile.className) && tile.querySelector(".defense-rank-badge"))).toBe(true);
    expect(best.className).toContain("defense-rank-1");
    expect(container.querySelectorAll(".eff-option .eff-bar")).toHaveLength(container.querySelectorAll(".eff-option").length);
  });

  it("after a discard, lists every option and marks the best and the one chosen", () => {
    const container = start();
    container.querySelector<HTMLButtonElement>(".eff-hand button.tile")!.click();
    expect(container.querySelectorAll(".eff-option").length).toBeGreaterThan(1);
    expect(container.querySelectorAll(".eff-option-best").length).toBeGreaterThanOrEqual(1);
    expect(container.querySelectorAll(".eff-option-chosen")).toHaveLength(1);
    expect(container.querySelector(".eff-verdict")!.textContent).toMatch(/best|Not the best/);
  });

  it("keeps the same hand going: draws a tile and shows the discard in the river", () => {
    const container = start();
    const first = container.querySelector<HTMLButtonElement>(".eff-hand button.tile")!;
    const discarded = first.getAttribute("aria-label");
    first.click();
    container.querySelector<HTMLButtonElement>(".eff-draw")!.click();
    expect(container.querySelectorAll(".eff-hand button.tile")).toHaveLength(14);
    expect(container.querySelectorAll(".eff-hand .eff-drawn")).toHaveLength(1);
    expect([...container.querySelectorAll(".eff-river .tile")].map((tile) => tile.getAttribute("aria-label"))).toEqual([discarded]);
  });

  it("continues until the hand is ready, then says so and shows the waits", () => {
    for (const seed of [3, 11, 29]) {
      const container = start(seed);
      let turns = 0;
      while (!container.querySelector(".eff-done") && turns < 30) {
        bestDiscard(container).click();
        turns += 1;
        container.querySelector<HTMLButtonElement>(".eff-draw")?.click();
      }
      const done = container.querySelector(".eff-done")!;
      expect(done.textContent).toMatch(/Tenpai|18 draws/);
      if (/Tenpai/.test(done.textContent!)) expect(container.querySelectorAll(".eff-waits .tile").length).toBeGreaterThan(0);
      expect(container.querySelector(".eff-new-hand")).not.toBeNull();
      // Regression: the last discard was missing from the discard row when the hand ended.
      expect(container.querySelectorAll(".eff-river .tile")).toHaveLength(turns);
    }
  });

  it("deals a new hand when the hand is over", () => {
    const container = start();
    while (!container.querySelector(".eff-done")) {
      bestDiscard(container).click();
      container.querySelector<HTMLButtonElement>(".eff-draw")?.click();
    }
    container.querySelector<HTMLButtonElement>(".eff-new-hand")!.click();
    expect(container.querySelectorAll(".eff-river .tile")).toHaveLength(0);
    expect(container.querySelector(".eff-done")).toBeNull();
  });
});
