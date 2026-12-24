// Repeatable planner matches. Usage: node balance.mjs [games] [first-seed] [self|axis|allies] [stride]
// In axis/allies mode the named side uses the planner and its opponent plays at random.
// Default stride spreads the opening die rolls across the seed space. Use 1 for consecutive seeds.
import './engine.js';
import './advisor.js';
import { performance } from 'node:perf_hooks';
const { Sand, Planner } = globalThis;
const games = Number(process.argv[2] ?? 24);
const first = Number(process.argv[3] ?? 1943);
const mode = process.argv[4] ?? 'self';
const stride = Number(process.argv[5] ?? 1103515245);
if (![games, first, stride].every(n => Number.isInteger(n) && n >= 1 && n <= 2147483647) ||
    games > 100000 || !['self','axis','allies'].includes(mode)) {
  console.error('Usage: node balance.mjs [games] [first-seed] [self|axis|allies] [stride]');
  process.exit(1);
}

const sides = ['axis','allies'];
const summary = Object.fromEntries(sides.map(side => [side, {
  score: 0, unitsLeft: 0, actions: {}, spareCP: 0, activations: 0
}]));
const winners = {}, reasons = {}, lengths = [], times = [];
const count = (hist, key) => { hist[key] = (hist[key] || 0) + 1; };
const average = (sum,n) => Number((sum / (n || 1)).toFixed(2));

for (let i = 0; i < games; i++) {
  const seed = (first - 1 + i * stride) % 2147483647 + 1;
  let s = Sand.newGame(seed);
  let roll = seed ^ 0xABCD1234;
  for (let step = 0; !s.over; ++step) {
    if (step >= 18 * 2 * 8) throw Error('Campaign too long, seed ' + seed);
    const turn = summary[s.side];
    const orders = Sand.legal(s);
    let id;
    if (mode === 'self' || mode === s.side) {
      const start = performance.now();
      id = Planner.choose(s);
      times.push(performance.now() - start);
    } else {
      const options = orders.filter(a => a.kind !== 'end');
      roll = Math.imul(roll, 1664525) + 1013904223 >>> 0;
      id = options[Math.floor(roll / 2**32 * options.length)]?.id ?? 'end';
    }
    const action = orders.find(a => a.id === id);
    if (!action) throw Error('Illegal choice ' + id + ' on seed ' + seed);
    count(turn.actions, action.kind);
    if (action.kind === 'end') {
      turn.spareCP += s.cp;
      turn.activations++;
    }
    s = Sand.apply(s, id);
  }
  count(winners, s.over.winner ?? 'draw');
  count(reasons, s.over.reason.split(' · ')[0]);
  lengths.push(s.turn);
  for (const side of sides) {
    summary[side].score += s.score[side];
    summary[side].unitsLeft += s.units.filter(u => u.side === side).length;
  }
  if (games <= 10) console.log(seed, s.turn, s.score, s.over);
}
for (const row of Object.values(summary)) {
  row.score = average(row.score,games);
  row.unitsLeft = average(row.unitsLeft,games);
  row.spareCP = average(row.spareCP,row.activations);
}
times.sort((a,b) => a-b);
const pct = n => Number((times[Math.floor(n * times.length)] || 0).toFixed(3));
console.log(JSON.stringify({
  mode, games, first, stride, winners, reasons,
  turns: { min: Math.min(...lengths), mean: average(lengths.reduce((a,b) => a+b,0), games), max: Math.max(...lengths) },
  plannerMs: { p50: pct(0.5), p95: pct(0.95), p99: pct(0.99) },
  summary
}, null, 2));
