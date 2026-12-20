/**
 * Tile faces as small SVG pictures (on a 30 × 40 grid), drawn like real riichi tiles: circles for pin,
 * bamboo sticks for sou, a Chinese numeral over 萬 for man, and colored kanji for honors. Red fives use
 * red. The tile body (ivory face, back edge, shadow) is styled in CSS.
 */
import { isRedFive, kindOf, numberOf, suitOf, type TileCode } from "./tiles";

const BLUE = "#1d4f91";
const GREEN = "#1f7a45";
const RED = "#c8102e";
const INK = "#1d1d1b";

const MAN_NUMERALS = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
const HONORS: [string, string][] = [
  ["東", INK],
  ["南", INK],
  ["西", INK],
  ["北", INK],
  ["", BLUE], // white dragon: drawn as a frame
  ["發", GREEN],
  ["中", RED],
];

type Pip = [x: number, y: number, color: string];

/** Circle positions for 1–9 pin, with the colors real tiles use. */
const PIN_LAYOUTS: Pip[][] = [
  [[15, 20, RED]],
  [
    [15, 11, GREEN],
    [15, 29, BLUE],
  ],
  [
    [8, 9, BLUE],
    [15, 20, RED],
    [22, 31, GREEN],
  ],
  [
    [9, 12, BLUE],
    [21, 12, GREEN],
    [9, 28, GREEN],
    [21, 28, BLUE],
  ],
  [
    [8, 10, BLUE],
    [22, 10, GREEN],
    [15, 20, RED],
    [8, 30, GREEN],
    [22, 30, BLUE],
  ],
  [
    [9, 8, GREEN],
    [21, 8, GREEN],
    [9, 21, RED],
    [21, 21, RED],
    [9, 32, RED],
    [21, 32, RED],
  ],
  [
    [7, 6, GREEN],
    [15, 10, GREEN],
    [23, 14, GREEN],
    [9, 25, RED],
    [21, 25, RED],
    [9, 34, RED],
    [21, 34, RED],
  ],
  [
    [9, 6, BLUE],
    [21, 6, BLUE],
    [9, 15, BLUE],
    [21, 15, BLUE],
    [9, 25, BLUE],
    [21, 25, BLUE],
    [9, 34, BLUE],
    [21, 34, BLUE],
  ],
  [
    [7, 8, BLUE],
    [15, 8, BLUE],
    [23, 8, BLUE],
    [7, 20, RED],
    [15, 20, RED],
    [23, 20, RED],
    [7, 32, GREEN],
    [15, 32, GREEN],
    [23, 32, GREEN],
  ],
];

/** Bamboo stick centers for 2–9 sou (1 sou is drawn on its own), with stick height. */
const SOU_LAYOUTS: { sticks: Pip[]; height: number }[] = [
  { sticks: [], height: 0 },
  {
    sticks: [
      [15, 11, GREEN],
      [15, 29, GREEN],
    ],
    height: 14,
  },
  {
    sticks: [
      [15, 11, GREEN],
      [9, 29, GREEN],
      [21, 29, GREEN],
    ],
    height: 14,
  },
  {
    sticks: [
      [9, 11, GREEN],
      [21, 11, GREEN],
      [9, 29, GREEN],
      [21, 29, GREEN],
    ],
    height: 14,
  },
  {
    sticks: [
      [8, 10, GREEN],
      [22, 10, GREEN],
      [15, 20, RED],
      [8, 30, GREEN],
      [22, 30, GREEN],
    ],
    height: 12,
  },
  {
    sticks: [
      [7, 11, GREEN],
      [15, 11, GREEN],
      [23, 11, GREEN],
      [7, 29, GREEN],
      [15, 29, GREEN],
      [23, 29, GREEN],
    ],
    height: 14,
  },
  {
    sticks: [
      [15, 7, RED],
      [7, 20, GREEN],
      [15, 20, GREEN],
      [23, 20, GREEN],
      [7, 33, GREEN],
      [15, 33, GREEN],
      [23, 33, GREEN],
    ],
    height: 10,
  },
  {
    sticks: [
      [6, 11, GREEN],
      [12, 11, GREEN],
      [18, 11, GREEN],
      [24, 11, GREEN],
      [6, 29, GREEN],
      [12, 29, GREEN],
      [18, 29, GREEN],
      [24, 29, GREEN],
    ],
    height: 14,
  },
  {
    sticks: [
      [7, 8, GREEN],
      [15, 8, RED],
      [23, 8, GREEN],
      [7, 20, GREEN],
      [15, 20, RED],
      [23, 20, GREEN],
      [7, 32, GREEN],
      [15, 32, RED],
      [23, 32, GREEN],
    ],
    height: 10,
  },
];

const svg = (content: string) => `<svg class="tile-art" viewBox="0 0 30 40" aria-hidden="true" focusable="false">${content}</svg>`;

function pin(x: number, y: number, color: string, radius: number): string {
  return (
    `<circle cx="${x}" cy="${y}" r="${radius}" fill="none" stroke="${color}" stroke-width="${radius > 6 ? 1.6 : 1.3}"/>` +
    `<circle cx="${x}" cy="${y}" r="${radius * 0.45}" fill="${color}"/>`
  );
}

function stick(x: number, y: number, color: string, height: number): string {
  const top = y - height / 2;
  return (
    `<rect x="${x - 2}" y="${top}" width="4" height="${height}" rx="2" fill="${color}"/>` +
    `<line x1="${x - 2}" x2="${x + 2}" y1="${y}" y2="${y}" stroke="#fbf8ef" stroke-width="0.8"/>`
  );
}

/** The face of a tile as SVG markup. */
export function tileFace(code: TileCode): string {
  const kind = kindOf(code);
  const suit = suitOf(kind);
  const number = numberOf(kind);
  const red = isRedFive(code);

  if (suit === "z") {
    const [character, color] = HONORS[number - 1];
    if (character === "") return svg(`<rect x="6" y="7" width="18" height="26" rx="2" fill="none" stroke="${color}" stroke-width="2.2"/>`);
    return svg(`<text x="15" y="27" text-anchor="middle" font-size="20" font-weight="700" fill="${color}">${character}</text>`);
  }

  if (suit === "m") {
    return svg(
      `<text x="15" y="16" text-anchor="middle" font-size="13" font-weight="700" fill="${red ? RED : INK}">${MAN_NUMERALS[number - 1]}</text>` +
        `<text x="15" y="35" text-anchor="middle" font-size="14" font-weight="700" fill="${RED}">萬</text>`,
    );
  }

  if (suit === "p") {
    const layout = PIN_LAYOUTS[number - 1];
    const radius = number === 1 ? 10 : number <= 4 ? 5.5 : number <= 6 ? 4.6 : 3.8;
    return svg(layout.map(([x, y, color]) => pin(x, y, red ? RED : color, radius)).join(""));
  }

  if (number === 1) {
    // 1 sou: one tall bamboo with a red knot, standing in for the traditional bird.
    return svg(`${stick(15, 21, GREEN, 26)}<circle cx="15" cy="8" r="3.2" fill="${RED}"/>`);
  }
  const { sticks, height } = SOU_LAYOUTS[number - 1];
  return svg(sticks.map(([x, y, color]) => stick(x, y, red ? RED : color, height)).join(""));
}
