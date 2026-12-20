/**
 * Tiles use Tenhou notation: "1m".."9m" (characters), "1p".."9p" (circles),
 * "1s".."9s" (bamboo), and "1z".."7z" for East, South, West, North, White, Green, Red.
 * "0m", "0p", "0s" are red fives.
 *
 * Inside the engine each tile is reduced to its "kind", a number from 0 to 33,
 * so a red five and a normal five are the same kind.
 */
import { language, type Language } from "./i18n";

export type TileCode = string;
export type Suit = "m" | "p" | "s" | "z";

export const KIND_COUNT = 34;
const SUITS: Suit[] = ["m", "p", "s", "z"];

export const EAST = 27;
export const SOUTH = 28;
export const WEST = 29;
export const NORTH = 30;
export const WHITE_DRAGON = 31;
export const GREEN_DRAGON = 32;
export const RED_DRAGON = 33;

export type Wind = "east" | "south" | "west" | "north";
export const WINDS: Wind[] = ["east", "south", "west", "north"];

export function windKind(wind: Wind): number {
  return EAST + WINDS.indexOf(wind);
}

const HONOR_NAMES = ["East", "South", "West", "North", "White Dragon", "Green Dragon", "Red Dragon"];
const SUIT_NAMES: Record<Suit, string> = { m: "man", p: "pin", s: "sou", z: "" };

function isValidCode(code: string): boolean {
  return /^[0-9][mps]$|^[1-7]z$/.test(code);
}

export function kindOf(code: TileCode): number {
  if (!isValidCode(code)) {
    throw new Error(`Not a tile: ${code}`);
  }
  const suitIndex = SUITS.indexOf(code[1] as Suit);
  const number = code[0] === "0" ? 5 : Number(code[0]);
  return suitIndex * 9 + number - 1;
}

export function codeOfKind(kind: number): TileCode {
  return `${(kind % 9) + 1}${SUITS[Math.floor(kind / 9)]}`;
}

export function suitOf(kind: number): Suit {
  return SUITS[Math.floor(kind / 9)];
}

/** 1-9 for suited tiles; 1-7 for honors. */
export function numberOf(kind: number): number {
  return (kind % 9) + 1;
}

export function isHonor(kind: number): boolean {
  return kind >= EAST;
}

export function isTerminal(kind: number): boolean {
  return !isHonor(kind) && (numberOf(kind) === 1 || numberOf(kind) === 9);
}

export function isTerminalOrHonor(kind: number): boolean {
  return isHonor(kind) || isTerminal(kind);
}

export function isDragon(kind: number): boolean {
  return kind >= WHITE_DRAGON;
}

export function isWind(kind: number): boolean {
  return kind >= EAST && kind <= NORTH;
}

export function isRedFive(code: TileCode): boolean {
  return code[0] === "0";
}

/** The plain version of a tile: red fives become normal fives. */
export function plainCode(code: TileCode): TileCode {
  return isRedFive(code) ? `5${code[1]}` : code;
}

/** How tiles are written in each other language: suit characters, honor characters, and the red-five prefix. */
const LOCAL_TILE_NAMES: Record<Exclude<Language, "en">, { suits: Record<Suit, string>; honors: string[]; red: string }> = {
  ja: { suits: { m: "萬", p: "筒", s: "索", z: "" }, honors: ["東", "南", "西", "北", "白", "發", "中"], red: "赤" },
  ko: { suits: { m: "만", p: "통", s: "삭", z: "" }, honors: ["동", "남", "서", "북", "백", "발", "중"], red: "적" },
  zh: { suits: { m: "万", p: "筒", s: "条", z: "" }, honors: ["东", "南", "西", "北", "白", "发", "中"], red: "赤" },
};

/** A readable name such as "3 pin", "Red 5 sou", or "East" (or 3筒, 赤5萬, 東 … in the chosen language). */
export function tileName(code: TileCode): string {
  const kind = kindOf(code);
  const lang = language();
  if (lang !== "en") {
    const local = LOCAL_TILE_NAMES[lang];
    if (isHonor(kind)) return local.honors[kind - EAST];
    return `${isRedFive(code) ? local.red : ""}${numberOf(kind)}${local.suits[suitOf(kind)]}`;
  }
  if (isHonor(kind)) {
    return HONOR_NAMES[kind - EAST];
  }
  const name = `${numberOf(kind)} ${SUIT_NAMES[suitOf(kind)]}`;
  return isRedFive(code) ? `Red ${name}` : name;
}

/** Parses compact notation like "234m055p11z" into ["2m", "3m", "4m", "0p", "5p", "5p", "1z", "1z"]. */
export function parseTiles(text: string): TileCode[] {
  const tiles: TileCode[] = [];
  let digits: string[] = [];
  for (const character of text.replace(/\s/g, "")) {
    if (/[0-9]/.test(character)) {
      digits.push(character);
    } else if (/[mpsz]/.test(character)) {
      for (const digit of digits) {
        const code = `${digit}${character}`;
        if (!isValidCode(code)) {
          throw new Error(`Not a tile: ${code}`);
        }
        tiles.push(code);
      }
      digits = [];
    } else {
      throw new Error(`Unexpected character "${character}" in ${text}`);
    }
  }
  if (digits.length > 0) {
    throw new Error(`Missing suit letter at the end of ${text}`);
  }
  return tiles;
}

/** Sorts tiles by suit, then number, with a red five just before the normal fives. */
export function sortTiles(tiles: TileCode[]): TileCode[] {
  const sortKey = (code: TileCode) => kindOf(code) * 2 + (isRedFive(code) ? 0 : 1);
  return [...tiles].sort((first, second) => sortKey(first) - sortKey(second));
}

/** The dora a dora indicator points to: the next tile in order, wrapping 9→1, North→East, Red→White. */
export function doraFromIndicator(indicatorKind: number): number {
  if (isWind(indicatorKind)) {
    return indicatorKind === NORTH ? EAST : indicatorKind + 1;
  }
  if (isDragon(indicatorKind)) {
    return indicatorKind === RED_DRAGON ? WHITE_DRAGON : indicatorKind + 1;
  }
  return numberOf(indicatorKind) === 9 ? indicatorKind - 8 : indicatorKind + 1;
}

/** Every tile you can pick, in palette order (red fives right after the fives). */
export const PALETTE_ROWS: TileCode[][] = [
  ...(["m", "p", "s"] as const).map((suit) =>
    ["1", "2", "3", "4", "5", "0", "6", "7", "8", "9"].map((number) => `${number}${suit}`),
  ),
  ["1z", "2z", "3z", "4z", "5z", "6z", "7z"],
];
