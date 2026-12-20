// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { initDiscardAdvisor, type LiveTable } from "../src/discardAdvisor";
import { clubRules } from "../src/rules";
import { parseTiles, tileName } from "../src/tiles";

function setUp() {
  const container = document.createElement("div");
  initDiscardAdvisor(container, clubRules);
  return container;
}

function tapTiles(container: HTMLElement, tiles: string): void {
  for (const code of parseTiles(tiles)) {
    const tile = [...container.querySelectorAll<HTMLButtonElement>(".tile-picker .tile")].find((button) => button.getAttribute("aria-label") === tileName(code));
    tile!.click();
  }
}

/** Picks an option in a labeled group of choices (radio buttons). */
function chooseOption(container: HTMLElement, group: string, option: string): void {
  const radios = container.querySelector(`[role="radiogroup"][aria-label="${group}"]`)!;
  [...radios.querySelectorAll("label")].find((label) => label.textContent!.trim() === option)!.querySelector("input")!.click();
}

const handLabels = (container: HTMLElement) => [...container.querySelectorAll(".wait-strip .tile")].map((tile) => tile.getAttribute("aria-label"));

describe("What to discard from my hand", () => {
  it("asks for the rest of the hand until it has 14 tiles", () => {
    const container = setUp();
    tapTiles(container, "123m456p789s11z23z");
    expect(container.querySelector(".felt-count")!.textContent).toBe("Hand 13/14");
    expect(container.querySelector(".advisor-result")!.textContent).toContain("Add 1 more tile");
    expect(container.querySelector(".eff-option")).toBeNull();
  });

  it("ranks every discard once the hand is full, best first", () => {
    const container = setUp();
    tapTiles(container, "123m456p789s11z235z");
    const options = [...container.querySelectorAll(".eff-option")];
    // One row per different tile: 1–3 man, 4–6 pin, 7–9 sou, East, South, West, White dragon.
    expect(options).toHaveLength(13);
    // For speed alone, South, West, and White Dragon are equally good...
    const fastest = [...container.querySelectorAll(".eff-option-best .eff-discard .tile")].map((tile) => tile.getAttribute("aria-label")).sort();
    expect(fastest).toEqual(["South", "West", "White Dragon"].sort());
    // ...but sitting South, a pair of South (seat wind) or White Dragon is worth a han, so throw West.
    expect(container.querySelector(".advisor-result .pf-verdict-title")!.textContent).toBe("Discard West");
    expect(options[0].textContent).toContain("1 away from ready");
    expect(options[0].textContent).toContain("8 tiles");
  });

  it("lists the discards that make you ready, with the tiles they wait on", () => {
    const container = setUp();
    tapTiles(container, "234m567p345s2267s9m");
    const rows = [...container.querySelectorAll(".adv-ready-row")];
    expect(rows[0].getAttribute("aria-label")).toBe("Discard 9 man: waits on 2 sou, 5 sou, 8 sou, 9 left");
  });

  it("with a place goal, gives the chance of reaching it from the scores at the table", () => {
    const container = setUp();
    // Radio buttons only fire "change" when they're on the page.
    document.body.append(container);
    chooseOption(container, "Goal for this hand", "3rd or better place");
    // 4th on 12,000, 3rd on 25,000.
    [12000, 30000, 33000, 25000].forEach((score, seat) => {
      const input = container.querySelector<HTMLInputElement>(`input[data-seat="${seat}"]`)!;
      input.value = String(score);
      input.dispatchEvent(new Event("input"));
    });
    tapTiles(container, "234m3456p567s4489s");
    // Dora indicator 1 pin, so 2 pin is dora.
    [...container.querySelectorAll<HTMLButtonElement>(".target-button")].find((button) => button.textContent === "Dora indicator")!.click();
    tapTiles(container, "1p");
    expect(container.querySelector(".mt-center")!.textContent).toContain("Goal: 3rd or better place");
    expect(container.querySelector(".advisor-result .pf-verdict-title")!.textContent).toBe("Discard 8 sou");
    expect(container.querySelector(".advisor-result .pf-verdict-text")!.textContent).toMatch(/About [\d.]+% to finish in 3rd or better place/);
    chooseOption(container, "Goal for this hand", "1st place");
    expect(container.querySelector(".advisor-result")!.textContent).toContain("No discard gives a real chance of finishing in 1st place");
    container.remove();
  });

  it("tapping a player opens their settings, and a riichi there shows on the table and in the advice", () => {
    const container = setUp();
    document.body.append(container);
    tapTiles(container, "234m579p1s379s1245z");
    const across = container.querySelector<HTMLButtonElement>(".mt-across")!;
    across.click();
    const editor = [...container.querySelectorAll<HTMLElement>(".seat-editor")].find((panel) => !panel.hidden)!;
    expect(editor.querySelector("h3")!.textContent).toBe("Across (North)");
    chooseOption(editor, "What they're doing", "Riichi");
    expect(container.querySelector(".mt-across .mt-badge")!.textContent).toBe("Riichi");
    expect(container.querySelector(".advisor-result .pf-verdict-title")!.textContent).toBe("Fold");
    expect(container.querySelector(".adv-danger")!.textContent).toContain("The biggest danger is Across (riichi, about 6,500");
    // Your own guess replaces the estimate, on the seat and in the advice.
    chooseOption(editor, "How expensive (your guess)", "Mangan");
    expect(container.querySelector(".mt-across .mt-estimate")!.textContent).toBe("Ready · ~8,000 (your guess)");
    expect(container.querySelector(".adv-danger")!.textContent).toContain("8,000 by your guess");
    container.remove();
  });

  it("removes a tile tapped in the hand, and Undo puts it back", () => {
    const container = setUp();
    tapTiles(container, "123m");
    container.querySelector<HTMLButtonElement>(".wait-strip .tile")!.click();
    expect(handLabels(container)).toEqual(["2 man", "3 man"]);
    container.querySelector<HTMLButtonElement>(".felt-undo")!.click();
    expect(handLabels(container)).toEqual(["1 man", "2 man", "3 man"]);
  });

  it("won't add a fifth copy of a tile", () => {
    const container = setUp();
    tapTiles(container, "11111m");
    expect(handLabels(container)).toHaveLength(4);
    expect(container.querySelector(".status")!.textContent).toContain("All four 1 man tiles are already used");
  });
});

