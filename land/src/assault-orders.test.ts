import { describe, expect, it, vi } from "vitest";
import { checkAssault, currentAssault, offered, phaseExits, releaseKey } from "./assault-orders";
import type { Order, PreviewResult, Side, View } from "./types";

const piece = "unit:it:iim-tank-bn";
const target = "C3320";
const attack = { assault: { target } };
const release = (points: number) => ({ "release-anti-armour": { piece, target, points } });
const start = (targets = [target]) => ({
  to_act: "axis", pending: null, over: null,
  clock: { phase: "movement-combat", segment: "close-assault" },
  assaults_to_resolve: targets, anti_armour_releases: [{ piece, target, points: 2 }],
}) as unknown as View;

describe("field assault choices", () => {
  it("keeps the two legal exits outside close assault and one only after all assignments", () => {
    const view = start([]);
    expect(phaseExits(view)).toEqual({end:false, pass:true, label:"Finish assaults"});
    view.assaults_to_resolve.push(target);
    expect(phaseExits(view)).toMatchObject({end:false, pass:false});
    for (const segment of ["reserve-release","movement"] as const) {
      view.clock.segment = segment;
      expect(phaseExits(view)).toEqual({end:true, pass:true, label:"Pass"});
      expect(offered(view,attack)).toBe(false);
    }
    view.clock.phase = "patrol";
    expect(phaseExits(view)).toEqual({end:false, pass:true, label:"Finish patrols"});
    view.clock.phase = "initiative-declaration";
    expect(phaseExits(view)).toMatchObject({end:false, pass:false});
  });

  it("can release before any target exists, without simulating an attack", async () => {
    const view = start([]);
    const preview = vi.fn(async (_s: Side, _o: Order): Promise<PreviewResult> => ({ok:[]}));
    for (const points of [1,2]) {
      const checked = await checkAssault(view,release(points),preview);
      expect(currentAssault(checked,view)).toBe(true);
      expect(preview).toHaveBeenLastCalledWith("axis",release(points));
    }
    for (const points of [NaN,-1,0,1.5,3]) {
      expect(currentAssault(await checkAssault(view,release(points),preview),view)).toBe(false);
    }
    expect(offered(view,attack)).toBe(false);
    expect(preview).toHaveBeenCalledTimes(2);
    expect(view.assaults_to_resolve).toEqual([]);
  });

  it("keeps each unit and target separate when release limits change", () => {
    const view = start();
    const [a] = view.anti_armour_releases!;
    const b = {...a,target:"C3020",points:1};
    view.anti_armour_releases!.push(b);
    expect(releaseKey(a)).not.toBe(releaseKey(b));
    expect(offered(view,{"release-anti-armour": {...b,points:2}})).toBe(false);
    expect(offered(view,{"release-anti-armour": {...a,piece:"other"}})).toBe(false);
    expect(offered(view,{"release-anti-armour": b})).toBe(true);
  });

  it("offers each outstanding target even when combat dice are concealed", async () => {
    const view = start(["C3020",target]);
    for (const hex of view.assaults_to_resolve) {
      const order = {assault:{target:hex}};
      const checked = await checkAssault(view,order,async () => ({hidden:"dice"}));
      expect(currentAssault(checked,view)).toBe(true);
      expect(checked.order).toEqual(order);
    }
    expect(offered(view,{assault:{target:"C3922"}})).toBe(false);
  });

  it("withholds refused, failed and sealed orders", async () => {
    const view = start();
    for (const check of [
      await checkAssault(view,attack,async () => ({illegal:{case:"15.21",reason:"already resolved"}})),
      await checkAssault(view,attack,async () => ({hidden:"sealed"})),
      await checkAssault(view,attack,async () => { throw Error("offline"); }),
    ]) {
      expect(check.reason).toBeTruthy();
      expect(currentAssault(check,view)).toBe(false);
    }
    for (const change of [{pending:{}}, {support:{}}, {over:{}}, {to_act:null}]) {
      Object.assign(view, start(),change);
      expect(offered(view,attack)).toBe(false);
      expect(offered(view,release(1))).toBe(false);
    }
  });

  it("discards a stale preview after a handoff, reload or partial release", async () => {
    const view = start();
    const preview = async (): Promise<PreviewResult> => ({ok:[]});
    const checked = await checkAssault(view,release(2),preview);
    expect(currentAssault(checked,start())).toBe(false);
    view.anti_armour_releases![0].points = 1;
    expect(currentAssault(checked,view)).toBe(false);
    const old = await checkAssault(view,attack,preview);
    view.to_act = "cw";
    expect(currentAssault(old,view)).toBe(false);
    view.to_act = "axis";
    view.assaults_to_resolve = [];
    expect(currentAssault(old,view)).toBe(false);
  });
});
