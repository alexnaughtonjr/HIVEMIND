(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const CAPTURE = params.has("capture");
  const DEMO = (CAPTURE && !params.has("manual")) || params.has("demo");
  const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const COARSE = matchMedia("(pointer: coarse)").matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const TAU = Math.PI * 2;
  const ROUND = 35;
  const KEY = "hivemind.highscore.still-2026";
  const canvas = $("view"), ctx = canvas.getContext("2d");
  let W = 0, H = 0, DPR = 1, desk = null, slots = [], CW = 200, CH = 130;

  const FORMS = [
    ["Check", "#d9f2e4", "Pay to: the pizza guy"], ["Homework", "#fffdf4", "Name: me"], ["Dentist form", "#e3eeff", "Flossing? Sure"],
    ["Permission slip", "#fff1c2", "Field trip: couch"], ["Leftovers", "#ffe1d6", "Label: probably soup"], ["Diary", "#f0e4ff", "Dear diary, again"],
    ["Sign-in sheet", "#fffdf4", "Gym, visit #1"], ["Receipt", "#f4f4f0", "One (1) planner"], ["Birthday card", "#ffe3ef", "Happy birthday!"], ["Resolutions", "#e0f6f7", "1. Write the right year"]
  ];
  const WRONG = ["2026", "2026", "2026", "2026", "2025", "2016", "20267", "20026", "1926"];
  const OOPS = ["It's 2027!", "Nice try", "Time traveler", "Muscle memory", "Wake up"];
  const MONTHS = ["Jan", "Feb", "Mar"];

  const G = { state: "title", t: 0, time: 0, score: 0, fixed: 0, missed: 0, oops: 0, combo: 0, bestCombo: 0, shake: 0, hidden: false };
  let cards = [], parts = [], floats = [], ink = [], pen = null, auto = null, next = 0, spawned = 0, result = null;
  let best = null;
  try { best = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
  const dare = (() => { const m = /^(\d{1,6})$/.exec(params.get("c") || ""); return m ? +m[1] : null; })();
  let seed = 27;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  function resize() {
    DPR = CAPTURE ? Math.min(devicePixelRatio || 1, 2) : Math.min(devicePixelRatio || 1, COARSE ? 1.75 : 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    const portrait = H > W;
    const cols = portrait ? 2 : 3, rows = portrait ? 3 : 2;
    const top = 84, bottom = 24;
    const aw = Math.min(W - 20, 1100), ah = H - top - bottom;
    const sw = aw / cols, sh = ah / rows;
    const ratio = portrait ? 1.2 : 1.45;
    CW = Math.min(sw * 0.94, sh * 0.92 * ratio, 320); CH = CW / ratio;
    slots = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) slots.push({ x: (W - aw) / 2 + sw * (c + 0.5), y: top + sh * (r + 0.5) });
    cards.forEach((c) => { const s = slots[c.slot % slots.length]; c.x = s.x; c.y = s.y; });
    makeDesk();
  }

  function makeDesk() {
    desk = document.createElement("canvas"); desk.width = W; desk.height = H;
    const d = desk.getContext("2d");
    const g = d.createRadialGradient(W * 0.5, H * 0.4, 20, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
    g.addColorStop(0, "#2f948c"); g.addColorStop(1, "#14504d");
    d.fillStyle = g; d.fillRect(0, 0, W, H);
    for (let i = 0; i <= Math.max(W, H); i += 32) {
      d.fillStyle = i % 160 === 0 ? "rgba(255,255,255,.13)" : "rgba(255,255,255,.06)";
      d.fillRect(i, 0, 1, H); d.fillRect(0, i, W, 1);
    }
    d.strokeStyle = "rgba(255,255,255,.1)"; d.lineWidth = 2;
    d.beginPath(); d.moveTo(0, H); d.lineTo(H, 0); d.moveTo(W, H); d.lineTo(W - H, 0); d.stroke();
    // coffee mug in a corner
    const mx = W - 10, my = H - 6;
    d.fillStyle = "rgba(0,0,0,.2)"; d.beginPath(); d.arc(mx + 8, my + 10, 78, 0, TAU); d.fill();
    d.fillStyle = "#ffd25a"; d.beginPath(); d.arc(mx, my, 74, 0, TAU); d.fill();
    d.fillStyle = "#5a3320"; d.beginPath(); d.arc(mx, my, 60, 0, TAU); d.fill();
    d.strokeStyle = "rgba(255,220,180,.35)"; d.lineWidth = 5; d.beginPath(); d.arc(mx, my, 42, 3.4, 4.4); d.stroke();
    // pencil
    d.save(); d.translate(W * 0.08, H - 30); d.rotate(-0.5);
    d.fillStyle = "rgba(0,0,0,.2)"; d.fillRect(-60, -2, 190, 16);
    d.fillStyle = "#ffb627"; d.fillRect(-60, -8, 160, 16);
    d.fillStyle = "#ff8fa3"; d.fillRect(-80, -8, 20, 16);
    d.fillStyle = "#c9ccd1"; d.fillRect(-64, -8, 10, 16);
    d.fillStyle = "#f1cf9a"; d.beginPath(); d.moveTo(100, -8); d.lineTo(128, 0); d.lineTo(100, 8); d.fill();
    d.fillStyle = "#333"; d.beginPath(); d.moveTo(118, -3); d.lineTo(128, 0); d.lineTo(118, 3); d.fill();
    d.restore();
  }

  function spawn(force) {
    const free = slots.map((s, i) => i).filter((i) => !cards.some((c) => c.slot === i));
    if (!free.length) return;
    const slot = pick(free), s = slots[slot];
    const good = !force && spawned > 2 && rnd() < 0.26;
    const year = force || (good ? "2027" : spawned < 3 ? "2026" : pick(WRONG));
    spawned++;
    const life = Math.max(1.7, 3.1 - G.time * 0.04) * (good ? 0.8 : 1);
    cards.push({ slot, x: s.x + (rnd() - 0.5) * 8, y: s.y + (rnd() - 0.5) * 8, rot: (rnd() - 0.5) * 0.16, form: pick(FORMS), year, good, t: 0, life, done: 0, how: "", day: 1 + Math.floor(rnd() * 28) });
  }

  function begin() {
    const asked = /^(\d{1,9})$/.exec(params.get("seed") || "");
    seed = (asked ? +asked[1] : CAPTURE ? 27 : Math.floor(Math.random() * 1e6)) + 1;
    rnd(); rnd();
    Object.assign(G, { state: "play", time: 0, score: 0, fixed: 0, missed: 0, oops: 0, combo: 0, bestCombo: 0, shake: 0 });
    cards = []; parts = []; floats = []; ink = []; pen = null; auto = null; spawned = 0; next = 0.6;
    spawn("2026"); spawn("2026"); spawn("20267");
    $("title").hidden = true; $("end").hidden = true; $("hud").hidden = false;
    if (document.activeElement) document.activeElement.blur();
    hud(); audio.start();
  }

  function float(text, x, y, col) { floats.push({ text, x: clamp(x, 70, W - 70), y, t: 0, col }); }
  function burst(x, y, cols, n) {
    if (CALM) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = 80 + Math.random() * 260; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, t: 0.5 + Math.random() * 0.4, r: Math.random() * 6, col: cols[i % cols.length] }); }
  }

  function strike(c) {
    c.done = 0.001;
    if (c.good) {
      c.how = "oops"; G.oops++; G.combo = 0; G.score = Math.max(0, G.score - 100); G.shake = 1;
      float("That one was right!", c.x, c.y - CH * 0.3, "#ff8a7a"); audio.bad();
    } else {
      c.how = "fixed"; G.fixed++; G.combo++; G.bestCombo = Math.max(G.bestCombo, G.combo);
      const mult = Math.min(5, 1 + Math.floor(G.combo / 4));
      const pts = 50 * mult + Math.round(50 * (1 - c.t / c.life));
      G.score += pts;
      burst(c.x, c.y, ["#ffd25a", "#ff4b3e", "#fff8e8", "#7fe0c8"], 14);
      float(G.combo % 5 === 0 ? pick(OOPS) + " x" + mult : "+" + pts, c.x, c.y - CH * 0.45, "#ffd25a");
      audio.good(G.combo);
    }
    hud();
  }

  function penDown(x, y) { pen = { x, y, sx: x, sy: y, moved: 0, hit: false, inside: new Map() }; ink.push({ x, y, t: 0, start: true }); }
  function penMove(x, y) {
    if (!pen) return;
    const dist = Math.hypot(x - pen.x, y - pen.y);
    const n = Math.max(1, Math.ceil(dist / 8));
    const step = dist / n;
    for (let i = 1; i <= n; i++) {
      const px = pen.x + (x - pen.x) * i / n, py = pen.y + (y - pen.y) * i / n;
      for (const c of cards) {
        if (c.done) continue;
        if (Math.abs(px - c.x) < CW * 0.5 && Math.abs(py - c.y) < CH * 0.5) {
          const v = (pen.inside.get(c) || 0) + step;
          pen.inside.set(c, v);
          if (v > CW * 0.22) { pen.hit = true; strike(c); }
        }
      }
    }
    pen.moved += dist; pen.x = x; pen.y = y;
    ink.push({ x, y, t: 0 });
  }
  function penUp() {
    if (pen && !pen.hit && pen.moved < 10) {
      const c = cards.find((c) => !c.done && Math.abs(pen.x - c.x) < CW / 2 && Math.abs(pen.y - c.y) < CH / 2);
      if (c) float("Swipe across it!", c.x, c.y - CH * 0.4, "#fff8e8");
    }
    pen = null;
  }

  function autopilot(dt) {
    if (!auto) {
      const c = cards.filter((c) => !c.done && !c.good && c.t > 0.8).sort((a, b) => b.t - a.t)[0];
      if (c) { auto = { c, t: 0 }; penDown(c.x - CW * 0.38, c.y + CH * 0.2); }
      return;
    }
    auto.t += dt / 0.18;
    const k = Math.min(1, auto.t);
    penMove(auto.c.x - CW * 0.38 + CW * 0.76 * k, auto.c.y + CH * (0.2 - 0.25 * k));
    if (k >= 1) { penUp(); auto = null; }
  }

  function update(dt) {
    G.t += dt;
    G.shake = Math.max(0, G.shake - dt * 3);
    parts.forEach((p) => { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.r += dt * 8; });
    parts = parts.filter((p) => p.t > 0);
    floats.forEach((f) => { f.t += dt; }); floats = floats.filter((f) => f.t < 0.9);
    ink.forEach((p) => { p.t += dt; }); ink = ink.filter((p) => p.t < 0.3);
    if (G.state !== "play") return;
    G.time += dt;
    if (DEMO) autopilot(dt);
    next -= dt;
    if (next <= 0) { spawn(); if (G.time > 18 && rnd() < 0.3) spawn(); next = Math.max(0.42, 0.95 - G.time * 0.016); }
    for (const c of cards) {
      if (c.done) { c.done += dt; continue; }
      c.t += dt;
      if (c.t >= c.life) {
        c.done = 0.001;
        if (c.good) { c.how = "kept"; G.score += 25; float("Kept +25", c.x, c.y - CH * 0.4, "#7fe0c8"); }
        else { c.how = "missed"; G.missed++; G.combo = 0; float("Filed as " + c.year, c.x, c.y - CH * 0.4, "#ff8a7a"); audio.bad(); }
      }
    }
    cards = cards.filter((c) => c.done < 0.55);
    hud();
    if (G.time >= ROUND) finish();
  }

  function hud() {
    const mult = Math.min(5, 1 + Math.floor(G.combo / 4));
    $("score").textContent = G.score.toLocaleString("en-US");
    $("combo").textContent = G.combo > 1 ? G.combo + " in a row" + (mult > 1 ? " · x" + mult : "") : "points";
    const day = Math.min(89, Math.floor(G.time / ROUND * 90));
    $("clock").textContent = MONTHS[Math.floor(day / 30)] + " " + (day % 30 + 1);
    $("left").textContent = Math.max(0, Math.ceil(ROUND - G.time)) + "s left";
  }

  function finish() {
    G.state = "end"; pen = null; auto = null;
    const s = G.score;
    const rank = s < 500 ? "Still living in 2026" : s < 2000 ? "See you in March" : s < 4000 ? "The bank has questions" : s < 6500 ? "Mostly caught up" : s < 9500 ? "Calendar champion" : "You ARE the calendar";
    result = { score: s };
    let record = false;
    try { if (s > 0 && (best == null || s > +best)) { localStorage.setItem(KEY, String(s)); best = String(s); record = true; } } catch (e) { /* private mode */ }
    const f = (n) => n.toLocaleString("en-US");
    $("hud").hidden = true;
    $("why").textContent = record ? "New best!" : "Q1 report card";
    $("rank").textContent = rank;
    $("final").textContent = f(s);
    $("stats").textContent = G.fixed + " fixed · " + G.missed + " slipped by · best streak " + G.bestCombo + (!record && best ? " · best " + f(+best) : "");
    $("versus").textContent = dare == null ? "" : s > dare ? "You beat your friend by " + f(s - dare) : s === dare ? "Tied with your friend" : "Your friend is " + f(dare - s) + " ahead";
    $("post").href = "https://x.com/intent/post?text=" + encodeURIComponent("I fixed " + G.fixed + " wrong years and scored " + f(s) + " in Still Writing 2026.\n\"" + rank + "\"\n\nDoes your hand know it's 2027?") + "&url=" + encodeURIComponent(link());
    $("dareBtn").textContent = "Dare a friend";
    $("end").hidden = false;
    audio.end();
  }
  const link = () => location.origin + location.pathname + (result ? "?c=" + result.score : "");

  const audio = (() => {
    let ac, master, on = true;
    const tone = (f, len, type, vol, to, delay) => {
      if (!ac) return;
      const t = ac.currentTime + (delay || 0), o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
    };
    return {
      start() { if (CAPTURE) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; try { if (!ac) { ac = new AC(); master = ac.createGain(); master.gain.value = on ? 0.45 : 0; master.connect(ac.destination); } ac.resume(); } catch (e) { ac = null; } },
      toggle() { on = !on; if (ac) master.gain.value = on ? 0.45 : 0; return on; },
      good(n) { const f = 440 * Math.pow(2, Math.min(n, 12) / 12); tone(f, 0.12, "triangle", 0.25, f * 1.5); },
      bad() { tone(200, 0.2, "square", 0.08, 110); },
      end() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.2, "triangle", 0.2, 0, i * 0.1)); }
    };
  })();

  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  const font = (px) => { ctx.font = "700 " + Math.round(px) + "px Fredoka, sans-serif"; };

  function drawCard(c) {
    const w = CW, h = CH;
    let sc = 1, a = 1, dy = 0;
    if (!CALM && c.t < 0.2) { const k = c.t / 0.2; sc = 0.6 + 0.5 * k - 0.1 * k * k; }
    if (c.done > 0.3) { const k = (c.done - 0.3) / 0.25; a = 1 - k; if (!CALM) { dy = k * 40; sc = 1 - k * 0.2; } }
    ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.translate(c.x, c.y + dy); ctx.rotate(c.rot); ctx.scale(sc, sc);
    ctx.fillStyle = "rgba(0,30,28,.3)"; rr(-w / 2 + 5, -h / 2 + 8, w, h, 8); ctx.fill();
    ctx.fillStyle = c.form[1]; rr(-w / 2, -h / 2, w, h, 8); ctx.fill();
    ctx.fillStyle = "rgba(35,48,74,.1)"; ctx.fillRect(-w / 2, -h / 2 + 8, w, h * 0.2);
    ctx.fillStyle = "#23304a"; ctx.textAlign = "left"; font(h * 0.13); ctx.fillText(c.form[0], -w / 2 + w * 0.07, -h / 2 + 8 + h * 0.145, w * 0.86);
    ctx.fillStyle = "rgba(35,48,74,.6)"; font(h * 0.1); ctx.fillText(c.form[2], -w / 2 + w * 0.07, -h * 0.08, w * 0.86);
    // handwritten year
    const yx = 0, yy = h * 0.3;
    ctx.save(); ctx.translate(yx, yy); ctx.transform(1, 0, -0.12, 1, 0, 0);
    ctx.textAlign = "center"; font(Math.min(h * 0.38, w * 0.3)); ctx.fillStyle = "#2a4fb8"; ctx.fillText(c.year, 0, 0, w * 0.8);
    const tw = Math.min(w * 0.8, ctx.measureText(c.year).width);
    ctx.restore();
    ctx.fillStyle = "rgba(35,48,74,.35)"; ctx.fillRect(-w * 0.4, yy + h * 0.05, w * 0.8, 2);
    if (!c.done) {
      const k = 1 - c.t / c.life;
      ctx.fillStyle = k < 0.3 ? "#ff4b3e" : "#23304a"; ctx.globalAlpha = 0.55; ctx.fillRect(-w / 2 + 8, h / 2 - 7, (w - 16) * k, 4); ctx.globalAlpha = 1;
    } else if (c.how === "fixed" || c.how === "oops") {
      ctx.strokeStyle = "#ff4b3e"; ctx.lineWidth = h * 0.05; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-tw / 2 - 8, yy - h * 0.04); ctx.lineTo(tw / 2 + 8, yy - h * 0.2); ctx.lineTo(-tw / 2, yy - h * 0.16); ctx.lineTo(tw / 2 + 6, yy - h * 0.06); ctx.stroke();
      ctx.save(); ctx.translate(w * 0.2, -h * 0.2); ctx.rotate(-0.15);
      const pop = CALM ? 1 : 1 + Math.max(0, 0.5 - c.done * 4); ctx.scale(pop, pop);
      ctx.fillStyle = c.how === "fixed" ? "#ff4b3e" : "#23304a"; rr(-w * 0.2, -h * 0.13, w * 0.4, h * 0.26, 8); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.textAlign = "center"; font(h * 0.2); ctx.fillText(c.how === "fixed" ? "2027" : "OOPS", 0, h * 0.07);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawTitle() {
    const portrait = H > W;
    const save = [CW, CH];
    CW = portrait ? Math.min(W * 0.62, H * 0.36) : Math.min(W * 0.26, H * 0.38); CH = CW / 1.45;
    const cy = H * (portrait ? 0.46 : 0.48);
    const off = portrait ? W * 0.16 : CW * 1.05;
    const set = [[-1, 1, "20267", -0.14, 0], [1, 0, "2025", 0.13, 0], [0, 9, "2026", -0.04, 1]];
    for (const [o, f, y, r, main] of set) {
      const ph = (G.t % 3);
      const c = { x: W / 2 + o * off, y: cy + (main ? 10 : -CW * (portrait ? 0.12 : 0.02)) + (CALM ? 0 : Math.sin(G.t * 1.6 + o) * 5), rot: r, form: FORMS[f], year: y, t: 0.5, life: 3, done: 0, how: "" };
      if (main && ph > 1.2 && ph < 2.7) { c.done = Math.min(0.29, ph - 1.2 + 0.001); c.how = "fixed"; }
      drawCard(c);
    }
    [CW, CH] = save;
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.drawImage(desk, 0, 0, W, H);
    if (G.state === "title") { drawTitle(); return; }
    const sh = CALM ? 0 : G.shake * 8;
    ctx.save(); ctx.translate(Math.sin(G.t * 60) * sh, 0);
    cards.forEach(drawCard);
    for (const p of parts) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.col; ctx.fillRect(-5, -3, 10, 6); ctx.restore(); }
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#ff4b3e";
    for (let i = 1; i < ink.length; i++) {
      if (ink[i].start) continue;
      ctx.lineWidth = 2 + 9 * (1 - ink[i].t / 0.3);
      ctx.beginPath(); ctx.moveTo(ink[i - 1].x, ink[i - 1].y); ctx.lineTo(ink[i].x, ink[i].y); ctx.stroke();
    }
    ctx.textAlign = "center"; font(clamp(CW * 0.12, 18, 28));
    for (const f of floats) {
      ctx.globalAlpha = clamp((0.9 - f.t) / 0.3, 0, 1);
      const y = Math.max(100, f.y - (CALM ? 0 : f.t * 40));
      ctx.lineWidth = 5; ctx.strokeStyle = "#0e3d3b"; ctx.strokeText(f.text, f.x, y); ctx.fillStyle = f.col; ctx.fillText(f.text, f.x, y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  canvas.addEventListener("pointerdown", (e) => { if (G.state !== "play" || DEMO) return; audio.start(); try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } penDown(e.clientX, e.clientY); });
  canvas.addEventListener("pointermove", (e) => { if (G.state === "play" && !DEMO) penMove(e.clientX, e.clientY); });
  canvas.addEventListener("pointerup", () => { if (!DEMO) penUp(); });
  canvas.addEventListener("pointercancel", () => { if (!DEMO) penUp(); });
  $("start").onclick = begin; $("again").onclick = begin;
  $("mute").onclick = () => $("mute").setAttribute("aria-pressed", String(audio.toggle()));
  $("dareBtn").onclick = async () => {
    const text = "I scored " + result.score.toLocaleString("en-US") + " in Still Writing 2026. Beat that.";
    try { if (navigator.share && COARSE) await navigator.share({ title: "Still Writing 2026", text, url: link() }); else { await navigator.clipboard.writeText(text + " " + link()); $("dareBtn").textContent = "Dare copied"; } }
    catch (err) { if (err && err.name !== "AbortError") prompt("Copy your dare:", link()); }
  };
  addEventListener("keydown", (e) => { if (e.code === "Enter" && (G.state === "end" || (G.state === "title" && !$("start").disabled))) { e.preventDefault(); begin(); } });
  addEventListener("resize", () => { resize(); draw(); });
  document.addEventListener("visibilitychange", () => { G.hidden = document.hidden; pen = null; });

  function boot() {
    resize();
    if (dare != null) { $("dare").hidden = false; $("dare").textContent = "A friend scored " + dare.toLocaleString("en-US") + ". Beat it."; }
    $("start").disabled = false; $("start").textContent = "Grab the red pen";
    if (CAPTURE) {
      window.__game = { step(dt) { update(dt); }, render: draw, begin, finish,
        get cards() { return cards.filter((c) => !c.done).map((c) => ({ x: c.x, y: c.y, w: CW, good: c.good })); },
        get state() { return { state: G.state, score: G.score, fixed: G.fixed, missed: G.missed, oops: G.oops, t: +G.time.toFixed(1) }; } };
      update(0.01); draw();
      return;
    }
    let last = performance.now();
    (function loop(now) { requestAnimationFrame(loop); const dt = clamp((now - last) / 1000, 0, 0.05); last = now; if (!G.hidden) { update(dt); draw(); } })(last);
  }
  const fonts = document.fonts && document.fonts.load ? document.fonts.load("700 40px Fredoka", "2026") : Promise.resolve();
  Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]).then(boot, boot);
})();
