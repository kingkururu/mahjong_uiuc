/**
 * Generated defense practice: deals a realistic table (four discard ponds, one player in riichi,
 * your 14-tile hand, a dora indicator) and rates every tile in your hand by the Defense lessons'
 * safety ranking, with the tiles on the table that explain each rating. The rating uses only what's
 * visible, like at the table.
 *
 * Seats: 0 is you, then 1 (on your right), 2 (across), 3 (on your left), in turn order.
 */
import { codeOfKind, doraFromIndicator, isHonor, isTerminal, kindOf, KIND_COUNT, numberOf, sortTiles, type TileCode } from "./tiles";

/** Why a tile is as safe as it is, with what the explanation needs. Rank 1 is safest, 7 most dangerous. */
export type Safety =
  | { kind: "genbutsu"; rank: 1 }
  | { kind: "passed"; rank: 1; by: number }
  | { kind: "noCopies"; rank: 1 }
  | { kind: "honorSeen"; rank: 2; visible: number }
  | { kind: "suji"; rank: 3 | 4; out: number[] }
  | { kind: "noChance"; rank: 3; wall: number }
  | { kind: "oneChance"; rank: 4; wall: number }
  | { kind: "honorUnseen"; rank: 5 }
  | { kind: "terminalNoSuji"; rank: 5 }
  | { kind: "halfSuji"; rank: 6; out: number; open: number }
  | { kind: "noProtection"; rank: 7 }
  /** A 4, 5, or 6 protected differently on each side: ranked by its weaker side. */
  | { kind: "mixed"; rank: 4 | 6; sides: Side[] };

/** How one two-sided wait on a tile is ruled out: suji, a wall (all four of a tile it needs visible), one chance, or not at all. */
export interface Side {
  status: "suji" | "wall" | "one" | "open";
  /** The suji tile, the walled tile, or (open) the other tile of the wait. */
  tile: number;
}

export interface DefenseTable {
  /** Each seat's discards, oldest first. */
  ponds: TileCode[][];
  /** Who declared riichi (1–3); their last discard is the riichi tile. */
  riichiSeat: number;
  /** Seats whose last discard came after the riichi (and wasn't won on). */
  passedSeats: number[];
  /** The dora indicator, plus one more for each kan. */
  doraIndicators: TileCode[];
  /** Each seat's called sets: pon, chi, and kans (the riichi player can only have a closed kan). */
  melds: Meld[][];
  /** Your 14 tiles, sorted. */
  hand: TileCode[];
}

export interface TableQuestion extends DefenseTable {
  safety: Map<TileCode, Safety>;
  /** The safest tiles in your hand (all of the best rank). */
  safest: TileCode[];
  /** The kinds that are dora, for the explanation. */
  doraKinds: number[];
}

/** A called set. `sideways` is the index of the tile taken from another player's discard (none for a closed kan). */
export interface Meld {
  type: "pon" | "chi" | "kan" | "closedKan";
  tiles: TileCode[];
  sideways: number | null;
}

/** Tiles on the table that explain a rating: where to look ("riichi": their pond and tiles passed after the riichi; "all": everywhere you can see). */
export interface Evidence {
  kind: number;
  scope: "riichi" | "all";
}

/** The tiles that make a tile of `kind` as safe as `safety` says. */
export function evidenceFor(kind: number, safety: Safety): Evidence[] {
  switch (safety.kind) {
    case "genbutsu":
    case "passed":
      return [{ kind, scope: "riichi" }];
    case "noCopies":
    case "honorSeen":
      return [{ kind, scope: "all" }];
    case "suji":
      return safety.out.map((out) => ({ kind: out, scope: "riichi" as const }));
    case "halfSuji":
      return [{ kind: safety.out, scope: "riichi" }];
    case "noChance":
    case "oneChance":
      return [{ kind: safety.wall, scope: "all" }];
    case "mixed":
      return safety.sides.filter((side) => side.status !== "open").map((side) => ({ kind: side.tile, scope: side.status === "suji" ? ("riichi" as const) : ("all" as const) }));
    default:
      return [];
  }
}

/** Two-sided (ryanmen) shapes that wait on a number n: the two tiles held, and the other tile they wait on. */
function twoSidedShapes(n: number): { held: [number, number]; other: number }[] {
  const shapes: { held: [number, number]; other: number }[] = [];
  // a-(a+1) waits on a-1 and a+2, so n is waited on by (n-2)-(n-1) with n-3, and by (n+1)-(n+2)
  // with n+3. When that other tile would be off the board (1-2 or 8-9), it's an edge wait instead.
  if (n >= 4) shapes.push({ held: [n - 2, n - 1], other: n - 3 });
  if (n <= 6) shapes.push({ held: [n + 1, n + 2], other: n + 3 });
  return shapes;
}

