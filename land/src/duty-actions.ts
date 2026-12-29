import { dutyFor, labels, type Duty } from "./role-journal";
import type { TheatreOrder, View } from "./types";

export type DutyAction = { label: string; target: string; option?: string; detail?: string };

const subjects = new Map<string, string>([
  ["training", "training"], ["works", "field works"], ["production", "production"],
  ["replacement", "replacements"], ["drafts", "replacement routes"], ["air-plan", "air assignments"],
  ["strategic-air", "strategic missions"], ["convoys", "naval cargo"], ["axis-rail", "rail routes"],
  ["lanes", "convoy missions"], ["stores", "rations"], ["logistics", "supplies"],
  ["harbour", "harbour works"], ["coastal", "coastal shipping"], ["arrivals", "port deliveries"],
  ["air", "air missions"], ["scramble", "scramble options"], ["truck-repair", "truck repairs"],
  ["convoy", "truck routes"], ["maintenance", "aircraft maintenance"],
]);

function subject(phase: string, cmd: TheatreOrder, role: Duty): string {
  const id = cmd.id;
  if (id.startsWith("airworks.")) return "airfield";
  if (phase === "air" && id.startsWith("recall.")) return "flight recalls";
  if (phase === "air" && id.startsWith("sector.")) return "flight target";
  if (phase === "logistics") {
    if (id.startsWith("draw-") || id === "water-now") return "water";
    if (id.startsWith("mount-") || id.startsWith("attach-")) return "truck use";
    if (id.startsWith("dummy-")) return "dummy dumps";
  }
  if (id.startsWith("facility.")) return "workshops";
  if (id.startsWith("stop.")) return "active projects";
  if (phase === "arrivals") {
    if (id.startsWith("crew.")) return "ground crews";
    if (id.startsWith("divert-")) return "arrival routes";
    if (role === "rear") return "harbour works";
    if (id.startsWith("order-")) return "truck imports";
  }
  if (phase === "convoys") {
    if (role === "air") return "convoy searches";
    if (id.startsWith("lane-")) return "destination ports";
    if (id.startsWith("stage-")) return "sailing stages";
    if (id.startsWith("load-")) return "cargo loads";
    if (id.startsWith("custom-")) return "split cargo";
    if (id.startsWith("dispatch-")) return "shipping plans";
  }
  if (cmd.haul || id.startsWith("run-")) return "truck loads";
  if (id.startsWith("road-")) return "road transport";
  if (id.startsWith("depot-")) return "depots";
  if (id.startsWith("aa.")) return "anti-aircraft plans";
  return subjects.get(phase) ?? "support orders";
}

function shortcut(kind: string, cmd: TheatreOrder, owner?: Duty): DutyAction {
  const hex = cmd.hex && /^[A-E]\d{4}$/.test(cmd.hex) ? cmd.hex : "";
  const label = owner ? labels[owner] + " · Review " + (hex || kind)
    : "Review " + kind + (hex ? " · " + hex : "");
  return { label, target: "support", option: cmd.id, detail: cmd.title };
}

function supportActions(view: View, role: Duty): DutyAction[] {
  const { phase, commands } = view.support!;
  // Pick one example per kind without changing the engine's menu order.
  const best = new Map<string, TheatreOrder>();
  const lead = dutyFor(view) === role;
  let other: { owner: Duty; cmd: TheatreOrder } | undefined;
  for (const cmd of commands) {
    if (/^(end|back|later|after-reorganisation|aa\.done|hold-reset|hold-cancel)$/.test(cmd.id)) continue;
    const owner = dutyFor(view, { campaign: cmd.id });
    if (owner !== role) {
      if (lead && (!other || (cmd.priority ?? 0) > (other.cmd.priority ?? 0))) other = { owner, cmd };
      continue;
    }
    const kind = subject(phase, cmd, role);
    const old = best.get(kind);
    if (!old || (cmd.priority ?? 0) > (old.priority ?? 0)) best.set(kind, cmd);
  }
  // A lead with only deferrals can point to another desk's decision.
  // Never reassign the option or give this fallback to a secondary role.
  if (!best.size && other) return [shortcut(subject(phase, other.cmd, other.owner), other.cmd, other.owner)];
  return [...best].sort((a, b) => (b[1].priority ?? 0) - (a[1].priority ?? 0))
    .slice(0, 3).map(([kind, cmd]) => shortcut(kind, cmd));
}

