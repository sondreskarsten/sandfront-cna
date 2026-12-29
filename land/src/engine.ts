// The engine behind the page, as one interface whatever runs it: here
// `cna-web`'s wasm `Game` (`LocalEngine`), its JSON strings parsed into
// the types of `types.ts`. Every call is async so a server can stand
// behind the same interface. The engine state is the only game state;
// the UI reads `view()` whole after every accepted order.
import init, { Game } from "./pkg/cna_web.js";
import {geography} from "./map";
export type CampaignReadings = Partial<Record<"F118" | "F122" | "F136", boolean>>;
type CampaignClient = Omit<typeof Game, "combinedWithReadings" | "combinedWithOpening" | "combinedCampaign"> & {
  combinedCampaign(slug: string, seed: bigint, naval: boolean, readings: CampaignReadings): Game;
  combinedWithReadings(slug: string, seed: bigint, naval: boolean, readings: CampaignReadings): Game;
  combinedWithOpening(slug: string, seed: bigint, naval: boolean, readings: CampaignReadings): Game;
};
declare global {
  interface Window {
    SandCampaign: {bind:(engine:typeof Game,map:typeof geography)=>CampaignClient}
    sandfrontUnitView?: (view: View, report: () => Situation | null, coastal: () => Coastal | null, journeys?: () => unknown) => void
    sandfrontOrders?: (options: MapOrders | null) => ((hex: HexId, preview?: boolean) => boolean) | undefined;
    sandfrontEvents?: (result: ApplyResult) => void
  }
}
function client(){return window.SandCampaign.bind(Game,geography)}
// The optional 3D board may inspect an offered choice and request its
// execution by key. The client owns the actual order and its lifetime.
export interface MapOrders {
  side: string;
  hex: HexId | null;
  support: View["support"];
  supply?: {
    sites: import("./types").FieldMarker[];
    needs: { hex: HexId; name: string; water: boolean; stores: boolean }[];
  };
  move: {purpose: Purpose; resumed?: boolean; from: HexId; pieces: string[]; assault: boolean; fuel: string;
    retreat?: { distance: number; stand?: number; note?: string };
    fuelShort?: number;
    autoSupplyFuel?: number;
    fuelNote?: (source: import("./types").RouteFuel) => string;
    stops: number; targets: import("./types").Reach[]; refusal?: string} | null;
  locate: (hex: HexId, offset?: { x: number; y: number }) => void | (() => void);
  planning: (open: boolean) => void;
  pin: (hex: HexId | null) => void;
  check: (id: string) => Promise<string | {note:string;extra:number;pin?:string} | null>;
  issue: (id: string) => Promise<boolean>;
}
import type { LaneDistances, Situation } from "./types";
type Coastal = { ships: ReadonlyArray<Readonly<Record<string,unknown>>>; ports: ReadonlyArray<Readonly<Record<string,unknown>>> };
type LocalGame = Game & {situation?: () => Situation, coastal?: () => Coastal | null, journeys?: () => unknown, reaches?: (side: string) => LaneDistances[]};
import type { ApplyResult, HexId, Order, PieceId, PreviewResult, Purpose, ReachResult, SealedOptionsResult, Side, View } from "./types";

/** A scenario a new game can start (`Game.scenarios()`). */
export type Scenario = { slug: string; name: string };

/** The scenario the start screen offers first. */
export const DEFAULT_SCENARIO = "grazianis-offensive";

let ready: Promise<void> | undefined;

/** Loads the wasm once. */
export function initEngine(): Promise<void> {
  const base64 = window.landWasm;
  ready ??= (base64
    ? init({ module_or_path: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) })
    : init()).then(() => undefined);
  window.landWasm = undefined;
  return ready;
}

/** One game, as the UI asks it things and sends it orders. */
export interface Engine {
  view(): Promise<View>;
  /** The state JSON (spec, *Save and load*). */
  save(): Promise<string>;
  /** The hexes `place` would accept for a pending piece of the side setting up; empty for any other piece. */
  placements(piece: PieceId): Promise<HexId[]>;
  /** Every hex `pieces` (one stack of `side`'s) can end a move of `purpose` in, or why the stack cannot move at all. */
  reachable(side: Side, pieces: PieceId[], purpose: Purpose): Promise<ReachResult>;
  /** The supply units that could pay the fuel of a move by `pieces`; empty unless `side` is to act and owns them. */
  fuelSources(side: Side, pieces: PieceId[]): Promise<PieceId[]>;
  /** What `side` may answer the pending sealed step with, or why it may not answer now. */
  sealedOptions(side: Side): Promise<SealedOptionsResult>;
  /** What `apply` would answer `order` with, the game untouched; `hidden` if it rolls dice, which are the game's next rolls. */
  preview(side: Side, order: Order): Promise<PreviewResult>;
  apply(side: Side, order: Order): Promise<ApplyResult>;
}

