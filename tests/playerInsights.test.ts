import { afterEach, describe, expect, it } from "vitest";
import type { ClubGame } from "../src/club/clubData";
import { setLanguageForTests } from "../src/i18n";
import { playerInsights } from "../src/club/playerInsights";

function game(date: string, ...seats: [string, number][]): ClubGame {
  return {
    date,
    seats: seats.map(([name, score]) => ({ name, score, playerId: name, pointChange: null, pageRow: null })) as ClubGame["seats"],
  };
}

// "Ace" always wins and "Last" always finishes 4th; Bo, Cy, and Di rotate through 2nd and 3rd.
const middle = ["Bo", "Cy", "Di"];
const games: ClubGame[] = Array.from({ length: 15 }, (_, index) => {
  const second = middle[index % 3];
  const third = middle[(index + 1) % 3];
  return game(`2026-09-${String(index + 1).padStart(2, "0")}`, ["Ace", 45000], [second, 30000], [third, 20000], ["Last", 5000]);
});
games.push(game("2026-09-20", ["New", 40000], ["Bo", 30000], ["Cy", 20000], ["Di", 10000]));
const players = ["Ace", "Bo", "Cy", "Di", "Last", "New"];

describe("playerInsights", () => {
  afterEach(() => setLanguageForTests("en"));

  it("praises a player who always wins", () => {
    const notes = playerInsights("Ace", players, games);
    expect(notes[1].kind).toBe("strength");
    expect(notes.some((note) => note.text.includes("Average placement of 1.00"))).toBe(true);
    // At or better than the club median everywhere, so nothing to work on.
    expect(notes.filter((note) => note.kind === "weakness")).toEqual([]);
  });

  it("suggests the weakest area for a player below the median without a clear weakness", () => {
    // Bo, Cy, and Di never finish 1st, so winning 1st place is what to work on.
    const notes = playerInsights("Bo", players, games);
    const toWorkOn = notes.find((note) => note.kind === "weakness");
    expect(toWorkOn?.tip).toBeTruthy();
  });

  it("flags frequent 4th places with a tip", () => {
    const notes = playerInsights("Last", players, games);
    const fourth = notes.find((note) => note.text.includes("Finishes 4th in 100%"));
    expect(fourth?.kind).toBe("weakness");
    expect(fourth?.tip).toMatch(/fold/);
  });

  it("limits the number of each kind of note", () => {
    for (const player of players) {
      const notes = playerInsights(player, players, games);
      expect(notes.filter((note) => note.kind === "strength").length).toBeLessThanOrEqual(2);
      expect(notes.filter((note) => note.kind === "weakness").length).toBeLessThanOrEqual(2);
      expect(notes.filter((note) => note.kind === "observation").length).toBeLessThanOrEqual(3);
    }
  });

  it("opens every regular's notes with where they rank in the club overall", () => {
    // Regulars by average placement: Ace 1.00, Bo 2.45, Cy 2.55, Di 2.64, Last 4.00 (New has too few games).
    const bo = playerInsights("Bo", players, games);
    expect(bo[0].kind).toBe("overall");
    expect(bo[0].text).toBe("Ranks 2nd of 5 regulars by average placement (2.45; the club median is 2.55), better than 75% of them.");
    expect(playerInsights("Ace", players, games)[0].text).toMatch(/^Ranks 1st of 5 regulars/);
    expect(playerInsights("Last", players, games)[0].text).toMatch(/^Ranks 5th of 5 regulars.*better than 0% of them\.$/);
  });

  it("writes the overall rank in the chosen language", () => {
    setLanguageForTests("ja");
    expect(playerInsights("Bo", players, games)[0].text).toBe("平均順位（2.45、クラブ中央値は2.55）で常連5人中2位。常連の75%より上です。");
  });

  it("holds off on comparisons for new players", () => {
    const notes = playerInsights("New", players, games);
    expect(notes).toHaveLength(1);
    expect(notes[0].text).toMatch(/Only 1 game\(s\), under the 10-game minimum/);
  });

  it("returns nothing for someone with no games", () => {
    expect(playerInsights("Nobody", players, games)).toEqual([]);
  });
});
