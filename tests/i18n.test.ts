// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguageForTests, t, translateStaticText } from "../src/i18n";
import { UI_TEXT } from "../src/i18nText";

describe("translations", () => {
  afterEach(() => setLanguageForTests("en"));

  it("translates phrases and fills in placeholders", () => {
    setLanguageForTests("ja");
    expect(t("Yaku list")).toBe("役一覧");
    expect(t("{count} han", { count: 3 })).toBe("3飜");
  });

  it("falls back to English for phrases not translated yet", () => {
    setLanguageForTests("ko");
    expect(t("A phrase nobody translated")).toBe("A phrase nobody translated");
  });

  it("translates the page's marked text and sets the page language", () => {
    setLanguageForTests("zh");
    document.body.innerHTML = `<button data-i18n="Club stats">Club stats</button><nav data-i18n-label="Sections"></nav>`;
    translateStaticText();
    expect(document.querySelector("button")!.textContent).toBe("俱乐部数据");
    expect(document.querySelector("nav")!.getAttribute("aria-label")).toBe("栏目");
    expect(document.documentElement.lang).toBe("zh-Hans");
  });

  it("has the same phrases in every language", () => {
    const english = Object.keys(UI_TEXT.ja).sort();
    expect(Object.keys(UI_TEXT.ko).sort()).toEqual(english);
    expect(Object.keys(UI_TEXT.zh).sort()).toEqual(english);
  });
});

/** Every phrase passed to t("…") in the app's source. */
function phrasesInSource(directory = "src"): Map<string, string> {
  const phrases = new Map<string, string>();
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) {
      for (const [phrase, file] of phrasesInSource(path)) phrases.set(phrase, file);
    } else if (path.endsWith(".ts")) {
      // Regression: a phrase written t('…') was missed when only double quotes were matched.
      for (const [, quote, phrase] of readFileSync(path, "utf8").matchAll(/\bt\(\s*(["'])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
        phrases.set(quote === '"' ? JSON.parse(`"${phrase}"`) : phrase.replace(/\\'/g, "'"), path);
      }
    }
  }
  return phrases;
}

/** Every .ts file under a directory. */
function sourceFiles(directory = "src"): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith(".ts") ? [path] : [];
  });
}

describe("translation coverage", () => {
  // Regression: month names on the player page stayed in English because the date format was fixed to en-US.
  it("formats dates in the chosen language", () => {
    const fixedToEnglish = sourceFiles().filter((path) => /toLocale(Date)?String\("en-US",\s*\{/.test(readFileSync(path, "utf8")));
    expect(fixedToEnglish).toEqual([]);
  });

  // Regression: screens showed English in other languages because their text wasn't translated.
  it.each(["ja", "ko", "zh"] as const)("translates every phrase the app shows into %s", (lang) => {
    const phrases = phrasesInSource();
    for (const [, phrase] of readFileSync("index.html", "utf8").matchAll(/data-i18n(?:-label)?="([^"]*)"/g)) phrases.set(phrase, "index.html");
    // Limit names reach t() through a variable (scoring.ts limitLabel), so list them here.
    for (const limit of ["Mangan", "Haneman", "Baiman", "Sanbaiman", "Kazoe Yakuman", "Yakuman"]) phrases.set(limit, "src/scoring.ts");
    // Place names and game sources also reach t() through variables.
    for (const phrase of ["1st", "2nd", "3rd", "4th", "Club (in person)", "Other"]) phrases.set(phrase, "(variable)");
    // Club stats labels that double as lookup keys (src/club/clubStats.ts) are translated where they're shown.
    const clubLabels = [
      ...["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      ...["Tougher tables", "Middle tables", "Easier tables"],
      ...["1st game of the day", "2nd game", "3rd game", "4th game or later"],
      "Below 0",
    ];
    for (const phrase of clubLabels) phrases.set(phrase, "src/club/clubStats.ts");
    const missing = [...phrases].filter(([phrase]) => !(phrase in UI_TEXT[lang])).map(([phrase, file]) => `${file}: ${phrase}`);
    expect(missing).toEqual([]);
  });
});

