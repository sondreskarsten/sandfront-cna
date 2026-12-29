import { describe, expect, it, vi } from "vitest";
import { emptyCombatOrder, emptyFieldOrder, localCommand, rememberCommand, resumeCommand, suggestedLosses } from "./local-command";
import type { SealedOptions, View } from "./types";

describe("local field command", () => {
  it("deploys a computer opponent with support staff for either player", () => {
    for (const side of ["axis", "cw"] as const) {
      const config = localCommand(side, true);
      expect(config.seats[side]).toBe("human");
      expect(config.seats[side === "cw" ? "axis" : "cw"]).toBe("bot");
      expect(config.staff[side]).toBe(true);
      expect(config.finishAssaults).toBe(true);
      expect(localCommand(side).finishAssaults).toBe(true);
      expect(localCommand().finishAssaults).toBe(false);
      expect(localCommand(undefined,true).finishAssaults).toBe(false);
      expect(config.findFormation).toBe(true);
      expect(config.autoLoss[side]).toBe(true);
      expect(config.autoLoss[side === "cw" ? "axis" : "cw"]).toBe(false);
      expect(localCommand(side).staff[side]).toBe(false);
    }
    expect(localCommand().seats).toEqual({ axis: "human", cw: "human" });
    expect(localCommand().findFormation).toBe(false);
    expect(localCommand().autoLoss).toEqual({axis:false,cw:false});
  });

  it("checks the complete visible allocation and protects open placement windows", () => {
    const one = { piece: "u", points: 2, weapon: "gun", rate: 2 };
    const ask = { side:"axis", needed:4, usual:[one], options:[one] };
    const view = { to_act:"axis", pending:{ losses:{ask} } } as unknown as View;
    expect(suggestedLosses(view)).toEqual([one]);
    for (const change of [{side:"cw"}, {needed:5}, {usual:[]}, {options:[]}, {options:undefined},
        {usual:[{...one,points:3}]}, {usual:[{...one,weapon:"missing"}]}, {usual:[{...one,rate:4}]}])
      expect(suggestedLosses({...view, pending:{losses:{ask:{...ask,...change}}}} as View)).toBeNull();
    for (const change of [{over:{}}, {support:{}}, {pending:{"forced-retreat":{}}}, {pending:{"patrol-losses":{}}},
        {fresh_prisoners:{axis:{C3821:40}}}, {fresh_wrecks:{axis:{C3821:{tank:1}}}}, {fresh_tanks:{axis:{C3821:{tank:1}}}}])
      expect(suggestedLosses({...view,...change} as View)).toBeNull();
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

  it("answers only a patrol that cannot demand any report or dummy", () => {
    const patrol = { to_act: "cw", pending: { "patrol-report": { side: "cw" } },
      patrol_question: { units: [], least: 0, most: 0 } } as unknown as View;
    expect(emptyFieldOrder(patrol, null)).toEqual({ "describe-to-patrol": { units: [] } });
    expect(emptyFieldOrder({ ...patrol, to_act: "axis" }, null)).toBeNull();
    expect(emptyFieldOrder({ ...patrol, patrol_question: undefined }, null)).toBeNull();
    expect(emptyFieldOrder({ ...patrol, patrol_question: {
      units: [], least: 0, most: 1, dummy_names: ["battalion"],
    } }, null)).toBeNull();
  });

  it("leaves time to place captives, wrecks or tanks before an otherwise empty answer", () => {
    const view = { to_act: "axis", pending: { sealed: { step: "barrage" } } } as View;
    const options = { barrage: { firers: [] } };
    expect(emptyFieldOrder(view, options)).toEqual({ barrage: { fires: [] } });
    for (const fresh of [
      {fresh_prisoners: {axis: {C3921: 4}}},
      {fresh_wrecks: {axis: {C3921: {truck: 1}}}},
      {fresh_tanks: {axis: {C3921: {tank: 1}}}},
    ]) expect(emptyFieldOrder({ ...view, ...fresh }, options)).toBeNull();
    expect(emptyFieldOrder({ ...view, fresh_tanks: {cw: {C3921: {tank: 1}}} }, options))
      .toEqual({ barrage: { fires: [] } });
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

  it("keeps shared roles and receipts only for the matching local position", async () => {
    storage();
    try {
      const config = { ...localCommand("axis"), roster: { axis: { chief: "Ada", rear: "Ada" }, cw: { air: "Jo" } },
        journal: [{ side: "axis", duty: "rear", turn: 1, stage: 1, source: "Staff", label: "Deployment complete", count: 1 } as const] };
      await rememberCommand("position", config, () => true);
      expect(await resumeCommand("position")).toStrictEqual(config);
      expect(await resumeCommand("elsewhere")).toStrictEqual(localCommand());
      expect(localCommand()).not.toHaveProperty("roster");
      expect(localCommand()).not.toHaveProperty("journal");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("filters malformed staff records without changing controllers or older saves", async () => {
    const data = storage();
    try {
      const config = localCommand("cw", true);
      await rememberCommand("position", config, () => true);
      expect(await resumeCommand("position")).toStrictEqual(config);
      const [[key, value]] = data;
      const roster = { axis: { chief: " Ada ", logistics: " ", rear: "x".repeat(33),
        front: "Hi\nthere", air: 9, other: "extra" }, cw: null, unknown: {} };
      data.set(key, JSON.stringify({ ...JSON.parse(value), roster, journal: [null, { order: "pass" }] }));
      expect(await resumeCommand("position")).toStrictEqual({
        ...config, roster: { axis: { chief: "Ada" }, cw: {} }, journal: [],
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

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

  it("remembers a manual camera and defaults older single player saves to guided movement", async () => {
    const data = storage();
    try {
      const config = { ...localCommand("axis", true), findFormation: false, skipEmptyReactions: false };
      await rememberCommand("position", config, () => true);
      expect(await resumeCommand("position")).toEqual(config);
      const [[key, value]] = data;
      data.set(key, JSON.stringify({ ...JSON.parse(value), findFormation: undefined }));
      expect((await resumeCommand("position")).findFormation).toBe(true);
      data.set(key, JSON.stringify({ ...JSON.parse(value), autoLoss: undefined, finishAssaults: undefined }));
      expect((await resumeCommand("position")).finishAssaults).toBe(false);
      expect((await resumeCommand("position")).autoLoss).toEqual({axis:false,cw:false});
      expect((await resumeCommand("elsewhere")).findFormation).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("retains roster and curtain only on the matching save without reactivating models", async () => {
    storage();
    try {
      const cfg=localCommand("cw",true);
      cfg.seats.axis="model";
      cfg.privacy=true;
      cfg.roster={axis:{},cw:{air:"Casey"}};
      await rememberCommand("here",cfg,()=>true);
      const resumed=await resumeCommand("here");
      expect(resumed.seats).toEqual({axis:"human",cw:"human"});
      expect(resumed.staff).toEqual({axis:false,cw:false});
      expect(resumed.privacy).toBe(true);
      expect(resumed.roster).toEqual(cfg.roster);
      expect((await resumeCommand("other")).roster).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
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
