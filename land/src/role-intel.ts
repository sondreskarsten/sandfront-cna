import { glyphFor } from "./counters";
import { escortPlan, placeable } from "./prisoners";
import { phaseLetter } from "./clock";
import { isHex } from "./map";
import type { Duty } from "./role-journal";
import type { Side, Situation, SituationRow, View } from "./types";

type Observation = { title: string; detail: string; alert: boolean };
type Site = Observation & { hex: string; more: Observation[] };
type Intel = { metrics: { value: string; label: string }[]; sites: Site[]; focus: string; airCounts?: { ready: number; prep: number } };

const remit: Record<Side, Record<Duty, string>> = {
  axis: {
    chief: "Match the advance from Libya to scenario objectives. Check initiative and exposed headquarters.",
    logistics: "Trace cargo from Mediterranean ports to forward dumps. Check fuel before the next haul.",
    rear: "Plan recovery along the Libyan coast. Check workshops, prisoner guards and reserve positions.",
    air: "Balance convoy cover with support for the army. Check readiness before committing squadrons.",
    front: "Check reactions and interrupted columns before pushing armour beyond its infantry screen.",
  },
  cw: {
    chief: "Weigh the defence of Egypt against a counterstroke. Check initiative, contacts and patrol options.",
    logistics: "Trace supply west from Egypt. Check rail links, truck loads and water at forward dumps.",
    rear: "Protect the Egyptian railhead. Review field works, prisoner guards and replacement reserves.",
    air: "Balance convoy searches with cover for Egypt. Review squadron readiness and mission routes.",
    front: "Check threatened positions and reaction forces before committing armour to a counterattack.",
  },
};

