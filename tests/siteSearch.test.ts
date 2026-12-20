// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { initSiteSearch, searchSite, type SearchEntry } from "../src/siteSearch";

function entry(title: string, kind: SearchEntry["kind"], keys: string[] = []): SearchEntry {
  return { id: `${kind}:${title}`, title, where: "", kind, keys: [title, ...keys], open: vi.fn() };
}

const entries: SearchEntry[] = [
  entry("Fu quiz", "page", ["practice", "fu"]),
  entry("Leaderboards", "page", ["ranking", "top players"]),
  entry("Tile efficiency", "page", ["discard", "shanten"]),
  entry("Winning tiles", "page", ["waits"]),
  entry("Pinfu", "yaku", ["all sequences"]),
  entry("Pure Straight", "yaku", ["Ittsu", "Ikkitsuukan"]),
  entry("Riichi", "yaku"),
  entry("Chiitoitsu", "yaku", ["Seven pairs"]),
  entry("Better than X% of regulars", "term", ["The share of regulars with a worse value on that stat. 50% is right in the middle; higher is better."]),
  entry("Hand rules", "rule", ["Atamahane: on a multiple ron, only the first player in turn order wins."]),
  entry("jejudocarrot", "player"),
];

const titles = (query: string) => searchSite(query, entries).results.map((result) => result.entry.title);

describe("searchSite", () => {
  it("finds pages, yaku, rules, and players by name, best match first", () => {
    expect(titles("fu quiz")[0]).toBe("Fu quiz");
    expect(titles("leader")[0]).toBe("Leaderboards");
    expect(titles("ittsu")[0]).toBe("Pure Straight");
    expect(titles("jejudo")[0]).toBe("jejudocarrot");
  });

  it("matches words inside the text, such as a rule's details", () => {
    expect(titles("atamahane")).toContain("Hand rules");
    expect(titles("discard")[0]).toBe("Tile efficiency");
  });

  it("corrects typos and says so", () => {
    const pinfu = searchSite("pinfo", entries);
    expect(pinfu.results[0].entry.title).toBe("Pinfu");
    expect(pinfu.corrected).toBe(true);
    expect(titles("leaderbord")[0]).toBe("Leaderboards");
    expect(titles("ricchi")[0]).toBe("Riichi");
  });

  it("treats doubled letters in romaji as single, since they're often typed that way", () => {
    expect(titles("rich")[0]).toBe("Riichi");
    expect(titles("chitoitsu")[0]).toBe("Chiitoitsu");
    // "Ittsu" typed with single letters ranks like an exact match, above names that merely contain "itsu".
    expect(titles("itsu")[0]).toBe("Pure Straight");
  });

  it("prefers a name that starts with what was typed over one that only has it as a later word", () => {
    expect(searchSite("rich", [entry("Double Riichi", "yaku"), entry("Riichi", "yaku")]).results.map((result) => result.entry.title)).toEqual(["Riichi", "Double Riichi"]);
  });

  it("keeps equally good matches in the site's own order", () => {
    const modes = [entry("Practice hands", "page", ["tile efficiency"]), entry("My hand: what to discard", "page", ["tile efficiency"])];
    expect(searchSite("efficiency", modes).results.map((result) => result.entry.title)).toEqual(["Practice hands", "My hand: what to discard"]);
  });

  it("only corrects typos in names, not in long explanations", () => {
    // Regression: "rich" suggested a stat because "right" in its explanation starts one letter off.
    expect(titles("rich")).not.toContain("Better than X% of regulars");
    // A real word from the explanation still finds it.
    expect(titles("worse value")).toContain("Better than X% of regulars");
  });

  it("doesn't call an exact match a correction", () => {
    expect(searchSite("riichi", entries).corrected).toBe(false);
  });

  it("finds nothing for an empty search or nonsense", () => {
    expect(searchSite("  ", entries).results).toEqual([]);
    expect(searchSite("zzqxv", entries).results).toEqual([]);
  });
});

describe("the search bar", () => {
  function setUp() {
    const button = document.createElement("button");
    const panel = document.createElement("div");
    document.body.append(button, panel);
    initSiteSearch(button, panel, () => entries);
    button.click();
    const input = panel.querySelector<HTMLInputElement>("input")!;
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event("input"));
    };
    const key = (name: string) => input.dispatchEvent(new KeyboardEvent("keydown", { key: name }));
    return { button, panel, input, type, key };
  }

  it("opens with the box ready to type in", () => {
    const { panel, input } = setUp();
    expect(panel.hidden).toBe(false);
    expect(document.activeElement).toBe(input);
  });

  it("suggests as you type and says when it corrected a typo", () => {
    const { panel, type } = setUp();
    type("pinfo");
    const suggestions = [...panel.querySelectorAll(".site-search-result")].map((item) => item.querySelector(".site-search-title")!.textContent);
    expect(suggestions[0]).toBe("Pinfu");
    expect(panel.querySelector(".site-search-note")!.textContent).toContain("Pinfu");
  });

  it("opens the tapped suggestion and closes", () => {
    const { panel, type } = setUp();
    type("leader");
    panel.querySelector<HTMLElement>(".site-search-result")!.click();
    expect(entries[1].open).toHaveBeenCalled();
    expect(panel.hidden).toBe(true);
  });

  it("works from the keyboard: arrows move, Enter opens, Escape closes", () => {
    const { panel, type, key } = setUp();
    type("tiles");
    key("ArrowDown");
    const second = panel.querySelectorAll(".site-search-result")[1];
    expect(second.getAttribute("aria-selected")).toBe("true");
    key("Enter");
    expect(panel.hidden).toBe(true);
    const reopened = setUp();
    reopened.key("Escape");
    expect(reopened.panel.hidden).toBe(true);
  });

  it("says when nothing matches", () => {
    const { panel, type } = setUp();
    type("zzqxv");
    expect(panel.querySelector(".site-search-note")!.textContent).toContain("No matches");
  });
});
