/**
 * The Defense tab: short lessons on reading a riichi player's discards (genbutsu, suji, no chance,
 * one chance, honors), the waits and tells that suji misses (traps, urasuji, dora, seven pairs, open
 * hands), each with tile examples, then a quiz asking which of four tiles is safest (or most
 * dangerous). The questions are written by hand, so each has one clear answer and an explanation.
 */
import { evidenceFor, rateTile, tableQuestion, type Safety, type Side, type TableQuestion } from "./defenseTable";
import { t } from "./i18n";
import { codeOfKind, kindOf, parseTiles, tileName, type TileCode } from "./tiles";
import { create, renderTile } from "./ui";

/** A row of tiles with a label, e.g. "Their discards: 2m 9p 4s", tinted by what it shows. */
interface TileRow {
  label: string;
  tiles: string;
  /** Green for safe, yellow for safer but not safe, red for dangerous; no tone for context. */
  tone?: "safe" | "safer" | "danger";
}

interface Lesson {
  title: string;
  /** The main point in one line, shown without opening the lesson. */
  takeaway: string;
  text: string[];
  examples: TileRow[];
  /** A picture instead of (or beside) the examples: the safety ladder, or the suji explorer. */
  visual?: "ladder" | "suji-explorer";
}

export interface DefenseQuestion {
  /** "safest" (the default) or "dangerous": which tile the question asks for. */
  ask?: "safest" | "dangerous";
  /** The situation, when it isn't the usual "a player declared riichi and you're folding". */
  prompt?: string;
  /** The label for the discards, when it isn't "Riichi player's discards". */
  discardsLabel?: string;
  /** The threatening player's discards. */
  discards: string;
  /** Tiles other players discarded after the riichi that the riichi player didn't win on. */
  passed?: string;
  /** Other tiles you can see (your hand, other discards, calls), with what they are. */
  visible?: TileRow;
  choices: string[];
  answer: string;
  why: string;
}

function tileRow({ label, tiles, tone }: TileRow, className = "defense-row"): HTMLElement {
  const row = create("div", `${className}${tone ? ` defense-tone-${tone}` : ""}`);
  const strip = create("div", "defense-tiles");
  strip.append(...parseTiles(tiles).map((code) => renderTile(code)));
  row.append(create("span", "defense-row-label", label), strip);
  return row;
}

