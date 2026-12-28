import type { PreviewResult, Side, View } from "./types";

export type PassPreview = (side: Side, order: "pass") => Promise<PreviewResult>;
type Checked = { view: View; side: Side; preview: PassPreview; combat: boolean };

// Only a positive §11.0 refusal removes Pass. A hidden roll, another rule
// (including a stacking error), or a failed check keeps both controls.
function mover(view: View): Side | null {
  const side = view.to_act, c = view.clock;
  if (!side || view.over !== null || view.pending !== null || view.support ||
      "masked" in view || "hidden" in view || c.phase !== "movement-combat" || c.segment !== "movement" ||
      !view.player_a || (c.half !== "A" && c.half !== "B") || (side === view.player_a) !== (c.half === "A")) return null;
  return side;
}

export async function checkMovementExit(view: View, preview?: PassPreview): Promise<Checked | null> {
  const side = mover(view);
  if (!side || !preview) return null;
  try {
    const result = await preview(side, "pass");
    if (Object.keys(result).length !== 1 || mover(view) !== side) return null;
    if ("ok" in result && Array.isArray(result.ok)) return { view, side, preview, combat: false };
    if ("illegal" in result && result.illegal.case === "11.0" &&
        typeof result.illegal.reason === "string" && result.illegal.reason &&
        !("masked" in result.illegal) && !("hidden" in result.illegal)) return { view, side, preview, combat: true };
  } catch { /* Unavailable previews leave the ordinary exits in place. */ }
  return null;
}

export function movementExit(checked: Checked | null, view: View, preview?: PassPreview) {
  return checked && checked.view === view && checked.preview === preview && checked.side === mover(view)
    ? checked.combat ? "combat" : "open"
    : null;
}
