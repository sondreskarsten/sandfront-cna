/* tslint:disable */
/* eslint-disable */

/**
 * One game of a scenario, driven by JSON strings.
 */
export class Game {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    airLandable(piece: string, hex: string, drop: boolean): boolean;
    /**
     * One order from `side` (`axis` / `cw`) as `Order` JSON; the answer
     * is `{"ok": [...]}` or `{"illegal": {...}}` JSON. Throws only on
     * malformed input.
     */
    apply(side: string, order_json: string): string;
    barrageUnit(side: string, target: string): string | undefined;
    campaignCount(): number;
    campaignRecord(side: string, order: string, raid: boolean): void;
    campaignRoll(max: number): number;
    campaignSave(modules: string): string;
    campaignStatus(): string;
    campaignWindow(start: boolean): void;
    static combinedGame(slug: string, seed: bigint): Game;
    fork(): Game;
    /**
     * The supply units that could pay a move's fuel, as a JSON array of
     * piece ids (see `api::Game::fuel_sources`). Throws only on
     * malformed input.
     */
    fuelSources(side: string, pieces_json: string): string;
    ledger(raw: string): void;
    /**
     * A game from the JSON `save()` wrote; throws if its scenario is not
     * embedded or it is of another `vendor/cna` commit.
     */
    static load(json: string): Game;
    logSize(): number;
    /**
     * A new game of `scenario` (a slug from `scenarios()`) with this
     * RNG seed.
     */
    static newGame(scenario: string, seed: bigint): Game;
    /**
     * The hexes a pending piece of the side setting up may be placed
     * on, as a JSON array of hex ids; `[]` for any other piece.
     */
    placements(piece: string): string;
    /**
     * What `apply` would answer `order_json` from `side` with, the game
     * untouched (see `api::Game::preview`). Throws only on malformed
     * input.
     */
    preview(side: string, order_json: string): string;
    raidAllowed(id: string, cp: number): boolean;
    raidGuard(h: string, side: string): number;
    /**
     * The hexes a stack of `side`'s (`pieces_json`, a JSON array of
     * piece ids) can end a move of `purpose` (`move`, `react`,
     * `retreat-before-assault`, `forced-retreat`) in, as
     * `{"ok": [Reach]}` or `{"illegal": {...}}` JSON (see
     * `api::Game::reachable`). Throws only on malformed input.
     */
    reachable(side: string, pieces_json: string, purpose: string): string;
    resolveSupport(raw: string): string;
    /**
     * The `vendor/cna` commit the embedded data came from.
     */
    static rulesCommit(): string;
    /**
     * The state as JSON: the save format.
     */
    save(): string;
    /**
     * The scenarios a new game can start, as `[{slug, name}]` JSON.
     */
    static scenarios(): string;
    /**
     * What `side` may answer the sealed step now pending with, as
     * `{"ok": SealedOptions}` or `{"illegal": {...}}` JSON (see
     * `api::Game::sealed_options`). Throws only on malformed input.
     */
    sealedOptions(side: string): string;
    /**
     * The state for drawing, as JSON (see `api::Game::view`).
     */
    view(): string;
    worksAllowed(hex: string, side: string): boolean;
}

export function init_diagnostics(): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_game_free: (a: number, b: number) => void;
    readonly game_airLandable: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly game_apply: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly game_barrageUnit: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly game_campaignCount: (a: number) => [number, number, number];
    readonly game_campaignRecord: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number];
    readonly game_campaignRoll: (a: number, b: number) => [number, number, number];
    readonly game_campaignSave: (a: number, b: number, c: number) => [number, number, number, number];
    readonly game_campaignStatus: (a: number) => [number, number, number, number];
    readonly game_campaignWindow: (a: number, b: number) => [number, number];
    readonly game_combinedGame: (a: number, b: number, c: bigint) => [number, number, number];
    readonly game_fork: (a: number) => number;
    readonly game_fuelSources: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly game_ledger: (a: number, b: number, c: number) => [number, number];
    readonly game_load: (a: number, b: number) => [number, number, number];
    readonly game_logSize: (a: number) => number;
    readonly game_newGame: (a: number, b: number, c: bigint) => [number, number, number];
    readonly game_placements: (a: number, b: number, c: number) => [number, number, number, number];
    readonly game_preview: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly game_raidAllowed: (a: number, b: number, c: number, d: number) => number;
    readonly game_raidGuard: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly game_reachable: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly game_resolveSupport: (a: number, b: number, c: number) => [number, number, number, number];
    readonly game_rulesCommit: () => [number, number];
    readonly game_save: (a: number) => [number, number, number, number];
    readonly game_scenarios: () => [number, number, number, number];
    readonly game_sealedOptions: (a: number, b: number, c: number) => [number, number, number, number];
    readonly game_view: (a: number) => [number, number, number, number];
    readonly game_worksAllowed: (a: number, b: number, c: number, d: number, e: number) => [number, number, number];
    readonly init_diagnostics: () => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
