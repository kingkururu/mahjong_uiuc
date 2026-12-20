import { beforeAll, describe, expect, it } from "vitest";
import { loadPinyin } from "../src/club/nameSearch";
import { filterPlayers } from "../src/club/playerPicker";

const players = [
  { id: "1", name: "jejudocarrot", games: 109 },
  { id: "2", name: "一只指挥大虾", games: 131 },
  { id: "3", name: "甲鱼爹", games: 118 },
  { id: "4", name: "Dytro (욧개)", games: 40 },
  { id: "5", name: "ＦａｒＯｆｆ", games: 43 },
];

describe("filterPlayers", () => {
  it("lists every player, most active first, when nothing is typed", () => {
    expect(filterPlayers(players, "").map((player) => player.name)).toEqual([
      "一只指挥大虾",
      "甲鱼爹",
      "jejudocarrot",
      "ＦａｒＯｆｆ",
      "Dytro (욧개)",
    ]);
  });

  it("finds Chinese and Korean names by any part of the name", () => {
    expect(filterPlayers(players, "指挥").map((player) => player.id)).toEqual(["2"]);
    expect(filterPlayers(players, "욧").map((player) => player.id)).toEqual(["4"]);
  });

  it("ignores case and full-width letters", () => {
    expect(filterPlayers(players, "JEJU").map((player) => player.id)).toEqual(["1"]);
    expect(filterPlayers(players, "faroff").map((player) => player.id)).toEqual(["5"]);
  });
});

describe("pinyin search", () => {
  beforeAll(() => loadPinyin());
  it("finds Chinese names by pinyin typed on an English keyboard", () => {
    expect(filterPlayers(players, "jiayu").map((player) => player.id)).toEqual(["3"]);
    expect(filterPlayers(players, "Jia Yu Die").map((player) => player.id)).toEqual(["3"]);
    expect(filterPlayers(players, "yizhi").map((player) => player.id)).toEqual(["2"]);
  });

  it("finds Chinese names by pinyin initials", () => {
    expect(filterPlayers(players, "jyd").map((player) => player.id)).toEqual(["3"]);
    expect(filterPlayers(players, "yzzh").map((player) => player.id)).toEqual(["2"]);
  });

  it("still matches English names normally", () => {
    expect(filterPlayers(players, "carrot").map((player) => player.id)).toEqual(["1"]);
  });
});
