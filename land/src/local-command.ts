import type { Seats } from "./sandfront";
import { duties, cleanJournal, type Duty, type Receipt } from "./role-journal.ts";
import type { Side, Order, SealedOptions, SealedStep, View, LossTake } from "./types";

export type Roster = Record<Side, Partial<Record<Duty, string>>>;
export const nameLimit = 32;

export function emptyRoster(): Roster {
  return { axis: {}, cw: {} };
}

function cleanRoster(value: unknown): Roster {
  const roster = emptyRoster();
  if (!value || typeof value !== "object" || Array.isArray(value)) return roster;
  for (const side of ["axis", "cw"] as const) {
    const team = (value as Record<string, unknown>)[side];
    if (!team || typeof team !== "object" || Array.isArray(team)) continue;
    for (const duty of duties) {
      const name = (team as Record<string, unknown>)[duty];
      if (typeof name === "string" && name.length <= nameLimit && name.trim() &&
          !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(name))
        roster[side][duty] = name.trim();
    }
  }
  return roster;
}

export type LocalCommand = {
  roster?: Roster;
  journal?: Receipt[];
  seats: Seats;
  staff: Record<Side, boolean>;
  autoLoss: Record<Side, boolean>;
  paused: boolean;
  privacy: boolean;
  findFormation: boolean;
  skipEmptyReactions: boolean;
  finishAssaults: boolean;
  pace: number;
};

export function localCommand(side?: Side, combined = false): LocalCommand {
  return {
    seats: { axis: side === "cw" ? "bot" : "human", cw: side === "axis" ? "bot" : "human" },
    staff: { axis: combined && side === "axis", cw: combined && side === "cw" },
    autoLoss: { axis: side === "axis", cw: side === "cw" },
    finishAssaults: !!side,
    paused: false, privacy: false, findFormation: !!side, skipEmptyReactions: true, pace: side ? 80 : 350,
  };
}

// The browser remembers who was playing this exact autosave. Files remain
// portable and imports never assign a computer or contact a model.
const KEY = "cna:local-command";
async function identity(save: string) {
  const bytes = new TextEncoder().encode(save);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

export async function rememberCommand(save: string, config: LocalCommand, current: () => boolean) {
  try {
    const id = await identity(save);
    if (!current()) return;
    if (Object.values(config.seats).includes("model")) {
      // Never reactivate a model on load. Keep the local staff notes with
      // the exact position, including the curtain protecting a shared game.
      if (config.roster || config.journal) localStorage.setItem(KEY, JSON.stringify({
        id, ...localCommand(), privacy:config.privacy,
        roster:cleanRoster(config.roster), journal:cleanJournal(config.journal)
      }));
      else localStorage.removeItem(KEY);
    }
    else localStorage.setItem(KEY, JSON.stringify({id, ...config}));
  } catch { /* The state itself is still a valid autosave. */ }
}

export async function resumeCommand(save: string): Promise<LocalCommand> {
  try {
    const record = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (record?.id === await identity(save) && typeof record.paused === "boolean" &&
        ["axis", "cw"].every(side => ["human", "bot"].includes(record.seats[side])
          && typeof record.staff[side] === "boolean")) {
      const {seats, staff, paused} = record;
      // Older records used the launch default for the saved controllers.
      const fallback = seats.axis === "bot" || seats.cw === "bot" ? 80 : 350;
      const pace = [1000, 350, 80, 10].includes(record.pace) ? record.pace : fallback;
      const findFormation = typeof record.findFormation === "boolean" ? record.findFormation :
        (seats.axis === "bot") !== (seats.cw === "bot");
      // An older campaign never silently gives up a casualty decision.
      const autoLoss = { axis: record.autoLoss?.axis === true, cw: record.autoLoss?.cw === true };
      return { seats, staff, pace, findFormation, autoLoss, skipEmptyReactions: record.skipEmptyReactions !== false,
        ...(record.roster !== undefined && { roster: cleanRoster(record.roster) }),
        ...(record.journal !== undefined && { journal: cleanJournal(record.journal) }),
        finishAssaults: record.finishAssaults === true,
        privacy: record.privacy === true, paused: paused || (seats.axis === "bot" && seats.cw === "bot") };
    }
  } catch { /* Continue with manual control if preferences are unavailable. */ }
  return localCommand();
}

// A recommendation list can omit legal moves. Only an authoritative
// response with zero eligible counters proves a sealed answer is empty.
export function emptyCombatOrder(step: SealedStep, options: SealedOptions | null): Order | null {
  if (!options || !(step in options)) return null;
  if (step === "gun-positions" && "gun-positions" in options && options[step].guns?.length === 0)
    return { "gun-positions": { forward: [] } };
  if (step === "barrage" && "barrage" in options && options.barrage.firers?.length === 0)
    return { barrage: { fires: [] } };
  if (step === "assign-forces" && "assign-forces" in options && options[step].units?.length === 0)
    return { "assign-forces": { assignments: [] } };
  return null;
}

// An otherwise empty reply is still an order. It would close the player's
// free placement window for captures (§28.12, §21.55 and §14.53).
export function pendingPlacement(view: View): boolean {
  const side = view.to_act;
  return !!side && [view.fresh_prisoners, view.fresh_wrecks, view.fresh_tanks]
    .some(held => Object.keys(held?.[side] ?? {}).length > 0);
}

// Only a visible combat allocation qualifies. The caller previews the exact
// proposed shares against the native caps before accepting the normal default.
export function suggestedLosses(view: View): LossTake[] | null {
  const pending = view.pending;
  if (!view.to_act || view.over || view.support || !pending || !("losses" in pending) ||
      pendingPlacement(view)) return null;
  const {side, options, usual, needed} = pending.losses.ask;
  if (side !== view.to_act || !options?.length || !usual?.length || !(needed > 0)) return null;
  if (usual.some(t => !(Number.isInteger(t.points) && t.points > 0 && t.rate > 0) ||
      !options.some(o => o.piece === t.piece && o.rate === t.rate && o.weapon === t.weapon && o.points >= t.points))) return null;
  return usual.reduce((sum, t) => sum + t.points * t.rate, 0) >= needed ? usual : null;
}

export function emptyFieldOrder(view: View, options: SealedOptions | null): Order | null {
  const pending = view.pending;
  if (!pending || !view.to_act || pendingPlacement(view)) return null;
  if ("sealed" in pending) return emptyCombatOrder(pending.sealed.step, options);
  if ("patrol-report" in pending && pending["patrol-report"].side === view.to_act &&
      view.patrol_question?.most === 0 && view.patrol_question.least === 0)
    return { "describe-to-patrol": { units: [] } };
  return null;
}
