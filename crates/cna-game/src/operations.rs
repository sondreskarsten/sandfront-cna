//! Air and logistics effects applied through normal land-game loss handling.
use crate::{data::Data, event::Event, piece::PieceId, state::{GameState, Modules}};
use cna_data::{cp::Cp, map::HexId};
use serde::{Deserialize,Serialize};
use crate::piece::{PieceKind,Location};
use std::collections::BTreeMap;
#[derive(Debug,Clone,Default,PartialEq,Eq,Deserialize,Serialize)]
pub struct Upgrade {
    pub infantry: bool,
    pub recce: u32,
    /// Anti-tank points held beyond the unit's own (19.8, 19.9).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub guns: BTreeMap<String,u32>,
    /// The CPA of an HQ's guns (19.85).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gun_cpa: Option<i32>,
}
#[derive(Debug,Clone,Default,PartialEq,Eq,Deserialize,Serialize)]
#[serde(default)]
pub struct Theatre {
    pub upgrades: BTreeMap<PieceId,Upgrade>,
    pub roads: BTreeSet<HexId>,
    pub rails: BTreeSet<HexId>,
    pub new_roads: BTreeSet<HexId>,
    pub new_rails: BTreeSet<(HexId,HexId)>,
    pub rested: BTreeSet<PieceId>,
    pub motor_cpa: BTreeMap<PieceId,u32>,
    pub flights: BTreeMap<PieceId,(u8,u8,bool)>,
    /// The game-turn and stage in which a unit last went by sea (30.5).
    #[serde(default,skip_serializing_if="BTreeMap::is_empty")]
    pub sailings: BTreeMap<PieceId,(u8,u8)>,
    /// The game-turn and stage in which commandos last landed (27.74, 27.84).
    #[serde(default,skip_serializing_if="BTreeMap::is_empty")]
    pub landings: BTreeMap<PieceId,(u8,u8)>,
    /// Stages in a row that Layforce opened in Alexandria (27.73).
    #[serde(default,skip_serializing_if="BTreeMap::is_empty")]
    pub berthed: BTreeMap<PieceId,u8>,
    /// Commandos aboard a warship until they land or the OpStage ends (30.36).
    #[serde(default,skip_serializing_if="BTreeMap::is_empty")]
    pub aboard: BTreeMap<PieceId,PieceId>,
    /// Warships that start at Valletta (note of chart 30.6).
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    pub berths: BTreeSet<PieceId>,
}
impl Theatre {
    pub fn empty(&self)->bool{self==&Self::default()}
}
use std::collections::BTreeSet;
use anyhow::{ensure,Result};

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Support {
    pub aims: BTreeMap<cna_data::scenario::Side,BTreeMap<HexId,Vec<String>>>,
    pub temporary_sites: BTreeSet<(cna_data::scenario::Side,HexId)>,
    pub closed_sites: BTreeSet<(cna_data::scenario::Side,HexId)>,
    pub truck_repairs: BTreeSet<cna_data::scenario::Side>,
    pub workers: BTreeSet<PieceId>,
    pub pinned: BTreeSet<PieceId>,
    pub immobile: BTreeSet<PieceId>,
    pub rationed: BTreeSet<PieceId>,
    pub dry_vehicles: BTreeSet<PieceId>,
    pub dry_infantry: BTreeSet<PieceId>,
    pub no_entry: BTreeSet<PieceId>,
    pub pasta: BTreeSet<PieceId>,
    pub armed_dumps: BTreeSet<(cna_data::scenario::Side,HexId)>,
    pub unarmed: BTreeSet<PieceId>,
    pub half_defence: BTreeSet<PieceId>,
    pub no_fuel: BTreeSet<PieceId>,
    pub supplied: BTreeSet<PieceId>,
    pub unused_axis: i32,
    pub unused_cw: i32,
    pub dumps: BTreeSet<HexId>,
    /// Anti-aircraft units that stack free at the air facility of a hex:
    /// one at a landing strip, three at an airfield (9.16).
    pub flak_sites: Vec<(HexId,u32)>,
    /// Truck points in convoy by the hex they stand in (9.29).
    pub convoys: Vec<(cna_data::scenario::Side,HexId,u32)>,
    /// The hexes in which a side has truck points of any line (16.34).
    #[serde(default)]
    pub trucks: BTreeSet<(cna_data::scenario::Side,HexId)>,
    /// Truck points attached to a unit (54.5).
    #[serde(default)]
    pub loads: BTreeMap<PieceId,u32>,
    /// Replacement points by the hex they wait in (20.42).
    pub drafts: Vec<(cna_data::scenario::Side,HexId,u32)>,
    /// The parts of the railway the Axis holds and has rolling stock for,
    /// with the stacking points each carries in a stage (54.41 to 54.44).
    pub axis_rails: Vec<(Vec<HexId>,u32)>,
}

#[derive(Deserialize)]
struct Effect { piece: Option<PieceId>, kind: String, amount: u32, hex: Option<HexId>, weapon: Option<String>, cpa: Option<u32>, side: Option<cna_data::scenario::Side> }

pub(crate) fn initial_morale(data:&Data,p:&mut crate::piece::Piece){
    if p.side==cna_data::scenario::Side::Cw
        && let Some(u)=p.id.unit() && data.oa.untrained(&u) {
        p.morale=data.oa.untrained_morale(&u);
    }
    crate::sheet_notes::untrained_horse(data,p);
}
impl GameState {
    pub fn combined_game(data: &Data, seed: u64) -> Result<Self> {
        let modules=Modules {abstract_supply:false,pre_play_convoys:false, ..Modules::ALL};
        let mut state = Self::with_modules(data,seed,modules)?;
        // The scenario data also contains §32 counters. No abstract loads,
        // dummies, movement payments or naval convoy rolls in this game.
        state.pieces.retain(|_,p| !p.kind.is_supply());
        state.combined=true;
        state.ruleset.r072 = cna_rules::ruleset::R072::NavalConvoy;
        state.command = Some(crate::command::Command::new(data.slug(), seed)?);
        for p in state.pieces.values_mut(){initial_morale(data,p)}
        state.enroll_sabratha(data);
        state.theatre.rails=data.built.railroad_destroyed.clone();
        state.pending=state.next_set_up_with(data);
        if state.pending.is_none() {
            state.start_play(data);
            let actor = state.to_act();
            state.command.as_mut().unwrap().advance(None, state.clock, actor);
        }
        Ok(state)
    }