/** What the riichi player can't win on: their own discards, and tiles others threw after the riichi (by seat). */
export interface RiichiSafe {
  own: Set<number>;
  passedBy: Map<number, number>;
}

/** Rates a tile kind you could discard, from what the riichi player can't win on and how many of each kind you can see. */
export function rateTile(kind: number, { own, passedBy }: RiichiSafe, visible: number[]): Safety {
  if (own.has(kind)) return { kind: "genbutsu", rank: 1 };
  if (passedBy.has(kind)) return { kind: "passed", rank: 1, by: passedBy.get(kind)! };
  // For suji, both count: a two-sided wait on either would make the riichi hand furiten.
  const riichiSafe = new Set([...own, ...passedBy.keys()]);
  if (isHonor(kind)) {
    const unseen = 4 - visible[kind];
    if (unseen <= 0) return { kind: "noCopies", rank: 1 };
    if (unseen <= 2) return { kind: "honorSeen", rank: 2, visible: visible[kind] };
    return { kind: "honorUnseen", rank: 5 };
  }
  const base = kind - (numberOf(kind) - 1);
  const n = numberOf(kind);
  const statuses = twoSidedShapes(n).map(({ held, other }) => {
    const otherKind = base + other - 1;
    const heldKinds = held.map((number) => base + number - 1);
    if (riichiSafe.has(otherKind)) return { status: "suji" as const, tile: otherKind };
    const wall = heldKinds.find((heldKind) => visible[heldKind] >= 4);
    if (wall !== undefined) return { status: "wall" as const, tile: wall };
    const one = heldKinds.find((heldKind) => visible[heldKind] === 3);
    if (one !== undefined) return { status: "one" as const, tile: one };
    return { status: "open" as const, tile: otherKind };
  });
  const all = (status: string) => statuses.every((entry) => entry.status === status);
  if (all("suji")) return { kind: "suji", rank: isTerminal(kind) ? 3 : 4, out: statuses.map((entry) => entry.tile) };
  if (all("wall")) return { kind: "noChance", rank: 3, wall: statuses[0].tile };
  if (all("one")) return { kind: "oneChance", rank: 4, wall: statuses[0].tile };
  if (all("open")) return isTerminal(kind) ? { kind: "terminalNoSuji", rank: 5 } : { kind: "noProtection", rank: 7 };
  const suji = statuses.find((entry) => entry.status === "suji");
  const open = statuses.find((entry) => entry.status === "open");
  if (suji && open) return { kind: "halfSuji", rank: 6, out: suji.tile, open: open.tile };
  // Each side is ruled out (suji or wall), only unlikely (one chance), or open; the weaker side decides.
  return { kind: "mixed", rank: open ? 6 : 4, sides: statuses };
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

/** Draws a tile from the wall; early in a hand, players throw honors and terminals more often. */
function drawDiscard(wall: number[], early: boolean, random: () => number): number {
  const weights = wall.map((kind) => (early && (isHonor(kind) || isTerminal(kind)) ? 3 : 1));
  let pick = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let index = 0; index < wall.length; index += 1) {
    pick -= weights[index];
    if (pick < 0) return wall.splice(index, 1)[0];
  }
  return wall.pop()!;
}

/** Removes `count` copies of a kind from the wall, if there are that many. */
function takeFromWall(wall: number[], kind: number, count: number): boolean {
  if (wall.filter((other) => other === kind).length < count) return false;
  for (let taken = 0; taken < count; taken += 1) wall.splice(wall.indexOf(kind), 1);
  return true;
}

/**
 * A call, or null if the wall can't supply one. The sideways tile shows who it came from:
 * the player on their left (chi always), across (middle tile), or on their right (last tile).
 */
function dealMeld(wall: number[], closedOnly: boolean, random: () => number): Meld | null {
  const roll = random();
  const type: Meld["type"] = closedOnly ? "closedKan" : roll < 0.5 ? "pon" : roll < 0.85 ? "chi" : "kan";
  const from = 1 + Math.floor(random() * 3);
  const sidewaysFor = (size: number) => (from === 3 ? 0 : from === 2 ? 1 : size - 1);
  if (type === "chi") {
    const start = Math.floor(random() * 3) * 9 + Math.floor(random() * 7);
    const kinds = [start, start + 1, start + 2];
    if (!kinds.every((kind) => wall.includes(kind))) return null;
    for (const kind of kinds) takeFromWall(wall, kind, 1);
    return { type, tiles: kinds.map(codeOfKind), sideways: 0 };
  }
  const size = type === "pon" ? 3 : 4;
  const kind = wall[Math.floor(random() * wall.length)];
  if (!takeFromWall(wall, kind, size)) return null;
  return { type, tiles: Array(size).fill(codeOfKind(kind)), sideways: type === "closedKan" ? null : sidewaysFor(size) };
}

