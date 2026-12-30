/* Ship It! front end: draws the board, plays events, spins the board. */
const $ = id => document.getElementById(id);
const COLORS = ["#e4572e", "#2e86ab", "#3b8c5a", "#8e5bb5"];
const wait = ms => new Promise(r => setTimeout(r, ms));
const spinner = $("spinner"), TILT = 16;

let game = null;        // {id, state, refactorIn}
let view = [];          // token positions currently on screen
let busy = false;
let session = 0;        // bumps on New game, so old animations stop
let useServer = location.protocol.startsWith("http");

/* ---------- talking to Python (with offline fallback) ---------- */
async function post(url, body) {
  const res = await fetch(url, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
  const data = await res.json();                  // throws if this is not our server
  if (!res.ok) throw Object.assign(new Error(data.error), {fromServer: true});
  return data;
}

async function startGame(players, chaos) {
  if (useServer) {
    try { return await post("api/new", {players, chaos}); }
    catch (e) { if (e.fromServer) throw e; useServer = false; }
  }
  const state = LocalEngine.newGame(players, chaos);
  return {id: "local", state, events: [], refactorIn: LocalEngine.refactorIn(state), ...LocalEngine.report(state)};
}

async function rollTurn(turbo) {
  if (game.id !== "local") return post("api/roll", {id: game.id, turbo});
  const state = structuredClone(game.state);
  const events = LocalEngine.playTurn(state, turbo);
  return {id: "local", state, events, refactorIn: LocalEngine.refactorIn(state), ...LocalEngine.report(state)};
}

/* ---------- board drawing ---------- */
function xy(n) {                       // square number -> centre in 0..1000
  const r = Math.floor((n - 1) / 10), c = (n - 1) % 10;
  return {x: (r % 2 ? 9 - c : c) * 100 + 50, y: (9 - r) * 100 + 50};
}

function drawGrid(board) {
  let html = "";
  for (let y = 9; y >= 0; y--) for (let x = 0; x < 10; x++) {
    const n = y * 10 + (y % 2 ? 10 - x : x + 1);
    const coffee = board && board.coffee.includes(n);
    html += `<div class="cell${(x + y) % 2 ? " alt" : ""}${coffee ? " coffee" : ""}${n === 100 ? " goal" : ""}">${n}${coffee ? " ☕" : ""}</div>`;
  }
  $("grid").innerHTML = html;
}

function ladder(b) {
  const a = xy(b.from), z = xy(b.to), len = Math.hypot(z.x - a.x, z.y - a.y);
  const nx = -(z.y - a.y) / len * 19, ny = (z.x - a.x) / len * 19;
  const line = (x1, y1, x2, y2, w) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1f2433" stroke-width="${w + 5}" stroke-linecap="round"/>` +
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#3b8c5a" stroke-width="${w}" stroke-linecap="round"/>`;
  let out = "";
  for (let d = 26; d < len - 14; d += 34) {
    const px = a.x + (z.x - a.x) * d / len, py = a.y + (z.y - a.y) * d / len;
    out += line(px + nx, py + ny, px - nx, py - ny, 6);
  }
  out += line(a.x + nx, a.y + ny, z.x + nx, z.y + ny, 9) + line(a.x - nx, a.y - ny, z.x - nx, z.y - ny, 9);
  return `<g opacity=".92"><title>${b.name}: ${b.from} to ${b.to}</title>${out}</g>`;
}

function snake(b, i) {
  const h = xy(b.from), t = xy(b.to), dx = t.x - h.x, dy = t.y - h.y, len = Math.hypot(dx, dy);
  const nx = -dy / len, ny = dx / len, waves = Math.max(2, Math.round(len / 130));
  const pts = [];
  for (let s = 0; s <= 40; s++) {
    const u = s / 40, off = Math.sin(u * Math.PI * waves) * 24 * (i % 2 ? 1 : -1);
    pts.push({x: h.x + dx * u + nx * off, y: h.y + dy * u + ny * off});
  }
  const fill = ["#e4572e", "#c8406a", "#d9772b", "#b23a3a"][i % 4];
  let body = "";
  // two passes: dark outline first, colour on top; each segment thinner toward the tail
  for (const [color, extra] of [["#1f2433", 7], [fill, 0]])
    for (let s = 0; s < 40; s++)
      body += `<line x1="${pts[s].x}" y1="${pts[s].y}" x2="${pts[s + 1].x}" y2="${pts[s + 1].y}" stroke="${color}" stroke-width="${24 - s * .48 + extra}" stroke-linecap="round"/>`;
  for (let s = 4; s < 38; s += 4) body += `<circle cx="${pts[s].x}" cy="${pts[s].y}" r="${5 - s / 12}" fill="#f2b134"/>`;
  const ang = Math.atan2(h.y - pts[2].y, h.x - pts[2].x) * 180 / Math.PI;
  const head = `<g transform="translate(${h.x} ${h.y}) rotate(${ang})">
    <path d="M20 0 L38 0 L46 -7 M38 0 L46 7" stroke="#c4161c" stroke-width="4" fill="none"/>
    <ellipse rx="27" ry="21" fill="${fill}" stroke="#1f2433" stroke-width="5"/>
    <circle cx="8" cy="-9" r="7" fill="#fff"/><circle cx="8" cy="9" r="7" fill="#fff"/>
    <circle cx="10" cy="-9" r="3.5" fill="#1f2433"/><circle cx="10" cy="9" r="3.5" fill="#1f2433"/></g>`;
  return `<g opacity=".94"><title>${b.name}: ${b.from} to ${b.to}</title>${body}${head}</g>`;
}

function drawBoard(board) {
  drawGrid(board);
  $("art").innerHTML = board.boosts.map(ladder).join("") + board.bugs.map(snake).join("");
}

function placeTokens() {
  game.state.players.forEach((p, i) => {
    let el = $("tok" + i);
    if (!el) {
      el = document.createElement("div");
      el.id = "tok" + i; el.className = "token"; el.style.background = p.color;
      el.textContent = (p.name[0] || "?").toUpperCase();
      $("tokens").append(el);
    }
    const n = view[i];
    let x = 40 + i * 55, y = 975;                     // start line, inside square 1 row
    if (n > 0) {
      const c = xy(n), crowd = view.filter(v => v === n).length > 1;
      x = c.x + (crowd ? (i % 2 ? 22 : -22) : 0);
      y = c.y + (crowd ? (i > 1 ? 22 : -22) : 0);
    }
    el.style.left = x / 10 + "%"; el.style.top = y / 10 + "%";
    el.classList.toggle("active", i === game.state.turn && !busy);
    el.classList.toggle("shield", p.shield);
  });
}

/* ---------- the 360 spin and drag to rotate ---------- */
let angle = 0, drag = null;
const pose = (z, scale = 1) => `rotateX(${TILT}deg) rotateZ(${z}deg) scale(${scale})`;

async function spin() {
  const from = angle % 360;
  angle = 0; spinner.style.transform = "";
  if (!$("spin").checked) return;
  Sound.spin();
  spinner.animate(
    [{transform: pose(from)}, {transform: pose(180, .7)}, {transform: pose(360)}],
    {duration: 1200, easing: "ease-in-out"});
  await wait(1220);      // a timer, so a background tab can't stall the game
}

spinner.addEventListener("pointerdown", e => {
  spinner.setPointerCapture(e.pointerId);
  drag = {start: pointerAngle(e), base: angle};
});
spinner.addEventListener("pointermove", e => {
  if (!drag) return;
  angle = drag.base + pointerAngle(e) - drag.start;
  spinner.style.transform = pose(angle, .75);
});
["pointerup", "pointercancel"].forEach(t => spinner.addEventListener(t, () => {
  if (drag) spinner.style.transform = pose(angle);
  drag = null;
}));
spinner.addEventListener("dblclick", () => { angle = 0; spinner.style.transform = ""; });
function pointerAngle(e) {
  const r = spinner.parentElement.getBoundingClientRect();
  return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI;
}

/* ---------- dice ---------- */
const PIPS = {1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9]};
const FACES = {1: "", 6: "rotateY(180deg)", 2: "rotateY(90deg)", 5: "rotateY(-90deg)", 3: "rotateX(90deg)", 4: "rotateX(-90deg)"};
for (const [v, t] of Object.entries(FACES)) {
  const f = document.createElement("span");
  f.className = "face"; f.style.transform = `${t} translateZ(37px)`;
  f.innerHTML = PIPS[v].map(p => `<b style="grid-area:${Math.ceil(p / 3)}/${(p - 1) % 3 + 1}"></b>`).join("");
  $("cube").append(f);
}
let turns = 0;
async function showDie(v) {
  turns++;
  const show = {1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0]}[v];
  $("cube").style.transform = `rotateX(${show[0] + 360 * turns}deg) rotateY(${show[1] + 360 * turns}deg)`;
  Sound.dice();
  await wait(850);
}