    pub fn production_room(&self, data:&Data) -> std::collections::BTreeMap<PieceId,u32> {
        if !matches!(self.clock.phase,crate::clock::Phase::Organisation|crate::clock::Phase::InitiativeDeclaration){return Default::default()}
        self.pieces.iter().filter(|(_,p)| p.hex().is_some() && matches!(p.kind,crate::piece::PieceKind::Combat|crate::piece::PieceKind::Hq))
          .map(|(id,p)| (id.clone(), self.coastal_room(p,self.toe_ceiling(data,p).saturating_sub(p.toe+self.held_for(id))))).collect()
    }

    /// Unknown enemy declarations count against a drop. A landing at
    /// a friendly field may take place under enemy control (§42.34).
    pub fn air_landable(&self,data:&Data,id:&PieceId,to:&HexId,drop:bool)->bool{
        let Some(p)=self.pieces.get(id) else{return false};
        let Some(h)=data.map.hex(to) else{return false};
        if !self.combined || p.kind!=PieceKind::Combat || p.toe==0 || p.motorised>0 ||
            self.training_allows(p, false).is_err() ||
            p.hex().is_none_or(|here|here==to) || p.attached_to.is_some() ||
            self.holder(to)==Some(p.side.other()) || h.terrain.name()=="sea" ||
            self.theatre.flights.get(id).is_some_and(|&(t,s,_)| (t,s)==(self.clock.game_turn,self.clock.stage)){
            return false;
        }
        if let Some(u)=p.id.unit() && self.pieces.values().any(|x|x.attached_to.as_ref()==Some(&u)){return false}
        if drop && (cna_data::oa::airborne(id.as_str()).is_none() ||
            !matches!(h.terrain.name(),"clear"|"gravel"|"desert") ||
            self.zoc_at(data,to,p.side)!=crate::zoc::Zoc::Clear){return false}
        let sp=self.own_points(data,p);
        let limit=data.terrain.ceiling(h.terrain.name()).unwrap_or(0).max(self.stack_allowance.get(to).copied().unwrap_or(0));
        self.stacked(data,to)+sp<=limit
    }

    /// The stacking points of a Commonwealth unit and all attached to it, if
    /// they may land from the sea in this hex (30.5): together in one hex, no
    /// CP spent this stage and no lorries carrying them. A unit of no
    /// stacking points takes half a point aboard (54.5).
    pub fn sea_landable(&self,data:&Data,id:&PieceId,to:&HexId)->Option<f64>{
        let p=self.pieces.get(id)?;
        let h=data.map.hex(to)?;
        if p.side==cna_data::scenario::Side::Axis {return self.divertible(data,id,to).then_some(f64::from(self.transport_tenths(data,&[p]))/10.);}
        let from=p.hex()?;
        if !self.combined || p.side!=cna_data::scenario::Side::Cw || from==to || h.terrain.name()=="sea" ||
            self.holder(to)==Some(p.side.other()){return None}
        let party=self.carried(std::slice::from_ref(id)).ok()?;
        let party:Vec<_>=party.iter().map(|x|&self.pieces[x]).collect();
        if !party.iter().all(|x|(x.kind==PieceKind::Hq || x.kind==PieceKind::Combat && x.toe>0) &&
            self.training_allows(x, false).is_ok() &&
            x.hex()==Some(from) && x.cp_spent<=x.cp_barraged && x.motorised==0 && x.reserve.is_none()){return None}
        let size=f64::from(self.transport_tenths(data,&party))/10.;
        let limit=data.terrain.ceiling(h.terrain.name()).unwrap_or(0).max(self.stack_allowance.get(to).copied().unwrap_or(0));
        (self.stacked_with(data,to,&party)<=limit).then_some(size)
    }

    /// 20.15: a reinforcement just landed in Tripoli that may come to a port
    /// of the coast instead: no Commonwealth land combat unit stands at or
    /// west of Mersa Matruh, and the hex can take it.
    fn divertible(&self,data:&Data,id:&PieceId,to:&HexId)->bool{
        use cna_data::scenario::{OffMapBox,Side};
        let p=&self.pieces[id];
        let matruh=HexId::parse("D3714").expect("a printed hex");
        let west=|h:&HexId|h.sheet()<matruh.sheet() || h.sheet()==matruh.sheet() && h.col()<=matruh.col();
        let limit=data.map.hex(to).and_then(|h|data.terrain.ceiling(h.terrain.name())).unwrap_or(0);
        self.combined && p.kind==PieceKind::Combat && p.toe>0 && p.landed && p.cp_spent==Cp::ZERO
            && p.location==Location::Box(OffMapBox::Tripoli)
            && !self.pieces.values().any(|q|q.attached_to==id.unit())
            && self.holder(to)!=Some(Side::Cw)
            && !self.pieces.values().any(|q|q.side==Side::Cw && self.is_combatant(q) && q.hex().is_some_and(west))
            && self.stacked_with(data,to,&[p])<=limit
    }

