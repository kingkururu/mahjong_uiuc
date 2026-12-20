// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { CLUB_DISCORD_INVITE, discordSharePanel, resultFields } from "../src/discordShare";

describe("resultFields", () => {
  it("fills /result's boxes by finishing place with raw final scores", () => {
    expect(resultFields(["Ann", "Ben", "Cal", "Dee"], [22000, 41200, 18800, 18000])).toEqual([
      { playerField: "player1", scoreField: "score1", name: "Ben", score: 41200 },
      { playerField: "player2", scoreField: "score2", name: "Ann", score: 22000 },
      { playerField: "player3", scoreField: "score3", name: "Cal", score: 18800 },
      { playerField: "player4", scoreField: "score4", name: "Dee", score: 18000 },
    ]);
  });

  it("keeps seat order for tied scores and keeps negative scores", () => {
    expect(resultFields(["Ann", "Ben", "Cal", "Dee"], [30000, 30000, 45000, -5000]).map((field) => `${field.name} ${field.score}`)).toEqual([
      "Cal 45000",
      "Ann 30000",
      "Ben 30000",
      "Dee -5000",
    ]);
  });
});

describe("discordSharePanel", () => {
  it("lists the boxes in order, copies one score, and links to the club Discord", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const panel = discordSharePanel(["Ann", "Ben", "Cal", "Dee"], [22000, 41200, 18800, 18000]);
    const rows = [...panel.querySelectorAll(".discord-field")].map((row) => row.textContent);
    expect(rows[0]).toContain("player1Ben");
    expect(rows[0]).toContain("score141200");
    panel.querySelectorAll<HTMLButtonElement>(".discord-copy")[1].click();
    await vi.waitFor(() => expect(panel.querySelector(".status")!.textContent).toContain("Copied 22000 for score2"));
    expect(writeText).toHaveBeenCalledWith("22000");
    expect(panel.querySelector<HTMLAnchorElement>("a")!.href).toBe(CLUB_DISCORD_INVITE);
    vi.unstubAllGlobals();
  });
});