/** Deals a table: ponds of 6–11 tiles, one riichi on the last discard, some calls, your hand, and the dora indicators. */
export function dealTable(random: () => number): DefenseTable {
  const wall = shuffled(
    Array.from({ length: KIND_COUNT * 4 }, (_, index) => index % KIND_COUNT),
    random,
  );
  const hand = wall.splice(0, 14);
  const doraIndicator = wall.splice(0, 1)[0];
  const length = 6 + Math.floor(random() * 6);
  const ponds: number[][] = [[], [], [], []];
  for (let turn = 0; turn < length; turn += 1) {
    for (let seat = 0; seat < 4; seat += 1) ponds[seat].push(drawDiscard(wall, turn < 4, random));
  }
  const riichiSeat = 1 + Math.floor(random() * 3);
  // Some players have called sets; you stay closed (your 14 tiles are your whole hand). After riichi
  // a hand can only add a closed kan, so the riichi player rarely has one.
  const melds: Meld[][] = [[], [], [], []];
  for (const seat of [1, 2, 3]) {
    const isRiichi = seat === riichiSeat;
    const calls = isRiichi ? (random() < 0.1 ? 1 : 0) : random() < 0.45 ? (random() < 0.3 ? 2 : 1) : 0;
    for (let call = 0; call < calls; call += 1) {
      const meld = dealMeld(wall, isRiichi, random);
      if (meld) melds[seat].push(meld);
    }
  }
  // Each kan turns over another dora indicator.
  const kans = melds.flat().filter((meld) => meld.type === "kan" || meld.type === "closedKan").length;
  const doraIndicators = [doraIndicator, ...wall.splice(0, kans)];
  // Everyone has discarded `length` tiles and it's your turn again: the players after the riichi
  // player in turn order (before you) each threw one tile after the riichi.
  const passedSeats = [1, 2, 3].filter((seat) => seat > riichiSeat);
  return {
    ponds: ponds.map((pond) => pond.map(codeOfKind)),
    riichiSeat,
    passedSeats,
    doraIndicators: doraIndicators.map(codeOfKind),
    melds,
    hand: sortTiles(hand.map(codeOfKind)),
  };
}

/** Rates every tile in your hand against the riichi player. */
export function rateHand(table: DefenseTable): Map<TileCode, Safety> {
  const visible = new Array<number>(KIND_COUNT).fill(0);
  // Everything you can see counts: discards, calls (a closed kan's four are known too), dora indicators, your hand.
  const meldTiles = table.melds.flat().flatMap((meld) => meld.tiles);
  for (const code of [...table.ponds.flat(), ...meldTiles, ...table.doraIndicators, ...table.hand]) visible[kindOf(code)] += 1;
  // A riichi player who lets a winning tile go by is furiten for the rest of the hand.
  const passedBy = new Map<number, number>();
  for (const seat of table.passedSeats) passedBy.set(kindOf(table.ponds[seat].at(-1)!), seat);
  const safe: RiichiSafe = { own: new Set(table.ponds[table.riichiSeat].map(kindOf)), passedBy };
  const ratings = new Map<TileCode, Safety>();
  for (const code of new Set(table.hand)) ratings.set(code, rateTile(kindOf(code), safe, visible));
  return ratings;
}

/** How often to keep a deal whose safest tile has this rank (out of 3): fewer easy genbutsu answers, few with no safe tile. */
const KEEP_WEIGHTS: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 3, 5: 1, 6: 0, 7: 0 };

/** A dealt table with every tile in your hand rated; deals again for a good mix of answers. */
export function tableQuestion(random: () => number): TableQuestion {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const table = dealTable(random);
    const safety = rateHand(table);
    const best = Math.min(...[...safety.values()].map((rating) => rating.rank));
    // Keep only hands with a real choice to make: some tiles clearly worse than the safest.
    const worse = [...safety.values()].filter((rating) => rating.rank > best).length;
    if (worse < 3 || random() * 3 >= KEEP_WEIGHTS[best]) continue;
    return {
      ...table,
      safety,
      safest: [...safety].filter(([, rating]) => rating.rank === best).map(([code]) => code),
      doraKinds: table.doraIndicators.map((indicator) => doraFromIndicator(kindOf(indicator))),
    };
  }
  throw new Error("Couldn't deal a defense question");
}
