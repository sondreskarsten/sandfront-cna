import type { LaneRow, TheatrePhase } from "./types";

// Format only what the engine has quoted. A new or unrecognised line can
// hide the gauge but must never invent a capacity or remove a legal order.
export function allowance(lines: string[], turn: number) {
  const summary = lines.find(s => s.startsWith("Turn " + turn + " · "));
  const match = summary?.match(/ · ([\d.]+) t left of ([\d.]+) t$/);
  if (!match) return;
  const left = Number(match[1]), max = Number(match[2]);
  if (!(max > 0 && left >= 0 && left <= max)) return;
  return {left, max, booked: 100 * (max - left) / max};
}

const number = new Intl.NumberFormat("en-US", {maximumFractionDigits: 3});
export function tons(n: number) { return number.format(n) + " t"; }

export function stageRoom(detail?: string) {
  if (!detail?.endsWith(" remaining per stage")) return "Choose";
  const parts = detail.slice(0, -" remaining per stage".length).split(" / ");
  if (!parts.every(p => /^\d+(\.\d+)? t$/.test(p))) return "Choose";
  if (new Set(parts).size===1 && parts.length>1) return tons(parseFloat(parts[0]))+" each";
  return parts.map(s=>number.format(parseFloat(s))).join(" / ")+" t";
}

export function bookedAt(row: LaneRow) {
  const labels = [
    ...new Set(row.sailing?.map(stage => "Sailing · stage " + stage)),
    ...new Set(row.planned?.map(p => "T" + p.turn + " · stage " + p.stage))
  ];
  return labels.join("  /  ");
}

// Navigate the current menu one accepted campaign order at a time. The
// commander and engine own every id, stage, quantity and quoted weight.
export function cargoMenu(phase: TheatrePhase, lanes: LaneRow[]) {
  if (phase.phase !== "convoys" || !lanes.length || lanes.some(l => !l.planned)) return;
  const commands = phase.commands;
  const back = commands.find(c => c.id === "back");
  if (back) {
    const first = commands.find(c => /^(lane|stage|load)-\d+-\d+/.test(c.id));
    if (!first) return;
    const [kind, date, destination, slot] = first.id.split("-");
    const turn = Number(date);
    if (kind === "lane") {
      const options = lanes.flatMap(lane => {
        const order = commands.find(c => c.id === "lane-" + date + "-" + lane.lane);
        return order ? [{lane, order}] : [];
      });
      // Future lane openings can differ from this turn's reference list.
      if (!options.length || options.length !== commands.filter(c => c.id.startsWith("lane-")).length) return;
      return {kind, turn, options, back} as const;
    }
    const lane = lanes.find(l => l.lane === Number(destination));
    if (!lane) return;
    const prefix = kind + "-" + date + "-" + destination + "-";
    if (kind === "stage") {
      const options = commands.filter(c => c.id.startsWith(prefix)).map(order => ({
        order, stage: order.id.slice(prefix.length)
      }));
      return {kind, turn, lane, options, back} as const;
    }
    if (kind === "load") {
      const options = commands.filter(c => c.id.startsWith(prefix + slot + "-"));
      return {kind, turn, lane, stage: slot, options, back} as const;
    }
    return;
  }
  const turns = commands.flatMap(order => {
    const m = order.id.match(/^custom-(\d+)$/);
    if (!m) return [];
    const turn = Number(m[1]);
    return [{order, turn, capacity: allowance(phase.lines, turn)}];
  });
  if (turns.length) return {kind: "split", turns} as const;
}

export type CargoMenu = NonNullable<ReturnType<typeof cargoMenu>>;
