// Deterministic field commander. It uses the public board and legal orders only,
// averaging combat outcomes instead of peeking at the campaign's next die roll.
(() => {
  'use strict';
  const value = { guns: 1.18, armor: 1.15, motor: 1, infantry: 0.93 };
  const sum = (list, score) => list.reduce((n, unit) => n + score(unit), 0);
  const nearest = (list, score) => list.reduce((n, unit) => Math.min(n, score(unit)), 30);
  const health = unit => unit.hp / 10;

  function choose(s) {
    if (s.over) return null;
    const { legal, distance: dist, hexes, supplyMap } = globalThis.Sand;
    const orders = legal(s);
    if (orders.length <= 1) return orders[0]?.id ?? null;
    const side = s.side;
    const friends = s.units.filter(u => u.side === side);
    const enemies = s.units.filter(u => u.side !== side);
    const units = new Map(s.units.map(u => [u.id, u]));
    const at = new Map(s.units.map(u => [u.at, u]));
    const sites = Object.values(hexes).filter(h => h.base || h.vp);
    const home = sites.find(h => h.base === side).id;
    const target = sites.find(h => h.base && h.base !== side).id;
    const supplied = supplyMap(s, side);
    const stock = s.pool[side];
    const ammoPrice = stock.ammo <= 3 ? 2.6 : stock.ammo <= 6 ? 1.5 : 0.7;
    const fuelPrice = stock.fuel <= 4 ? 1.9 : 0.65;
    const gunRange = s.weather === 'Sandstorm' ? 2 : 3;
    const front = nearest(enemies, e => dist(e.at, home));
    const screen = nearest(friends, u => dist(u.at, home));
    const urgent = front <= 3 && front <= screen + 1;
    const range = u => u.type === 'guns' ? gunRange : 1;

    // Expected value of the three equiprobable damage outcomes. A destroyed
    // defender never returns fire, so concentrated attacks pay off quickly.
    function attack(a, u) {
      const e = at.get(a.to);
      const assault = a.kind === 'attack';
      let gain = 0;
      for (const roll of [-1, 0, 1]) {
        const hit = Math.min(e.hp, Math.max(1, a.damage + roll));
        const ret = hit === e.hp ? 0 : a.counter || 0;
        gain += 4.6 * (hit * value[e.type] - (ret ? ret * value[u.type] : 0));
        if (hit === e.hp) {
          gain += 18 * value[e.type];
          if (enemies.length === 1 || (assault && e.at === target)) gain += 500;
          if (assault && hexes[e.at].vp) gain += 10 * hexes[e.at].vp;
        }
        if (ret && ret >= u.hp) gain -= 24;
      }
      const protect = Math.max(0, 4 - dist(home, e.at)) * 3;
      const focus = (10 - e.hp) * 0.6 + hexes[e.at].vp;
      return gain / 3 + protect + focus + (a.kind === 'fire' ? 2 : 0);
    }

    // Position incentives are differences: a formation already covering an
    // objective need not shuffle between two equally attractive hexes.
    const initial = new Map();
    function position(u, tile) {
      const guns = u.type === 'guns';
      const here = hexes[tile];
      const enemyDist = nearest(enemies, e => dist(e.at, tile));
      const support = sum(friends, f => {
        if (f === u) return 0;
        const d = dist(f.at, tile);
        return d <= range(f) ? health(f) : d === 2 ? 0.4 * health(f) : 0;
      });
      const danger = sum(enemies, e => {
        const d = dist(e.at, tile);
        return d <= range(e) ? 0.55 + 0.45 * health(e) : d === 2 ? 0.3 : 0;
      });
      const pressure = Math.max(0, danger - support * 0.48);
      let points = Math.min(2, support) * 1.25;
      points -= pressure * (guns ? 8 : 3) * (1.6 - health(u));
      if (!supplied.has(tile)) points -= guns ? 16 : 9;
      if (enemyDist <= 3) {
        points += here.terrain === 'ridge' ? 2.5 : here.terrain === 'rough' ? 1.1 : 0;
      }
      if (urgent || (front <= 3 && dist(home, u.at) <= 2)) {
        points -= 7 * Math.max(0, dist(home, tile) - (guns ? 0 : 1));
        if (tile === home) points += 12;
      }
      if (guns) {
        // Keep guns behind the line while bringing multiple targets in range.
        points -= Math.max(0, enemyDist - gunRange) * 3.8;
        if (enemyDist <= 1) points -= 13;
        points += Math.min(8, sum(enemies, e => dist(e.at, tile) <= gunRange ? 4 : 0));
      } else {
        const objectives = sites.filter(h => s.owner[h.id] !== side);
        const cost = h => dist(tile, h.id) - (h.base ? 1 : 1.4 * h.vp);
        points -= 2.9 * nearest(objectives, cost);
        points -= 0.9 * dist(tile, target);
        points -= Math.min(6, enemyDist) * 1.1;
        if (here.vp && s.owner[tile] === side && enemyDist <= 2) points += 5 * here.vp;
        if (enemyDist === 1 && s.cp > 1 && stock.ammo > 0) {
          const weakest = nearest(enemies, e => dist(tile, e.at) === 1 ? e.hp : 30);
          points += weakest <= 3 ? 16 : u.type === 'armor' ? 6 : 2;
        }
      }
      return points;
    }

    function utility(a) {
      const u = units.get(a.unit);
      switch (a.kind) {
        case 'move': {
          if (a.to === target) return 1000;
          if (!initial.has(u)) initial.set(u, position(u, u.at));
          const captured = s.owner[a.to] !== side && hexes[a.to].vp;
          const gain = captured ? 11 * captured + 5 : 0;
          return position(u, a.to) - initial.get(u) + gain - 1.4 - (u.dug ? 2 : 0);
        }
        case 'air':
        case 'attack':
        case 'fire':
          return attack(a, u);
        case 'refit': {
          const danger = nearest(enemies, e => dist(e.at, u.at));
          return Math.min(3, 10 - u.hp) * value[u.type] * 3.4 +
                 (danger <= 3 ? 3 : 0) + (u.hp <= 4 ? 4 : 0) -
                 (stock.supply < 4 ? 4 : 0);
        }
        case 'dig': {
          const d = nearest(enemies, e => dist(e.at, u.at));
          return d <= 2 ? 3.1 + hexes[u.at].vp : d === 3 ? 0.75 : -1;
        }
        default: return 0;
      }
    }

    let score = 0, best = 'end';
    for (const a of orders) {
      const points = utility(a) - ammoPrice * (a.ammo || 0) - fuelPrice * (a.fuel || 0);
      if (points > score) { score = points; best = a.id; }
    }
    return best;
  }
  globalThis.Planner = { choose };
})();