/* ---------- sound helpers, toast, log ---------- */
const panOf = n => n > 0 ? (xy(n).x - 500) / 500 : -1;     // left of board = left ear
function drawEq() {
  const node = Sound.analyser(), pen = $("eq").getContext("2d");
  pen.clearRect(0, 0, 300, 34);
  if (node) {
    const data = new Uint8Array(node.frequencyBinCount);
    node.getByteFrequencyData(data);
    data.forEach((v, i) => { pen.fillStyle = COLORS[i % 4]; pen.fillRect(i * 9.4, 34 - v / 7.5, 7, v / 7.5); });
  }
  requestAnimationFrame(drawEq);
}
let toastTimer;
function toast(text) {
  $("toast").textContent = text; $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 1400);
}
function log(text) {
  const li = document.createElement("li");
  li.textContent = "> " + text;
  $("log").prepend(li);
}

/* ---------- panel ---------- */
function renderHud() {
  const s = game.state, me = s.players[s.turn];
  $("roundText").textContent = "Round " + s.round;
  $("refactorText").textContent = game.refactorIn === null ? "Classic mode" : `Refactor in ${game.refactorIn} round${game.refactorIn > 1 ? "s" : ""}`;
  $("scores").replaceChildren(...s.players.map((p, i) => {
    const li = document.createElement("li");
    li.style.setProperty("--c", p.color);
    if (i === s.turn) li.className = "now";
    const odds = Math.round(game.odds[i] * 100);
    li.style.setProperty("--odds", odds + "%");
    const a = document.createElement("span"), b = document.createElement("span");
    a.textContent = p.name + (p.bot ? " (bot)" : "") + (p.shield ? " 🛡️" : "");
    b.textContent = `sq ${view[i]} · ⚡${p.turbos} · ${odds}%`;
    li.append(a, b);
    return li;
  }));
  $("turnText").textContent = s.winner !== null ? `${s.players[s.winner].name} shipped!` : `${me.name}'s turn`;
  const locked = busy || me.bot || s.winner !== null;
  $("rollBtn").disabled = $("die").disabled = locked;
  $("turbo").disabled = locked || me.turbos === 0;
  $("turboText").textContent = `Turbo (${me.turbos} left)`;
  Sound.setHeat(Math.max(...s.players.map(p => p.pos)) / 100);
  placeTokens();
}

