// The engine's interrupts, one by one (spec, *Interrupts*): what each
// `Pending` variant asks, in words, and the exhaustive switch the
// panels hang off. A new variant in `types.ts` fails `tsc` at the
// `never`, so the panel for it cannot be forgotten.
import { sideName } from "./clock";
import type { Pending, SealedStep, Segment } from "./types";

export type PendingKind = "set-up" | "declare-zoc" | "reaction" | "sealed" | "retreat-before-assault" | "forced-retreat" | "fleet-strike" | "harbour-damage" | "losses" | "patrol-report" | "patrol-loss";

export function pendingKind(p: Pending): PendingKind {
  if ("set-up" in p) return "set-up";
  if ("declare-zoc" in p) return "declare-zoc";
  if ("reaction" in p) return "reaction";
  if ("sealed" in p) return "sealed";
  if ("retreat-before-assault" in p) return "retreat-before-assault";
  if ("forced-retreat" in p) return "forced-retreat";
  if ("fleet-strike" in p) return "fleet-strike";
  if ("harbour-damage" in p) return "harbour-damage";
  if ("losses" in p) return "losses";
  if ("patrol-report" in p) return "patrol-report";
  if ("patrol-loss" in p) return "patrol-loss";
  return unreachable(p);
}

const STEP: Record<SealedStep, string> = { "gun-positions": "gun positions", barrage: "barrage", "assign-forces": "force assignment" };

type Guide = [title: string, hint: string, rule: string];
type Forced = Extract<Pending, { "forced-retreat": unknown }>["forced-retreat"];

/** These orders cannot be priced as the ordinary 10% per missing hex. */
export function retreatException({ reason, hexes }: Pick<Forced, "reason" | "hexes">) {
  if (reason === "rommel-alone") {
    return { rule: "31.0", note: "Rommel risks capture if he stops alone in an enemy zone of control." };
  }
  if (reason === "must-attack") {
    return hexes === 1
      ? { rule: "15.34", note: "Terrain prevents the assault. Retreat one hex if a route is open." }
      : { rule: "10.36", note: "Retreat the full distance. Lose remaining CP and take 3 DP in addition to the route cost." };
  }
}

const sealedGuides: Record<SealedStep, Guide> = {
  "gun-positions": ["Position guns", "Tick the guns to send forward. Unticked guns stay back. Seal your choice.", "12.1"],
  barrage: ["Plan the barrage", "Add fire for each target. Seal an empty plan to hold fire.", "12.2"],
  "assign-forces": ["Commit forces", "Divide strength between anti-armour fire and close assault, then seal your choices.", "14.12"],
};

/** The shared map and orders guide. Use the current question, even when
 * the clock still names the other player's movement or assault segment. */
export function pendingGuide(p: Pending, segment: Segment | null): Guide {
  if ("set-up" in p) return ["Deploy forces", "Choose a unit and a highlighted hex, or auto-deploy the remaining forces.", "59.2"];
  if ("declare-zoc" in p) {
    const { hexes, at_start } = p["declare-zoc"];
    const title = hexes.length === 1 ? `Control at ${hexes[0]}` : "Zones of control";
    const situation = at_start ? "Enemy units start adjacent." : "Enemy move paused.";
    return [title, `${situation} Clear ${hexes.length === 1 ? "the box" : "boxes"} to withhold control, then choose Declare.`, "10.16"];
  }
  if ("reaction" in p) {
    const n = p.reaction.eligible.length;
    return ["React to movement", n === 0 ? "No units can react. Pass to continue."
      : `Tick ${n === 1 ? "the unit" : "units from one stack"} and pick a shaded hex, or pass to stay put.`, "8.5"];
  }
  if ("sealed" in p) return sealedGuides[p.sealed.step];
  if ("retreat-before-assault" in p) return ["Before the assault", "Select a stack and a shaded hex to pull back. Pass to finish retreats.", "13.2"];
  if ("forced-retreat" in p) {
    const n = p["forced-retreat"].hexes, special = retreatException(p["forced-retreat"]);
    const title = `Retreat ${n} ${n === 1 ? "hex" : "hexes"}`;
    if (special) return [title, special.note, special.rule];
    return [title, "Choose a shaded destination. Check the cost of stopping short or standing before you decide.", "15.82"];
  }
  if ("fleet-strike" in p) return ["Strike the fleet", "Attack ships in Alexandria harbour now or save the strike for later.", "32.73"];
  if ("harbour-damage" in p) {
    const { points, strike } = p["harbour-damage"];
    return ["Hits at Alexandria", `Spread ${points} damage across the ships. Each ship can take up to its gun count.`, strike ? "32.74" : "30.46"];
  }
  if ("losses" in p) return ["Allocate losses", `Remove enough strength to absorb ${p.losses.ask.needed} damage. Check the points left before confirming.`,
    segment === "anti-armour" ? "14.43" : "15.83"];
  if ("patrol-report" in p) return [`Patrol at ${p["patrol-report"].report.target}`, "Choose which units to report and give each strength within two points of its actual value.", "16.51"];
  if ("patrol-loss" in p) return [`Patrol at ${p["patrol-loss"].report.target}`, "Choose the unit that takes the patrol loss.", "16.34"];
  return unreachable(p);
}

/** The panel's heading for a pending. */
export function pendingTitle(p: Pending): string {
  if ("set-up" in p) return `Set-up · ${sideName(p["set-up"].side)}`;
  if ("declare-zoc" in p) return `ZOC declaration · ${sideName(p["declare-zoc"].side)}`;
  if ("reaction" in p) return `Reaction · ${sideName(p.reaction.side)}`;
  if ("sealed" in p) return `Sealed ${STEP[p.sealed.step]} · ${sideName(p.sealed.waiting[0] ?? null)}`;
  if ("retreat-before-assault" in p) return `Retreat before assault · ${sideName(p["retreat-before-assault"].side)}`;
  if ("forced-retreat" in p) return `Forced retreat · ${sideName(p["forced-retreat"].side)}`;
  if ("fleet-strike" in p) return `Strike on the fleet · ${sideName(p["fleet-strike"].side)}`;
  if ("harbour-damage" in p) return `Damage in Alexandria · ${sideName(p["harbour-damage"].side)}`;
  if ("losses" in p) return `Losses · ${sideName(p.losses.ask.side)}`;
  if ("patrol-report" in p) return `Answer to a patrol · ${sideName(p["patrol-report"].side)}`;
  if ("patrol-loss" in p) return `Loss to a patrol · ${sideName(p["patrol-loss"].side)}`;
  return unreachable(p);
}

/** The ZOC question, in words. */
export function zocQuestion(p: { hexes: string[]; at_start: boolean }): string {
  const n = p.hexes.length;
  const these = n === 1 ? "this hex of yours exerts" : `which of these ${n} hexes of yours exert`;
  return p.at_start
    ? `The movement segment opens with enemy units next to you: say whether ${these} a zone of control (10.16).`
    : `An enemy stack is about to move next to you: say whether ${these} a zone of control (10.16).`;
}

function unreachable(p: never): never {
  throw new Error(`unknown pending ${JSON.stringify(p)}`);
}
