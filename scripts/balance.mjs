// AI-vs-AI balance report over the prebuilt decks: `npm run balance`.
//   --games N         games per ordered pairing (default 40, 12 pairings)
//   --difficulty D    easy | normal | hard (default normal)
//   --seed N          first seed (default 1)
//   --cards           also win rate of the player who played each card
// Work is split over child processes (half the CPU threads). It measures how
// the AI plays, which is a proxy for human play and not the same thing.
// Normal and Hard have a time budget per turn, so results vary a little.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { build } from 'esbuild';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
const games = Number(arg('games', 40));
const difficulty = arg('difficulty', 'normal');
const seed = Number(arg('seed', 1));
const showCards = process.argv.includes('--cards');
const workers = Math.max(1, Math.min(games, Math.floor(availableParallelism() / 2)));

const worker = `
import { createGame } from './src/model/engine';
import { takeAiTurn } from './src/model/ai';
const [from, step, games, difficulty] = process.argv.slice(2);
const E = ['fuoco', 'acqua', 'natura', 'deserto'];
const out = [];
for (let g = Number(from) - 1; g < Number(games); g += Number(step)) {
  E.forEach((a, i) => E.forEach((b, j) => {
    if (a === b) return;
    const state = createGame([{ name: '0', element: a }, { name: '1', element: b }], (${seed} + g) * 1009 + i * 4 + j);
    const played = [new Set(), new Set()];
    while (state.winner === null && state.turnCount < 200) {
      const me = state.turn;
      state.log.length = 0;
      takeAiTurn(state, difficulty);
      for (const e of state.log) {
        if ((e.key === 'log.summon' || e.key === 'log.playEvent') && e.params.player === String(me)) played[me].add(e.params.card);
      }
    }
    out.push({ a, b, winner: state.winner, turns: state.turnCount, played: played.map((s) => [...s]) });
  }));
}
process.stdout.write(JSON.stringify(out));
`;
const bundle = await build({
  stdin: { contents: worker, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', write: false,
});
const code = bundle.outputFiles[0].text;

const results = (await Promise.all(Array.from({ length: workers }, (_, w) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ['--input-type=module', '-', String(w + 1), String(workers), String(games), difficulty], { stdio: ['pipe', 'pipe', 'inherit'] });
  let text = '';
  child.stdout.on('data', (chunk) => { text += chunk; });
  child.on('error', reject);
  child.on('close', (status) => (status === 0 ? resolve(JSON.parse(text)) : reject(new Error(`worker exited with ${status}`))));
  child.stdin.end(code);
})))).flat();

const pct = (w, n) => `${((100 * w) / Math.max(1, n)).toFixed(1)}%`;
const elements = ['fuoco', 'acqua', 'natura', 'deserto'];
const decided = results.filter((r) => r.winner !== null);
const winnerOf = (r) => (r.winner === 0 ? r.a : r.b);
console.log(`${results.length} games, ${difficulty}, ${results.length - decided.length} without a winner`);
console.log(`first player ${pct(decided.filter((r) => r.winner === 0).length, decided.length)}, average turns ${(results.reduce((s, r) => s + r.turns, 0) / results.length).toFixed(1)}`);
for (const e of elements) {
  const mine = decided.filter((r) => r.a === e || r.b === e);
  const versus = elements.filter((o) => o !== e).map((o) => {
    const duel = mine.filter((r) => r.a === o || r.b === o);
    return `${o} ${pct(duel.filter((r) => winnerOf(r) === e).length, duel.length)}`;
  });
  console.log(`${e.padEnd(8)} ${pct(mine.filter((r) => winnerOf(r) === e).length, mine.length)}   vs ${versus.join(', ')}`);
}
if (showCards) {
  const cards = new Map();
  for (const r of decided) r.played.forEach((ids, side) => ids.forEach((id) => {
    const c = cards.get(id) ?? { n: 0, w: 0 };
    c.n++;
    if (r.winner === side) c.w++;
    cards.set(id, c);
  }));
  for (const [id, c] of [...cards].sort((x, y) => y[1].w / y[1].n - x[1].w / x[1].n)) console.log(`${id.padEnd(18)} ${pct(c.w, c.n).padStart(6)}  (${c.n})`);
}
