import { describe, expect, it } from "vitest";
import { dealTable, evidenceFor, rateHand, rateTile, tableQuestion, type RiichiSafe } from "../src/defenseTable";
import { seededRandom } from "../src/fuQuiz";
import { kindOf, KIND_COUNT, parseTiles } from "../src/tiles";

/** The riichi player's own discards and passed tiles, plus how many of each tile are visible. */
function situation(own: string, visibleTiles = "", passed: [string, number][] = []): { safe: RiichiSafe; visible: number[] } {
  const visible = new Array<number>(KIND_COUNT).fill(0);
  for (const code of parseTiles(own + visibleTiles + passed.map(([tile]) => tile).join(""))) visible[kindOf(code)] += 1;
  return {
    safe: { own: new Set(parseTiles(own).map(kindOf)), passedBy: new Map(passed.map(([tile, seat]) => [kindOf(parseTiles(tile)[0]), seat])) },
    visible,
  };
}

const rate = (tile: string, own: string, visibleTiles = "", passed: [string, number][] = []) => {
  const { safe, visible } = situation(own, visibleTiles, passed);
  return rateTile(kindOf(parseTiles(tile)[0]), safe, visible);
};

describe("rating a tile against a riichi", () => {
  it("rates their own discards and tiles passed after the riichi as safest", () => {
    expect(rate("5p", "2m5p")).toMatchObject({ kind: "genbutsu", rank: 1 });
    expect(rate("6s", "2m5p", "", [["6s", 3]])).toMatchObject({ kind: "passed", rank: 1, by: 3 });
  });

  it("rates suji: terminals above other suji, and 4–6 only when both sides are out", () => {
    expect(rate("1p", "4p")).toMatchObject({ kind: "suji", rank: 3 });
    expect(rate("7p", "4p")).toMatchObject({ kind: "suji", rank: 4 });
    expect(rate("5s", "2s8s")).toMatchObject({ kind: "suji", rank: 4 });
    expect(rate("5s", "2s")).toMatchObject({ kind: "halfSuji", rank: 6 });
    // A tile passed after the riichi counts for suji too.
    expect(rate("1m", "9p", "", [["4m", 2]])).toMatchObject({ kind: "suji", rank: 3 });
  });

  it("rates no chance and one chance from the tiles you can see", () => {
    expect(rate("8s", "1z", "7s7s7s7s")).toMatchObject({ kind: "noChance", rank: 3 });
    expect(rate("9s", "1z", "7s7s7s7s")).toMatchObject({ kind: "noChance", rank: 3 });
    expect(rate("1p", "1z", "3p3p3p")).toMatchObject({ kind: "oneChance", rank: 4 });
  });

  it("rates honors by how many are visible", () => {
    expect(rate("6z", "1m", "6z6z6z6z")).toMatchObject({ kind: "noCopies", rank: 1 });
    expect(rate("6z", "1m", "6z6z6z")).toMatchObject({ kind: "honorSeen", rank: 2 });
    expect(rate("6z", "1m", "6z")).toMatchObject({ kind: "honorUnseen", rank: 5 });
  });

  it("rates unprotected tiles last, terminals above middle tiles", () => {
    expect(rate("9m", "1p")).toMatchObject({ kind: "terminalNoSuji", rank: 5 });
    expect(rate("5m", "1p")).toMatchObject({ kind: "noProtection", rank: 7 });
  });

  it("ranks a tile protected differently on each side by its weaker side", () => {
    // 5 sou: one side suji (2 sou out), the other one chance (three 6 sou visible).
    expect(rate("5s", "2s", "6s6s6s")).toMatchObject({ kind: "mixed", rank: 4 });
    // 5 sou: one side no chance (all four 3 sou visible), the other open.
    expect(rate("5s", "1z", "3s3s3s3s")).toMatchObject({ kind: "mixed", rank: 6 });
  });

  it("points at the tiles that explain each rating", () => {
    const kind = (tile: string) => kindOf(parseTiles(tile)[0]);
    expect(evidenceFor(kind("1p"), rate("1p", "4p"))).toEqual([{ kind: kind("4p"), scope: "riichi" }]);
    expect(evidenceFor(kind("8s"), rate("8s", "1z", "7s7s7s7s"))).toEqual([{ kind: kind("7s"), scope: "all" }]);
    expect(evidenceFor(kind("5m"), rate("5m", "1p"))).toEqual([]);
  });
});

