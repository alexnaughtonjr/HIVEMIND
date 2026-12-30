(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const CAPTURE = params.has("capture");
  const DEMO = CAPTURE || params.has("demo");
  const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const COARSE = matchMedia("(pointer: coarse)").matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;

  /* World: a top-down house, y grows downward (toward the camera-near side). Units are "tiles". */
  const ROOMS = [
    { name: "Kitchen", x: 0, y: 0, w: 9, h: 7, floor: "#f3e3c3", wall: "#c9a77a" },
    { name: "Living room", x: 9, y: 0, w: 10, h: 7, floor: "#d9c8f0", wall: "#9c86c4" },
    { name: "Hallway", x: 0, y: 7, w: 19, h: 2.2, floor: "#e8dcc8", wall: "#b59a78" },
    { name: "Bedroom", x: 0, y: 9.2, w: 9, h: 7, floor: "#cfe3f5", wall: "#86a9cc" },
    { name: "Bathroom", x: 9, y: 9.2, w: 4.5, h: 7, floor: "#d6f0ea", wall: "#86bfb3" },
    { name: "Office", x: 13.5, y: 9.2, w: 5.5, h: 7, floor: "#f5dccf", wall: "#c99a86" }
  ];
  /* Solid furniture: [x, y, w, h, kind] */
  const STUFF = [
    [0.3, 0.3, 3.2, 1.1, "counter"], [6.6, 0.3, 2.1, 1.1, "counter"], [3.8, 2.6, 2.2, 1.4, "table"],
    [9.4, 0.3, 4.2, 1.2, "sofa"], [15.2, 0.3, 3.4, 0.8, "tv"], [12.4, 3.4, 2.2, 1.6, "coffee"],
    [0.3, 9.5, 2.6, 3.2, "bed"], [6.4, 9.5, 2.3, 1.0, "dresser"],
    [9.3, 9.5, 1.6, 2.4, "tub"], [11.6, 13.8, 1.6, 1.2, "sink"],
    [14, 9.5, 2.6, 1.1, "desk"], [17.6, 12.6, 1.1, 3.2, "shelf"]
  ];
  /* Walls between rooms, with door gaps. Each wall: list of solid segments. */
  const WALLS = [];
  function wallV(x, y0, y1, gaps) { let y = y0; gaps.forEach(([a, b]) => { if (a > y) WALLS.push([x - 0.12, y, 0.24, a - y]); y = b; }); if (y1 > y) WALLS.push([x - 0.12, y, 0.24, y1 - y]); }
  function wallH(y, x0, x1, gaps) { let x = x0; gaps.forEach(([a, b]) => { if (a > x) WALLS.push([x, y - 0.12, a - x, 0.24]); x = b; }); if (x1 > x) WALLS.push([x, y - 0.12, x1 - x, 0.24]); }
  wallV(9, 0, 7, [[1.9, 5.1]]);
  wallH(7, 0, 9, [[3.2, 5.6]]); wallH(7, 9, 19, [[12.1, 14.5]]);
  wallH(9.2, 0, 9, [[3.2, 5.6]]); wallH(9.2, 9, 13.5, [[10.1, 12.4]]); wallH(9.2, 13.5, 19, [[14.8, 17.2]]);
  wallV(13.5, 9.2, 16.2, [[11.7, 14]]);
  /* Outer walls */
  WALLS.push([-0.24, -0.24, 19.48, 0.24], [-0.24, 16.2, 19.48, 0.24], [-0.24, 0, 0.24, 16.2], [19, 0, 0.24, 16.2]);

  const canvas = $("view"), ctx = canvas.getContext("2d");
  let W = 0, H = 0, DPR = 1, SCALE = 40, portrait = false;

  /* ---------- state ---------- */
  const G = { state: "title", t: 0, time: 0, batt: 1, score: 0, plugs: 0, hits: 0, shake: 0, flash: 0, hidden: false };
  const P = { x: 4.5, y: 5.2, vx: 0, vy: 0, tx: 4.5, ty: 5.2, face: 0, hurt: 0 };
  let items = [], parts = [], floats = [], trail = [], cables = [];
  const LOW = ["Low Power Mode?", "still 1%", "why", "one more video", "the group chat", "just checking"];
  let best = null;
  try { best = localStorage.getItem("hivemind.highscore.one-percent"); } catch (e) { /* private mode */ }
  const dare = (() => { const m = /^(\d{1,6})$/.exec(params.get("c") || ""); return m ? +m[1] : null; })();
  const ROUND = 42;
  let seed = 29;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const blocked = (x, y, r) => {
    for (const [wx, wy, ww, wh] of WALLS) if (x + r > wx && x - r < wx + ww && y + r > wy && y - r < wy + wh) return true;
    for (const [sx, sy, sw, sh] of STUFF) if (x + r > sx && x - r < sx + sw && y + r > sy && y - r < sy + sh) return true;
    return false;
  };
  function freeSpot(pad) {
    for (let i = 0; i < 200; i++) {
      const x = 0.6 + rnd() * 17.8, y = 0.6 + rnd() * 15;
      if (!blocked(x, y, pad) && Math.hypot(x - P.x, y - P.y) > 2.2) return { x, y };
    }
    return { x: 4.5, y: 5 };
  }

  function spawnCharger() {
    const s = freeSpot(0.5);
    items.push({ kind: "charger", x: s.x, y: s.y, t: 0, life: 9 });
  }
  function spawnDrain() {
    const kinds = [
      { kind: "video", label: "one more video", drain: 5, col: "#ff5d8f" },
      { kind: "call", label: "quick call?", drain: 6, col: "#5db8ff" },
      { kind: "update", label: "update now", drain: 7, col: "#ffb43d" },
      { kind: "chat", label: "97 unread", drain: 4, col: "#8f7bff" }
    ];
    const k = kinds[Math.floor(rnd() * kinds.length)];
    for (let n = 0; n < 12; n++) {
      const edge = Math.floor(rnd() * 4);
      const x = edge === 0 ? 0.5 : edge === 1 ? 18.5 : 1 + rnd() * 17, y = edge === 2 ? 0.5 : edge === 3 ? 15.7 : 1 + rnd() * 14;
      if (Math.hypot(x - P.x, y - P.y) < 3.2 || blocked(x, y, 0.35)) continue;
      const a = Math.atan2(P.y - y, P.x - x) + (rnd() - 0.5) * 0.8;
      items.push({ ...k, x, y, vx: Math.cos(a), vy: Math.sin(a), t: 0, wob: rnd() * 6 });
      return;
    }
  }
  function spawnSnack() {
    if (rnd() < 0.5) return;
    const s = freeSpot(0.4);
    items.push({ kind: rnd() < 0.5 ? "saver" : "bright", x: s.x, y: s.y, t: 0, life: 7 });
  }

  function begin() {
    const asked = /^(\d{1,9})$/.exec(params.get("seed") || "");
    seed = asked ? +asked[1] : CAPTURE ? 29 : Math.floor(Math.random() * 1e6) + 1;
    /* The phone insists it is at 1%. The hidden reserve is what you actually spend until the first plug. */
    Object.assign(G, { state: "play", time: 0, batt: 18, score: 0, plugs: 0, hits: 0, shake: 0 });
    Object.assign(P, { x: 4.5, y: 5.2, vx: 0, vy: 0, tx: 4.5, ty: 5.2, hurt: 0 });
    items = []; parts = []; floats = []; trail = []; cables = [];
    items.push({ kind: "charger", x: 11.0, y: 3.45, t: 0, life: 14 });
    nextCharger = 3.6; nextDrain = 3.2; nextSnack = 6; saver = 0;
    $("title").hidden = true; $("end").hidden = true; $("hud").hidden = false;
    hud(); audio.start();
    float("1%", P.x, P.y - 0.8, "#ff4d5e");
  }
  let nextCharger = 0, nextDrain = 0, nextSnack = 0, saver = 0;

  function float(text, x, y, col) { floats.push({ text, x, y, t: 0, col: col || "#fff" }); }
  function burst(x, y, col, n) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = 1 + Math.random() * 3; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.5 + Math.random() * 0.3, col }); } }

  function update(dt) {
    G.t += dt;
    if (G.state === "title") { P.x = 4.5 + Math.sin(G.t * 0.7) * 1.2; P.y = 5.2 + Math.cos(G.t * 0.5) * 0.6; P.face += dt; }
    if (G.state !== "play") { stepFx(dt); return; }
    G.time += dt;
    if (DEMO) autopilot();

    /* movement with wall sliding */
    const k = 1 - Math.exp(-dt * 9);
    const nx = lerp(P.x, P.tx, k), ny = lerp(P.y, P.ty, k);
    const R = 0.3;
    if (!blocked(nx, P.y, R)) P.x = nx;
    if (!blocked(P.x, ny, R)) P.y = ny;
    const sp = Math.hypot(nx - P.x + (P.x - P.x), 0);
    P.face = Math.atan2(P.ty - P.y, P.tx - P.x);
    const moving = Math.hypot(P.tx - P.x, P.ty - P.y) > 0.15;
    trail.push({ x: P.x, y: P.y, t: 0 });
    if (trail.length > 26) trail.shift();

    /* battery drains; the closer to midnight, the faster everything wants your attention */
    saver = Math.max(0, saver - dt);
    const grace = G.time < 1.1 ? 0.35 : 1;
    const rate = (1.28 + G.time * 0.018) * (saver > 0 ? 0.55 : 1) * (moving ? 1.04 : 1) * grace;
    G.batt -= rate * dt;
    G.score += dt * 10 * (G.batt < 5 ? 2 : 1);
    P.hurt = Math.max(0, P.hurt - dt);

    nextCharger -= dt; nextDrain -= dt; nextSnack -= dt;
    if (nextCharger <= 0 && items.filter((i) => i.kind === "charger").length < 1) { spawnCharger(); nextCharger = 3.3 + rnd() * 1.1; }
    if (nextDrain <= 0) { spawnDrain(); if (G.time > 22) spawnDrain(); nextDrain = Math.max(1.05, 2.3 - G.time * 0.018); }
    if (nextSnack <= 0) { spawnSnack(); nextSnack = 5 + rnd() * 3; }

    for (const it of items) {
      it.t += dt;
      if (it.vx !== undefined) {
        it.wob += dt * 3;
        const want = Math.atan2(P.y - it.y, P.x - it.x);
        let diff = want - Math.atan2(it.vy, it.vx);
        while (diff > Math.PI) diff -= TAU;
        while (diff < -Math.PI) diff += TAU;
        const na = Math.atan2(it.vy, it.vx) + clamp(diff, -1.8 * dt, 1.8 * dt);
        it.vx = Math.cos(na); it.vy = Math.sin(na);
        const sp2 = 1.15 + G.time * 0.02;
        const px = it.x + (it.vx * sp2 + Math.cos(it.wob) * 0.25) * dt, py = it.y + (it.vy * sp2 + Math.sin(it.wob) * 0.25) * dt;
        if (!blocked(px, it.y, 0.3)) it.x = px; else it.vx *= -1;
        if (!blocked(it.x, py, 0.3)) it.y = py; else it.vy *= -1;
        it.x = clamp(it.x, 0.4, 18.6); it.y = clamp(it.y, 0.4, 15.8);
      }
      const d = Math.hypot(it.x - P.x, it.y - P.y);
      if (it.kind === "charger") {
        it.life -= dt;
        if (d < 1.15) {
          const add = Math.min(100 - G.batt, 22);
          G.batt = Math.min(100, G.batt + 22); G.plugs++; G.score += 150; it.dead = true;
          cables.push({ x: it.x, y: it.y, t: 0 });
          burst(it.x, it.y, "#3ddc84", 16); float("+" + Math.round(add) + "%", it.x, it.y - 0.7, "#146b3a"); audio.plug();
        } else if (it.life <= 0) { it.dead = true; float("unplugged", it.x, it.y - 0.4, "#cfc4ee"); }
      } else if (it.kind === "saver" || it.kind === "bright") {
        it.life -= dt;
        if (d < 0.6) { it.dead = true; if (it.kind === "saver") { saver = 6; float("Low Power Mode", it.x, it.y - 0.5, "#ffc83d"); } else { G.score += 80; float("+80", it.x, it.y - 0.5, "#fff"); } burst(it.x, it.y, "#ffc83d", 10); audio.pick(); }
        else if (it.life <= 0) it.dead = true;
      } else if (d < 0.62 && P.hurt <= 0) {
        it.dead = true; G.batt -= it.drain; G.hits++; P.hurt = 0.9; G.shake = 1;
        burst(P.x, P.y, it.col, 14); float("-" + it.drain + "% " + it.label, P.x, P.y - 0.7, it.col); audio.drain();
      }
      if (it.t > 14 && it.vx !== undefined) it.dead = true;
    }
    items = items.filter((i) => !i.dead);
    stepFx(dt);
    hud();
    if (G.batt <= 0) finish(false);
    else if (G.time >= ROUND) finish(true);
  }

  function stepFx(dt) {
    G.shake = Math.max(0, G.shake - dt * 3); G.flash = Math.max(0, G.flash - dt * 2);
    parts.forEach((p) => { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; });
    parts = parts.filter((p) => p.t > 0);
    floats.forEach((f) => { f.t += dt; });
    floats = floats.filter((f) => f.t < 1.1);
    cables.forEach((c) => { c.t += dt; });
    cables = cables.filter((c) => c.t < 0.6);
    trail.forEach((q) => { q.t += dt; });
  }

  /* autopilot: walk door to door, then to the charger. Door centers are wide enough for the phone. */
  const DOORS = {
    kitchen: { living: [9.7, 3.45], hall: [4.4, 7.7] },
    living: { kitchen: [8.3, 3.45], hall: [13.3, 7.7] },
    hall: { kitchen: [4.4, 6.3], living: [13.3, 6.3], bed: [4.4, 9.9], bath: [11.25, 9.9], office: [16, 9.9] },
    bed: { hall: [4.4, 8.4] },
    bath: { hall: [11.25, 8.4], office: [14.2, 12.8] },
    office: { hall: [16, 8.4], bath: [12.8, 12.8] }
  };
  function roomOf(x, y) {
    if (y < 7) return x < 9 ? "kitchen" : "living";
    if (y < 9.2) return "hall";
    if (x < 9) return "bed";
    if (x < 13.5) return "bath";
    return "office";
  }
  function nextDoor(from, to) {
    if (from === to) return null;
    const prev = { [from]: from };
    const q = [from];
    for (let i = 0; i < q.length; i++) {
      const cur = q[i];
      for (const nxt of Object.keys(DOORS[cur])) {
        if (prev[nxt]) continue;
        prev[nxt] = cur; q.push(nxt);
        if (nxt === to) {
          let step = to;
          while (prev[step] !== from) step = prev[step];
          return DOORS[from][step];
        }
      }
    }
    return null;
  }
  function autopilot() {
    let goal = null, bd = 1e9;
    items.forEach((i) => {
      if (i.kind !== "charger" && i.kind !== "saver") return;
      const d = Math.hypot(i.x - P.x, i.y - P.y) * (i.kind === "saver" ? 1.7 : 1);
      if (d < bd) { bd = d; goal = i; }
    });
    let tx = P.x, ty = P.y;
    if (goal) {
      const here = roomOf(P.x, P.y), there = roomOf(goal.x, goal.y);
      const door = nextDoor(here, there);
      if (door) { tx = door[0]; ty = door[1]; }
      else { tx = goal.x; ty = goal.y; }
    }
    items.forEach((i) => {
      if (i.vx === undefined) return;
      const d = Math.hypot(i.x - P.x, i.y - P.y);
      if (d < 1.25 && d > 0.01) {
        const nx = P.x + (P.x - i.x) / d * 0.9, ny = P.y + (P.y - i.y) / d * 0.9;
        if (!blocked(nx, ny, 0.32) && roomOf(nx, ny) === roomOf(P.x, P.y)) { tx = nx; ty = ny; }
      }
    });
    P.tx = clamp(tx, 0.6, 18.4); P.ty = clamp(ty, 0.6, 15.6);
  }

  function hud() {
    const b = Math.max(0, G.batt);
    const shown = G.plugs === 0 && G.state === "play" ? Math.min(1, b) : b;
    $("pct").textContent = (G.plugs === 0 && G.state === "play" ? 1 : Math.max(1, Math.ceil(b))) + "%";
    $("fill").style.transform = "scaleX(" + (shown / 100).toFixed(3) + ")";
    const el = document.querySelector(".batt");
    el.classList.toggle("good", G.plugs > 0 && b > 50); el.classList.toggle("ok", G.plugs > 0 && b > 20 && b <= 50);
    const clockSec = Math.min(60, Math.floor((G.time / ROUND) * 60));
    $("clock").textContent = clockSec >= 60 ? "12:00 AM" : "11:59:" + String(clockSec).padStart(2, "0");
    const room = ROOMS.find((r) => P.x >= r.x && P.x < r.x + r.w && P.y >= r.y && P.y < r.y + r.h);
    $("room").textContent = room ? room.name : "";
    $("score").textContent = Math.round(G.score).toLocaleString("en-US");
  }

  let result = null;
  function finish(won) {
    G.state = "end";
    const score = Math.round(G.score + (won ? Math.max(0, G.batt) * 10 : 0));
    const rank = !won ? (G.time < 12 ? "Died looking for the cable" : G.time < 26 ? "Phone died in the hallway" : "So close. So dead.")
      : G.batt >= 55 ? "Charged and unbothered" : G.batt >= 22 ? "Made it to midnight" : "Survived on 1%";
    result = { score, won };
    let record = false;
    try { if (best == null || score > +best) { localStorage.setItem("hivemind.highscore.one-percent", String(score)); best = String(score); record = true; } } catch (e) { /* private mode */ }
    $("hud").hidden = true;
    $("why").textContent = won ? "Midnight. Battery left: " + Math.max(1, Math.ceil(G.batt)) + "%." : "Battery dead at " + Math.floor(G.time) + " seconds.";
    $("rank").textContent = rank;
    $("stats").textContent = score.toLocaleString("en-US") + " points · " + G.plugs + " chargers found · " + G.hits + " things drained you" + (record ? " · new best" : best ? " · best " + Number(best).toLocaleString("en-US") : "");
    $("versus").textContent = dare == null ? "" : score > dare ? "You beat your friend by " + (score - dare).toLocaleString("en-US") : "Your friend is " + (dare - score).toLocaleString("en-US") + " ahead";
    $("post").href = "https://x.com/intent/post?text=" + encodeURIComponent((won ? "My phone made it to midnight with " + Math.max(1, Math.ceil(G.batt)) + "% left." : "My phone died at " + Math.floor(G.time) + " seconds.") + "\nScore: " + score.toLocaleString("en-US") + ". " + rank + ".\n\nCan your phone survive 1%?") + "&url=" + encodeURIComponent(link());
    $("dareBtn").textContent = "Dare a friend";
    $("end").hidden = false;
  }
  const link = () => location.origin + location.pathname + (result ? "?c=" + result.score : "");

  /* ---------- sound ---------- */
  const audio = (() => {
    let ac, master, on = true;
    const tone = (f, len, type, vol, to) => { if (!ac) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02); };
    return {
      start() { if (CAPTURE) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; try { if (!ac) { ac = new AC(); master = ac.createGain(); master.gain.value = on ? 0.5 : 0; master.connect(ac.destination); } ac.resume(); } catch (e) { ac = null; } },
      toggle() { on = !on; if (ac) master.gain.value = on ? 0.5 : 0; return on; },
      plug() { tone(520, 0.1, "sine", 0.25, 780); tone(1040, 0.18, "sine", 0.12, 1300); },
      pick() { tone(880, 0.12, "triangle", 0.2, 1200); },
      drain() { tone(300, 0.25, "sawtooth", 0.18, 90); }
    };
  })();

  /* ---------- drawing ---------- */
  function resize() {
    DPR = CAPTURE ? 1 : Math.min(devicePixelRatio || 1, COARSE ? 1.6 : 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    portrait = W / H < 0.9;
    SCALE = portrait ? Math.min(W / 8.6, H / 13.2) : Math.min(W / 16, H / 9.2);
  }
  const sx = (x) => (x - cam.x) * SCALE + W / 2;
  const sy = (y) => (y - cam.y) * SCALE + H / 2;
  const cam = { x: 4.5, y: 5.2 };

  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  function drawHouse() {
    ROOMS.forEach((r) => {
      ctx.fillStyle = r.floor; ctx.fillRect(sx(r.x), sy(r.y), r.w * SCALE, r.h * SCALE);
      ctx.strokeStyle = "rgba(0,0,0,.05)"; ctx.lineWidth = 1;
      for (let x = r.x; x < r.x + r.w; x += 1) { ctx.beginPath(); ctx.moveTo(sx(x), sy(r.y)); ctx.lineTo(sx(x), sy(r.y + r.h)); ctx.stroke(); }
      ctx.fillStyle = "rgba(18,12,36,.28)"; ctx.font = "700 " + Math.round(SCALE * 0.42) + "px Fredoka, sans-serif"; ctx.textAlign = "center";
      ctx.fillText(r.name.toUpperCase(), sx(r.x + r.w / 2), sy(r.y + r.h - 0.25));
    });
    ctx.fillStyle = "#2a2145";
    WALLS.forEach(([x, y, w, h]) => ctx.fillRect(sx(x), sy(y), w * SCALE, h * SCALE));
    STUFF.forEach(([x, y, w, h, kind]) => {
      ctx.fillStyle = "rgba(0,0,0,.18)"; rr(sx(x) + 3, sy(y) + 4, w * SCALE, h * SCALE, 6); ctx.fill();
      const col = { counter: "#f7f1e6", table: "#b9824f", sofa: "#5b7fd6", tv: "#1c1a26", coffee: "#8a5a36", bed: "#ffffff", dresser: "#c9a77a", tub: "#ffffff", sink: "#ffffff", desk: "#a8744a", shelf: "#7a5236" }[kind];
      ctx.fillStyle = col; rr(sx(x), sy(y), w * SCALE, h * SCALE, 6); ctx.fill();
      ctx.strokeStyle = "rgba(18,12,36,.25)"; ctx.lineWidth = 2; ctx.stroke();
      if (kind === "bed") { ctx.fillStyle = "#7aa7e0"; ctx.fillRect(sx(x), sy(y + h * 0.45), w * SCALE, h * SCALE * 0.55); ctx.fillStyle = "#fff"; rr(sx(x + 0.3), sy(y + 0.2), (w - 0.6) * SCALE, 0.8 * SCALE, 6); ctx.fill(); }
      if (kind === "sofa") { ctx.fillStyle = "#4a6bbd"; ctx.fillRect(sx(x), sy(y), w * SCALE, 0.35 * SCALE); }
      if (kind === "tv") { ctx.fillStyle = "#6fd3ff"; ctx.fillRect(sx(x + 0.15), sy(y + 0.15), (w - 0.3) * SCALE, (h - 0.3) * SCALE); }
      if (kind === "counter") { ctx.fillStyle = "#d8cdbb"; for (let i = 1; i < w; i += 1) ctx.fillRect(sx(x + i) - 1, sy(y), 2, h * SCALE); }
    });
  }

  function drawItem(it) {
    const x = sx(it.x), y = sy(it.y), S = SCALE;
    if (it.kind === "charger") {
      const pulse = 1 + Math.sin(G.t * 6) * 0.08;
      ctx.strokeStyle = "rgba(61,220,132," + (0.35 + 0.25 * Math.sin(G.t * 6)) + ")"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, S * 0.62 * pulse, 0, TAU); ctx.stroke();
      ctx.fillStyle = "#fff"; rr(x - S * 0.26, y - S * 0.3, S * 0.52, S * 0.46, 6); ctx.fill();
      ctx.fillStyle = "#3a3450"; ctx.fillRect(x - S * 0.12, y - S * 0.44, S * 0.07, S * 0.16); ctx.fillRect(x + S * 0.05, y - S * 0.44, S * 0.07, S * 0.16);
      ctx.fillStyle = "#3ddc84"; ctx.font = "700 " + Math.round(S * 0.3) + "px Fredoka, sans-serif"; ctx.textAlign = "center"; ctx.fillText("+", x, y + S * 0.04);
      if (it.life < 3) { ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.fillRect(x - S * 0.3, y + S * 0.36, S * 0.6 * (it.life / 3), 3); }
    } else if (it.kind === "saver" || it.kind === "bright") {
      ctx.fillStyle = it.kind === "saver" ? "#ffc83d" : "#fff";
      ctx.beginPath(); ctx.arc(x, y, S * 0.26, 0, TAU); ctx.fill();
      ctx.fillStyle = "#120c24"; ctx.font = "700 " + Math.round(S * 0.26) + "px Fredoka, sans-serif"; ctx.textAlign = "center";
      ctx.fillText(it.kind === "saver" ? "LP" : "★", x, y + S * 0.09);
    } else {
      const bob = Math.sin(G.t * 5 + it.wob) * S * 0.05;
      ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.beginPath(); ctx.ellipse(x, y + S * 0.42, S * 0.34, S * 0.1, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = it.col; rr(x - S * 0.36, y - S * 0.36 + bob, S * 0.72, S * 0.72, S * 0.18); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(x - S * 0.13, y - S * 0.04 + bob, S * 0.07, 0, TAU); ctx.arc(x + S * 0.13, y - S * 0.04 + bob, S * 0.07, 0, TAU); ctx.fill();
      ctx.fillStyle = "#120c24";
      ctx.beginPath(); ctx.arc(x - S * 0.13, y - S * 0.04 + bob, S * 0.035, 0, TAU); ctx.arc(x + S * 0.13, y - S * 0.04 + bob, S * 0.035, 0, TAU); ctx.fill();
      ctx.strokeStyle = "#120c24"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y + S * 0.2 + bob, S * 0.1, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      ctx.font = "700 " + Math.round(S * 0.24) + "px Fredoka, sans-serif"; ctx.textAlign = "center";
      const tw = ctx.measureText(it.label).width;
      ctx.fillStyle = "rgba(18,12,36,.85)"; rr(x - tw / 2 - 6, y - S * 0.78 + bob, tw + 12, S * 0.32, 6); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillText(it.label, x, y - S * 0.54 + bob);
    }
  }

  function drawPhone() {
    const x = sx(P.x), y = sy(P.y), S = SCALE;
    trail.forEach((q, i) => { ctx.fillStyle = "rgba(255,255,255," + (0.05 + 0.12 * (i / trail.length)) + ")"; ctx.beginPath(); ctx.arc(sx(q.x), sy(q.y), S * 0.12, 0, TAU); ctx.fill(); });
    cables.forEach((c) => { ctx.strokeStyle = "rgba(61,220,132," + (1 - c.t / 0.6) + ")"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(sx(c.x), sy(c.y)); ctx.lineTo(x, y); ctx.stroke(); });
    ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.beginPath(); ctx.ellipse(x, y + S * 0.5, S * 0.36, S * 0.12, 0, 0, TAU); ctx.fill();
    const tilt = clamp((P.tx - P.x) * 0.25, -0.35, 0.35);
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt);
    const dying = G.state === "play" && G.batt < 10;
    const shake = dying && !CALM ? Math.sin(G.t * 40) * 1.5 : 0;
    ctx.translate(shake, 0);
    ctx.fillStyle = P.hurt > 0 && Math.floor(G.t * 20) % 2 ? "#ff8a9a" : "#f4f1ff";
    rr(-S * 0.34, -S * 0.52, S * 0.68, S * 1.04, S * 0.12); ctx.fill();
    ctx.fillStyle = G.state === "end" && G.batt <= 0 ? "#111" : dying ? "#3a0f18" : "#1d2a4a";
    rr(-S * 0.28, -S * 0.44, S * 0.56, S * 0.88, S * 0.07); ctx.fill();
    /* face */
    const blink = Math.sin(G.t * 1.3) > 0.97;
    ctx.fillStyle = "#fff";
    if (blink) { ctx.fillRect(-S * 0.17, -S * 0.12, S * 0.1, 2); ctx.fillRect(S * 0.07, -S * 0.12, S * 0.1, 2); }
    else { ctx.beginPath(); ctx.arc(-S * 0.12, -S * 0.12, S * 0.06, 0, TAU); ctx.arc(S * 0.12, -S * 0.12, S * 0.06, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5; ctx.beginPath();
    if (dying || P.hurt > 0) ctx.arc(0, S * 0.2, S * 0.1, Math.PI * 1.1, Math.PI * 1.9);
    else ctx.arc(0, S * 0.06, S * 0.12, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    /* battery icon on the phone */
    ctx.fillStyle = G.batt > 20 ? "#3ddc84" : "#ff4d5e";
    ctx.fillRect(-S * 0.16, S * 0.26, S * 0.32 * clamp(G.batt / 100, 0.02, 1), S * 0.08);
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1.5; ctx.strokeRect(-S * 0.16, S * 0.26, S * 0.32, S * 0.08);
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = "#120c24"; ctx.fillRect(0, 0, W, H);
    const sh = CALM ? 0 : G.shake * 10;
    cam.x = lerp(cam.x, P.x, 0.12); cam.y = lerp(cam.y, P.y, 0.12);
    ctx.save(); ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    drawHouse();
    items.filter((i) => i.kind === "charger").forEach(drawItem);
    items.filter((i) => i.kind !== "charger").forEach(drawItem);
    drawPhone();
    parts.forEach((p) => { ctx.fillStyle = p.col; ctx.globalAlpha = clamp(p.t * 2, 0, 1); ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), SCALE * 0.07, 0, TAU); ctx.fill(); });
    ctx.globalAlpha = 1;
    floats.forEach((f) => {
      ctx.globalAlpha = f.t > 0.8 ? (1.1 - f.t) / 0.3 : 1;
      ctx.font = "700 " + Math.round(SCALE * 0.36) + "px Fredoka, sans-serif"; ctx.textAlign = "center";
      ctx.lineWidth = 5; ctx.strokeStyle = "#120c24"; ctx.strokeText(f.text, sx(f.x), sy(f.y) - f.t * SCALE * 0.6);
      ctx.fillStyle = f.col; ctx.fillText(f.text, sx(f.x), sy(f.y) - f.t * SCALE * 0.6);
    });
    ctx.globalAlpha = 1;
    ctx.restore();
    /* darkness: the lower the battery, the smaller the circle of light */
    if (G.state === "play" || G.state === "end") {
      const b = clamp(G.batt / 100, 0, 1);
      const radius = SCALE * (4.2 + b * 11) * (portrait ? 1.05 : 1);
      const g = ctx.createRadialGradient(sx(P.x), sy(P.y), radius * 0.55, sx(P.x), sy(P.y), radius);
      g.addColorStop(0, "rgba(18,12,36,0)"); g.addColorStop(1, "rgba(10,6,22," + (0.38 + (1 - b) * 0.42).toFixed(2) + ")");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      if (G.batt < 10 && G.state === "play" && !CALM && Math.floor(G.t * 2) % 2) { ctx.fillStyle = "rgba(255,60,80,.08)"; ctx.fillRect(0, 0, W, H); }
    }
    /* minimap */
    if (G.state === "play") {
      const m = portrait ? 7 : 6, mw = 19 * m, mh = 16.2 * m, mx = W - mw - 12, my = H - mh - 12 - (portrait ? 0 : 0);
      ctx.fillStyle = "rgba(18,12,36,.7)"; rr(mx - 4, my - 4, mw + 8, mh + 8, 6); ctx.fill();
      ROOMS.forEach((r) => { ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(mx + r.x * m, my + r.y * m, r.w * m - 1, r.h * m - 1); });
      items.forEach((i) => { if (i.kind === "charger") { ctx.fillStyle = "#3ddc84"; ctx.fillRect(mx + i.x * m - 2, my + i.y * m - 2, 4, 4); } });
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(mx + P.x * m, my + P.y * m, 3, 0, TAU); ctx.fill();
    }
  }

  /* ---------- input ---------- */
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => { audio.start(); if (COARSE) drag = { x: e.clientX, y: e.clientY, px: P.tx, py: P.ty }; else { aim(e); } });
  function aim(e) {
    if (G.state !== "play" || DEMO) return;
    P.tx = clamp(cam.x + (e.clientX - W / 2) / SCALE, 0.4, 18.6);
    P.ty = clamp(cam.y + (e.clientY - H / 2) / SCALE, 0.4, 15.8);
  }
  addEventListener("pointermove", (e) => {
    if (G.state !== "play" || DEMO) return;
    if (drag) { P.tx = clamp(drag.px + (e.clientX - drag.x) / SCALE * 1.15, 0.4, 18.6); P.ty = clamp(drag.py + (e.clientY - drag.y) / SCALE * 1.15, 0.4, 15.8); }
    else if (!COARSE) aim(e);
  });
  addEventListener("pointerup", () => { drag = null; });
  const keys = {};
  addEventListener("keydown", (e) => { keys[e.code] = true; if (/^Arrow/.test(e.code)) e.preventDefault(); if ((e.code === "Enter" || e.code === "Space") && G.state === "title" && !$("start").disabled) begin(); if ((e.code === "Enter") && G.state === "end") begin(); });
  addEventListener("keyup", (e) => { keys[e.code] = false; });
  function keySteer(dt) {
    if (G.state !== "play" || DEMO) return;
    const dx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0), dy = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
    if (dx || dy) { P.tx = clamp(P.x + dx * 1.2, 0.4, 18.6); P.ty = clamp(P.y + dy * 1.2, 0.4, 15.8); }
  }
  $("start").onclick = begin;
  $("again").onclick = begin;
  $("mute").onclick = () => $("mute").setAttribute("aria-pressed", String(audio.toggle()));
  $("dareBtn").onclick = async () => {
    const text = "I scored " + result.score.toLocaleString("en-US") + " keeping a phone alive at 1%. Beat that.";
    try { if (navigator.share && COARSE) await navigator.share({ title: "1%", text, url: link() }); else { await navigator.clipboard.writeText(text + " " + link()); $("dareBtn").textContent = "Dare copied"; } }
    catch (err) { if (err && err.name !== "AbortError") prompt("Copy your dare:", link()); }
  };
  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => { G.hidden = document.hidden; });

  function tick(dt) { keySteer(dt); update(dt); draw(); }

  function boot() {
    resize();
    if (dare != null) { $("dare").hidden = false; $("dare").textContent = "A friend scored " + dare.toLocaleString("en-US") + ". Beat it."; }
    $("start").disabled = false; $("start").textContent = "Find a charger";
    if (CAPTURE) {
      window.__game = { step(dt) { tick(dt); }, render() { draw(); }, begin, finish, get state() { return { state: G.state, batt: +G.batt.toFixed(1), score: Math.round(G.score), plugs: G.plugs, hits: G.hits, t: +G.time.toFixed(1), x: +P.x.toFixed(1), y: +P.y.toFixed(1) }; } };
      for (let i = 0; i < 30; i++) tick(1 / 30);
      return;
    }
    let last = performance.now();
    (function loop(now) { requestAnimationFrame(loop); const dt = Math.min(0.04, (now - last) / 1000); last = now; if (!G.hidden) tick(dt); })(last);
  }
  const fonts = document.fonts && document.fonts.load ? document.fonts.load("700 40px Fredoka", "1%") : Promise.resolve();
  Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]).then(boot, boot);
})();
