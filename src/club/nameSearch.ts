/**
 * Name matching for the player search: typing part of a name, or the pinyin of a Chinese name
 * on an English keyboard ("jiayu" or the initials "jyd" for 甲鱼爹).
 */
const HAN_CHARACTER = /\p{Script=Han}/u;

type PinyinFunction = typeof import("pinyin-pro").pinyin;
let pinyin: PinyinFunction | null = null;

let loading: Promise<void> | null = null;

/**
 * Loads the pinyin dictionary (about 140 KB), the first time a name search is used rather than on
 * every page load; until it arrives, searches match names as written.
 */
export function loadPinyin(): Promise<void> {
  loading ??= import("pinyin-pro").then((module) => {
    pinyin = module.pinyin;
  });
  return loading;
}

/** Lowercased and Unicode-normalized, without spaces, so "Jia Yu" and "jiayu" match alike. */
export function normalizeForSearch(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

const keysCache = new Map<string, string[]>();

/** The forms of a name that a search can match: the name, its pinyin, and its pinyin initials. */
export function searchKeys(name: string): string[] {
  const cached = keysCache.get(name);
  if (cached) return cached;
  const keys = [normalizeForSearch(name)];
  if (!HAN_CHARACTER.test(name)) {
    keysCache.set(name, keys);
    return keys;
  }
  if (!pinyin) return keys; // Not cached, so the pinyin forms are added once the dictionary loads.
  const options = { toneType: "none", type: "array", nonZh: "consecutive" } as const;
  keys.push(
    normalizeForSearch(pinyin(name, options).join("")),
    normalizeForSearch(pinyin(name, { ...options, pattern: "first" }).join("")),
  );
  keysCache.set(name, keys);
  return keys;
}

/** Whether a name matches what was typed. An empty search matches everyone. */
export function nameMatches(name: string, query: string): boolean {
  const needle = normalizeForSearch(query);
  return needle === "" || searchKeys(name).some((key) => key.includes(needle));
}