function lessons(): Lesson[] {
  return [
    {
      title: t("Genbutsu: tiles they already discarded"),
      takeaway: t("A tile the riichi player already threw can't win for them."),
      text: [
        t("A riichi player can't win by ron on a tile they discarded themselves (that would be furiten). Any tile in their discards is 100% safe against them."),
        t("Tiles other players discard after the riichi are safe too if the riichi player doesn't win on them: passing a winning tile makes a riichi hand furiten for the rest of the hand."),
      ],
      examples: [
        { label: t("Their discards: 100% safe"), tiles: "2m9p4s1z5p", tone: "safe" },
      ],
    },
    {
      title: t("Suji: 1-4-7, 2-5-8, 3-6-9"),
      takeaway: t("If they threw 4, then 1 and 7 can't lose to a two-sided wait."),
      visual: "suji-explorer",
      text: [
        t("A two-sided wait (ryanmen) waits on two tiles three apart: 2-3 waits on 1 and 4. If they discarded 4, a 2-3 waiting on 1-4 would be furiten, so 1 is safer. That's suji."),
        t("4, 5, and 6 have two sides: 5 is fully suji only when both 2 and 8 are out. With only one side out it's half-suji, and still risky."),
        t("Suji doesn't protect against a middle wait (kanchan), an edge wait (penchan), a pair wait (shanpon), or a single wait (tanki)."),
      ],
      examples: [
        { label: t("They discarded"), tiles: "4p" },
        { label: t("Suji (safer)"), tiles: "1p7p", tone: "safe" },
        { label: t("They discarded"), tiles: "2s8s" },
        { label: t("Suji (safer)"), tiles: "5s", tone: "safe" },
      ],
    },
    {
      title: t("No chance: all four copies visible"),
      takeaway: t("All four of a tile visible: no two-sided wait can go through it."),
      text: [
        t("If you can see all four copies of a tile (in your hand, the discards, calls, or the dora indicator), nobody can use it in a wait."),
        t("With all four 7s visible, nobody can hold 6-7, 7-8, or 7-9 to wait on 8 or 9, so 8 and 9 can only lose to a pair or single wait. The same works from the other side: with all four 3s visible, 1 and 2 are safer."),
      ],
      examples: [
        { label: t("All visible"), tiles: "7s7s7s7s" },
        { label: t("Safer"), tiles: "8s9s", tone: "safe" },
      ],
    },
    {
      title: t("One chance: three copies visible"),
      takeaway: t("Three visible: a two-sided wait through it is unlikely."),
      text: [
        t("With three copies visible, only one is left, so a two-sided wait through it is unlikely, but possible. One chance is weaker than no chance."),
      ],
      examples: [
        { label: t("Three visible"), tiles: "3p3p3p" },
        { label: t("Safer, not safe"), tiles: "1p2p", tone: "safer" },
      ],
    },
    {
      title: t("Honors and terminals"),
      takeaway: t("Honors never lose to a two-sided wait; the more visible, the safer."),
      text: [
        t("Honors can only be won on with a pair wait (shanpon) or a single wait (tanki), never a two-sided wait. The more copies are visible, the safer: with three visible, only a single wait on the last copy can win."),
        t("1s and 9s are safer than middle tiles, because fewer waits use them. Their suji (1 when 4 is out, 9 when 6 is out) are among the safest number tiles."),
      ],
      examples: [
        { label: t("Three visible"), tiles: "6z6z6z" },
        { label: t("Very safe"), tiles: "6z", tone: "safe" },
      ],
    },
    {
      title: t("Safest to most dangerous"),
      takeaway: t("From 1 (safest) to 7 (most dangerous): the same colors as the quiz."),
      visual: "ladder",
      text: [
        t("1. Genbutsu (their discards, and tiles passed after the riichi)."),
        t("2. Honors with two or three visible."),
        t("3. Suji 1 and 9, and no-chance tiles."),
        t("4. Suji 2, 3, 7, 8, one-chance tiles, and fully suji 4, 5, 6."),
        t("5. Honors with none visible, and 1 or 9 without suji."),
        t("6. Half-suji 4, 5, 6."),
        t("7. Middle tiles with no suji, worst of all 4, 5, 6, and the dora."),
      ],
      examples: [],
    },
    {
      title: t("When suji isn't enough: other waits and suji traps"),
      takeaway: t("Suji doesn't stop middle, edge, pair, or single waits."),
      text: [
        t("Suji only rules out two-sided waits. A middle wait (kanchan, 3-5 waiting on 4), an edge wait (penchan, 1-2 waiting on 3), a pair wait (shanpon), or a single wait (tanki) can still win on a suji tile."),
        t("Players sometimes pick such a wait on purpose because the tile looks safe: a suji trap (hikkake). For example, they throw 1 early, then declare riichi waiting on 4 with 3-5. Suji is a big help, not a guarantee."),
        t("Genbutsu and no chance protect against these waits too: with all four 7s visible, nobody can wait on 8 with 7-9 either."),
      ],
      examples: [
        { label: t("They discarded"), tiles: "1m" },
        { label: t("They could still hold"), tiles: "3m5m" },
        { label: t("So the suji tile can still deal in"), tiles: "4m", tone: "danger" },
      ],
    },
    {
      title: t("Urasuji, matagi-suji, and aida yonken"),
      takeaway: t("Some discards point at danger: after a 1, watch 2 and 5."),
      text: [
        t("Urasuji: a common way to reach riichi is holding 1-3-4, throwing the 1, and waiting on 3-4 for 2 or 5. So after a 1 is discarded, 2 and 5 are more dangerous; after a 2, 3 and 6; after a 3, 4 and 7. The same works from the top: after a 9, 5 and 8."),
        t("Matagi-suji: the tiles around their riichi tile. If they declared riichi with a 4, they may have held 3-4-4 or 4-4-5 and kept 3-4 (waiting on 2-5) or 4-5 (waiting on 3-6)."),
        t("Aida yonken: two discards five apart in one suit, like 1 and 6, often point at the two tiles between them three apart: 2 and 5. Likewise 2 and 7 → 3-6, 3 and 8 → 4-7, 4 and 9 → 5-8."),
      ],
      examples: [
        { label: t("They discarded"), tiles: "1p" },
        { label: t("Urasuji: more dangerous"), tiles: "2p5p", tone: "danger" },
        { label: t("Their riichi tile"), tiles: "4s" },
        { label: t("Matagi-suji: more dangerous"), tiles: "2s3s5s6s", tone: "danger" },
        { label: t("They discarded"), tiles: "1m6m" },
        { label: t("Aida yonken: more dangerous"), tiles: "2m5m", tone: "danger" },
      ],
    },
    {
      title: t("Dora: more likely and more expensive"),
      takeaway: t("The dora and its neighbors are more likely to deal in, and cost more."),
      text: [
        t("Players keep the dora and the tiles that connect to it, so the dora and tiles one or two away from it are more likely to be in their wait. Dealing in also costs more, because their hand counts the dora."),
        t("Red fives are dora too. An honor dora with none visible is one of the most dangerous honors: a pair of it makes a cheap hand expensive."),
      ],
      examples: [
        { label: t("Dora indicator"), tiles: "4p" },
        { label: t("The dora"), tiles: "5p" },
        { label: t("More dangerous"), tiles: "3p4p5p6p7p", tone: "danger" },
      ],
    },
    {
      title: t("Against seven pairs (chiitoitsu)"),
      takeaway: t("Against seven pairs, the safe-looking tiles are the dangerous ones."),
      text: [
        t("Seven pairs always ends on a single wait (tanki), and players pick a tile that looks safe: an honor, a terminal, or a suji tile. Against seven pairs, those safe-looking tiles become dangerous."),
        t("Signs of seven pairs: middle tiles discarded early (ones that would normally make runs) while honors and terminals stay in their hand."),
        t("A tile is completely safe against seven pairs once you can account for all four copies, counting your own hand: they can't be holding one to wait on. Seven pairs also loves dora: a pair of dora (or of red fives) counts twice, so dealing in costs more."),
      ],
      examples: [
        { label: t("Look safe, but are favorite seven-pairs waits"), tiles: "1z7z9p", tone: "danger" },
        { label: t("Safe against seven pairs: three visible, one in your hand"), tiles: "2s2s2s2s", tone: "safe" },
      ],
    },
    {
      title: t("Reading open hands"),
      takeaway: t("A one-suit hand: that suit and the honors are dangerous."),
      text: [
        t("One suit (honitsu): their calls are in one suit and their discards have none of it. That suit and the honors are dangerous; the other two suits are much safer."),
        t("All triplets (toitoi): several pons and no chi. Every wait is a pair or single wait, so suji means nothing; honors and tiles with few visible are the danger."),
        t("A value-tile (yakuhai) pon alone is usually a fast, cheap hand: pushing a good hand against it is often fine. A pon of the dora, though, usually means a mangan or more."),
      ],
      examples: [
        { label: t("Their calls"), tiles: "345s777s" },
        { label: t("Their discards (no sou)"), tiles: "1m8p5m2p9m4p" },
        { label: t("Dangerous: sou and honors"), tiles: "6s8s1z5z", tone: "danger" },
        { label: t("Safer: the other suits"), tiles: "5m6p", tone: "safe" },
      ],
    },
    {
      title: t("Folding well"),
      takeaway: t("Keep enough safe tiles for the turns that are left."),
      text: [
        t("When you fold, think ahead: count the turns left and keep enough safe tiles for them. Breaking up a pair of genbutsu is better than pushing a dangerous tile later."),
        t("Against two riichi players, a tile must be safe against both. In Live game, the best-discard advisor tells you when folding beats pushing."),
      ],
      examples: [],
    },
  ];
}

