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

  function storage() {
    const data = new Map<string,string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key,value),
      removeItem: (key: string) => data.delete(key),
    });
    return data;
  }

  it("continues at each saved pace even while paused and keeps imports on manual defaults", async () => {
    storage();
    try {
      for (const pace of [1000, 350, 80, 10]) {
        for (const paused of [true, false]) {
          const config = { ...localCommand("axis", true), pace, paused };
          await rememberCommand("position", config, () => true);
          expect(await resumeCommand("position")).toEqual(config);
        }
      }
      // A fully automated game must resume paused even if it was running.
      const bots = { ...localCommand("axis", true), pace: 1000 };
      bots.seats.axis = "bot";
      await rememberCommand("position", bots, () => true);
      expect(await resumeCommand("position")).toEqual({ ...bots, paused: true });
      // File import starts from localCommand(), even for an identical position.
      expect(localCommand()).toMatchObject({ pace: 350, seats: { axis: "human", cw: "human" } });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("uses the original controller defaults for absent or invalid pace without discarding preferences", async () => {
    const data = storage();
    try {
      for (const initial of [localCommand("cw", true), localCommand()]) {
        const config = { ...initial, privacy: true, paused: true };
        await rememberCommand("position", config, () => true);
        const [[key, value]] = data;
        for (const pace of [undefined, null, 0, -1, 81, "1000"]) {
          data.set(key, JSON.stringify({ ...JSON.parse(value), pace }));
          const resumed = await resumeCommand("position");
          expect(resumed).toEqual(config);
          expect(resumed.pace).toBe(config.seats.axis === "bot" ? 80 : 350);
        }
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("binds controller settings to one exact local position and never restores a model", async () => {
    storage();
    try {
      const config = { ...localCommand("cw", true), pace: 1000, privacy: true, paused: true };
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