    pub fn logistics_traits(&self, data:&Data, p:&crate::piece::Piece)->(Option<&'static str>,bool) {
        let cargo=crate::organisation::carriable(p).map(|k|match k {
            cna_rules::supply::Carrying::Gun=>"gun", _=>"infantry"
        });
        (cargo,self.engineer_capable(data,p))
    }
    pub fn raid_allowed(&self,data:&Data,id:&PieceId,cp:Cp)->bool{
        use crate::clock::{Phase,Segment};
        let Some(p)=self.pieces.get(id) else{return false};
        // In a retreat before assault: whether the unit could still leave.
        if self.combined && matches!(self.pending,Some(crate::state::Pending::RetreatBeforeAssault{..})) {
            return self.may_leave(data,id,cp);
        }
        if !self.combined||self.pending.is_some()||self.clock.phase!=Phase::MovementCombat||
            self.phasing()!=Some(p.side)||p.hex().is_none()||
            self.support.pinned.contains(id)||
            self.combat.pinned.contains(id)||p.reserve.is_some()||p.cohesion.collapsed(&self.ruleset){return false}
        if id.as_str()=="unit:cw:sas"{
            return cp==Cp::whole(3) && p.toe>0 && !self.support.immobile.contains(id)
                && self.voluntary_cap(id).is_none_or(|(cap,_,_)|self.cap_spent(id)+cp<=cap)
        }
        p.kind==PieceKind::Raider && self.clock.segment==Some(Segment::Movement) && self.raider_cap(std::slice::from_ref(id),cp).is_ok()
    }
    /// The CP of the cheapest way of a desert raider into a hex, five at
    /// most, the last step into one the enemy may hold (27.42, 27.59);
    /// none for one that waits for its supplies (27.35).
    pub fn raider_way(&self,data:&Data,id:&PieceId,to:&HexId)->Option<Cp>{
        let p=self.pieces.get(id).filter(|p|p.kind==PieceKind::Raider)?;
        let start=p.hex()?.clone();
        if start==*to {return Some(Cp::ZERO)}
        let limit=Cp::whole(5);
        let mut best=BTreeMap::from([(start.clone(),Cp::ZERO)]);
        let mut open=std::collections::BTreeSet::from([(Cp::ZERO,start)]);
        while let Some((cost,at))=open.pop_first(){
            if at==*to {return Some(cost)}
            for next in data.map.neighbours(&at){
                let Ok(step)=self.raid_entry(data,id,&at,&next,next==*to) else{continue};
                let sum=cost+step;
                if sum>limit||best.get(&next).is_some_and(|&b|b<=sum){continue}
                best.insert(next.clone(),sum);
                open.insert((sum,next));
            }
        }
        None
    }
    /// The raiders of a side on the map, seen or not, and their hexes.
    pub fn patrols(&self,side:cna_data::scenario::Side)->Vec<(String,String)>{
        self.pieces.values().filter(|p|p.kind==PieceKind::Raider&&p.side==side)
            .filter_map(|p|Some((p.id.to_string(),p.hex()?.to_string()))).collect()
    }
    /// Whether a raider may be spotted as it enters the hex (27.41).
    pub fn raider_watched(&self,data:&Data,id:&PieceId,h:&HexId)->bool{
        self.pieces.get(id).is_some_and(|p|self.watched_hex(data,h,p.side))
    }
    pub fn raid_guard(&self,data:&Data,h:&HexId,side:cna_data::scenario::Side)->i32{
        let guards:Vec<_>=self.pieces_at(h).into_iter().filter(|p|p.side==side&&self.is_combatant(p)).collect();
        if guards.is_empty(){-1}else{self.raw_defence(data,&guards) as i32}
    }
    pub fn works_allowed(&self,data:&Data,hex:&HexId,side:cna_data::scenario::Side)->bool{
        data.map.hex(hex).is_some() && self.holder(hex)!=Some(side.other())
            && self.zoc_at(data,hex,side)==crate::zoc::Zoc::Clear
    }
    /// Project each source once, using the movement code's strength,
    /// terrain, hexside and weather tests. Keys name the affected army.
    pub fn campaign_zones(&self,data:&Data,side:cna_data::scenario::Side)->(BTreeSet<HexId>,BTreeSet<HexId>){
        let mut declared=BTreeSet::new();
        let mut potential=BTreeSet::new();
        let enemy=side.other();
        let phasing=self.phasing()==Some(enemy);
        let mut stacks=BTreeMap::new();
        for p in self.pieces.values(){
            if p.side==enemy && let Some(h)=p.hex() {stacks.entry(h).or_insert_with(Vec::new).push(p);}
        }
        for (src,stack) in stacks {
            if !phasing&&self.zoc.get(src)==Some(&false){continue}
            if !self.could_exert_with(data,&stack){continue}
            let area=if phasing||self.zoc.get(src)==Some(&true){&mut declared}else{&mut potential};
            for dest in data.map.neighbours(src){
                if self.reaches_with(data,&stack,src,&dest){area.insert(dest);}
            }
        }
        potential.retain(|h|!declared.contains(h));
        (declared,potential)
    }
    /// For a revealed hit, resolve which formation's transport was exposed.
    pub fn barrage_unit(&self,side:cna_data::scenario::Side,target:&PieceId)->Option<PieceId>{
        use crate::blind::Named;
        if !self.combined{return None}
        match self.named(side,target) {
            Named::Unit(id)=>Some(id),
            Named::Blind{unit,..}=>unit,
        }
    }
    pub fn rail_line(&self,data:&Data)->Vec<HexId>{self.railway(data)}
    /// First unfinished edge, tracing the printed path from Alexandria,
    /// including the shared C/D seam. A cut must be restored first.
    pub fn rail_extension(&self,data:&Data)->Option<(HexId,HexId)> {
        use cna_data::map::HexsideFeature::{Railroad,UnfinishedRailroad};
        let route=crate::rail::railway_from(data,&data.map.place("tobruk")?.hex,true);
        for edge in route.windows(2).rev() {
            let (west,east)=(&edge[0],&edge[1]);
            if self.theatre.rails.contains(west)||self.theatre.rails.contains(east){return None}
            let hs=self.hexside(data,west,east)?;
            if hs.has(Railroad){continue}
            if hs.has(UnfinishedRailroad){return Some((west.clone(),east.clone()))}
            return None
        }
        None
    }
    pub fn training_toe(&self,data:&Data,p:&crate::piece::Piece)->u32{self.toe_ceiling(data,p)}
    pub fn infantry_work(&self,data:&Data,p:&crate::piece::Piece)->bool{self.infantry_battalion(data,p)}
    /// Real facilities and routes eligible as named targets in step 2.
    pub(crate) fn site_target(&self,side:cna_data::scenario::Side,id:&PieceId)->Option<(HexId,String)> {
        let (hex,kind)=id.as_str().strip_prefix("site:")?.split_once(':')?;
        let h=HexId::parse(hex).ok()?;
        self.support.aims.get(&side)?.get(&h)?.iter().find(|k|k.as_str()==kind)?;
        Some((h,kind.to_string()))
    }
    pub fn ledger(&mut self, raw:&str) -> Result<()> {
        ensure!(self.combined && !self.modules.abstract_supply,"not a combined campaign");
        self.support=serde_json::from_str(raw)?;
        Ok(())
    }