export function roleIntel(view: View, duty: Duty, report: Situation | null, airFilter?: "ready" | "prep", focusHex?: string | null): Intel {
  const side = view.to_act;
  if (!side || view.over) return { metrics: [], sites: [], focus: "No active command." };
  const turn = view.support?.turn ?? view.clock.game_turn;
  const stage = view.support?.stage ?? view.clock.stage;
  const book = report?.side === side && report.turn === turn && report.stage === stage ? report : null;
  const own = Object.values(view.pieces).flatMap(p => {
    if (p.side !== side || p.hidden || typeof p.location !== "object" || !("hex" in p.location)
      || !isHex(p.location.hex) || (p.kind === "commander" && side === "axis" && view.rommel_recalled)) return [];
    return [{ ...p, hex: p.location.hex, title: p.name || p.abbreviation || p.id }];
  });
  const troops = own.filter(p => p.kind === "combat" || p.kind === "hq");
  const contacts = troops.filter(p => p.contact || p.engaged);
  const flags = book?.pages.ground.filter(r => r.alert && troops.some(p => p.id === r.id && p.hex === r.hex)) ?? [];
  let airCounts: Intel["airCounts"];
  let focus = remit[side][duty];
  const metrics: Intel["metrics"] = [];
  function metric(label: string, value?: number | string) {
    metrics.push({ label, value: value?.toLocaleString("en-US") ?? "—" });
  }
  // Rank observations within each hex, then destinations. A warning below
  // the lead entry still marks the whole location for inspection.
  const sites = new Map<string, { item: Observation; rank: number }[]>();
  function add(hex: string, title: string, detail: string, alert = false, rank = alert ? 1 : 0) {
    if (!isHex(hex)) return;
    const items = sites.get(hex) ?? [];
    items.push({ item: { title, detail, alert }, rank });
    sites.set(hex, items);
  }
  function row(r: SituationRow, rank?: number) {
    add(r.hex, r.title, [r.label, r.detail].filter(Boolean).join(" · "), r.alert, rank);
  }
  switch (duty) {
    case "chief": {
      const hqs = own.filter(p => p.kind === "hq" || p.kind === "commander");
      metric("Initiative", view.initiative === "cw" ? "CW" : view.initiative === "axis" ? "Axis" : undefined);
      metric("HQ & leaders", hqs.length);
      metric("Contact / engaged", contacts.length);
      for (const p of hqs) add(p.hex, p.title, p.engaged ? "Engaged" : p.contact ? "In contact" : "Command post", p.contact || p.engaged);
      for (const p of contacts) if (p.kind !== "hq") add(p.hex, p.title, p.engaged ? "Engaged" : "In contact", true);
      const exposed = hqs.filter(p => p.contact || p.engaged);
      if (exposed.length) focus = `Command in contact at ${exposed[0].hex}. Check nearby formations before committing reserves.`;
      else if (view.player_a) focus = `${view.player_a === side ? "Your army moves first" : "The other army moves first"}. Compare contacts with HQ positions.`;
      // Raid order IDs begin with the acting piece's ID (cna-support raids.rs).
      if (!view.support) for (const o of view.raids ?? []) {
        const actor = view.pieces[o.id.split(".")[0]];
        if (o.hex && actor?.side === side && !actor.hidden) add(o.hex, o.title, o.detail ?? "Patrol order");
      }
      break;
    }
    case "logistics": {
      for (const h of view.harbours ?? []) add(h.hex, h.name,
        [`Port ${h.level}/${h.max}`, h.mined && "Mined", h.blocked && "Blocked"].filter(Boolean).join(" · "), true, h.blocked || !h.level ? 5 : 2);
      if (side === "axis") for (const l of view.lanes ?? []) {
        if (l.hex && l.sailing?.length) add(l.hex, l.port, `Lane ${l.lane} · sailing stages ${l.sailing.join(", ")}`, l.attacked);
      }
      if (view.combined || book) {
        metric("Trucks", book?.trucks);
        metric("Depot fuel", book?.stocks.fuel);
        metric("Depot water", book?.stocks.water);

        // Reserve room for a truck location even when many dumps are stocked.
        const dumps = book?.pages.supplies.filter(r => isHex(r.hex)) ?? [];
        const trucks = book?.pages.transport.filter(r => isHex(r.hex)) ?? [];
        const first = dumps.find(d => !sites.has(d.hex));
        for (const d of dumps) add(d.hex, "Dump · " + d.title, d.detail, d.alert, d === first ? 4 : 3);
        const truck = trucks.find(t => !sites.has(t.hex));
        trucks.forEach(r => row(r, r === truck ? 4 : 2));
        const shortage = flags.find(r => /ammo|rations/i.test(r.label));
        if (shortage) focus = `${shortage.hex} · ${shortage.label}. Check truck loads and the route from a dump.`;
        else if (trucks.length && dumps.length) focus = `Compare transport at ${trucks[0].hex} with dump stocks at ${dumps[0].hex} before loading.`;
        flags.filter(r => /ammo|rations|no move/i.test(r.label)).forEach(r => row(r));
      } else {
        const units = own.filter(p => p.kind === "supply-unit");
        const loads = units.flatMap(p => p.load ? [p.load] : []);
        metric("Supply units", units.length);
        metric("Reported fuel", loads.length ? loads.reduce((n, l) => n + l.fuel, 0) : undefined);
        metric("Reported ammo", loads.length ? loads.reduce((n, l) => n + l.ammo, 0) : undefined);
        for (const p of units) add(p.hex, p.title, p.load ? `${p.load.fuel} fuel · ${p.load.ammo} ammo` : "Supply unit");
        for (const c of view.supply_convoys?.[side] ?? []) if (!c.eliminated) {
          add(c.hex, "Truck convoy", `${c.trucks.light} light · ${c.trucks.medium} medium · ${c.trucks.heavy} heavy`);
        }
      }
      break;
    }
    case "rear": {
      const prisoners = Object.entries(view.prisoners?.[side] ?? {});
      const reserves = troops.filter(p => p.reserve);
      const projects = Object.entries(view.projects ?? {}).filter(([, p]) => p.side === side);
      metric("POW points", prisoners.reduce((n, [, count]) => n + count, 0));
      metric("Reserves", reserves.length);
      metric("Projects", view.combined && book?.engineeringProjects == null
        ? undefined : projects.length + (book?.engineeringProjects ?? 0));
      const fresh = new Map(placeable(view).map(g => [g.hex, g.points]));
      let short = 0;
      for (const [hex, n] of prisoners) {
        const plan = escortPlan(view, hex, n);
        if (!plan || !isHex(hex)) continue;
        const arrived = view.marched?.includes(hex);
        const shortage = plan.atCamp === null;
        if (shortage) short++;
        const detail = [`${n} POW points`, fresh.has(hex) && `${fresh.get(hex)} just taken · free placement up to 3 hexes`,
          arrived && "Already marched this phase", !plan.available && "Unguarded",
          `${plan.available}/${plan.needed} guards to march all`,
          shortage && `${plan.needed - plan.available} short`,
          view.combined && `Stores · ${plan.campStores}/stage for prisoners, ${plan.guardStores}/turn for guards`];
        add(hex, "Prisoners", detail.filter(Boolean).join(" · "), shortage || fresh.has(hex), fresh.has(hex) ? 4 : shortage ? 3 : 1);
      }
      if (fresh.size) focus = "Free placement expires with the next other order. Check newly captured prisoners first.";
      else if (short) focus = `${short} location${short === 1 ? "" : "s"} short for a full march. Detail guards in C or ${phaseLetter("truck-convoy", view.combined)}. Keep a guard with prisoners left behind.`;
      else if (reserves.length) focus = `Review ${reserves[0].title} at ${reserves[0].hex} before reserve release.`;
      for (const [hex, wrecks] of Object.entries(view.broken_down ?? {})) {
        const points = wrecks.filter(w => w.side === side).reduce((n, w) => n + w.points, 0);
        if (points) add(hex, "Vehicle recovery", `${points} broken-down points`, true);
      }
      book?.pages.works.forEach(r => row(r, r.label === "Under way" ? 2 : undefined));
      for (const [hex, p] of projects) add(hex, "Construction", `${p.builders.length} builders`);
      for (const p of reserves) add(p.hex, p.title, `Reserve ${p.reserve}`);
      for (const p of own) if (p.kind === "workshop") add(p.hex, p.title, "Workshop");
      break;
    }
    case "air": {
      const support = own.filter(p => p.kind === "ground-support");
      if (book || view.combined) {
        metric("Ready aircraft", book?.ready);
        metric("Aircraft", book?.aircraft);
        metric("Squadrons", book?.pages.air.length);
        if (book) {
          // The field book lists nonempty squadrons and flags exactly those with zero ready aircraft.
          const all = book.pages.air;
          const prep = all.filter(r => r.alert).length;
          airCounts = { ready: all.length - prep, prep };
          const legs = view.support?.routes ?? [];
          if (!airFilter && legs.length) focus = `${legs[0].mission} · ${legs[0].from} → ${legs[0].to}. Check the flight legs before reassigning aircraft.`;
          else if (all.length) focus = airFilter === "prep"
            ? "These squadrons have no ready aircraft. Check their condition before planning cover."
            : `${book.ready} of ${book.aircraft} aircraft ready. Check range and assignments before counting on support.`;
          for (const r of all) {
            if (!airFilter || airFilter === (r.alert ? "prep" : "ready")) row(r, r.alert ? 1 : 3);
          }
        }
        if (airFilter) break;
        for (const r of view.support?.routes ?? []) add(r.to, r.mission, `From ${r.from}`, false, 2);
      } else {
        const aa = troops.filter(p => glyphFor(p.kind, p.unit_type) === "anti-air");
        focus = side === "axis" ? "Review anti-aircraft positions along the Libyan supply route and locate ground support."
          : "Check anti-aircraft positions near Egyptian ports and trace ground support along the coast.";
        metric("Ground support", support.length);
        metric("Anti-air units", aa.length);
        metric("AA in contact", aa.filter(p => p.contact).length);
        for (const p of aa) add(p.hex, p.title, p.contact ? "Anti-air · in contact" : "Anti-air", p.contact);
      }
      for (const p of support) add(p.hex, p.title, p.contact ? "In contact" : "Ground support", p.contact);
      break;
    }
    case "front": {
      const pending = view.support ? null : view.pending;
      const eligible = pending && "reaction" in pending && pending.reaction.side === side ? pending.reaction.eligible : [];
      const reacting = troops.filter(p => eligible.includes(p.id));
      const paused = troops.filter(p => view.paused?.pieces.includes(p.id));
      // StageRecord.fought records sides, never the identities or locations of fighters.
      const { halted, stage_record } = view as View & { halted?: string[]; stage_record?: { fought?: Side[] } };
      const stops = new Set(halted);
      if (stage_record?.fought?.includes(side)) {
        focus = side === "axis" ? "Axis fired anti-armour or fought a close assault this stage. Check halted columns and contacts."
          : "CW fired anti-armour or fought a close assault this stage. Review reactions and the defensive line.";
      }
      if (reacting.length) focus = `Reaction at ${reacting[0].hex}. Check eligible formations before declining.`;
      else if (paused.length && !view.support) focus = `Movement interrupted at ${paused[0].hex}. Check CP spent before continuing.`;
      metric("Contact / engaged", contacts.length);
      if (reacting.length) metric("Reaction", reacting.length);
      else if (paused.length) metric("Interrupted", paused.length);
      else metric("Halted units", troops.filter(p => stops.has(p.id)).length);
      metric("Units with CP spent", troops.filter(p => (p.cp_spent ?? 0) > 0).length);
      if (!view.support) for (const hex of view.assaults_to_resolve) add(hex, "Close assault", "Awaiting resolution", true, 6);
      const moved = new Set(view.moved);
      for (const p of troops.sort((a, b) => (b.cp_spent ?? 0) - (a.cp_spent ?? 0))) {
        const order = reacting.includes(p) ? "Reaction" : paused.includes(p) ? "Interrupted movement" : "";
        const contact = p.engaged ? "Engaged" : p.contact ? "In contact" : "";
        const halt = stops.has(p.id);
        const pinned = view.field?.pins.includes(p.id) || view.combat?.pinned?.includes(p.id);
        const state = [order, contact, halt && "Halted", pinned && "Pinned", moved.has(p.id) && "Moved",
          p.cp_spent != null && `${p.cp_spent} CP spent`].filter(Boolean);
        const rank = order ? 7 : p.engaged ? 5 : contact ? 4 : halt || pinned ? 3 : moved.has(p.id) ? 2 : p.cp_spent ? 1 : 0;
        add(p.hex, p.title, state.join(" · ") || "In position", rank >= 3, rank);
      }
      break;
    }
  }
  // A partner visit can promote an existing visible site, never add one from a marker alone.
  const ranked = [...sites].map(([hex, items]) => {
    items.sort((a, b) => b.rank - a.rank);
    const [{ item, rank }, ...rest] = items;
    const site = { ...item, hex, alert: items.some(i => i.item.alert), more: rest.map(i => i.item) };
    return { site, rank };
  }).sort((a, b) => Number(b.site.hex === focusHex) - Number(a.site.hex === focusHex) || b.rank - a.rank);
  return { metrics, sites: ranked.map(x => x.site), focus, airCounts };
}
