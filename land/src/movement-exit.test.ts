import { describe, expect, it, vi } from "vitest";
import { checkMovementExit, movementExit } from "./movement-exit";
import type { PassPreview } from "./movement-exit";
import type { PreviewResult, View } from "./types";

const turn = (): View => ({
  clock: { phase: "movement-combat", segment: "movement", game_turn: 1, stage: 1, half: "A" },
  to_act: "axis", player_a: "axis", over: null, pending: null, combined: true,
}) as unknown as View;

const refusal: PreviewResult = { illegal: { case: "11.0", reason: "The combat segment follows" } };

describe("movement exits", () => {
  it("changes controls on an explicit Pass result only, without previewing the end order", async () => {
    const view = turn();
    const preview = vi.fn<PassPreview>().mockResolvedValue(refusal);
    const checked = await checkMovementExit(view, preview);
    expect(movementExit(checked, view, preview)).toBe("combat");
    expect(preview).toHaveBeenCalledExactlyOnceWith("axis", "pass");
    preview.mockResolvedValue({ ok: [] });
    expect(movementExit(await checkMovementExit(view, preview), view, preview)).toBe("open");
  });

  it("keeps both orders during uncertainty and on unrelated refusals", async () => {
    const view = turn();
    for (const result of [
      { hidden: "sealed" }, { hidden: "dice" }, { illegal: { case: "9.0", reason: "stack limit" } },
      { illegal: { case: "11.0" } }, { ...refusal, masked: true }, { ...refusal, hidden: "dice" },
      { illegal: { case: "11.0", reason: "unknown", masked: true } }, null, {},
    ]) {
      const preview = async () => result as PreviewResult;
      expect(await checkMovementExit(view, preview)).toBeNull();
    }
    expect(await checkMovementExit(view)).toBeNull();
    expect(await checkMovementExit(view, async () => { throw Error("unavailable"); })).toBeNull();
  });

  it("never previews in another window or through a mask", async () => {
    const v = turn(), preview = vi.fn<PassPreview>().mockResolvedValue(refusal);
    for (const change of [
      { masked: true }, { hidden: true }, { over: {} }, { pending: { reaction: {} } }, { support: {} },
      { to_act: "cw" }, { to_act: null }, { player_a: null },
      { clock: { ...v.clock, half: null } }, { clock: { ...v.clock, segment: "reserve-release" } },
      { clock: { ...v.clock, segment: "close-assault" } },
    ]) expect(await checkMovementExit({ ...v, ...change } as View, preview)).toBeNull();
    expect(preview).not.toHaveBeenCalled();
  });

  it("discards a prior check when the game, view or actor changes", async () => {
    const v = turn(), preview = async () => refusal;
    const checked = await checkMovementExit(v, preview);
    expect(movementExit(checked, v, undefined)).toBeNull();
    expect(movementExit(checked, v, async () => refusal)).toBeNull();
    expect(movementExit(checked, turn(), preview)).toBeNull();
    v.to_act = "cw";
    expect(movementExit(checked, v, preview)).toBeNull();
    v.to_act = "axis";
    expect(await checkMovementExit(v, async () => {
      v.clock.segment = "reserve-release";
      return refusal;
    })).toBeNull();
  });
});
