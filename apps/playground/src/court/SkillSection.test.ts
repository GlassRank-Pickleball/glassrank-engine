import { DEFAULT_RECIPE_V2 } from "@glassrank/sim";
import { describe, expect, it } from "vitest";
import { gameOdds } from "./SkillSection";

describe("game odds", () => {
  it("show the default world's curve: about 69%, 82%, and 95%", () => {
    expect(gameOdds(DEFAULT_RECIPE_V2.world.rallyK).map((o) => Math.round(o.game * 100))).toEqual([69, 82, 95]);
  });

  it("follow the world's setting", () => {
    const flat = gameOdds(0.2);
    const steep = gameOdds(0.5);
    flat.forEach((o, i) => expect(o.game).toBeLessThan(steep[i]!.game));
  });
});
