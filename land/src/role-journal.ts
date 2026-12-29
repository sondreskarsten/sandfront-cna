import type { Order, Side, View } from "./types";

export type Duty = "chief" | "logistics" | "rear" | "air" | "front";
export const duties: Duty[] = ["chief", "logistics", "rear", "air", "front"];
export const labels: Record<Duty, string> = {
  chief: "Commander-in-chief", logistics: "Logistics", rear: "Rear area",
  air: "Air", front: "Front line",
};
export type Origin = "Human" | "Staff" | "Computer" | "LLM" | "Pasted";
export type Receipt = {
  side: Side; duty: Duty; turn: number; stage: number;
  label: string; source: Origin; count: number;
};

type Topic = [Duty, string];

// §2.3. Only fixed, public subjects reach storage. Never copy a command
// title, target, payload or free-form campaign ID, even for local play.
const support = new Map<string, Topic>([
  ["training", ["rear", "Training"]],
  ["works", ["rear", "Construction"]],
  ["production", ["rear", "Production"]],
  ["replacement", ["rear", "Replacements"]],
  ["drafts", ["rear", "Replacement transport"]],
  ["air-plan", ["air", "Air assignments"]],
  ["strategic-air", ["air", "Strategic missions"]],
  ["convoys", ["logistics", "Naval convoys"]],
  ["axis-rail", ["logistics", "Rail transport"]],
  ["lanes", ["air", "Convoy air missions"]],
  ["stores", ["logistics", "Stores and rations"]],
  ["logistics", ["logistics", "Supply distribution"]],
  ["harbour", ["rear", "Harbour works"]],
  ["coastal", ["logistics", "Coastal shipping"]],
  ["arrivals", ["logistics", "Port deliveries"]],
  ["air", ["air", "Air support"]],
  ["scramble", ["air", "Scramble"]],
  ["truck-repair", ["rear", "Truck repairs"]],
  ["convoy", ["logistics", "Truck transport"]],
  ["maintenance", ["air", "Aircraft maintenance"]],
]);

const land = new Map<string, Topic>();
function group(duty: Duty, subject: string, ...tags: string[]) {
  for (const tag of tags) land.set(tag, [duty, subject]);
}
group("chief", "Initiative", "initiative-declaration", "declare-initiative");
group("chief", "Weather", "weather");
group("chief", "Command", "rommel-returns-to", "command");
group("chief", "Intelligence", "raid", "raid-rommel", "raid-dump", "form-raider", "try-spot",
  "plan-chariot-raid", "place-dummy-tank");
group("chief", "Patrols", "patrol", "patrol-report", "patrol-loss", "describe-to-patrol", "take-patrol-loss");
group("rear", "Deployment", "set-up", "place", "unplace", "upgrade-at-start");
group("rear", "Reinforcements", "arrival", "absorb", "pick-withdrawal", "substitute-withdrawal",
  "withdraw-voluntarily", "return-withdrawn");
group("rear", "Organisation", "organisation", "attach", "detach", "form-battle-group",
  "reassign", "swap-battalions", "shift-parent");
group("rear", "Construction", "build", "place-work");
group("rear", "Prisoners and guards", "march-prisoners", "detail-guards", "release-guards");
group("rear", "Reserves", "reserve-designation", "designate-reserve", "reserve-release", "release-reserve");
group("rear", "Repairs", "repair", "repair-tripoli", "facility-repair", "repair-destroyed-tanks",
  "tow", "tow-tripoli", "move-workshop", "breakdown");
group("logistics", "Rail transport", "rail");
group("logistics", "Truck transport", "truck-convoy", "place-starting-trucks", "transfer-supply-transport",
  "release-attached-trucks", "place-motorisation", "attach-motorisation", "detach-motorisation");
group("logistics", "Supply distribution", "create-starting-supply", "load-starting-points",
  "destroy-supply", "transfer-load");
group("air", "Air transport", "air-lift");
group("air", "Convoy air missions", "convoy-lanes");
group("air", "Convoy search", "search");
group("air", "Ground crews", "crew");
group("air", "Air bases", "airworks");
group("front", "Fleet operations", "cw-fleet", "station", "transfer", "embark", "fleet-strike",
  "strike-fleet", "harbour-damage", "spread-harbour-damage");
group("front", "Movement", "movement-combat", "movement", "move", "move-off-map");
group("front", "Reaction", "reaction", "react", "declare-zoc");
group("front", "Gun positions", "position-determination", "gun-positions");
group("front", "Barrage", "barrage");
group("front", "Retreat", "retreat", "forced-retreat", "retreat-before-assault");
group("front", "Force assignment", "force-assignment", "assign-forces");
group("front", "Anti-armour fire", "anti-armour", "release-anti-armour");
group("front", "Close assault", "close-assault", "assault");
group("front", "Surrender", "surrender");
group("front", "Losses", "losses", "take-losses", "set-loss-order");

