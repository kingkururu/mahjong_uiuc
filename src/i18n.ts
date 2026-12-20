/**
 * The app's language: English, Japanese, Korean, or Chinese (Simplified), remembered in this browser.
 * Text is written in English in the code and looked up here with t(); anything not translated yet
 * stays in English, so screens can be translated one at a time. The translations are a separate
 * download (loadTranslations), so English visitors don't fetch them at all.
 */

export type Language = "en" | "ja" | "ko" | "zh";
export const LANGUAGES: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
  { value: "zh", label: "中文" },
];
export const LANGUAGE_STORAGE_KEY = "riichi-companion-language";
const HTML_LANG: Record<Language, string> = { en: "en", ja: "ja", ko: "ko", zh: "zh-Hans" };

function savedLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return LANGUAGES.some((language) => language.value === saved) ? (saved as Language) : "en";
  } catch {
    return "en";
  }
}

let current: Language = savedLanguage();

type Dictionary = Record<string, string>;
let translations: Record<Exclude<Language, "en">, Dictionary> | null = null;

/** Loads the translations if the chosen language needs them. The app starts after this. */
export async function loadTranslations(): Promise<void> {
  if (current === "en" || translations) return;
  translations = (await import("./i18nText")).UI_TEXT;
}

/** For tests: use these translations without loading them. */
export function useTranslations(all: Record<Exclude<Language, "en">, Dictionary>): void {
  translations = all;
}

export function language(): Language {
  return current;
}

/** The locale for dates and numbers in the chosen language, e.g. "en-US" or "ja". */
export function dateLocale(): string {
  return current === "en" ? "en-US" : HTML_LANG[current];
}

/** For tests: switch language without reloading. */
export function setLanguageForTests(next: Language): void {
  current = next;
}

/**
 * The phrase in the current language, with {name} placeholders filled in, e.g.
 * t("{count} han", { count: 2 }) → "2飜" in Japanese.
 */
export function t(english: string, values: Record<string, string | number> = {}): string {
  const translated = current === "en" ? english : (translations?.[current][english] ?? english);
  return translated.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

/** Translates the page's fixed text: elements marked data-i18n (their text) and data-i18n-label (aria-label). */
export function translateStaticText(root: ParentNode = document): void {
  document.documentElement.lang = HTML_LANG[current];
  // The browser tab's title, like the heading at the top of the page.
  document.title = t("UIUC Riichi Companion");
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    element.textContent = t(element.dataset.i18n!);
  }
  for (const element of root.querySelectorAll<HTMLElement>("[data-i18n-label]")) {
    element.setAttribute("aria-label", t(element.dataset.i18nLabel!));
  }
}

/** The language menu in the header. Changing it reloads the page so every screen redraws in that language. */
export function initLanguagePicker(select: HTMLSelectElement): void {
  select.replaceChildren(...LANGUAGES.map(({ value, label }) => new Option(label, value)));
  select.value = current;
  select.addEventListener("change", () => {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, select.value);
    } catch {
      // Storage can be unavailable (e.g. private browsing); then the choice can't be kept across the reload.
    }
    current = select.value as Language;
    window.location.reload();
  });
}
