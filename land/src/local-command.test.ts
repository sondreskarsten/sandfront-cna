import { describe, expect, it, vi } from "vitest";
import { emptyCombatOrder, localCommand, rememberCommand, resumeCommand } from "./local-command";
import type { SealedOptions } from "./types";

describe("local field command", () => {
  it("deploys a computer opponent with support staff for either player", () => {
    for (const side of ["axis", "cw"] as const) {
      const config = localCommand(side, true);
      expect(config.seats[side]).toBe("human");
      expect(config.seats[side === "cw" ? "axis" : "cw"]).toBe("bot");
      expect(config.staff[side]).toBe(true);
      expect(localCommand(side).staff[side]).toBe(false);
    }
    expect(localCommand().seats).toEqual({ axis: "human", cw: "human" });
  });

  it("only answers empty lists for the current sealed step", () => {
    expect(emptyCombatOrder("barrage", { barrage: { firers: [] } })).toEqual({ barrage: { fires: [] } });
    expect(emptyCombatOrder("assign-forces", { "assign-forces": { phasing: false, units: [] } }))
      .toEqual({ "assign-forces": { assignments: [] } });
    expect(emptyCombatOrder("gun-positions", { "gun-positions": { guns: [] } }))
      .toEqual({ "gun-positions": { forward: [] } });
    expect(emptyCombatOrder("gun-positions", null)).toBeNull();
    expect(emptyCombatOrder("barrage", { "gun-positions": { guns: [] } })).toBeNull();
    expect(emptyCombatOrder("barrage", { barrage: { firers: [{}] } } as SealedOptions)).toBeNull();
    expect(emptyCombatOrder("gun-positions", { "gun-positions": { guns: [{}] } } as SealedOptions)).toBeNull();
  });

  it("binds controller settings to one exact local position and never restores a model", async () => {
    const data = new Map<string,string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key,value),
      removeItem: (key: string) => data.delete(key),
    });
    try {
      const config = { ...localCommand("cw", true), privacy: true, paused: true };
      await rememberCommand("position 2", config, () => true);
      await rememberCommand("position 1", localCommand(), () => false);
      expect(await resumeCommand("position 2")).toEqual(config);
      expect(await resumeCommand("position 1")).toEqual(localCommand());
      config.seats.axis = "model";
      await rememberCommand("position 2", config, () => true);
      expect(await resumeCommand("position 2")).toEqual(localCommand());
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
