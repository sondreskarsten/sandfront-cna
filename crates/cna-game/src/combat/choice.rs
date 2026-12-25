//! The losing player's choice of the TOE points that absorb damage
//! (14.43, 15.83d), behind the `loss_choices` module. The dice are read
//! first. Where more than one kind of point could absorb them the order
//! that brought the fight on is taken back and held, dice and all, until
//! the loser has answered (`Order::TakeLosses`, or a pass for the
//! engine's own pick); then it is played again on the same dice.

use super::losses::Share;
use super::strength::Part;
use crate::clock::Segment;
use crate::data::Data;
use crate::event::{Event, Illegal};
use crate::order::Order;
use crate::piece::PieceId;
use crate::state::{GameState, Pending};
use cna_data::scenario::Side;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, VecDeque};

/// `points` TOE points of one part of `piece`, each absorbing `rate`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Take {
    pub piece: PieceId,
    /// The weapon entry; none for the ID code's own points.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weapon: Option<String>,
    pub rate: u32,
    pub points: u32,
}

/// What the loser is asked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Ask {
    pub side: Side,
    /// The raw or damage points to absorb.
    pub needed: u32,
    pub options: Vec<Take>,
    /// The most TOE points each piece may lose here.
    pub limits: BTreeMap<PieceId, u32>,
    /// The most halftrack points that may go (E-004), and which options
    /// are halftracks.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub halftracks: Option<(u32, Vec<usize>)>,
    /// The engine's pick, which a pass takes.
    pub usual: Vec<Take>,
}

/// An order held while the loser chooses.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Held {
    pub player: Side,
    pub order: Order,
    /// What was pending when it was given.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pending: Option<Pending>,
    /// The choices made so far, none for a pass.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub answers: Vec<Option<Vec<Take>>>,
}

/// The choices an order is being played with.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Desk {
    pub on: bool,
    pub answers: VecDeque<Option<Vec<Take>>>,
    pub ask: Option<Ask>,
}

impl GameState {
    /// Whether an order now may bring losses to choose between.
    pub(crate) fn losses_may_follow(&self) -> bool {
        self.modules.loss_choices
            && (matches!(self.pending, Some(Pending::ForcedRetreat { .. }))
                || matches!(
                    self.clock.segment,
                    Some(Segment::RetreatBeforeAssault | Segment::ForceAssignment | Segment::AntiArmour | Segment::CloseAssault)
                ))
    }

    /// `player`'s answer to a pending choice of losses: the held order
    /// with it.
    pub(crate) fn answer_losses(&self, player: Side, order: &Order) -> Result<Option<Held>, Illegal> {
        let Some(Pending::Losses { ask, held }) = &self.pending else {
            return Ok(None);
        };
        if player != ask.side {
            return Err(Illegal::new(
                "5.2",
                format!("{player} may not act: waiting on {} at {}", ask.side, self.clock),
            ));
        }
        let answer = match order {
            Order::Pass => None,
            Order::TakeLosses { losses } => {
                ask.check(losses)?;
                Some(losses.clone())
            }
            _ => return Err(self.pending_refusal().expect("pending")),
        };
        let mut held = (**held).clone();
        held.answers.push(answer);
        Ok(Some(held))
    }

    /// The points that may absorb `needed`, when the loser has a choice.
    pub(crate) fn loss_ask(
        &self,
        data: &Data,
        shares: &[Share],
        rate: impl Fn(&PieceId, &Part) -> u32,
        needed: u32,
        halftracks: Option<u32>,
    ) -> Option<Ask> {
        let mut options = Vec::new();
        let mut limits = BTreeMap::new();
        let mut tracks = Vec::new();
        let mut most = 0;
        for share in shares.iter().filter(|s| s.points > 0) {
            let piece = &self.pieces[&share.piece];
            let mut rated: Vec<(u32, u32)> = Vec::new();
            for part in self.parts(data, piece) {
                let r = rate(&share.piece, &part);
                if r == 0 || part.points == 0 || (part.halftrack && halftracks == Some(0)) {
                    continue;
                }
                if part.halftrack && halftracks.is_some() {
                    tracks.push(options.len());
                }
                rated.push((r, part.points));
                options.push(Take {
                    piece: share.piece.clone(),
                    weapon: part.weapon.clone(),
                    rate: r,
                    points: part.points.min(share.points),
                });
            }
            rated.sort_by(|a, b| b.cmp(a));
            let mut left = share.points;
            for (r, n) in rated {
                most += r * n.min(left);
                left -= n.min(left);
            }
            limits.insert(share.piece.clone(), share.points);
        }
        (options.len() > 1 && most > needed).then(|| Ask {
            side: self.pieces[&options[0].piece].side,
            needed,
            options,
            limits,
            halftracks: halftracks.filter(|_| !tracks.is_empty()).map(|n| (n, tracks)),
            usual: Vec::new(),
        })
    }
}

impl Ask {
    fn check(&self, losses: &[Take]) -> Result<(), Illegal> {
        let bad = |why: String| Err(Illegal::new("15.83", why));
        let mut taken: BTreeMap<&PieceId, u32> = BTreeMap::new();
        let mut absorbed = 0;
        let mut tracks = 0;
        let mut seen = Vec::new();
        for t in losses {
            let same = |o: &Take| o.piece == t.piece && o.weapon == t.weapon && o.rate == t.rate;
            let Some(i) = self.options.iter().position(same) else {
                return bad(format!("{} has no such points to lose here", t.piece));
            };
            if seen.contains(&i) || t.points > self.options[i].points {
                return bad(format!("{} may lose at most {} of these points", t.piece, self.options[i].points));
            }
            seen.push(i);
            *taken.entry(&t.piece).or_default() += t.points;
            absorbed += t.rate * t.points;
            if self.halftracks.as_ref().is_some_and(|(_, list)| list.contains(&i)) {
                tracks += t.points;
            }
        }
        if let Some((id, n)) = taken.into_iter().find(|(id, n)| *n > self.limits[*id]) {
            return bad(format!("{id} may lose at most {} points, not {n}", self.limits[id]));
        }
        if self.halftracks.as_ref().is_some_and(|(n, _)| tracks > *n) {
            return bad("no more than two halftrack points go a segment".into());
        }
        if absorbed < self.needed {
            return bad(format!("these points absorb {absorbed} of the {} lost", self.needed));
        }
        Ok(())
    }

    /// What everyone sees when the dice call for a choice.
    pub(crate) fn event(&self) -> Event {
        Event::LossesDue { side: self.side, points: self.needed }
    }
}
