import { BOX_NAMES, label, offMap } from "./counters";
import { isHex } from "./map";
import { OFF_MAP_PLACES } from "./moves";
import { windowFor } from "./role-journal";
import type { Location, OffMapPlace, Situation, View } from "./types";

// The four western land boxes use five route names (§8.81–85). The other
// boxes are still part of the inventory, even when they contain no counters.
const roadName = (key: OffMapPlace) => OFF_MAP_PLACES.find(p => p.place === key)!.name;

function position(location: Location) {
  if (typeof location === "string") return null;
  if ("hex" in location) return location.hex;
  if ("box" in location) return BOX_NAMES[location.box];
  return null;
}

export function reserveBrief(view: View, report: Situation | null) {
  const side = view.to_act;
  if (!side || view.over) return null;
  const { support, clock, pending } = view;
  const { turn, stage } = windowFor(view);
  const book = report?.side === side && report.turn === turn && report.stage === stage ? report : null;
  const setup = !!pending && "set-up" in pending && pending["set-up"].side === side;
  const own = Object.values(view.pieces).filter(p => p.side === side && !p.hidden);
  const off = offMap(view);
  const boxes = off.boxes.map(({ box, pieces }) => ({
    box, name: BOX_NAMES[box], pieces: pieces.filter(p => p.side === side && !p.hidden),
  }));
  const transit = off.transit.flatMap(p => {
    if (p.side !== side || p.hidden || typeof p.location !== "object" || !("transit" in p.location)) return [];
    const { from, to, done } = p.location.transit;
    return [{ name: label(p).long, route: roadName(from) + " → " + roadName(to), done }];
  });
  const tray = off.tray[side].filter(p => !p.hidden);
  const move = side === "axis" && !support && !pending &&
    (clock.phase === "movement-combat" && clock.segment === "movement" || clock.phase === "truck-convoy");
  const showBoxes = setup && tray.length > 0 || move && own.some(p => {
    if (typeof p.location !== "object" || p.kind === "ship" || p.kind === "blockship") return false;
    if (clock.phase === "truck-convoy" && p.kind !== "ground-support") return false;
    return "transit" in p.location || "box" in p.location && ["tripoli", "tripolitania", "gabes", "tunisia"].includes(p.location.box);
  });

  // The landed flag can clear on movement. These are current markers, not
  // an arrival history. Planned and sailing lanes do not prove delivery.
  const present = own.flatMap(p => {
    const at = position(p.location);
    return at && (p.landed || p.reserve) ? [{ name: label(p).long, at, landed: p.landed, reserve: p.reserve }] : [];
  });
  const sailing = side === "axis" ? (view.lanes ?? []).flatMap(l => [
    ...(l.sailing ?? []).map(s => ({ when: "Sailing · stage " + s, lane: l.lane, port: l.port, hex: l.hex })),
    ...(l.planned ?? []).map(p => ({ when: "Planned · T" + p.turn + " · stage " + p.stage, lane: l.lane, port: l.port, hex: l.hex })),
  ]) : [];
  const received = support?.phase === "convoy" ? (view.field?.markers ?? []).flatMap(m => m.received
    ? [{ hex: m.hex, detail: Object.entries(m.received).map(([k, n]) => n + " " + k).join(" · ") }] : []) : [];
  const spares = !view.combined && setup ? (view.starting_options ?? []).flatMap(row => {
    const p = view.pieces[row.piece];
    return p?.side === side && !p.hidden && position(p.location) === row.hex ?
      [{ name: label(p).long, hex: row.hex, spare: row.spare }] : [];
  }) : [];
  const repaired = Object.entries(view.repaired?.[side] ?? {}).flatMap(([hex, stock]) =>
    Object.entries(stock).map(([weapon, points]) => ({ hex, weapon, points })));
  const production = support?.key === "production" ? support.lines : book?.production;
  return {
    side, turn, stage, setup, boxes, transit, tray, showBoxes, spares, sailing, received, repaired,
    empty: boxes.filter(b => !b.pieces.length).map(b => b.name),
    landed: present.filter(p => p.landed), reserves: present.filter(p => p.reserve),
    tripoli: side === "axis" ? view.tripoli : undefined, production,
    stock: book?.stocks, trucks: book?.trucks,
    offMapDepots: book?.pages.supplies.filter(row => !isHex(row.hex)),
    offMapTransport: book?.pages.transport.filter(row => !isHex(row.hex)),
  };
}
