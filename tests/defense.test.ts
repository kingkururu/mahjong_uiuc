// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { defenseQuestions, initDefensePage } from "../src/defense";
import { seededRandom } from "../src/fuQuiz";
import { kindOf, parseTiles } from "../src/tiles";

describe("the defense quiz questions", () => {
  it("never names one of their own discards as the most dangerous tile", () => {
    for (const question of defenseQuestions().filter((candidate) => candidate.ask === "dangerous")) {
      const discarded = new Set(parseTiles(question.discards).map(kindOf));
      expect(discarded.has(kindOf(parseTiles(question.answer)[0]))).toBe(false);
    }
  });

  it("each offers its answer and uses real tile counts", () => {
    for (const question of defenseQuestions()) {
      expect(question.choices).toContain(question.answer);
      expect(new Set(question.choices).size).toBe(question.choices.length);
      const all = parseTiles(question.discards + (question.passed ?? "") + (question.visible?.tiles ?? "") + question.choices.join(""));
      const counts = new Map<number, number>();
      for (const code of all) counts.set(kindOf(code), (counts.get(kindOf(code)) ?? 0) + 1);
      for (const count of counts.values()) expect(count).toBeLessThanOrEqual(4);
    }
  });

  it("never offers a wrong choice that's already in their discards when asking for the safest", () => {
    for (const question of defenseQuestions().filter((candidate) => candidate.ask !== "dangerous")) {
      const discarded = new Set(parseTiles(question.discards).map(kindOf));
      for (const choice of question.choices) {
        if (choice !== question.answer) expect(discarded.has(kindOf(parseTiles(choice)[0]))).toBe(false);
      }
    }
  });
});

