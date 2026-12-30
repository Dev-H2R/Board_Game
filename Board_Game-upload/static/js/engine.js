/* Same rules as game/engine.py, used only when no Python server is reachable
   (for example the single-file play.html). Change both together. */
const LocalEngine = (() => {
  const SIZE = 100, TURBOS = 2, EVERY = 5, COFFEE = 3;
  const BUGS = ["Merge Conflict","Null Pointer","Memory Leak","Infinite Loop","Segfault","Prod Hotfix at 3 AM","Missing Semicolon","Scope Creep"];
  const BOOSTS = ["CI Passed","Found it on Stack Overflow","Clean Refactor","Senior Review","Tests All Green","Good Docs","Cache Hit","Pair Programming"];
  const COLORS = ["#e4572e","#2e86ab","#3b8c5a","#8e5bb5"];
  const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const row = n => Math.floor((n - 1) / 10);

  const col = n => row(n) % 2 ? 9 - (n - 1) % 10 : (n - 1) % 10;

  function makeBoard(occupied = []) {
    const used = new Set([1, SIZE, ...occupied]);
    const pair = () => {
      for (;;) {
        const a = rand(2, 99), b = rand(2, 99), lo = Math.min(a, b), hi = Math.max(a, b);
        const gap = row(hi) - row(lo);
        if (used.has(lo) || used.has(hi) || gap < 1 || gap > 4 || Math.abs(col(hi) - col(lo)) > 3) continue;
        used.add(lo); used.add(hi);
        return [lo, hi];
      }
    };
    const bugs = [], boosts = [], coffee = [];
    for (let i = 0; i < 7; i++) {
      let [lo, hi] = pair(); bugs.push({from: hi, to: lo, name: BUGS[i]});
      [lo, hi] = pair(); boosts.push({from: lo, to: hi, name: BOOSTS[i]});
    }
    while (coffee.length < COFFEE) {
      const n = rand(5, 95);
      if (!used.has(n)) { used.add(n); coffee.push(n); }
    }
    return {bugs, boosts, coffee};
  }

  function newGame(players, chaos) {
    return {
      players: players.map((p, i) => ({name: (p.name || "").trim().slice(0, 14) || `Dev ${i + 1}`,
        bot: !!p.bot, color: COLORS[i], pos: 0, shield: false, turbos: TURBOS})),
      turn: 0, round: 1, sixes: 0, chaos: !!chaos, winner: null, board: makeBoard()
    };
  }

  const refactorIn = s => s.chaos ? EVERY - (s.round - 1) % EVERY : null;

  function playTurn(s, turbo) {
    if (s.winner !== null) throw new Error("Game is already over");
    const idx = s.turn, p = s.players[idx], events = [];
    const rolls = [rand(1, 6)];
    if (turbo && p.turbos > 0) { p.turbos--; rolls.push(rand(1, 6)); }
    const die = Math.max(...rolls);
    events.push({type: "roll", player: idx, value: die, rolls});
    s.sixes = die === 6 ? s.sixes + 1 : 0;
    if (s.sixes === 3) { events.push({type: "burnout", player: idx}); next(s, events); return events; }
    move(s, idx, die, events);
    if (p.pos === SIZE) { s.winner = idx; events.push({type: "win", player: idx}); }
    else if (die === 6) events.push({type: "again", player: idx});
    else next(s, events);
    return events;
  }

  function move(s, idx, die, events) {
    const p = s.players[idx], b = s.board, path = [];
    let pos = p.pos, step = 1;
    for (let i = 0; i < die; i++) { if (pos === SIZE) step = -1; pos += step; path.push(pos); }
    p.pos = pos;
    events.push({type: "move", player: idx, path, bounced: step === -1});
    const bug = b.bugs.find(x => x.from === pos);
    if (bug) {
      if (p.shield) { p.shield = false; events.push({type: "blocked", player: idx, name: bug.name}); }
      else { p.pos = bug.to; events.push({type: "bug", player: idx, ...bug}); }
      return;
    }
    const boost = b.boosts.find(x => x.from === pos);
    if (boost) { p.pos = boost.to; events.push({type: "boost", player: idx, ...boost}); return; }
    if (b.coffee.includes(pos) && !p.shield) { p.shield = true; events.push({type: "coffee", player: idx}); }
  }

  function next(s, events) {
    s.sixes = 0;
    s.turn = (s.turn + 1) % s.players.length;
    if (s.turn === 0) {
      s.round++;
      if (s.chaos && (s.round - 1) % EVERY === 0) {
        s.board = makeBoard(s.players.map(p => p.pos));
        events.push({type: "refactor", board: s.board});
      }
    }
    events.push({type: "turn", player: s.turn});
  }

  /* same maths as game/analyst.py */
  const jumps = b => new Map([...b.bugs, ...b.boosts].map(x => [x.from, x.to]));
  const land = (pos, d, m) => { let t = pos + d; if (t > SIZE) t = 2 * SIZE - t; return m.get(t) ?? t; };

  function finishCurve(start, m) {
    let chances = new Map([[start, 1]]), finished = 0;
    const done = [0];
    for (let t = 0; t < 400 && finished <= .9999; t++) {
      const after = new Map();
      for (const [pos, p] of chances)
        for (let d = 1; d <= 6; d++) {
          const sq = land(pos, d, m);
          if (sq === SIZE) finished += p / 6;
          else after.set(sq, (after.get(sq) || 0) + p / 6);
        }
      chances = after; done.push(finished);
    }
    return done;
  }

  function winOdds(s) {
    const count = s.players.length;
    if (s.winner !== null) return s.players.map((_, i) => i === s.winner ? 1 : 0);
    const m = jumps(s.board), order = s.players.map((_, k) => (s.turn + k) % count);
    const curves = order.map(i => finishCurve(s.players[i].pos, m));
    const length = Math.max(...curves.map(c => c.length));
    curves.forEach(c => { while (c.length < length) c.push(c[c.length - 1]); });
    const odds = Array(count).fill(0);
    for (let t = 1; t < length; t++)
      order.forEach((player, k) => {
        let chance = curves[k][t] - curves[k][t - 1];
        for (let j = 0; j < count; j++) if (j !== k) chance *= 1 - curves[j][j < k ? t : t - 1];
        odds[player] += chance;
      });
    const total = odds.reduce((a, b) => a + b, 0) || 1;
    return odds.map(o => o / total);
  }

  function turboGain(s) {
    const m = jumps(s.board), value = Array(SIZE + 1).fill(0);
    for (let sweep = 0; sweep < 300; sweep++) {
      let biggest = 0;
      for (let pos = SIZE - 1; pos >= 0; pos--) {
        let next = 1;
        for (let d = 1; d <= 6; d++) next += value[land(pos, d, m)] / 6;
        biggest = Math.max(biggest, Math.abs(next - value[pos]));
        value[pos] = next;
      }
      if (biggest < .001) break;
    }
    const pos = s.players[s.turn].pos;
    let gain = 0;
    for (let d = 1; d <= 6; d++) gain += (1 / 6 - (2 * d - 1) / 36) * value[land(pos, d, m)];
    return gain;
  }

  const report = s => ({odds: winOdds(s), turboGain: s.winner === null ? turboGain(s) : 0});

  return {newGame, playTurn, refactorIn, report};
})();
if (typeof module !== "undefined") module.exports = LocalEngine;
