// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { initLiveTab } from "../src/live/liveTab";
import type { LiveGame } from "../src/live/liveGame";
import { clubRules } from "../src/rules";

const STORAGE_KEY = "riichi-companion-live-game";

// The score chart resizes with a ResizeObserver, which jsdom doesn't have; these tests don't need it.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

/** A Live game in progress with players A–D (A deals first), stored the way the app saves it. */
function startGame(me: LiveGame["me"]): HTMLElement {
  const game: LiveGame = {
    id: "test",
    date: "2026-11-30",
    source: "club",
    players: [
      { name: "A", clubId: null },
      { name: "B", clubId: null },
      { name: "C", clubId: null },
      { name: "D", clubId: null },
    ],
    me,
    events: [],
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  const container = document.createElement("div");
  document.body.append(container);
  initLiveTab(container, clubRules, () => {});
  return container;
}

const tapButton = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent!.trim() === label)!.click();
const seatText = (container: HTMLElement, area: string) => container.querySelector(`.live-advisor .mt-${area}`)!.textContent!;

afterEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
});

describe("the best-discard advisor in a Live game", () => {
  it("marks a player's seat as riichi as soon as the game records their riichi", () => {
    // You're B (South): C is on your right, D across, A (the dealer) on your left.
    const container = startGame(1);
    expect(container.querySelector(".live-advisor-summary")!.textContent).toBe("My hand: best discard");
    // No hands yet, so no (empty) list of hands.
    const headings = () => [...container.querySelectorAll(".card h2")].map((heading) => heading.textContent);
    expect(headings().some((heading) => heading?.startsWith("Hands"))).toBe(false);
    expect(seatText(container, "across")).toContain("D · North");
    expect(seatText(container, "across")).toContain("Quiet");
    tapButton(container, "Riichi");
    tapButton(container, "D");
    expect(seatText(container, "across")).toContain("Riichi");
    expect(seatText(container, "across")).toContain("24,000");
    // A draw ends the first hand: now there's a hand to list.
    tapButton(container, "Draw");
    tapButton(container, "Record the draw");
    expect(headings()).toContain("Hands (1)");
  });

  it("offers club members to pick at a club game, and plain typed names elsewhere", () => {
    const container = document.createElement("div");
    document.body.append(container);
    initLiveTab(container, clubRules, () => {});
    // Club (in person) is the default: each seat can pick a club member.
    expect(container.querySelectorAll(".player-picker [role='combobox']")).toHaveLength(4);
    tapButton(container, "Other");
    expect(container.querySelector(".player-picker")).toBeNull();
    const inputs = [...container.querySelectorAll<HTMLInputElement>(".live-name-input")];
    expect(inputs.map((input) => input.placeholder)).toEqual(["Type a name", "Type a name", "Type a name", "Type a name"]);
    ["A", "B", "C", "D"].forEach((name, seat) => {
      inputs[seat].value = name;
      inputs[seat].dispatchEvent(new Event("input"));
    });
    tapButton(container, "Start game");
    expect(seatText(container, "you")).toContain("You · East");
    expect(seatText(container, "right")).toContain("B · South");
  });

  it("isn't shown before a game starts", () => {
    const container = document.createElement("div");
    initLiveTab(container, clubRules, () => {});
    expect(container.querySelector(".live-advisor")).toBeNull();
  });

  it("with no “Me” in the game, simulates the player you choose", () => {
    const container = startGame(null);
    expect(container.querySelector(".live-advisor-summary")!.textContent).toBe("Hand: best discard");
    // Defaults to the first seat (A); pick C instead: then D is on the right, A across, B on the left.
    tapButton(container, "C");
    expect(seatText(container, "you")).toContain("C · West");
    expect(container.querySelector(".live-advisor h2")!.textContent).toBe("C's hand");
    tapButton(container, "Riichi");
    tapButton(container, "A");
    expect(seatText(container, "across")).toContain("A · East");
    expect(seatText(container, "across")).toContain("Riichi");
  });
});

describe("What it takes in a Live game", () => {
  const needsCard = (container: HTMLElement) => [...container.querySelectorAll(".card")].find((card) => card.querySelector("h2")?.textContent === "What it takes")!;

  it("starts with you, and can show any player's view", () => {
    const container = startGame(1);
    expect(needsCard(container).textContent).toContain("↑ You moving up");
    const picker = needsCard(container).querySelector('[aria-label="For whom?"]')!;
    expect([...picker.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["A", "B (you)", "C", "D"]);
    [...picker.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "D")!.click();
    expect(needsCard(container).textContent).toContain("↑ D moving up");
    expect(needsCard(container).textContent).not.toContain("You moving up");
  });

  it("works when you aren't playing, starting with the first player", () => {
    const container = startGame(null);
    expect(needsCard(container).textContent).toContain("↑ A moving up");
    expect(needsCard(container).textContent).toContain("A is the dealer, so their wins pay more.");
  });
});