describe("the Defense tab", () => {
  function setUp(): HTMLElement {
    const container = document.createElement("div");
    initDefensePage(container, seededRandom(1));
    return container;
  }

  it("has a lesson for each strategy, with tile examples", () => {
    const container = setUp();
    const titles = [...container.querySelectorAll(".defense-lesson-title")].map((title) => title.textContent);
    expect(titles).toEqual(
      expect.arrayContaining([
        "Genbutsu: tiles they already discarded",
        "Suji: 1-4-7, 2-5-8, 3-6-9",
        "No chance: all four copies visible",
        "One chance: three copies visible",
        "When suji isn't enough: other waits and suji traps",
        "Urasuji, matagi-suji, and aida yonken",
        "Dora: more likely and more expensive",
        "Against seven pairs (chiitoitsu)",
        "Reading open hands",
      ]),
    );
    const suji = [...container.querySelectorAll(".defense-lesson")].find((lesson) => lesson.querySelector(".defense-lesson-title")!.textContent!.startsWith("Suji"))!;
    expect([...suji.querySelectorAll(".defense-tiles .tile")].map((tile) => tile.getAttribute("aria-label"))).toContain("7 pin");
    // Every lesson's main point shows without opening anything; the safe examples are tinted.
    expect(container.querySelectorAll(".defense-takeaway")).toHaveLength(titles.length);
    expect(suji.querySelector(".defense-tone-safe")!.textContent).toContain("Suji (safer)");
  });

  it("shows the safety ranking as a seven-step ladder in the quiz's colors", () => {
    const rungs = [...setUp().querySelectorAll(".defense-rung")];
    expect(rungs).toHaveLength(7);
    expect(rungs[0].className).toContain("defense-rank-1");
    expect(rungs[0].textContent).toMatch(/^1Genbutsu/);
  });

  it("recolors the suji explorer as you tap their discards", () => {
    const explorer = setUp().querySelector(".defense-explorer")!;
    const rank = (tile: string) => explorer.querySelector(`.tile[aria-label="${tile}"] .defense-rank-badge`)!.textContent;
    const tap = (tile: string) => explorer.querySelector<HTMLButtonElement>(`.tile[aria-label="${tile}"]`)!.click();
    // 4 pin starts discarded: 1 pin is suji (rank 3), 7 pin suji (rank 4), 5 pin unprotected (rank 7).
    expect(rank("4 pin")).toBe("✕");
    expect(rank("1 pin")).toBe("3");
    expect(rank("7 pin")).toBe("4");
    expect(rank("5 pin")).toBe("7");
    tap("2 pin");
    expect(rank("5 pin")).toBe("6");
    tap("8 pin");
    expect(rank("5 pin")).toBe("4");
    tap("4 pin");
    expect(rank("1 pin")).toBe("5");
  });

  /** Switches the quiz to the hand-written lesson questions, and returns that part of the screen. */
  function lessonQuiz(container: HTMLElement): HTMLElement {
    [...container.querySelectorAll<HTMLButtonElement>(".defense-modes button")].find((button) => button.textContent === "Lesson questions")!.click();
    return container.querySelector<HTMLElement>(".defense-lesson-quiz")!;
  }

  it("deals a table you can tap any tile of your hand on, then rates and explains the whole hand", () => {
    const container = setUp();
    const table = container.querySelector<HTMLElement>(".defense-table-quiz")!;
    expect(table.hidden).toBe(false);
    // Four ponds on the felt, the riichi player's marked, with their riichi tile sideways.
    expect(table.querySelectorAll(".defense-felt .defense-pond")).toHaveLength(4);
    expect(table.querySelectorAll(".defense-pond-riichi .defense-riichi-tile")).toHaveLength(1);
    expect(table.querySelector(".defense-pond-riichi .defense-riichi-badge")!.textContent).toBe("Riichi");
    const hand = [...table.querySelectorAll<HTMLButtonElement>(".defense-hand button")];
    expect(hand).toHaveLength(14);
    hand[13].click();
    // Every tile is colored by its rank, with the number on it.
    expect(hand.every((tile) => /defense-rank-[1-7]/.test(tile.className) && tile.querySelector(".defense-rank-badge"))).toBe(true);
    expect(hand.every((tile) => tile.disabled)).toBe(true);
    expect(table.querySelector(".fuquiz-verdict")).not.toBeNull();
    // One explanation per different tile, safest first.
    const reasons = [...table.querySelectorAll<HTMLButtonElement>(".defense-reason")];
    expect(reasons).toHaveLength(new Set(hand.map((tile) => tile.dataset.code)).size);
    const ranks = reasons.map((row) => Number(row.querySelector(".defense-rank-pill")!.textContent));
    expect([...ranks].sort((first, second) => first - second)).toEqual(ranks);
    // Tapping the safest tile's explanation lights up that tile (and its evidence, if any).
    reasons[0].click();
    expect(reasons[0].classList.contains("defense-reason-active")).toBe(true);
    expect(table.querySelector(`.defense-hand .tile[data-code="${reasons[0].dataset.code}"].defense-evidence`)).not.toBeNull();
    const first = table.querySelector(".defense-hand")!.innerHTML;
    table.querySelector<HTMLButtonElement>(".fuquiz-next")!.click();
    expect(table.querySelector(".defense-hand")!.innerHTML).not.toBe(first);
  });

  it("marks the safest tile and explains why, then moves on", () => {
    const container = lessonQuiz(setUp());
    expect(container.textContent).toContain("Question 1 of 15");
    const choices = [...container.querySelectorAll<HTMLButtonElement>(".defense-choices button")];
    expect(choices).toHaveLength(4);
    choices[0].click();
    // Whatever was tapped, the safest tile is marked.
    expect(container.querySelector(".defense-right")).not.toBeNull();
    expect(container.querySelector(".defense-why")!.textContent!.length).toBeGreaterThan(40);
    expect(choices.every((choice) => choice.disabled)).toBe(true);
    container.querySelector<HTMLButtonElement>(".fuquiz-next")!.click();
    expect(container.textContent).toContain("Question 2 of 15");
  });

  it("counts right answers and offers to start again after the last question", () => {
    const container = lessonQuiz(setUp());
    for (let number = 1; number <= 15; number += 1) {
      const answer = container.querySelector<HTMLButtonElement>(".defense-choices button")!;
      const question = defenseQuestions().find((candidate) => candidate.choices.includes(answer.dataset.choice!) && [...container.querySelectorAll<HTMLButtonElement>(".defense-choices button")].every((button) => candidate.choices.includes(button.dataset.choice!)))!;
      [...container.querySelectorAll<HTMLButtonElement>(".defense-choices button")].find((button) => button.dataset.choice === question.answer)!.click();
      if (number < 15) container.querySelector<HTMLButtonElement>(".fuquiz-next")!.click();
    }
    expect(container.textContent).toContain("You got 15 of 15 right.");
    expect(container.querySelector(".fuquiz-next")!.textContent).toBe("Start again");
  });
});