/** The quiz: each question has one clearly safest tile. */
export function defenseQuestions(): DefenseQuestion[] {
  return [
    {
      discards: "2m9p4s1z1m5p",
      choices: ["3m", "6s", "5p", "8p"],
      answer: "5p",
      why: t("5 pin is in their discards: genbutsu, 100% safe against this riichi. The others are middle tiles with no protection."),
    },
    {
      discards: "1z9m4p1s3z2m",
      choices: ["5m", "1p", "3s", "6p"],
      answer: "1p",
      why: t("4 pin is in their discards, so 1 pin is suji: a 2-3 pin waiting on 1-4 would be furiten, and as a terminal 1 pin can't be a middle wait. 5 man is only half-suji (2 man is out, 8 man isn't), and 3 sou and 6 pin have no protection."),
    },
    {
      discards: "3m8s4z7p1m2s",
      visible: { label: t("Another player's pon"), tiles: "6z6z6z" },
      choices: ["4m", "6z", "5s", "6p"],
      answer: "6z",
      why: t("Three Green Dragons are visible, so the riichi player could only win on the last one with a single wait (tanki): very unlikely. 4 man and 5 sou are only half-suji, and 6 pin has no protection."),
    },
    {
      discards: "2z1p9s5m2p3z",
      visible: { label: t("Also visible (your hand and other discards)"), tiles: "7s7s7s7s" },
      choices: ["3s", "8s", "6m", "4p"],
      answer: "8s",
      why: t("All four 7 sou are visible, so nobody can hold 6-7, 7-8, or 7-9 sou to wait on 8 sou: only a pair or single wait can win on it (no chance). 4 pin is only half-suji (1 pin is out), and 3 sou and 6 man have no protection."),
    },
    {
      discards: "1m8p1z3s9m4z",
      visible: { label: t("Also visible (your hand and other discards)"), tiles: "3p3p3p" },
      choices: ["5m", "1p", "7s", "5s"],
      answer: "1p",
      why: t("Three 3 pin are visible, so only one is left: a 2-3 pin waiting on 1 pin is unlikely (one chance), and as a terminal 1 pin can't be a middle wait. Not perfectly safe, but much safer than 5 man, 7 sou, and 5 sou, which have no protection."),
    },
    {
      discards: "2p8p1s4z9m3z",
      choices: ["3s", "5p", "6m", "7s"],
      answer: "5p",
      why: t("Both 2 pin and 8 pin are in their discards, so 5 pin is suji from both sides: 3-4 pin (waiting on 2-5) and 6-7 pin (waiting on 5-8) would both be furiten. 6 man is only half-suji (9 man is out, 3 man isn't), and 3 sou and 7 sou have no protection."),
    },
    {
      discards: "4m9s2z2p7m1p",
      passed: "6s",
      choices: ["3p", "6s", "5m", "8s"],
      answer: "6s",
      why: t("Another player discarded 6 sou after the riichi, and the riichi player didn't win on it. A riichi hand that passes a winning tile is furiten for the rest of the hand, so 6 sou is as safe as their own discards. 3 pin, 5 man, and 8 sou have no protection."),
    },
    {
      discards: "3m6p7s2s5m8p",
      visible: { label: t("Also visible (other discards)"), tiles: "3z3z" },
      choices: ["4p", "3z", "4m", "3s"],
      answer: "3z",
      why: t("Two West are already visible. An honor can only be won on with a pair wait (shanpon) or a single wait (tanki), never a two-sided wait, and with two gone that's unlikely. The other three are middle tiles with no suji."),
    },
    {
      ask: "dangerous",
      discards: "1p3z9m2s7z8s",
      choices: ["2p", "9m", "3z", "8s"],
      answer: "2p",
      why: t("They threw 1 pin first: urasuji says 2 and 5 pin are more dangerous, because 1-3-4 pin → throw 1 → 3-4 pin waiting on 2-5 is a common path to riichi. 9 man, West, and 8 sou are in their discards (genbutsu)."),
    },
    {
      ask: "dangerous",
      discards: "1m6m4z9p2z8s",
      choices: ["5m", "6m", "4z", "9p"],
      answer: "5m",
      why: t("1 man and 6 man are five apart (aida yonken), which often points at 2 and 5 man: for example, a 3-4 man waiting on 2-5. 6 man, North, and 9 pin are in their discards (genbutsu)."),
    },
    {
      ask: "dangerous",
      discardsLabel: t("Riichi player's discards (the last one was their riichi tile)"),
      discards: "9m1z8p2p7z4s",
      choices: ["3s", "9m", "7z", "1z"],
      answer: "3s",
      why: t("They declared riichi with 4 sou. Matagi-suji says the tiles around it are more dangerous: from 4-4-5 sou they may have kept 4-5 waiting on 3-6 sou. 9 man, Red Dragon, and East are in their discards (genbutsu)."),
    },
    {
      ask: "dangerous",
      discards: "1s9p3z7m2z6s",
      visible: { label: t("Dora indicator"), tiles: "4p" },
      choices: ["5m", "5p", "3z", "1s"],
      answer: "5p",
      why: t("5 man and 5 pin are both 5s with no suji, but 5 pin is the dora: players keep it, so it's more likely to be in their wait, and dealing in costs more. West and 1 sou are in their discards (genbutsu)."),
    },
    {
      prompt: t("A player declared riichi, and their discards suggest seven pairs (many middle tiles thrown early). You're folding: which tile is safest?"),
      discards: "4m6p3s5m7p4s",
      visible: { label: t("Also visible (other discards)"), tiles: "2s2s2s" },
      choices: ["1z", "9p", "2s", "7m"],
      answer: "2s",
      why: t("Seven pairs waits on a single tile it holds. Three 2 sou are visible and you hold the fourth, so they can't be holding one: 2 sou is safe against seven pairs. East, 9 pin (suji of 6 pin), and 7 man (suji of 4 man) look safe, which is exactly why seven-pairs hands like to wait on them."),
    },
    {
      prompt: t("A player has called sets (no riichi) and looks close to ready. Which tile is safest?"),
      discardsLabel: t("Their discards"),
      discards: "1m8p5m2p9m4p",
      visible: { label: t("Their calls"), tiles: "345s777s" },
      choices: ["6s", "1z", "3m", "8s"],
      answer: "3m",
      why: t("Their calls are all sou and they've thrown no sou or honors: they're going for one suit (honitsu). Sou tiles and honors are dangerous, and the other suits are much safer, so 3 man is the safest here."),
    },
    {
      prompt: t("A player has called sets (no riichi) and looks close to ready. Which tile is safest?"),
      discardsLabel: t("Their discards"),
      discards: "3m4m6p7p2s5s",
      visible: { label: t("Their calls"), tiles: "2p2p2p7s7s7s5z5z5z" },
      choices: ["1z", "9m", "6m", "4m"],
      answer: "4m",
      why: t("Three pons and no chi: an all-triplets (toitoi) hand, so every wait is a pair or single wait. 6 man is suji of 3 man, but suji means nothing against pair waits, and East and 9 man are exactly what they might be waiting on. Only 4 man, already in their discards, is fully safe."),
    },
  ];
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

/** The safety ranking as a ladder in the quiz's colors. */
function safetyLadder(lesson: Lesson): HTMLElement {
  const ladder = create("ol", "defense-ladder");
  lesson.text.forEach((step, index) => {
    const rung = create("li", `defense-rung defense-rank-${index + 1}`);
    // The steps are written "1. …" for reading as text; the pill shows the number here.
    rung.append(create("span", "defense-rank-pill", String(index + 1)), create("span", "", step.replace(/^\d+\.\s*/, "")));
    ladder.append(rung);
  });
  return ladder;
}

/** Tap the tiles the riichi player threw; every other tile shows its safety against two-sided waits. */
function sujiExplorer(): HTMLElement {
  const box = create("div", "defense-explorer");
  const discarded = new Set<number>([kindOf("4p")]);
  const strip = create("div", "defense-explorer-tiles");
  const render = () => {
    const visible = new Array<number>(34).fill(0);
    const safe = { own: discarded, passedBy: new Map<number, number>() };
    strip.replaceChildren(
      ...Array.from({ length: 9 }, (_, index) => {
        const code = `${index + 1}p`;
        const kind = kindOf(code);
        const rank = rateTile(kind, safe, visible).rank;
        const tile = renderTile(code, () => {
          if (discarded.has(kind)) discarded.delete(kind);
          else discarded.add(kind);
          render();
        }, `defense-rank-${rank}${discarded.has(kind) ? " defense-explorer-thrown" : ""}`);
        tile.setAttribute("aria-pressed", String(discarded.has(kind)));
        tile.append(create("span", "defense-rank-badge", discarded.has(kind) ? "✕" : String(rank)));
        return tile;
      }),
    );
  };
  render();
  box.append(create("p", "defense-explorer-hint", t("Try it: tap the tiles they discarded (✕). The others show their safety against two-sided waits.")), strip, legend());
  return box;
}

function lessonCard(lesson: Lesson): HTMLElement {
  const section = create("section", "card defense-lesson");
  section.append(create("h3", "defense-lesson-title", lesson.title), create("p", "defense-takeaway", lesson.takeaway));
  if (lesson.examples.length > 0) {
    // A context row followed by its tinted result ("They discarded 4 → Suji 1 7") shares one line.
    const examples = create("div", "defense-examples");
    for (let index = 0; index < lesson.examples.length; index += 1) {
      const example = lesson.examples[index];
      const next = lesson.examples[index + 1];
      if (!example.tone && next?.tone) {
        const pair = create("div", "defense-pair");
        pair.append(tileRow(example), create("span", "defense-pair-arrow", "→"), tileRow(next));
        examples.append(pair);
        index += 1;
      } else examples.append(tileRow(example));
    }
    section.append(examples);
  }
  if (lesson.visual === "ladder") {
    section.append(safetyLadder(lesson));
    return section;
  }
  if (lesson.visual === "suji-explorer") section.append(sujiExplorer());
  const more = create("details", "defense-more");
  more.append(create("summary", "", t("Read more")), ...lesson.text.map((paragraph) => create("p", "", paragraph)));
  section.append(more);
  return section;
}

/** Seat names, from your seat (0) around the table in turn order. */
const seatName = (seat: number) => [t("You"), t("Right"), t("Across"), t("Left")][seat];

/** One line explaining why a tile is as safe as it is. */
function explainSafety(code: TileCode, safety: Safety, question: TableQuestion): string {
  const tile = tileName(code);
  const riichi = seatName(question.riichiSeat);
  const name = (kind: number) => tileName(codeOfKind(kind));
  let line: string;
  switch (safety.kind) {
    case "genbutsu":
      line = t("{tile}: {seat} already discarded it (genbutsu): 100% safe.", { tile, seat: riichi });
      break;
    case "passed":
      line = t("{tile}: {by} threw it after the riichi and {seat} didn't win on it: as safe as genbutsu.", { tile, by: seatName(safety.by), seat: riichi });
      break;
    case "noCopies":
      line = t("{tile}: all four are visible, so nobody can be waiting on it: 100% safe.", { tile });
      break;
    case "honorSeen":
      line = t("{tile}: an honor with {count} of 4 visible: only a pair or single wait on the rest could win.", { tile, count: safety.visible });
      break;
    case "suji": {
      const out = safety.out.map(name).join(t(" and "));
      line =
        safety.rank === 3
          ? t("{tile}: suji ({out} is safe against them), and a terminal can't be a middle wait.", { tile, out })
          : t("{tile}: suji ({out} out), so two-sided waits are furiten; middle, pair, and single waits remain.", { tile, out });
      break;
    }
    case "noChance":
      line = t("{tile}: no chance: all four {wall} are visible, so no two-sided wait can use it.", { tile, wall: name(safety.wall) });
      break;
    case "oneChance":
      line = t("{tile}: one chance: three {wall} are visible, so a two-sided wait is unlikely.", { tile, wall: name(safety.wall) });
      break;
    case "honorUnseen":
      line = t("{tile}: an honor with no other copies visible: a pair or single wait is possible.", { tile });
      break;
    case "terminalNoSuji":
      line = t("{tile}: a terminal without suji: fewer waits use it than a middle tile, but it's unprotected.", { tile });
      break;
    case "halfSuji":
      line = t("{tile}: half-suji: {out} is out, but {open} isn't, so a two-sided wait is still possible.", { tile, out: name(safety.out), open: name(safety.open) });
      break;
    case "mixed": {
      const side = (entry: Side) =>
        entry.status === "suji"
          ? t("suji ({tile} out)", { tile: name(entry.tile) })
          : entry.status === "wall"
            ? t("no chance (all four {tile} visible)", { tile: name(entry.tile) })
            : entry.status === "one"
              ? t("one chance (three {tile} visible)", { tile: name(entry.tile) })
              : t("open (no {tile} out)", { tile: name(entry.tile) });
      line = t("{tile}: one side is {first}, the other {second}.", { tile, first: side(safety.sides[0]), second: side(safety.sides[1]) });
      break;
    }
    default:
      line = t("{tile}: no suji or wall: the most dangerous kind of tile.", { tile });
  }
  return question.doraKinds.includes(kindOf(code)) ? `${line} ${t("It's also the dora, so dealing in costs more.")}` : line;
}

/** A player's discard pond in rows of six, like at the table: the riichi tile sideways, a tile thrown after the riichi underlined. */
function pondBox(question: TableQuestion, seat: number, area: string): HTMLElement {
  const isRiichi = seat === question.riichiSeat;
  const box = create("div", `defense-pond defense-pond-${area}${isRiichi ? " defense-pond-riichi" : ""}`);
  // An arrow for where they sit relative to you, since on a phone the ponds are stacked.
  const arrow = ["↓", "→", "↑", "←"][seat];
  const label = create("div", "defense-pond-label", `${arrow} ${seatName(seat)}`);
  if (isRiichi) label.append(create("span", "defense-riichi-badge", t("Riichi")));
  const grid = create("div", "defense-pond-tiles");
  const pond = question.ponds[seat];
  grid.append(
    ...pond.map((code, index) => {
      const last = index === pond.length - 1;
      const extra = last && isRiichi ? "defense-riichi-tile" : last && question.passedSeats.includes(seat) ? "defense-passed" : "";
      const tile = renderTile(code, undefined, extra);
      tile.dataset.kind = String(kindOf(code));
      tile.dataset.where = isRiichi || (last && question.passedSeats.includes(seat)) ? "riichi" : "other";
      return tile;
    }),
  );
  box.append(label, grid);
  const melds = question.melds[seat];
  if (melds.length > 0) {
    const calls = create("div", "defense-melds");
    calls.setAttribute("aria-label", t("Calls"));
    for (const meld of melds) {
      const set = create("span", "defense-meld");
      meld.tiles.forEach((code, index) => {
        // A closed kan shows its two end tiles face down.
        const faceDown = meld.type === "closedKan" && (index === 0 || index === 3);
        const extra = index === meld.sideways ? "defense-called-tile" : faceDown ? "defense-tile-back" : "";
        const tile = renderTile(code, undefined, extra);
        tile.dataset.kind = String(kindOf(code));
        tile.dataset.where = "other";
        set.append(tile);
      });
      calls.append(set);
    }
    box.append(calls);
  }
  return box;
}

/** Generated practice: deal a table, tap the tile you'd discard, then see your whole hand rated and why. */
function initTablePractice(area: HTMLElement, random: () => number): void {
  let answered = 0;
  let safe = 0;
  const show = () => {
    const question = tableQuestion(random);
    const best = question.safety.get(question.safest[0])!.rank;

    // The table: Across at the top, Left and Right at the sides, you at the bottom, the dora in the middle.
    const felt = create("div", "defense-felt");
    const dora = create("div", "defense-felt-center");
    const doraTiles = create("div", "defense-dora-tiles");
    for (const indicator of question.doraIndicators) {
      const tile = renderTile(indicator);
      tile.dataset.kind = String(kindOf(indicator));
      tile.dataset.where = "other";
      doraTiles.append(tile);
    }
    dora.append(create("span", "defense-pond-label", question.doraIndicators.length > 1 ? t("Dora indicators") : t("Dora indicator")), doraTiles);
    felt.append(pondBox(question, 2, "across"), pondBox(question, 3, "left"), dora, pondBox(question, 1, "right"), pondBox(question, 0, "you"));

    const hand = create("div", "defense-hand");
    hand.setAttribute("role", "group");
    hand.setAttribute("aria-label", t("Your hand: tap the tile you'd discard"));
    const result = create("div", "fuquiz-result");
    result.setAttribute("aria-live", "polite");
    const score = create("p", "fuquiz-streak", t("{right} of {answered} safe", { right: safe, answered }));

    /** Lights up the tiles on the table (and in your hand) that explain one rating. */
    const highlight = (code: TileCode) => {
      for (const lit of area.querySelectorAll(".defense-evidence")) lit.classList.remove("defense-evidence");
      for (const row of area.querySelectorAll(".defense-reason")) row.classList.toggle("defense-reason-active", (row as HTMLElement).dataset.code === code);
      for (const tile of hand.querySelectorAll<HTMLElement>(".tile")) tile.classList.toggle("defense-evidence", tile.dataset.code === code);
      for (const { kind, scope } of evidenceFor(kindOf(code), question.safety.get(code)!)) {
        for (const tile of felt.querySelectorAll<HTMLElement>(`.tile[data-kind="${kind}"]`)) {
          if (scope === "all" || tile.dataset.where === "riichi") tile.classList.add("defense-evidence");
        }
        if (scope === "all") for (const tile of hand.querySelectorAll<HTMLElement>(`.tile[data-kind="${kind}"]`)) tile.classList.add("defense-evidence");
      }
    };

    const choose = (choice: TileCode) => {
      const rank = question.safety.get(choice)!.rank;
      answered += 1;
      if (rank === best) safe += 1;
      // Every tile in your hand gets its rank's color and number.
      for (const tile of hand.querySelectorAll<HTMLButtonElement>("button")) {
        tile.disabled = true;
        const tileRank = question.safety.get(tile.dataset.code!)!.rank;
        tile.classList.add(`defense-rank-${tileRank}`);
        tile.append(create("span", "defense-rank-badge", String(tileRank)));
      }
      hand.querySelector<HTMLElement>(`[data-code="${choice}"]`)?.classList.add("defense-picked");
      const verdict =
        rank === best
          ? create("p", "fuquiz-verdict fuquiz-verdict-right", t("Safe choice: {tile} is one of the safest tiles here (rank {rank}).", { tile: tileName(choice), rank }))
          : create(
              "p",
              "fuquiz-verdict fuquiz-verdict-wrong",
              t("{tile} is rank {rank}. Safer: {tiles} (rank {best}).", { tile: tileName(choice), rank, tiles: question.safest.map(tileName).join(t(", ")), best }),
            );
      const reasons = create("ol", "defense-reasons");
      const kinds = [...question.safety.keys()].sort((first, second) => question.safety.get(first)!.rank - question.safety.get(second)!.rank || kindOf(first) - kindOf(second));
      for (const code of kinds) {
        const safety = question.safety.get(code)!;
        const item = create("li");
        const row = create("button", `defense-reason defense-rank-${safety.rank}`);
        row.type = "button";
        row.dataset.code = code;
        const tile = create("span", "defense-reason-tile");
        tile.append(renderTile(code));
        row.append(
          tile,
          create("span", "defense-rank-pill", String(safety.rank)),
          create("span", "defense-reason-text", explainSafety(code, safety, question) + (code === choice ? ` ${t("(your pick)")}` : "")),
        );
        row.addEventListener("click", () => {
          highlight(code);
          // On a phone the table may be scrolled away: bring it into view so the lit tiles show.
          const box = felt.getBoundingClientRect();
          if (box.bottom < 0 || box.top > window.innerHeight) felt.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        item.append(row);
        reasons.append(item);
      }
      const next = create("button", "fuquiz-next", t("Next table"));
      next.type = "button";
      next.addEventListener("click", show);
      result.replaceChildren(verdict, legend(), create("p", "hint", t("Tap a tile below to light up the tiles on the table that explain it.")), reasons, next);
      score.textContent = t("{right} of {answered} safe", { right: safe, answered });
      highlight(choice);
    };

    for (const code of question.hand) {
      const tile = renderTile(code, () => choose(code));
      tile.dataset.code = code;
      tile.dataset.kind = String(kindOf(code));
      hand.append(tile);
    }

    area.replaceChildren(
      create("p", "hint", t("{seat} declared riichi and it's your turn. You're folding: tap the tile in your hand that's safest to discard.", { seat: seatName(question.riichiSeat) })),
      create("p", "defense-legend", t("Sideways in a pond: the riichi tile. Underlined: thrown after the riichi (and not won on). Under a pond: that player's calls (pon, chi, kan), with the called tile sideways.")),
      felt,
      create("h3", "", t("Your hand: tap the tile you'd discard")),
      hand,
      result,
      score,
    );
  };
  show();
}

/** The color scale from rank 1 (safest) to 7 (most dangerous). */
function legend(): HTMLElement {
  const scale = create("div", "defense-scale");
  scale.setAttribute("aria-hidden", "true");
  for (let rank = 1; rank <= 7; rank += 1) scale.append(create("span", `defense-rank-pill defense-rank-${rank}`, String(rank)));
  const row = create("div", "defense-scale-row");
  row.append(create("span", "", t("Safest")), scale, create("span", "", t("Most dangerous")));
  return row;
}

/** The Defense screen: the lessons (each folds open), then the quiz (generated tables, or the lesson questions). */
export function initDefensePage(container: HTMLElement, random: () => number = Math.random): void {
  const quizCard = create("section", "card defense-quiz");
  // One column on a phone, two side by side when there's room.
  const lessonGrid = create("div", "defense-lessons");
  lessonGrid.append(...lessons().map(lessonCard));
  const jumpToQuiz = create("button", "defense-jump", t("Practice now ↓"));
  jumpToQuiz.type = "button";
  jumpToQuiz.addEventListener("click", () => quizCard.scrollIntoView({ behavior: "smooth", block: "start" }));
  const tableArea = create("div", "defense-table-quiz");
  const quiz = create("div", "defense-lesson-quiz");
  const modes = create("div", "target-buttons defense-modes");
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", t("Quiz: safe and dangerous tiles"));
  const modeButtons = (
    [
      [t("Table practice"), tableArea],
      [t("Lesson questions"), quiz],
    ] as const
  ).map(([label, area]) => {
    const button = create("button", "target-button", label);
    button.type = "button";
    button.addEventListener("click", () => showMode(area));
    modes.append(button);
    return { button, area };
  });
  const showMode = (chosen: HTMLElement) => {
    for (const { button, area } of modeButtons) {
      button.setAttribute("aria-pressed", String(area === chosen));
      area.hidden = area !== chosen;
    }
  };
  quizCard.append(create("h2", "", t("Quiz: safe and dangerous tiles")), modes, tableArea, quiz);
  container.replaceChildren(
    create("p", "subtitle", t("How to avoid dealing in once someone declares riichi. Each lesson's main point is in bold; open “Read more” for the details.")),
    jumpToQuiz,
    lessonGrid,
    quizCard,
  );
  initTablePractice(tableArea, random);
  showMode(tableArea);

  let questions: DefenseQuestion[] = [];
  let index = 0;
  let right = 0;

  const start = () => {
    questions = shuffled(defenseQuestions(), random);
    index = 0;
    right = 0;
    show();
  };

  const show = () => {
    const question = questions[index];
    const choices = create("div", "defense-choices");
    choices.setAttribute("role", "group");
    const dangerous = question.ask === "dangerous";
    const askText = dangerous ? t("Which tile is most dangerous?") : t("Which tile is safest?");
    choices.setAttribute("aria-label", askText);
    const result = create("div", "fuquiz-result");
    result.setAttribute("aria-live", "polite");

    for (const choice of shuffled(question.choices, random)) {
      const [code] = parseTiles(choice);
      const button = renderTile(code, () => {
        const correct = choice === question.answer;
        if (correct) right += 1;
        for (const other of choices.querySelectorAll<HTMLButtonElement>("button")) {
          other.disabled = true;
          if (other.dataset.choice === question.answer) other.classList.add("defense-right");
        }
        if (!correct) button.classList.add("defense-wrong");
        const [answerCode] = parseTiles(question.answer);
        const verdict = create(
          "p",
          `fuquiz-verdict ${correct ? "fuquiz-verdict-right" : "fuquiz-verdict-wrong"}`,
          dangerous
            ? correct
              ? t("Correct: {tile} is the most dangerous.", { tile: tileName(answerCode) })
              : t("Not quite: {tile} is the most dangerous.", { tile: tileName(answerCode) })
            : correct
              ? t("Correct: {tile} is safest.", { tile: tileName(answerCode) })
              : t("Not quite: {tile} is safest.", { tile: tileName(answerCode) }),
        );
        const last = index === questions.length - 1;
        const next = create("button", "fuquiz-next", last ? t("Start again") : t("Next question"));
        next.type = "button";
        next.addEventListener("click", () => {
          if (last) start();
          else {
            index += 1;
            show();
          }
        });
        result.replaceChildren(
          verdict,
          create("p", "defense-why", question.why),
          ...(last ? [create("p", "fuquiz-streak", t("You got {right} of {total} right.", { right, total: questions.length }))] : []),
          next,
        );
        next.focus();
      });
      button.dataset.choice = choice;
      choices.append(button);
    }

    quiz.replaceChildren(
      create("p", "fuquiz-streak", t("Question {number} of {total}", { number: index + 1, total: questions.length })),
      create(
        "p",
        "hint",
        question.prompt ??
          (dangerous ? t("A player declared riichi. Which of these tiles is most dangerous to discard?") : t("A player declared riichi. You're folding: which of your tiles is safest to discard?")),
      ),
      tileRow({ label: question.discardsLabel ?? t("Riichi player's discards"), tiles: question.discards }),
      ...(question.passed ? [tileRow({ label: t("Discarded by others after the riichi (they didn't win on it)"), tiles: question.passed })] : []),
      ...(question.visible ? [tileRow(question.visible)] : []),
      create("h3", "", askText),
      choices,
      result,
    );
  };

  start();
}