/** The engine in the page: the wasm `Game`. */
export class LocalEngine implements Engine {
  /** The wasm game itself, for test builds' synchronous `window.__cna`. */
  private constructor(readonly game: LocalGame) {}

  // The map and staff reader use the same, sometimes expensive, field report.
  // A retained map callback cannot retrieve a report after an order or reload.
  private current?: { position: View; report?: Situation | null };
  situation(position: View): Situation | null {
    const frame = this.current;
    if (!frame || frame.position !== position || !position.to_act || position.over) return null;
    if (frame.report === undefined) {
      const report = this.game.situation?.();
      frame.report = report?.side === position.to_act ? report : null;
    }
    return frame.report;
  }

  /** A new game of `scenario` (a slug from `scenarios()`). */
  static newGame(scenario: string, seed: number, combined=false, navalRail=true, readings: CampaignReadings={}, attachedTrucks=false): LocalEngine {
    if (!combined) return new LocalEngine(Game.landWithMonthlyTransport(scenario, BigInt(seed), attachedTrucks));
    return new LocalEngine(client().combinedCampaign(scenario, BigInt(seed), navalRail, readings));
  }

  /** The recorded battle predates the charge for supply movement in new Land games. */
  static recordedBattle(scenario: string, seed: number): LocalEngine {
    return new LocalEngine(Game.newGame(scenario, BigInt(seed)));
  }

  /** The scenarios a new game can start. */
  static scenarios(): Scenario[] {
    return JSON.parse(Game.scenarios()) as Scenario[];
  }

  /** The scenario's name, or its slug for one not offered. */
  static scenarioName(slug: string): string {
    return LocalEngine.scenarios().find((s) => s.slug === slug)?.name ?? slug;
  }

  /** Throws (the engine's message) for a save of a scenario not embedded or of another data commit. */
  static load(json: string): LocalEngine {
    return new LocalEngine(client().load(json));
  }

  static rulesCommit(): string {
    return Game.rulesCommit();
  }

  async view(): Promise<View> {
    const view = JSON.parse(this.game.view()) as View;
    this.current = {position: view};
    const game = this.game;
    if (typeof window !== "undefined") {
      window.sandfrontUnitView?.(view, () => this.situation(view),
        () => view.to_act === "axis" && view.combined && !view.over ? game.coastal?.() ?? null : null,
        () => view.combined && !view.over ? game.journeys?.() ?? null : null);
    }
    return view;
  }

  async save(): Promise<string> {
    return this.game.save();
  }

  async placements(piece: PieceId): Promise<HexId[]> {
    return JSON.parse(this.game.placements(piece)) as HexId[];
  }

  async reachable(side: Side, pieces: PieceId[], purpose: Purpose): Promise<ReachResult> {
    return JSON.parse(this.game.reachable(side, JSON.stringify(pieces), purpose)) as ReachResult;
  }

  async fuelSources(side: Side, pieces: PieceId[]): Promise<PieceId[]> {
    return JSON.parse(this.game.fuelSources(side, JSON.stringify(pieces))) as PieceId[];
  }

  async sealedOptions(side: Side): Promise<SealedOptionsResult> {
    return JSON.parse(this.game.sealedOptions(side)) as SealedOptionsResult;
  }

  async preview(side: Side, order: Order): Promise<PreviewResult> {
    return JSON.parse(this.game.preview(side, JSON.stringify(order))) as PreviewResult;
  }

  async apply(side: Side, order: Order): Promise<ApplyResult> {
    const result = JSON.parse(this.game.apply(side, JSON.stringify(order))) as ApplyResult;
    if ("ok" in result) this.current = undefined;
    // The 3D layer draws a still trace of the order from the same events the log prints.
    if (typeof window !== "undefined") window.sandfrontEvents?.(result);
    return result;
  }
}