    pub fn resolve_support(&mut self, data:&Data, raw:&str) -> Result<Vec<Event>> {
        ensure!(self.combined && self.over.is_none(),"campaign is not active");
        let effects:Vec<Effect>=serde_json::from_str(raw)?;
        for e in &effects {
            ensure!(e.amount<=100000,"bad campaign effect");
            if matches!(e.kind.as_str(),"fortification"|"bombed"|"dummy"|"road"|"railroad"|"road-repair"|"rail-repair"|"road-build"|"rail-build"|"stop-work"){
                ensure!(e.kind!="dummy" || e.side.is_some(),"dummy side needed");
                ensure!(e.hex.as_ref().is_some_and(|h|data.map.hex(h).is_some()), "bad works hex");
                continue
            }
            if e.kind=="ground-support" {
                ensure!(e.side.is_some() && e.cpa.is_some_and(|c|matches!(c,20|25|30)) && e.piece.as_ref().is_some_and(|id|id.unit().is_some()
                    && self.pieces.get(id).is_none_or(|p|p.kind==PieceKind::GroundSupport)),"bad ground support unit");
                ensure!(e.hex.as_ref().is_some_and(|h|data.map.hex(h).is_some()) || matches!(e.weapon.as_deref(),Some("Tripoli"|"Tunisia")),"bad ground support place");
                continue
            }
            // A unit that left with the stage (20.8) still gets the point
            // its sixth stage of training earned (17.34).
            let schooled=matches!(e.kind.as_str(),"morale"|"release-training");
            ensure!(e.piece.as_ref().is_some_and(|id|self.pieces.contains_key(id) || schooled && self.withdrawn.contains_key(id)), "bad campaign target");
            ensure!(matches!(e.kind.as_str(),"loss"|"cohesion"|"cp"|"surrender"|"raid"|"raider-enter"|"intercept"|"raider-back"|"lose-raider"|"weapon"|"ship"|"replacement"|"anti-tank-guns"|"motorise"|"airlift"|"airdrop"|"sealift"|"land-commandos"|"return-commandos"|"divert"|"must-leave"|"morale"|"release-training"|"recce-upgrade"|"infantry-upgrade"|"refit"|"rebuild"|"haul-prisoners"|"wreck"|"drive-ground-support"|"dismiss-ground-support"|"marsh"),"unknown effect");
        }
        let marshed: BTreeSet<PieceId> = effects.iter().filter(|e| e.kind=="marsh").filter_map(|e| e.piece.clone()).collect();
        let mut events=Vec::new();
        for e in effects {
            if e.kind=="dummy" {
                self.expose_dummy_tank(e.side.unwrap(),&e.hex.unwrap(),&mut events);
                continue
            }
            if e.kind=="bombed" {
                if self.modules.patrols { self.stage_record.barraged.insert(e.hex.unwrap()); }
                continue
            }
            if e.kind=="fortification" {
                let h=e.hex.unwrap();
                let level=self.fortification_level(data,&h);
                if level>0{ self.fortifications.insert(h,level.saturating_sub(e.amount.min(255) as u8)); }
                continue
            }
            if let Some(h)=&e.hex {
                match e.kind.as_str(){
                    "stop-work"=>{
                        if let Some(p)=self.projects.remove(h){
                            events.push(Event::ConstructionLost{side:p.side,item:p.item,hex:h.clone()});
                        }
                        continue
                    },
                    "road"=>{self.theatre.roads.insert(h.clone()); continue},
                    "railroad"=>{self.theatre.rails.insert(h.clone()); continue},
                    "road-repair"=>{self.theatre.roads.remove(h); continue},
                    "rail-repair"=>{self.theatre.rails.remove(h); continue},
                    "road-build"=>{self.theatre.new_roads.insert(h.clone()); continue},
                    "rail-build"=>{
                        let (west,east)=self.rail_extension(data).ok_or_else(||anyhow::anyhow!("No open railway head"))?;
                        ensure!(h==&west,"Extend the railway in sequence");
                        self.theatre.new_rails.insert(if west<east {(west,east)} else {(east,west)});
                        continue
                    },
                    _=>{}
                }
            }
            let id=e.piece.unwrap();
            if e.kind=="ground-support" {
                use cna_data::scenario::OffMapBox;
                let at=match e.hex {
                    Some(h)=>Location::Hex(h),
                    None=>Location::Box(if e.weapon.as_deref()==Some("Tripoli") {OffMapBox::Tripoli} else {OffMapBox::Tunisia}),
                };
                self.place_ground_support(&id,e.side.unwrap(),e.cpa.unwrap() as i32,at);
                continue
            }
            if matches!(e.kind.as_str(),"drive-ground-support"|"dismiss-ground-support") {
                ensure!(self.pieces[&id].kind==PieceKind::GroundSupport,"Not a ground support unit");
                if e.kind=="dismiss-ground-support" {
                    self.pieces.remove(&id);
                    continue
                }
                let Some(h)=e.hex else {anyhow::bail!("No goal for the ground support unit")};
                events.extend(self.drive_ground_support(data,&id,&h).map_err(|e|anyhow::anyhow!(e.reason))?);
                continue
            }
            if e.kind=="ship" {
                let lost=self.commandos_aboard(&id);
                if self.damage_ship(data,&id,e.amount) {
                    events.extend(lost.into_iter().map(|piece|Event::Eliminated{piece}));
                }
                continue
            }
            if e.kind=="divert" {
                let Some(h)=e.hex else {anyhow::bail!("No landing hex")};
                let party=if self.pieces[&id].side==cna_data::scenario::Side::Cw {
                    ensure!(self.sea_landable(data,&id,&h).is_some(),"Ineligible diversion");
                    self.carried(std::slice::from_ref(&id)).map_err(|e|anyhow::anyhow!(e.reason))?
                } else {
                    ensure!(self.divertible(data,&id,&h),"Ineligible diversion");
                    let p=self.pieces.get_mut(&id).unwrap();
                    p.attached_to=None;
                    p.substitute=false;
                    vec![id]
                };
                ensure!(party.iter().all(|x|self.pieces[x].landed || self.returned.contains(x)),"Not just landed");
                for x in party {
                    self.returned.remove(&x);
                    self.pieces.get_mut(&x).unwrap().location=Location::Hex(h.clone());
                }
                continue
            }
            if e.kind=="rebuild" {
                let Some(h)=e.hex else {anyhow::bail!("No hex to rebuild in")};
                self.rebuild(data,&id,&h)?;
                if e.amount>0 {
                    let side=self.pieces[&id].side;
                    let weapon=e.weapon.as_deref().unwrap_or("Personnel");
                    events.extend(self.absorb_points(data,side,&id,weapon,e.amount,true,false)?);
                }
                continue
            }
            if self.pieces.get(&id).is_some_and(|p|p.hex().is_none()){continue}
            match e.kind.as_str(){
                "airlift"|"airdrop"=>{
                    let Some(h)=e.hex else {anyhow::bail!("No landing hex")};
                    let drop=e.kind=="airdrop";
                    if !self.air_landable(data,&id,&h,drop){continue}
                    let allowance=self.cpa(&self.pieces[&id]).unwrap_or(0);
                    let p=self.pieces.get_mut(&id).unwrap();
                    p.location=Location::Hex(h);
                    p.contact=false;p.engaged=false;
                    if !drop {p.cp_spent=p.cp_spent.max(Cp::whole(allowance));}
                    else {self.charge(&id,Cp::whole(5),false,&mut events);}
                    self.theatre.flights.insert(id,(self.clock.game_turn,self.clock.stage,drop));
                },
                "haul-prisoners"=>{
                    let Some(h)=e.hex else {anyhow::bail!("No hex for the prisoners")};
                    ensure!(data.map.hex(&h).is_some() && self.pieces[&id].guard.is_some(),"bad prisoner transport");
                    let cp=Cp::whole(e.cpa.unwrap_or(0));
                    events.extend(self.haul_prisoners(data,&id,&h,e.amount,cp).map_err(|e|anyhow::anyhow!(e.reason))?);
                }
                "sealift"=>{
                    let Some(h)=e.hex else {anyhow::bail!("No landing hex")};
                    ensure!(self.sea_landable(data,&id,&h).is_some(),"Ineligible sea transfer");
                    let party=self.carried(&[id]).map_err(|e|anyhow::anyhow!(e.reason))?;
                    for x in party {
                        let allowance=self.cpa(&self.pieces[&x]).unwrap_or(0);
                        let p=self.pieces.get_mut(&x).unwrap();
                        p.location=Location::Hex(h.clone());
                        p.contact=false;p.engaged=false;
                        p.cp_spent=Cp::whole(allowance);
                        self.theatre.sailings.insert(x,(self.clock.game_turn,self.clock.stage));
                    }
                },
                "land-commandos"=>{
                    let Some(h)=e.hex else {anyhow::bail!("No landing hex")};
                    let Some(cost)=self.commando_landing(data,&id,&h) else {anyhow::bail!("Ineligible landing")};
                    self.charge(&id,cost,false,&mut events);
                    self.land_commandos(&id,h);
                },
                "return-commandos"=>{
                    ensure!(self.commando_return(&id),"No ship to go aboard");
                    self.return_commandos(&id);
                },
                "motorise"=>{
                    let p=self.pieces.get_mut(&id).unwrap();
                    ensure!(crate::organisation::carriable(p).is_some() &&
                        (e.amount<=p.motorised || (self.clock.phase==crate::clock::Phase::Organisation && e.amount<=p.toe)),
                        "Ineligible motorisation");
                    p.motorised=e.amount;
                    if e.amount==0{self.theatre.motor_cpa.remove(&id);}
                    else if let Some(cpa)=e.cpa {
                        ensure!(matches!(cpa,15|20|25),"Invalid truck CPA");
                        self.theatre.motor_cpa.insert(id,cpa);
                    }
                },
                "refit"=>{self.refit(data,&id,e.amount)?;},
                "recce-upgrade"|"infantry-upgrade"=>{
                    let p=&self.pieces[&id];
                    ensure!(self.clock.phase==crate::clock::Phase::Organisation && p.kind==PieceKind::Combat && p.toe>0,
                        "Upgrades require a deployed formation during organisation.");
                    let room=self.toe_ceiling(data,p).saturating_sub(p.toe+self.held_for(&id));
                    let parent=p.parent.as_ref().map(PieceId::from)
                        .filter(|hq| self.pieces.get(hq).is_some_and(|q|q.hex()==p.hex()));
                    let u=self.theatre.upgrades.entry(id.clone()).or_default();
                    if e.kind=="infantry-upgrade" {
                        ensure!(e.amount==p.toe && !u.infantry && u.recce==0,"Upgrade the whole infantry unit at once.");
                        u.infantry=true;
                    }else{
                        ensure!(e.amount==1 && !u.infantry && u.recce<p.toe+room,"Invalid upgraded point.");
                        u.recce+=1;
                        if room>0 {self.pieces.get_mut(&id).unwrap().toe+=1;}
                    }
                    for i in std::iter::once(id).chain(parent){
                        self.charge(&i,Cp::whole(e.amount.div_ceil(2)),false,&mut events);
                    }
                },
                "morale"|"release-training"=>{
                    use cna_data::scenario::{Status,Side};
                    let p=self.pieces.get_mut(&id).or(self.withdrawn.get_mut(&id)).unwrap();
                    ensure!(p.side==Side::Cw,"Only Commonwealth formations train under 17.3");
                    if e.kind=="morale" {
                        let max=id.unit().and_then(|u|data.oa.morale(&u));
                        ensure!(e.amount==1 && p.morale.zip(max).is_some_and(|(value,limit)|value<limit),"Already at assigned morale");
                        p.morale=p.morale.map(|v|v+1);
                    }
                    if p.status==Some(Status::InTraining) && (e.kind=="release-training" || p.morale==id.unit().and_then(|u|data.oa.morale(&u))){
                        p.status=None;
                    }
                    if p.morale==id.unit().and_then(|u|data.oa.morale(&u)){crate::sheet_notes::trained_horse(data,p);}
                },
                "replacement"=>{
                    let side=self.pieces[&id].side;
                    let weapon=e.weapon.as_deref().unwrap_or("Personnel");
                    events.extend(self.absorb_points(data,side,&id,weapon,e.amount,true,false)?);
                },
                "anti-tank-guns"=>{
                    let side=self.pieces[&id].side;
                    let weapon=e.weapon.as_deref().unwrap_or_default();
                    events.extend(self.absorb_guns(data,side,&id,weapon,e.amount)?);
                },
                "weapon"=>{
                    let mut n=0;
                    while n<e.amount && self.take_loss_entry(&id,e.weapon.as_deref()){n+=1;}
                    self.note_losses(&id,n,&mut events);
                    if n<e.amount{self.take_loss(&id,e.amount-n,&mut events);}
                },
                "loss"=>{self.take_loss(&id,e.amount,&mut events);},
                "cohesion"=>{self.pieces.get_mut(&id).unwrap().cohesion.earn_dp(e.amount);},
                "cp"=>{self.pieces.get_mut(&id).unwrap().cp_spent+=Cp::whole(e.amount);},
                "must-leave"=>{
                    ensure!(self.may_leave(data,&id,Cp::ZERO),"No retreat under way");
                    self.combat.leaving.insert(id);
                }
                "raid"=>{
                    ensure!(self.raid_allowed(data,&id,Cp::whole(e.amount)),"Ineligible raid or insufficient CP");
                    self.charge(&id,Cp::whole(e.amount),false,&mut events);
                    self.pieces.get_mut(&id).unwrap().hidden=false;
                }
                "raider-enter"|"intercept"|"raider-back"=>{
                    let Some(h)=e.hex.clone() else {anyhow::bail!("Raid hex needed")};
                    let way=self.raider_way(data,&id,&h);
                    ensure!(way.is_some(),"No way for the raider");
                    // 27.59: five points for the interception, however far.
                    let cost=if e.kind=="intercept"{Cp::whole(5)}else{way.unwrap()};
                    if self.raider_cap(std::slice::from_ref(&id),cost).is_err(){
                        ensure!(e.kind=="raider-back","The raider has too few CP");
                        continue
                    }
                    self.charge(&id,cost,false,&mut events);
                    let p=self.pieces.get_mut(&id).unwrap();
                    p.location=Location::Hex(h);
                    p.hidden=e.kind!="intercept";
                }
                "lose-raider"=>{
                    ensure!(self.pieces[&id].kind==PieceKind::Raider,"Not a raider");
                    self.lose_raider(&id);
                    // 27.35: without water by the end of the last game-turn.
                    if e.amount>1 {
                        let now=self.clock.game_turn;
                        self.raiders_lost.insert(id.clone(),cna_data::time::GameTime::new(now.saturating_sub(1),3));
                    }
                }
                "wreck"=>{
                    ensure!(self.pieces[&id].kind==PieceKind::Blockship,"Not a wreck");
                    self.remove_blockship(&id,&mut events);
                }
                "surrender"|"marsh"=>{
                    if e.kind=="marsh" && !self.taken_in_marsh(data,&id,&marshed) {continue}
                    let p=&self.pieces[&id];
                    let (Some(h),toe,side)=(p.hex().cloned(),p.toe,p.side.other()) else {continue};
                    let ids=vec![id.clone()];
                    let prisoners=self.prisoner_points(data,&ids);
                    self.take_loss(&id,toe,&mut events);
                    events.push(Event::Surrendered{pieces:ids});
                    self.capture_prisoners(data,side,&h,prisoners,&mut events);
                }
                _=>unreachable!()
            }
        }
        self.pace_all(data);
        Ok(events)
    }
}

