import { describe, expect, it } from "vitest";
import { clockLine, phaseReason, toActLine } from "./clock";
import { formatEvents } from "./format";
import { describeSave } from "./saves";
import { passConsequence } from "./sealed";
import type { View } from "./types";

function view(partial: Partial<View>): View {
  return {
    scenario: "grazianis-offensive",
    rules_commit: "x",
    ruleset: {},
    clock: { game_turn: 1, stage: 1, phase: "initiative-declaration", half: null, segment: null },
    initiative: null,
    player_a: null,
    assaults_to_resolve: [],
    weather: "normal",
    pieces: {},
    pending: null,
    cycle: 0,
    moved: [],
    zoc: {},
    continuing: [],
    shifted: [],
    combat: {},
    over: null,
    to_act: "axis",
    ...partial,
  };
}

describe("top bar lines", () => {
  it("follows §5.2 in Land and §48 in Combined for each half, save and log", () => {
    const phases = [
      ["reserve-designation", "F", "G", "reserve designation"],
      ["movement-combat", "G", "H", "movement and combat"],
      ["truck-convoy", "H", "J", "truck convoy"],
      ["rail", "J", "K", "rail"],
      ["repair", "K", "L", "repair"],
      ["patrol", "L", "M", "patrol"],
    ] as const;
    for (const [phase, land, full, title] of phases) {
      for (const combined of [false,true]) {
        for (const half of ["A","B"] as const) {
          const clock = { game_turn: 1, stage: 3, phase, half, segment: null };
          const label = (combined ? full : land)+" · "+title;
          const line = "Game-Turn 1 · OpStage 3 · "+label+" · Player "+half;
          expect(clockLine(view({clock,combined}))).toBe(line);
          const saved = combined ? {clock,sandfront:{queue:[]}} : {clock};
          expect(describeSave(JSON.stringify(saved))).toBe((combined ? "Combined · " : "")+line);
          const event = { "phase-started": {clock} };
          expect(formatEvents([event],undefined,combined)[0]).toContain(label);
          expect(passConsequence({ok:[event]},id=>id,undefined,combined).text).toContain(label);
        }
      }
    }
  });

  it("lets the active support window take precedence over the paused land clock",()=>{
    for(const [phase,title,expected] of [
      ["air","Land support air","F · Land support air"],
      ["scramble","Scramble","F · Scramble"],
      ["convoy","Truck transport","J · Truck transport"],
      ["coastal","Coastal shipping","J · Coastal shipping"],
      ["truck-repair","Truck repairs","L · Truck repairs"],
      ["convoys","Naval convoys","Naval convoys"],
      ["strategic-air","Strategic air planning","Strategic air planning"]
    ]){
      const support={phase,title,turn:1,stage:1,key:"air",hint:"",rule:"",lines:[],commands:[]};
      const v=view({combined:true,support,clock:{game_turn:1,stage:1,phase:"reserve-designation",half:"A",segment:null}});
      expect(clockLine(v)).toBe("Game-Turn 1 · Stage 1 · "+expected);
    }
  });

  it("translates only native phase references in a refusal",()=>{
    const original="Use phase H after phase G. GT2 stage 3 phase F player B.";
    expect(phaseReason(original)).toBe(original);
    expect(phaseReason(original,true)).toBe("Use phase J after phase H. GT2 stage 3 phase G player B.");
    expect(phaseReason("Phase C, hex C3922, fighter F and Player A",true)).toBe("Phase C, hex C3922, fighter F and Player A");
  });

  it("names the set-up while placements are pending", () => {
    const v = view({ pending: { "set-up": { side: "axis" } } });
    expect(clockLine(v)).toBe("Game-Turn 1 · set-up");
    expect(toActLine(v)).toBe("Axis to act");
  });

  it("spells out stage, phase, half and segment in play", () => {
    const v = view({
      clock: { game_turn: 3, stage: 2, phase: "movement-combat", half: "B", segment: "close-assault" },
      to_act: "cw",
    });
    expect(clockLine(v)).toBe("Game-Turn 3 · OpStage 2 · G · movement and combat · Player B · close assault");
    expect(toActLine(v)).toBe("Commonwealth to act");
  });

  it("labels a deadline by the last completed turn", () => {
    const v = view({ clock: { game_turn: 112, stage: 1, phase: "initiative-declaration", half: null, segment: null },
      over: { axis:null, cw:null, checked:[], unchecked:[] }, to_act: null });
    expect(clockLine(v)).toBe("End of Game-Turn 111 · OpStage 3");
    v.clock = {...v.clock, game_turn:65, stage:2};
    expect(clockLine(v)).toBe("End of Game-Turn 65 · OpStage 1");
  });

  it("says game over when nobody is to act", () => {
    expect(toActLine(view({ to_act: null }))).toBe("Game over");
  });
});
