// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { playerPicker } from "../src/club/playerPicker";

const players = [
  { id: "1", name: "Qianhao Zhang", games: 346 },
  { id: "2", name: "Moscovium", games: 343 },
  { id: "3", name: "甲鱼爹", games: 118 },
];

function shownNames(picker: HTMLElement): string[] {
  return [...picker.querySelectorAll(".player-picker-name")].map((name) => name.textContent ?? "");
}

function type(picker: HTMLElement, text: string): void {
  const input = picker.querySelector("input")!;
  input.value = text;
  input.dispatchEvent(new Event("input"));
}

describe("playerPicker", () => {
  it("lists only the typed player when a full name is typed", () => {
    // Regression: typing "Moscovium" exactly used to list everyone, so the most active player came first.
    const picker = playerPicker({ players, label: "Player", placeholder: "Search", onSelect: () => {} });
    type(picker, "Moscovium");
    expect(shownNames(picker)).toEqual(["Moscovium"]);
  });

  it("lists everyone when tapping into a box that already shows a chosen name", () => {
    const picker = playerPicker({ players, label: "Player", placeholder: "Search", initialText: "Moscovium", onSelect: () => {} });
    picker.querySelector("input")!.dispatchEvent(new Event("focus"));
    expect(shownNames(picker)).toEqual(["Qianhao Zhang", "Moscovium", "甲鱼爹"]);
  });

  it("chooses a player when tapped", () => {
    let chosen = "";
    const picker = playerPicker({ players, label: "Player", placeholder: "Search", onSelect: (player) => (chosen = player.id) });
    type(picker, "Mosc");
    picker.querySelector(".player-picker-item")!.dispatchEvent(new Event("pointerdown"));
    expect(chosen).toBe("2");
  });
});
