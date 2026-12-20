// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguageForTests } from "../src/i18n";
import { clubRules } from "../src/rules";
import { scoreTileHand, type WinContext } from "../src/tileHand";
import { yakuList } from "../src/yaku";
import { exampleTiles, initYakuReference, referenceYaku } from "../src/yakuReference";
import { YAKU_DESCRIPTIONS, YAKU_NAMES } from "../src/yakuText";

const baseContext: WinContext = {
  winType: "ron",
  seatWind: "south",
  roundWind: "east",
  riichi: "none",
  ippatsu: false,
  lastTile: false,
  rinshan: false,
  chankan: false,
  firstDraw: false,
  honba: 0,
  riichiSticks: 0,
};

describe("yaku reference", () => {
  const entries = referenceYaku(yakuList);

  it("lists every yaku the calculators know, plus Nagashi Mangan", () => {
    expect(entries).toHaveLength(yakuList.length + 1);
    expect(entries.find((entry) => entry.id === "nagashi")).toMatchObject({ club: "Not used" });
  });

  // Every example hand really scores its yaku, so the sheet can't show a wrong example.
  it.each(entries.filter((entry) => entry.example).map((entry) => [entry.name, entry] as const))("the %s example scores that yaku", (_, entry) => {
    const example = entry.example!;
    const { closedTiles, calls } = exampleTiles(example);
    const result = scoreTileHand(
      { closedTiles, winningTile: example.winning, calls, doraIndicators: [], uraIndicators: [] },
      { ...baseContext, ...example.context },
      clubRules,
    );
    expect(result.ok ? result.best.han.lines.join(" | ") : result.errors.join(" ")).toContain(entry.name);
  });

  it("gives every yaku without an example a note on when it happens", () => {
    expect(entries.filter((entry) => !entry.example).every((entry) => entry.timingNote)).toBe(true);
  });

  it("shows club and Mahjong Soul values for the double yakuman hands", () => {
    const suuankou = entries.find((entry) => entry.id === "suuankou")!;
    expect(suuankou.club).toContain("1×");
    expect(suuankou.mahjongSoul).toContain("2×");
  });

  it("filters the rows by search", () => {
    const container = document.createElement("div");
    initYakuReference(container, yakuList);
    const search = container.querySelector<HTMLInputElement>(".ysheet-search")!;
    search.value = "dragon";
    search.dispatchEvent(new Event("input"));
    const shown = [...container.querySelectorAll<HTMLElement>(".ysheet-item")].filter((item) => !item.hidden).map((item) => item.querySelector(".ysheet-name")!.textContent);
    expect(shown).toContain("Haku (White Dragon)");
    expect(shown).toContain("Daisangen");
    expect(shown).not.toContain("Pinfu");
    search.value = "zzz";
    search.dispatchEvent(new Event("input"));
    expect(container.textContent).toContain("No yaku match that search.");
  });

  it("groups yaku by value with a colored badge, and keeps examples folded until tapped", () => {
    const container = document.createElement("div");
    initYakuReference(container, yakuList);
    const headings = [...container.querySelectorAll(".ysheet-group-heading")].map((heading) => heading.firstChild!.textContent);
    expect(headings).toEqual(["1 han", "2 han", "3 han", "Mangan and up", "Yakuman"]);
    const ittsu = [...container.querySelectorAll<HTMLElement>(".ysheet-item")].find((item) => item.querySelector(".ysheet-name")!.textContent === "Ittsu")!;
    expect(ittsu.querySelector(".ysheet-badge")!.textContent).toBe("2han");
    expect(ittsu.querySelector(".ysheet-notes")!.textContent).toContain("1 han open");
    expect(ittsu.querySelector<HTMLDetailsElement>("details")!.open).toBe(false);
  });
});

describe("yaku list styles", () => {
  it("doesn't share class names with the From yaku calculator", () => {
    // Regression: both used yaku-group, yaku-row, yaku-name…, so each page's styles broke the other.
    const container = document.createElement("div");
    initYakuReference(container, yakuList);
    const used = new Set([...container.querySelectorAll("*")].flatMap((element) => [...element.classList]));
    const manualSource = readFileSync("src/manualCalculator.ts", "utf8");
    const manualClasses = [...manualSource.matchAll(/create\("\w+", "([^"]+)"/g)].flatMap(([, names]) => names.split(" "));
    expect(manualClasses).toContain("yaku-group");
    expect(manualClasses.filter((name) => used.has(name))).toEqual([]);
  });
});

describe("yaku list in other languages", () => {
  afterEach(() => setLanguageForTests("en"));

  it.each([
    ["ja", "一気通貫", "2飜"],
    ["ko", "일기통관", "2판"],
    ["zh", "一气通贯", "2番"],
  ] as const)("shows %s names with the romaji underneath", (lang, name, badge) => {
    setLanguageForTests(lang);
    const container = document.createElement("div");
    initYakuReference(container, yakuList);
    const ittsu = [...container.querySelectorAll<HTMLElement>(".ysheet-item")].find((item) => item.querySelector(".ysheet-romaji")?.textContent === "Ittsu")!;
    expect(ittsu.querySelector(".ysheet-name")!.textContent).toBe(name);
    expect(ittsu.querySelector(".ysheet-badge")!.textContent).toBe(badge);
    // Searching works in the language shown, too.
    const search = container.querySelector<HTMLInputElement>(".ysheet-search")!;
    search.value = name;
    search.dispatchEvent(new Event("input"));
    expect([...container.querySelectorAll<HTMLElement>(".ysheet-item")].filter((item) => !item.hidden)).toHaveLength(1);
  });

  it("has a name and description for every yaku in every language", () => {
    for (const entry of referenceYaku(yakuList)) {
      for (const lang of ["ja", "ko", "zh"] as const) {
        expect(YAKU_NAMES[entry.id]?.[lang], `${entry.id} name in ${lang}`).toBeTruthy();
        expect(YAKU_DESCRIPTIONS[entry.id]?.[lang], `${entry.id} description in ${lang}`).toBeTruthy();
      }
    }
  });
});