/* ---------- playing one turn ---------- */
async function takeTurn() {
  if (busy || !game || game.state.winner !== null) return;
  busy = true;
  const mine = session, me = game.state.players[game.state.turn];
  const turbo = me.bot ? me.turbos > 0 && game.turboGain > 1 : $("turbo").checked;   // bot asks the analyst
  $("turbo").checked = false;
  $("rollBtn").disabled = $("die").disabled = true;
  let result;
  try { result = await rollTurn(turbo); }
  catch (e) {
    if (mine !== session) return;
    toast(e.fromServer ? e.message : "Server not reachable. Is app.py running?");
    busy = false; renderHud(); return;
  }
  for (const ev of result.events) {
    if (mine !== session) return;
    await play(ev, result);
  }
  if (mine !== session) return;
  game = result;
  view = game.state.players.map(p => p.pos);
  busy = false;
  renderHud();
  botCheck();
}

async function play(ev, result) {
  const mine = session;
  const who = ev.player !== undefined ? game.state.players[ev.player].name : "";
  const token = $("tok" + ev.player);
  if (ev.type === "roll") {
    await showDie(ev.value);
    log(ev.rolls.length > 1 ? `${who} turbo rolled ${ev.rolls.join(" and ")}, kept ${ev.value}` : `${who} rolled ${ev.value}`);
  } else if (ev.type === "move") {
    token.classList.remove("active");
    for (const n of ev.path) {
      if (mine !== session) return;
      view[ev.player] = n; placeTokens(); token.classList.remove("active");
      token.classList.remove("hop"); void token.offsetWidth; token.classList.add("hop");
      Sound.hop(n, panOf(n));
      await wait(190);
    }
    if (ev.bounced) log(`${who} overshot 100 and bounced back`);
    token.classList.remove("hop");
  } else if (ev.type === "bug" || ev.type === "boost") {
    const bug = ev.type === "bug";
    toast(`${bug ? "🐛" : "🚀"} ${ev.name}!`);
    log(`${who}: ${ev.name} (${ev.from} → ${ev.to})`);
    if (bug) Sound.bug(); else Sound.boost();
    Sound.say(bug ? `${who} hit a ${ev.name}` : `${who}, ${ev.name}`);
    await wait(500);
    if (mine !== session) return;
    token.classList.add("slide"); view[ev.player] = ev.to; placeTokens();
    await wait(900);
    token.classList.remove("slide");
  } else if (ev.type === "coffee" || ev.type === "blocked") {
    const got = ev.type === "coffee";
    token.classList.toggle("shield", got);
    toast(got ? "☕ Debugger shield!" : `🛡️ Squashed ${ev.name}`);
    log(got ? `${who} got coffee and a shield` : `${who} blocked ${ev.name}`);
    if (got) Sound.coffee(); else Sound.shield();
    await wait(900);
  } else if (ev.type === "again") {
    toast("Six! Roll again"); await wait(500);
  } else if (ev.type === "burnout") {
    Sound.say(`${who} burned out`);
    toast("🔥 Three sixes: burnout"); log(`${who} burned out, turn lost`); await wait(1100);
  } else if (ev.type === "refactor") {
    toast("🔧 REFACTOR! The board changed");
    log("refactor: bugs and boosts moved");
    Sound.refactor(); Sound.say("Refactor! The board changed.");
    drawBoard(ev.board); await wait(1400);
  } else if (ev.type === "turn") {
    await spin();
  } else if (ev.type === "win") {
    win(result.state.players[ev.player].name);
  }
}

