// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { FU_CHOICES, initFuQuiz, randomFuQuestion, seededRandom, type FuQuestion } from "../src/fuQuiz";
import { clubRules } from "../src/rules";
import { scoreTileHand } from "../src/tileHand";
import { kindOf } from "../src/tiles";

const questions: FuQuestion[] = Array.from({ length: 300 }, (_, seed) => randomFuQuestion(clubRules, seededRandom(seed + 1)));

describe("randomFuQuestion", () => {
  it("always makes a real winning hand with a yaku, whose fu is one of the answer choices", () => {
    for (const question of questions) {
      const result = scoreTileHand(question.hand, question.context, clubRules);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.best.han.yakumanCount).toBe(0);
      expect(result.best.fu).toBe(question.fu);
      expect(FU_CHOICES).toContain(question.fu);
      expect(question.fuLines.length).toBeGreaterThan(0);
    }
  });

  it("splits the fu into pieces that add up to the answer, with every group of a standard hand drawn", () => {
    for (const question of questions) {
      const total = question.fuParts.reduce((sum, part) => sum + part.points, 0);
      expect(total).toBe(question.fu);
      const standard = question.fuParts.some((part) => part.kind === "base");
      if (standard) {
        // Four sets (sequences at 0 fu, quads with four tiles) and the pair: 14 tiles, plus 1 per quad.
        const groups = question.fuParts.filter((part) => part.kind === "set" || part.kind === "pair");
        expect(groups).toHaveLength(5);
        const quads = groups.filter((part) => part.tiles.length === 4).length;
        expect(groups.reduce((sum, part) => sum + part.tiles.length, 0)).toBe(14 + quads);
      }
    }
  });

  it("never uses more than four copies of a tile", () => {
    for (const { hand } of questions) {
      const counts = new Map<number, number>();
      for (const tile of [...hand.closedTiles, hand.winningTile!, ...hand.calls.flatMap((call) => call.tiles)]) {
        counts.set(kindOf(tile), (counts.get(kindOf(tile)) ?? 0) + 1);
      }
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(4);
    }
  });

  it("covers open and closed hands, ron and tsumo, seven pairs, and a spread of fu", () => {
    const isOpen = (question: FuQuestion) => question.hand.calls.some((call) => call.type !== "closed_kan");
    expect(questions.some(isOpen)).toBe(true);
    expect(questions.some((question) => !isOpen(question))).toBe(true);
    expect(questions.some((question) => question.context.winType === "tsumo")).toBe(true);
    expect(questions.some((question) => question.context.winType === "ron")).toBe(true);
    expect(questions.some((question) => question.fu === 25)).toBe(true);
    expect(new Set(questions.map((question) => question.fu)).size).toBeGreaterThanOrEqual(5);
  });
});

describe("the fu quiz screen", () => {
  function start(seed: number) {
    const container = document.createElement("div");
    initFuQuiz(container, clubRules, seededRandom(seed));
    const question = randomFuQuestion(clubRules, seededRandom(seed));
    const answer = (fu: number) => [...container.querySelectorAll<HTMLButtonElement>(".fuquiz-choice")].find((button) => button.textContent === String(fu))!;
    return { container, question, answer };
  }

  it("shows the hand and one button per fu value", () => {
    const { container } = start(7);
    expect(container.querySelectorAll(".fuquiz-hand .tile").length).toBeGreaterThanOrEqual(13);
    expect(container.querySelectorAll(".fuquiz-choice")).toHaveLength(FU_CHOICES.length);
  });

  it("says when the answer is right, explains the fu, and counts the streak", () => {
    const { container, question, answer } = start(7);
    answer(question.fu).click();
    expect(container.querySelector(".fuquiz-verdict")!.textContent).toMatch(/Correct/);
    expect(container.querySelector(".fuquiz-explain")!.textContent).toContain(question.fuLines.at(-1)!);
    expect(container.querySelector(".fuquiz-streak")!.textContent).toMatch(/1 in a row/);
    // The answer as a picture: one bar segment per piece that adds fu, and a row (with tiles) per piece.
    const segments = [...container.querySelectorAll(".fu-bar .fu-segment")];
    expect(segments).toHaveLength(question.fuParts.filter((part) => part.points > 0).length);
    expect(container.querySelectorAll(".fu-part")).toHaveLength(question.fuParts.length);
    expect(container.querySelector(".fu-total")!.textContent).toBe(`= ${question.fu} fu`);
  });

  it("gives the right answer after a wrong one and resets the streak", () => {
    const { container, question, answer } = start(7);
    const wrong = FU_CHOICES.find((fu) => fu !== question.fu)!;
    answer(wrong).click();
    expect(container.querySelector(".fuquiz-verdict")!.textContent).toContain(`${question.fu} fu`);
    expect(container.querySelector(".fuquiz-streak")!.textContent).toMatch(/0 in a row/);
  });

  it("has a guide to counting fu that stays while moving between hands", () => {
    const { container, question, answer } = start(7);
    const guide = container.querySelector<HTMLDetailsElement>("details.fuquiz-guide")!;
    expect(guide.querySelector("summary")!.textContent).toBe("How to count fu");
    // The steps as cards: a value and a few words each.
    const steps = [...guide.querySelectorAll(".fu-step")].map((step) => `${step.querySelector(".fu-step-value")!.textContent} ${step.querySelector(".fu-step-label")!.textContent}`);
    expect(steps).toEqual(expect.arrayContaining(["20 Start", "+10 Closed ron", "+2 Value pair", "↑10 Round up: 32 → 40"]));
    // The set values grid: open/closed triplet and kan, for 2–8 and for 1, 9, or honors.
    const cells = [...guide.querySelectorAll(".fu-grid .fu-grid-label, .fu-grid .fu-grid-value")].map((cell) => cell.textContent);
    expect(cells).toEqual(["Open triplet", "2", "4", "Closed triplet", "4", "8", "Open kan", "8", "16", "Closed kan", "16", "32"]);
    guide.open = true;
    answer(question.fu).click();
    container.querySelector<HTMLButtonElement>(".fuquiz-next")!.click();
    expect(container.querySelector<HTMLDetailsElement>("details.fuquiz-guide")!.open).toBe(true);
  });

  it("moves on to a new hand", () => {
    const { container, question, answer } = start(7);
    answer(question.fu).click();
    const before = container.querySelector(".fuquiz-hand")!.innerHTML;
    container.querySelector<HTMLButtonElement>(".fuquiz-next")!.click();
    expect(container.querySelector(".fuquiz-hand")!.innerHTML).not.toBe(before);
    expect(container.querySelector(".fuquiz-verdict")).toBeNull();
  });
});