describe("dealing a defense table", () => {
  it("deals four equal ponds, a 14-tile hand, and never more than four of a tile", () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const table = dealTable(seededRandom(seed));
      expect(table.hand).toHaveLength(14);
      expect(new Set(table.ponds.map((pond) => pond.length)).size).toBe(1);
      expect([1, 2, 3]).toContain(table.riichiSeat);
      // Only the players after the riichi player (and before you) have thrown since the riichi.
      expect(table.passedSeats.every((seat) => seat > table.riichiSeat && seat <= 3)).toBe(true);
      const counts = new Map<number, number>();
      for (const code of [...table.ponds.flat(), ...table.melds.flat().flatMap((meld) => meld.tiles), ...table.hand, ...table.doraIndicators]) counts.set(kindOf(code), (counts.get(kindOf(code)) ?? 0) + 1);
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(4);
    }
  });

  it("deals calls like a real game: you stay closed, the riichi player only a closed kan, one dora indicator per kan", () => {
    let calls = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const table = dealTable(seededRandom(seed));
      expect(table.melds[0]).toEqual([]);
      expect(table.melds[table.riichiSeat].every((meld) => meld.type === "closedKan" && meld.sideways === null)).toBe(true);
      const kans = table.melds.flat().filter((meld) => meld.type === "kan" || meld.type === "closedKan").length;
      expect(table.doraIndicators).toHaveLength(1 + kans);
      for (const meld of table.melds.flat()) {
        calls += 1;
        const kinds = meld.tiles.map(kindOf);
        if (meld.type === "chi") {
          expect(kinds).toEqual([kinds[0], kinds[0] + 1, kinds[0] + 2]);
          expect(Math.floor(kinds[0] / 9)).toBe(Math.floor(kinds[2] / 9));
          expect(meld.sideways).toBe(0);
        } else {
          expect(new Set(kinds).size).toBe(1);
          expect(kinds).toHaveLength(meld.type === "pon" ? 3 : 4);
        }
      }
    }
    expect(calls).toBeGreaterThan(50);
  });

  it("counts called tiles as visible", () => {
    const table = dealTable(seededRandom(1));
    const pon = { type: "pon" as const, tiles: parseTiles("6z6z6z"), sideways: 2 };
    const withPon = { ...table, hand: [...table.hand.filter((code) => kindOf(code) !== kindOf("6z")).slice(0, 13), "6z"], melds: [[], [pon], [], []] };
    withPon.ponds = withPon.ponds.map((pond) => pond.filter((code) => code !== "6z"));
    withPon.doraIndicators = withPon.doraIndicators.filter((code) => code !== "6z");
    // Three in the pon plus yours: no copies left for anyone to wait on.
    expect(rateHand(withPon).get("6z")).toMatchObject({ kind: "noCopies", rank: 1 });
  });

  it("rates every tile in your hand, and always leaves a real choice", () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const question = tableQuestion(seededRandom(seed));
      expect([...question.safety.keys()].sort()).toEqual([...new Set(question.hand)].sort());
      const ranks = [...question.safety.values()].map((rating) => rating.rank);
      const best = Math.min(...ranks);
      expect(question.safest.every((code) => question.safety.get(code)!.rank === best)).toBe(true);
      expect(ranks.filter((rank) => rank > best).length).toBeGreaterThanOrEqual(3);
    }
  });

  it("asks about more than genbutsu", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 200; seed += 1) {
      const question = tableQuestion(seededRandom(seed));
      kinds.add(question.safety.get(question.safest[0])!.kind);
    }
    expect(kinds.size).toBeGreaterThanOrEqual(4);
  });

  it("rates the hand the same way it's shown", () => {
    const question = tableQuestion(seededRandom(5));
    expect(rateHand(question)).toEqual(question.safety);
  });
});