function botCheck() {
  const s = game.state, mine = session;
  if (s.winner === null && s.players[s.turn].bot)
    setTimeout(() => { if (mine === session) takeTurn(); }, 700);
}

/* ---------- winning ---------- */
function loadWins() { try { return JSON.parse(localStorage.getItem("shipit-wins")) || {}; } catch { return {}; } }
function showHall() {
  const top = Object.entries(loadWins()).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $("hall").textContent = top.length ? top.map(([n, w]) => `${n} (${w})`).join(", ") : "none yet";
}
function win(name) {
  const wins = loadWins(); wins[name] = (wins[name] || 0) + 1;
  try { localStorage.setItem("shipit-wins", JSON.stringify(wins)); } catch { /* storage blocked */ }
  showHall();
  $("winTitle").textContent = `${name} wins!`;
  $("winModal").hidden = false;
  $("again").focus();
  log(`${name} reached production 🎉`);
  Sound.stopMusic(); Sound.win(); Sound.say(`${name} shipped to production!`);
  for (let i = 0; i < 90; i++) {
    const c = document.createElement("div");
    c.className = "confetti"; c.style.left = Math.random() * 100 + "vw"; c.style.background = COLORS[i % 4];
    document.body.append(c);
    c.animate([{transform: "none"}, {transform: `translate(${Math.random() * 160 - 80}px,105vh) rotate(${Math.random() * 900}deg)`}],
      {duration: 1800 + Math.random() * 1800, fill: "forwards"});
    setTimeout(() => c.remove(), 3700);
  }
}

