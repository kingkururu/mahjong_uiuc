// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { clubRules } from "../src/rules";
import { initWaitCalculator } from "../src/waitCalculator";

function typeHand(container: HTMLElement, text: string): void {
  const input = container.querySelector<HTMLInputElement>(".type-hand-input")!;
  input.value = text;
  container.querySelector<HTMLFormElement>(".type-hand")!.dispatchEvent(new Event("submit", { cancelable: true }));
}

describe("Winning tiles: typing the hand", () => {
  it("sets the whole hand from short notation and shows the winning tiles", () => {
    const container = document.createElement("div");
    initWaitCalculator(container, clubRules);
    typeHand(container, "123m456p23789s99p");
    expect(container.querySelector(".felt-count")!.textContent).toBe("Hand 13/13");
    expect([...container.querySelectorAll(".wait-name")].map((name) => name.textContent)).toEqual(["1 sou", "4 sou"]);
  });

  it("explains a hand with the wrong number of tiles or a typo, and keeps the old hand", () => {
    const container = document.createElement("div");
    initWaitCalculator(container, clubRules);
    typeHand(container, "123m456p");
    expect(container.querySelector(".status")!.textContent).toContain("That's 6 tile(s); the hand needs 13");
    typeHand(container, "123x");
    expect(container.querySelector(".status")!.classList.contains("status-error")).toBe(true);
    typeHand(container, "11111m23456p789s");
    expect(container.querySelector(".status")!.textContent).toContain("All four 1 man tiles are already used");
    expect(container.querySelector(".felt-count")!.textContent).toBe("Hand 0/13");
  });
});