impl GameState {
    /// §53.31. An enemy combat unit within three hexes that it can cross,
    /// and no friendly one, takes the men and guns left in a salt marsh.
    fn taken_in_marsh(&self,data:&Data,id:&PieceId,marshed:&BTreeSet<PieceId>)->bool {
        let p=&self.pieces[id];
        let Some(h)=p.hex() else {return false};
        let mut near=BTreeSet::from([h.clone()]);
        for _ in 0..3 {
            let reach: Vec<HexId>=near.iter().flat_map(|at|data.map.neighbours(at).into_iter()
                .filter(|n|self.trace_step(data,cna_rules::movement::Mobility::Foot,&BTreeSet::new(),n,at).is_some()).collect::<Vec<_>>()).collect();
            near.extend(reach);
        }
        let held=|side|self.pieces.values().any(|q|q.side==side && self.is_combatant(q) && !marshed.contains(&q.id) && q.hex().is_some_and(|x|near.contains(x)));
        held(p.side.other()) && !held(p.side)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use cna_data::scenario::Side;

    #[test]
    fn a_unit_landed_at_tripoli_may_come_to_benghazi_while_the_enemy_is_east_of_matruh_20_15() {
        let data=Data::load("operation-crusader").unwrap();
        let mut state=GameState::combined_game(&data,7).unwrap();
        crate::state::test_support::auto_place(&data,&mut state);
        let (benghazi,matruh,east)=(HexId::parse("A4827").unwrap(),HexId::parse("D3714").unwrap(),HexId::parse("D3715").unwrap());
        state.pieces.retain(|_,p|p.side==Side::Axis);
        let id=state.pieces.values().find(|p|p.kind==PieceKind::Combat && p.toe>0 && state.points_of(&data,&benghazi,&[p])==1).unwrap().id.clone();
        state.pieces.retain(|q,p|q==&id || p.hex()!=Some(&benghazi) && p.attached_to!=id.unit());
        let p=state.pieces.get_mut(&id).unwrap();
        p.location=Location::Box(cna_data::scenario::OffMapBox::Tripoli);
        p.landed=true;p.cp_spent=Cp::ZERO;p.attached_to=None;
        assert_eq!(state.sea_landable(&data,&id,&benghazi),Some(1.));
        let mut earlier=state.clone();
        earlier.pieces.get_mut(&id).unwrap().landed=false;
        assert_eq!(earlier.sea_landable(&data,&id,&benghazi),None);
        for (at,answer) in [(&matruh,None),(&east,Some(1.))] {
            let mut state=state.clone();
            let mut foe=state.pieces[&id].clone();
            foe.id=PieceId::from("unit:cw:1-rtr".to_owned());
            foe.side=Side::Cw;
            foe.location=Location::Hex(at.clone());
            state.pieces.insert(foe.id.clone(),foe);
            assert_eq!(state.sea_landable(&data,&id,&benghazi),answer,"{at}");
        }
        let effects=serde_json::json!([{"kind":"divert","piece":id,"amount":1,"hex":"A4827"}]).to_string();
        state.resolve_support(&data,&effects).unwrap();
        assert_eq!(state.pieces[&id].hex(),Some(&benghazi));
    }

    #[test]
    fn an_airfield_takes_three_anti_aircraft_units_free_and_a_strip_one_9_16() {
        let data=Data::load("operation-crusader").unwrap();
        let mut state=GameState::combined_game(&data,7).unwrap();
        crate::state::test_support::auto_place(&data,&mut state);
        let at=HexId::parse("C3721").unwrap();
        let flak:Vec<PieceId>=state.pieces.values().filter(|p|p.kind==PieceKind::Combat && p.nation.zip(p.id_code.as_deref())
            .and_then(|(n,c)|data.chars.row(n,c)).is_some_and(|r|r.unit_type.contains("Anti-air"))
            && !state.pieces.values().any(|q|q.attached_to==p.id.unit())).map(|p|p.id.clone()).take(4).collect();
        assert_eq!(flak.len(),4);
        state.pieces.retain(|id,p|flak.contains(id) || p.hex()!=Some(&at));
        for id in &flak {
            let p=state.pieces.get_mut(id).unwrap();
            p.location=Location::Hex(at.clone());
            p.attached_to=None;
        }
        let whole=state.stacked(&data,&at);
        assert_eq!(whole,4);
        for (free,left) in [(1,3),(3,1)] {
            state.support.flak_sites=vec![(at.clone(),free)];
            assert_eq!(state.stacked(&data,&at),left);
        }
        let mut other=state.clone();
        other.pieces.get_mut(&flak[0]).unwrap().location=Location::Box(cna_data::scenario::OffMapBox::Tripoli);
        assert_eq!(other.stacked(&data,&at),0);
        assert_eq!(other.stacked_with(&data,&at,&[&other.pieces[&flak[0]].clone()]),1);
    }

    #[test]
    fn a_sea_transfer_lands_the_whole_party_at_the_cost_of_its_cpa_30_5() {
        let data=Data::load("operation-crusader").unwrap();
        let mut state=GameState::combined_game(&data,7).unwrap();
        crate::state::test_support::auto_place(&data,&mut state);
        let alexandria=HexId::parse("E3613").unwrap();
        let matruh=HexId::parse("D3714").unwrap();
        state.pieces.retain(|_,p|p.hex()!=Some(&matruh) && p.hex()!=Some(&alexandria));
        let host=state.pieces.values().find(|p|p.side==Side::Cw && p.kind==PieceKind::Hq && state.cpa(p).is_some() &&
            p.id.unit().is_some_and(|u|!state.has_sub_formation(&u) && state.pieces.values().any(|q|q.parent.as_ref()==Some(&u)))).unwrap().id.clone();
        let guest=state.pieces.values().find(|p|p.parent==host.unit() && p.kind==PieceKind::Combat && p.toe>0).unwrap().id.clone();
        for id in [&host,&guest]{
            let p=state.pieces.get_mut(id).unwrap();
            p.location=Location::Hex(alexandria.clone());
            p.attached_to=None;p.cp_spent=Cp::whole(0);p.motorised=0;p.reserve=None;
        }
        state.pieces.retain(|id,p|id==&host || id==&guest || p.attached_to.as_ref().is_none_or(|u|Some(u)!=host.unit().as_ref() && Some(u)!=guest.unit().as_ref()));
        state.pieces.get_mut(&guest).unwrap().attached_to=host.unit();
        assert_eq!(state.sea_landable(&data,&host,&matruh),Some(f64::from(state.points_of(&data,&alexandria,&[&state.pieces[&host],&state.pieces[&guest]]))));
        assert_eq!(state.sea_landable(&data,&guest,&matruh),None);
        assert_eq!(state.sea_landable(&data,&host,&alexandria),None);
        let mut tired=state.clone();
        tired.pieces.get_mut(&guest).unwrap().cp_spent=Cp::whole(1);
        assert_eq!(tired.sea_landable(&data,&host,&matruh),None);
        let mut shelled=state.clone();
        shelled.charge_barraged_hex(&alexandria,&mut Vec::new());
        assert_eq!(shelled.pieces[&host].cp_spent,Cp::whole(3));
        assert!(shelled.sea_landable(&data,&host,&matruh).is_some());
        shelled.charge_combat_hex(&alexandria,Cp::whole(3),&mut Vec::new());
        assert_eq!(shelled.sea_landable(&data,&host,&matruh),None);
        let order=format!(r#"[{{"kind":"sealift","piece":"{host}","hex":"{matruh}","amount":1}}]"#);
        assert!(tired.resolve_support(&data,&order).is_err());
        state.resolve_support(&data,&order).unwrap();
        for id in [&host,&guest]{
            let p=&state.pieces[id];
            assert_eq!(p.hex(),Some(&matruh));
            assert_eq!(p.cp_spent,Cp::whole(state.cpa(p).unwrap()));
        }
        assert_eq!(state.sea_landable(&data,&host,&alexandria),None);
    }

    #[test]
    fn a_company_attached_to_a_battalion_adds_no_size_9_21() {
        use cna_data::characteristics::Equivalent;
        let data=Data::load("operation-crusader").unwrap();
        let mut state=GameState::combined_game(&data,7).unwrap();
        crate::state::test_support::auto_place(&data,&mut state);
        let hex=HexId::parse("D3714").unwrap();
        let find=|size|state.pieces.values().find(|p|p.side==Side::Cw && p.kind==PieceKind::Combat && p.toe>0 &&
            p.equivalent==Some(size) && p.id.unit().is_some()).unwrap().id.clone();
        let (host,guest)=(find(Equivalent::Battalion),find(Equivalent::Company));
        state.pieces.retain(|id,_|id==&host || id==&guest);
        for p in state.pieces.values_mut(){p.location=Location::Hex(hex.clone());p.attached_to=None;}
        let (points,rank)=(state.stacked(&data,&hex),state.size_rank(&data,&host));
        state.pieces.get_mut(&guest).unwrap().attached_to=host.unit();
        assert_eq!(state.stacked(&data,&hex),points);
        assert_eq!(state.size_rank(&data,&host),rank);
        assert_eq!(state.size_rank(&data,&guest),rank);
    }

    #[test]
    fn a_unit_withdrawn_as_its_sixth_stage_of_training_ends_keeps_the_morale_point_17_34_20_8() {
        let data=Data::load("campaign-game").unwrap();
        let mut state=GameState::combined_game(&data,7).unwrap();
        let id=state.pieces.values().find(|p|p.side==Side::Cw && p.id.unit().and_then(|u|data.oa.morale(&u)).is_some_and(|m|m>0)).unwrap().id.clone();
        let mut p=state.pieces.remove(&id).unwrap();
        p.morale=Some(0);
        state.withdrawn.insert(id.clone(),p);
        let order=|kind:&str|format!(r#"[{{"kind":"{kind}","piece":"{id}","amount":1}}]"#);
        state.resolve_support(&data,&order("morale")).unwrap();
        assert_eq!(state.withdrawn[&id].morale,Some(1));
        assert!(state.resolve_support(&data,&order("cp")).is_err());
    }

    #[test]
    fn men_and_guns_that_fall_back_into_a_salt_marsh_leave_their_trucks_53_31() {
        use crate::reach::Purpose;
        let data=Data::load("operation-crusader").unwrap();
        let mut state=GameState::combined_game(&data,7).unwrap();
        crate::state::test_support::auto_place(&data,&mut state);
        let (dry,marsh)=(HexId::parse("C0127").unwrap(),HexId::parse("C0128").unwrap());
        let id=state.pieces.values().find(|p|p.side==Side::Cw && p.kind==PieceKind::Combat && p.toe>0 && p.motorised==0
            && matches!(crate::organisation::carriable(p),Some(cna_rules::supply::Carrying::Infantry)) && state.base_cpa(p).is_some_and(|c|c<=10)).unwrap().id.clone();
        state.pieces.retain(|q,_|*q==id);
        let p=state.pieces.get_mut(&id).unwrap();
        p.motorised=p.toe;
        p.attached_to=None;
        p.location=Location::Hex(dry.clone());
        let go=|purpose|state.plan_with(&data,std::slice::from_ref(&id),&dry,std::slice::from_ref(&marsh),purpose);
        assert_eq!(go(Purpose::Move).unwrap_err().case,"8.4x");
        assert!(go(Purpose::ForcedRetreat).is_ok());
        state.pieces.get_mut(&id).unwrap().location=Location::Hex(marsh.clone());
        let left=|foe:Option<&str>,friend:Option<&str>|{
            let mut s=state.clone();
            for (at,side,name) in [(foe,Side::Axis,"unit:it:1-x"),(friend,Side::Cw,"unit:cw:1-x")] {
                let Some(at)=at else {continue};
                let mut q=s.pieces[&id].clone();
                q.id=PieceId::from(name.to_owned());
                q.side=side;
                q.location=Location::Hex(HexId::parse(at).unwrap());
                s.pieces.insert(q.id.clone(),q);
            }
            let effects=serde_json::json!([{"kind":"marsh","piece":id,"amount":0}]).to_string();
            let events=s.resolve_support(&data,&effects).unwrap();
            events.iter().any(|e|matches!(e,Event::Surrendered{..}))
        };
        assert!(!left(None,None));
        assert!(left(Some("C0126"),None));
        assert!(!left(Some("C0126"),Some("C0127")));
        assert!(!left(Some("C0123"),None));
    }
}