/* ---------- setup ---------- */
function nameInputs() {
  const old = [...document.querySelectorAll(".name-row")].map(r => [r.querySelector("input[type=text]").value, r.querySelector("input[type=checkbox]").checked]);
  $("names").innerHTML = "";
  for (let i = 0; i < +$("count").value; i++) {
    const row = document.createElement("div");
    row.className = "name-row";
    row.innerHTML = `<i style="background:${COLORS[i]}"></i><input type="text" maxlength="14" aria-label="Player ${i + 1} name"><label class="check"><input type="checkbox"> bot</label>`;
    const [name, bot] = old[i] || [i === 1 ? "Bot Byte" : i === 0 ? "Devashish" : `Dev ${i + 1}`, i === 1];
    row.querySelector("input[type=text]").value = name;
    row.querySelector("input[type=checkbox]").checked = bot;
    $("names").append(row);
  }
}

$("setup").addEventListener("submit", async e => {
  e.preventDefault();
  const players = [...document.querySelectorAll(".name-row")].map(r => ({
    name: r.querySelector("input[type=text]").value, bot: r.querySelector("input[type=checkbox]").checked}));
  const mine = ++session;
  Sound.unlock();                    // browsers only allow audio after a click
  let result;
  try { result = await startGame(players, $("chaos").checked); }
  catch (err) { toast(err.message); return; }
  if (mine !== session) return;
  game = result; busy = false;
  view = game.state.players.map(() => 0);
  $("tokens").innerHTML = ""; $("log").innerHTML = "";
  drawBoard(game.state.board);
  $("setup").hidden = true; $("hud").hidden = false;
  $("engineNote").textContent = game.id === "local"
    ? "This copy is running offline, using the JavaScript copy of the rules."
    : "This copy is connected to the Python server.";
  log("git init: board dealt");
  Sound.startMusic();
  renderHud(); botCheck();
});

function reset() {
  session++; game = null; busy = false;
  Sound.stopMusic();
  $("winModal").hidden = true; $("hud").hidden = true; $("setup").hidden = false;
  $("tokens").innerHTML = "";
}
$("count").addEventListener("change", nameInputs);
$("rollBtn").addEventListener("click", takeTurn);
$("die").addEventListener("click", takeTurn);
$("quit").addEventListener("click", reset);
$("again").addEventListener("click", () => { reset(); $("setup").requestSubmit(); });
$("close").addEventListener("click", () => $("winModal").hidden = true);
document.querySelectorAll("[data-sound]").forEach(btn => btn.addEventListener("click", () => {
  const kind = btn.dataset.sound, now = !Sound.on[kind];
  Sound.on[kind] = now;
  btn.textContent = `${btn.dataset.label} ${now ? "on" : "off"}`;
  btn.setAttribute("aria-pressed", now);
  if (kind === "music") { if (!now) Sound.stopMusic(); else if (game && game.state.winner === null) Sound.startMusic(); }
  if (kind === "voice" && !now) window.speechSynthesis?.cancel();
}));
document.addEventListener("keydown", e => {
  if (e.code === "Space" && game && !e.target.closest("input,button,select,a")) { e.preventDefault(); takeTurn(); }
});

nameInputs();
showHall();
drawEq();
/* show a sample board before the first game */
drawBoard(LocalEngine.newGame([{}, {}], false).board);
