import { centre } from "./geom";
import { isHex } from "./map";
import { windowFor, type Duty } from "./role-journal";
import type { Situation, View } from "./types";

export type Coordination = {
  duty: Duty;
  caption: string;
  value: string;
  reason: string;
  hex?: string;
  page: keyof Situation["pages"];
};

// The first two desks are the normal handoffs. Fall back to other recorded
// facts in Land or during deployment, when the field book is unavailable.
const handoffs: Record<Duty, Duty[]> = {
  chief: ["front", "logistics", "air", "rear"],
  logistics: ["front", "rear", "chief", "air"],
  rear: ["logistics", "front", "chief", "air"],
  air: ["front", "logistics", "rear", "chief"],
  front: ["logistics", "air", "rear", "chief"],
};

export function coordination(view: View, duty: Duty, report: Situation | null, selectedHex?: string | null): Coordination[] {
  const side = view.to_act;
  if (!side || view.over) return [];
  const { turn, stage } = windowFor(view);
  const book = report?.side === side && report.turn === turn && report.stage === stage ? report : null;
  const selected = selectedHex && isHex(selectedHex) ? selectedHex : undefined;
  const own = Object.values(view.pieces).flatMap(p => {
    if (p.side !== side || p.hidden || typeof p.location !== "object" || !("hex" in p.location)
      || !isHex(p.location.hex)) return [];
    return [{ ...p, hex: p.location.hex }];
  });
  const troops = own.filter(p => p.kind === "combat" || p.kind === "hq");
  const phase = view.support?.phase ?? view.clock.phase;
  const options = new Map<Duty, Coordination>();
  function offer(signal: Coordination) {
    if (!options.has(signal.duty)) options.set(signal.duty, signal);
  }
  function nearby<T extends { hex: string }>(list: T[]) {
    return list.find(r => r.hex === selected) ?? list.find(r => isHex(r.hex));
  }

  const commands = view.support?.commands ?? [];
  const sea = ["convoys", "coastal", "arrivals", "lanes"].includes(phase);
  const airworks = phase === "works" && duty === "rear"
    ? commands.filter(c => c.id.startsWith("airworks.") && c.hex && isHex(c.hex)) : [];
  const work = airworks.find(c => c.hex === selected) ?? airworks[0];
  if (work?.hex) offer({ duty: "air", page: "air", caption: "Air works", hex: work.hex,
    value: work.title.split(" · ")[0], reason: work.detail || "Check the crew and materials for this construction option." });

  const flags = book?.pages.ground.filter(r => r.alert && troops.some(p => p.id === r.id && p.hex === r.hex)) ?? [];
  const shortages = flags.filter(r => /No ammo|Half rations/.test(r.label));
  const demand = nearby(shortages);
  if (duty === "logistics" && demand) {
    offer({ duty: "front", page: "ground", caption: "Supply warning", hex: demand.hex,
      value: demand.label.includes("No ammo") ? "No ammo" : "Half rations",
      reason: "Check the flagged formation before assigning truck loads." });
  }
  const contact = nearby(troops.filter(p => p.engaged || p.contact).sort((a, b) => Number(b.engaged) - Number(a.engaged)));
  if (contact) {
    offer({ duty: "front", page: "ground", caption: "Forward position", hex: contact.hex,
      value: contact.engaged ? "Engaged" : "In contact",
      reason: duty === "air" ? "Check friendly positions before selecting a ground target."
        : duty === "rear" ? "Compare this position with reserve locations."
        : "Check the route to this formation before committing support." });
  }
  const restricted = demand ?? nearby(flags.filter(r => /Pinned|No move|No assault/.test(r.label)));
  if (restricted) offer({ duty: "front", page: "ground", caption: "Field report", hex: restricted.hex,
    value: restricted.label.startsWith("No move") ? "Unit restricted" : restricted.label.split(" / ")[0],
    reason: restricted.title+" - "+restricted.label+". "+(duty === "air"
      ? "Check the restricted formation when choosing patrol sectors."
      : "Review the restriction before counting on this formation.") });

  const stacks = new Map<string, number>();
  for (const p of troops) if (p.kind === "combat" && !p.attached_to) stacks.set(p.hex, (stacks.get(p.hex) ?? 0) + 1);
  const stack = [...stacks].sort((a, b) => b[1] - a[1])[0];
  if (stack && !selected) offer({ duty: "front", page: "ground", caption: "Combat stack",
    value: stack[1] + (stack[1] === 1 ? " unit" : " units"), hex: stack[0],
    reason: "Check support for this concentration of troops. Attached units are excluded." });
  const here = troops.filter(p => p.hex === selected);
  offer({ duty: "front", page: "ground", caption: here.length ? "Local units" : "Ground units",
    value: here.length ? here.length + " here" : troops.length + " on map", hex: here[0]?.hex,
    reason: "Check combat units and headquarters when setting support priorities." });

  const depot = book?.pages.supplies.find(r => selected && r.hex === selected);
  if (depot) {
    offer({ duty: "logistics", page: "supplies", caption: "Local dump", value: depot.label, hex: depot.hex,
      reason: "Check the mix of fuel, water, ammunition and stores before drawing supplies." });
  }
  // Centre distances only rank visible sites. They cannot establish supply access or flight range.
  const anchor = selected ?? work?.hex ?? contact?.hex ?? restricted?.hex ?? stack?.[0];
  function distance(hex: string) {
    if (!anchor) return 0;
    const [x, y] = centre(anchor), [a, b] = centre(hex);
    return Math.hypot(x - a, y - b);
  }
  const markers = (view.field?.markers ?? []).filter(m => isHex(m.hex)).sort((a, b) => distance(a.hex) - distance(b.hex));
  if (book) {
    const ammo = duty === "front" && (contact || phase === "movement-combat");
    const stock = ammo ? "ammo" : "fuel";
    const dumps = markers.filter(m => m[stock] && m.dump);
    const dump = (duty === "air" && dumps.find(m => m.air)) || dumps[0];
    if (dump) offer({ duty: "logistics", page: "supplies", caption: duty === "air" && dump.air ? "Base dump" : "Supply dump",
      hex: dump.hex, value: dump[stock] + " " + stock, reason: work && work.hex === dump.hex
        ? "Compare the local stocks with the proposed air works."
        : duty === "air" ? "Check fuel at the dump before allocating sorties."
        : "Check the route from this dump before relying on its stock." });
    offer({ duty: "logistics", page: "supplies", caption: "Depot stocks",
      value: ammo ? book.stocks.ammo + " ammo" : book.stocks.fuel + " fuel",
      reason: ammo ? "Check ammunition near the fighting. Depot totals exclude unit loads."
        : "Check fuel distribution before planning transport. Depot totals exclude carried loads." });
    const local = book.pages.air.filter(r => selected && r.hex === selected);
    const squadron = local.find(r => !r.alert) ?? local[0];
    if (squadron) offer({ duty: "air", page: "air", caption: "Local squadron", value: squadron.label,
      hex: squadron.hex, reason: "Check this squadron’s fuel and armament before requesting cover." });
    const base = markers.find(m => m.air);
    if (base) offer({ duty: "air", page: "air", caption: "Air base", value: base.air + " ready", hex: base.hex,
      reason: sea ? "Check aircraft type and range against the convoy lanes."
        : "Check range and assignments before requesting air cover." });
    offer({ duty: "air", page: "air", caption: "Aircraft", value: book.ready + " ready",
      reason: "Check range and mission assignments before relying on air cover." });
  } else if (!view.combined) {
    const supply = nearby(own.filter(p => p.kind === "supply-unit" && p.load));
    if (supply?.load) offer({ duty: "logistics", page: "supplies", caption: "Supply unit",
      value: supply.load.fuel + " fuel", hex: supply.hex, reason: "Check this load against the planned movement." });
  }

  const damage = nearby(book?.pages.works.filter(r => r.alert) ?? []);
  if (damage && !sea) offer({ duty: "rear", page: "works", caption: "Engineering",
    value: damage.title.split(" · ")[0], hex: damage.hex,
    reason: "Check the damage before routing trucks or recovery teams through this hex." });
  if (sea) {
    const port = nearby([...(view.harbours ?? [])].sort((a, b) => Number(b.blocked) - Number(a.blocked) || a.level - b.level));
    if (port) offer({ duty: "rear", page: "works", caption: "Port efficiency", hex: port.hex,
      value: port.level + "/" + port.max, reason: "Check harbour damage before choosing a delivery port." });
    const lanes = side === "axis" ? (view.lanes ?? []).flatMap(l => l.hex && isHex(l.hex) ? [{ ...l, hex: l.hex }] : []) : [];
    const lane = nearby(lanes.filter(l => l.sailing?.length || l.planned?.length)) ?? nearby(lanes);
    if (lane) offer({ duty: "rear", page: "works", caption: "Destination", hex: lane.hex, value: lane.port,
      reason: "Check the receiving port and onward links for lane " + lane.lane + "." });
  }
  const construction = phase === "logistics" && commands.find(c => c.id.startsWith("depot-") && c.hex && isHex(c.hex));
  if (construction && construction.hex) offer({ duty: "rear", page: "works", caption: "Construction",
    value: "Dump option", hex: construction.hex, reason: construction.detail || "Check the stores and builders required here." });
  const projects = Object.entries(view.projects ?? {}).filter(([hex, p]) => p.side === side && isHex(hex));
  offer({ duty: "rear", page: "works", caption: "Construction", value: projects.length + " projects",
    hex: projects.find(([hex]) => hex === selected)?.[0] ?? projects[0]?.[0],
    reason: "Check construction sites when planning transport and engineer support." });

  if (view.initiative) offer({ duty: "chief", page: "ground", caption: "Initiative",
    value: view.initiative === "axis" ? "Axis" : "Commonwealth",
    reason: "Check the declared movement order before timing support." });
  const hqs = troops.filter(p => p.kind === "hq");
  offer({ duty: "chief", page: "ground", caption: "Headquarters", value: hqs.length + " on map",
    hex: nearby(hqs)?.hex, reason: "Check headquarters positions when coordinating formations." });

  const order: Duty[] = work ? ["air", "logistics", "front", "chief"]
    : duty === "logistics" && sea ? ["rear", "air", "front", "chief"]
    : duty === "chief" && view.support?.key === "air"
    ? ["air", "front", "logistics", "rear"] : handoffs[duty];
  return order.flatMap(key => options.get(key) ?? [])
    .sort((a, b) => Number(!!selected && b.hex === selected) - Number(!!selected && a.hex === selected))
    .slice(0, 2);
}