describe("the advisor inside the Live game", () => {
  const table: LiveTable = {
    seatWind: "west",
    roundWind: "south",
    scores: [18000, 31000, 27000, 24000],
    riichi: [false, true, false],
    names: ["Mina", "Jun", "Alex"],
    selfName: null,
    allLast: true,
    handKey: "1-4-0",
  };

  it("fills in the table from the game, and starts fresh on a new hand", () => {
    const container = document.createElement("div");
    let now: LiveTable | null = table;
    const advisor = initDiscardAdvisor(container, clubRules, () => now);
    expect(container.querySelector(".mt-you")!.textContent).toContain("You · West");
    expect(container.querySelector(".mt-across")!.textContent).toContain("Jun · East");
    expect(container.querySelector(".mt-across .mt-badge")!.textContent).toBe("Riichi");
    expect(container.querySelector(".mt-right")!.textContent).toContain("31,000");
    expect(container.querySelector(".mt-center")!.textContent).toContain("South round · South 4");
    // The game already knows the round, South 4, and your seat wind: those choices are hidden.
    const shown = (label: string) => !container.querySelector(`[aria-label="${label}"]`)!.closest<HTMLElement>(".choice-row")!.hidden;
    expect(shown("Round wind")).toBe(false);
    expect(shown("South 4 (last hand)")).toBe(false);
    expect(shown("Your seat wind (East is the dealer)")).toBe(false);
    expect(shown("Turn")).toBe(true);
    expect(shown("Goal for this hand")).toBe(true);
    tapTiles(container, "123m");
    // Same hand: your tiles stay.
    advisor.refresh();
    expect(handLabels(container)).toHaveLength(3);
    // Next hand: tiles and the old riichi are cleared.
    now = { ...table, riichi: [false, false, false], handKey: "1-4-1" };
    advisor.refresh();
    expect(handLabels(container)).toHaveLength(0);
    expect(container.querySelector(".mt-across .mt-badge")!.textContent).toBe("Quiet");
  });
});