export function dutyActions(view: View, role: Duty): DutyAction[] {
  const side = view.to_act;
  if (!side || view.over) return [];
  if (view.support) return supportActions(view, role);

  const actions: DutyAction[] = [];
  function add(target: string, label: string) {
    if (actions.length < 3 && !actions.some(a => a.target === target)) actions.push({ label, target });
  }
  const active = dutyFor(view) === role;
  const p = view.pending;
  if (p && "set-up" in p) {
    if (active) add("setup", "Review deployment");
    if (role === "logistics") {
      if (view.starting_options?.length) add("equip-unit", "Review transport");
      if (view.starting_supply_options?.some(d => d.capacity && d.example)) add("form-supply", "Review supply pools");
      if (view.starting_truck_options?.length) add("stage-trucks", "Review starting trucks");
    }
    return actions;
  }
  if (role === "chief" && view.raids?.length && (!p || "retreat-before-assault" in p))
    add("raids", "Review raids");
  if (p) {
    if (!active) return actions;
    if ("sealed" in p) {
      const names = { barrage: "barrage", "gun-positions": "gun positions", "assign-forces": "force assignments" };
      add("sealed-panel", "Review " + names[p.sealed.step]);
    } else {
      const label = "losses" in p ? "Review losses" : "reaction" in p ? "Review reaction"
        : "declare-zoc" in p ? "Review control zones" : "fleet-strike" in p ? "Review fleet strike"
        : "harbour-damage" in p ? "Review ship damage" : "patrol-report" in p ? "Review patrol report"
        : "patrol-loss" in p ? "Review patrol loss" : "Review retreat";
      add("pending", label);
    }
    return actions;
  }

  const { phase, segment } = view.clock;
  if (role === "chief" && view.rommel_return_options?.length) add("rommel-orders", "Review Rommel’s return");
  if (role === "rear") {
    if (view.withdrawal_pick_options?.length) add("withdrawal-panel", "Review withdrawals");
    if (view.substitute_options?.length) add("substitute-panel", "Review substitutes");
    if (view.voluntary_options?.returnable.length) add("voluntary-panel", "Review returning units");
    if (view.parent_shifts?.length) add("formation-changes", "Review transfers");
  }
  if (phase === "organisation" && !view.combined) {
    if (role === "air" && side === "axis") add("convoy-lanes", "Review convoy lanes");
    if (role === "logistics") {
      if (view.truck_release_options?.length) add("find-hq-trucks", "Find HQ trucks");
      if (view.supply_convoys?.[side]?.some(c => !c.eliminated)) add("find-supply-transport", "Find supply trucks");
    }
  }
  if (!active) return actions;
  if (phase === "initiative-declaration") add("initiative-choice", "Review initiative");
  if (phase === "cw-fleet" && view.station_options) add("fleet-panel", "Review ship stations");
  if (phase === "patrol" && view.patrol_options?.length) add("patrol-panel", "Review patrol targets");
  if (phase === "repair" && side === "axis" && (view.tripoli || view.tripoli_tows?.length || view.tripoli_repairs?.length))
    add("tripoli", "Review Tripoli repairs");
  if (segment === "close-assault") {
    if (view.assaults_to_resolve?.length) add("assault-panel", "Review assault targets");
    if (view.anti_armour_releases?.length) add("release-panel", "Review unused fire");
  }
  if (segment === "reserve-release" && Object.values(view.pieces).some(unit => unit.side === side && unit.reserve))
    add("held-reserves", "Review reserves");
  if (segment === "movement") {
    if (view.paused) add("interrupted-march", "Find stopped formation");
    else add("next-formation", "Find next formation");
    add("move-panel", "Review movement");
  }
  if (phase === "rail") add("move-panel", "Review rail routes");
  add("phase-controls", "View phase controls");
  return actions;
}