function topicFor(v: View, order?: Order): Topic {
  // A support window suspends even a pending land decision.
  if (v.support) {
    const id = typeof order === "object" && "campaign" in order ? order.campaign : "";
    if (v.support.phase === "arrivals") {
      if (id.startsWith("crew.")) return land.get("crew")!;
      if (id.startsWith("divert-")) return land.get("arrival")!;
      if (/^(sweep|block|unblock)-/.test(id)) return support.get("harbour")!;
    }
    if (id.startsWith("airworks.")) return land.get("airworks")!;
    if (/^(stop|facility)\./.test(id)) return land.get("build")!;
    if (v.support.phase === "convoys" && v.to_act === "cw") return land.get("search")!;
    return support.get(v.support.phase) ?? land.get("command")!;
  }
  if (typeof order === "object" && "move" in order) {
    const kinds = order.move.pieces.map(id => v.pieces?.[id]?.kind);
    if (kinds.length && kinds.every(k => k === "supply-unit" || k === "dummy-supply-unit"))
      return land.get("transfer-load")!;
    if (kinds.length && kinds.every(k => k === "raider")) return land.get("raid")!;
  }
  const tag = typeof order === "object" ? Object.keys(order)[0] : order;
  if (tag && land.has(tag)) return land.get(tag)!;
  const pending = v.pending && ("sealed" in v.pending ? v.pending.sealed.step : Object.keys(v.pending)[0]);
  return land.get(pending || v.clock.segment || v.clock.phase) ?? land.get("command")!;
}

export function dutyFor(v: View, order?: Order): Duty {
  return topicFor(v, order)[0];
}

export function windowFor(v: View) {
  return { turn: v.support?.turn ?? v.clock.game_turn, stage: v.support?.stage ?? v.clock.stage };
}

// A pass may accept an engine default or end a decision without acting.
// A sealed submission says nothing about whether any units were committed.
const responses = {
  losses: "Default losses assigned",
  sealed: "Sealed response submitted",
  reaction: "Reaction declined",
  standing: "No retreat ordered",
  beforeAssault: "Retreat window closed",
  fleet: "Fleet strike held",
  harbour: "Default damage allocation accepted",
};
const allowed = new Map<string, Duty>([["Deployment complete", "rear"]]);
for (const label of Object.values(responses)) allowed.set(label, "front");
for (const [duty, subject] of [...support.values(), ...land.values()]) {
  for (const label of [subject, `Pass (${subject})`, `Orders closed (${subject})`, `${subject} deferred`])
    allowed.set(label, duty);
}

function receiptLabel(v: View, order: Order, subject: string): string | null {
  if (typeof order === "object" && "campaign" in order) {
    const id = order.campaign;
    // Shipping menu navigation and tentative quantities do not issue orders.
    if (id === "back" || id.startsWith("ship-") || (id.startsWith("hold-") && id !== "hold-confirm"))
      return null;
    if (id === "end") return `Orders closed (${subject})`;
    if (id === "later" || id === "after-reorganisation") return subject + " deferred";
    return subject;
  }
  const pending = v.support ? null : v.pending;
  if (pending && "sealed" in pending &&
      (order === "pass" || (typeof order === "object" && pending.sealed.step in order)))
    return responses.sealed;
  if (order === "end-segment") return `Orders closed (${subject})`;
  if (order !== "pass") return subject;
  if (pending) {
    if ("losses" in pending) return responses.losses;
    if ("reaction" in pending) return responses.reaction;
    if ("forced-retreat" in pending) return responses.standing;
    if ("retreat-before-assault" in pending) return responses.beforeAssault;
    if ("fleet-strike" in pending) return responses.fleet;
    if ("harbour-damage" in pending) return responses.harbour;
    if ("set-up" in pending) return "Deployment complete";
  }
  return `Pass (${subject})`;
}

const origins = new Set<Origin>(["Human", "Staff", "Computer", "LLM", "Pasted"]);
const limit = 30;

export function cleanJournal(value: unknown): Receipt[] {
  if (!Array.isArray(value)) return [];
  const kept: Receipt[] = [];
  const remaining = { axis: limit, cw: limit };
  for (let i = value.length - 1; i >= 0 && (remaining.axis || remaining.cw); i--) {
    const item = value[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const side: unknown = item.side;
    const { duty, turn, stage, source, label, count = 1 } = item;
    if ((side !== "axis" && side !== "cw") || !remaining[side] ||
        !allowed.has(label) || allowed.get(label) !== duty || !origins.has(source) ||
        !Number.isInteger(turn) || turn < 1 || turn > 111 ||
        !Number.isInteger(stage) || stage < 1 || stage > 3 ||
        !Number.isInteger(count) || count < 1 || count > limit) continue;
    const n = Math.min(count, remaining[side]);
    remaining[side] -= n;
    const next = kept.at(-1);
    if (next && next.side === side && next.turn === turn && next.stage === stage &&
        next.source === source && next.label === label) next.count += n;
    else kept.push({ side, duty, turn, stage, source, label, count: n });
  }
  return kept.reverse();
}

// Called only after acceptance, with the view from before the order.
export function recordOrder(prior: Receipt[], v: View, order: Order, source: Origin): Receipt[] {
  if (!v.to_act) return prior;
  const [duty, subject] = topicFor(v, order);
  const label = receiptLabel(v, order, subject);
  if (!label) return prior;
  return cleanJournal([...prior, { side: v.to_act, duty, ...windowFor(v), source, label }]);
}

export function recordDeployment(prior: Receipt[], v: View): Receipt[] {
  const deployment = { duty: "rear", ...windowFor(v), source: "Staff", label: "Deployment complete" };
  return cleanJournal([...prior, { side: "axis", ...deployment }, { side: "cw", ...deployment }]);
}
