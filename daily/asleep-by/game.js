(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const CAPTURE = params.has("capture");
  const DEMO = CAPTURE || params.has("demo");
  const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const COARSE = matchMedia("(pointer: coarse)").matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const TAU = Math.PI * 2;
  const ROUND = 36;

  const canvas = $("view"), ctx = canvas.getContext("2d");
  let W = 0, H = 0, DPR = 1;

  const G = { state: "title", t: 0, time: 0, sleep: 28, score: 0, grabs: 0, traps: 0, shake: 0, hidden: false };
  let items = [], parts = [], floats = [], sparks = [];
  let best = null;
  try { best = localStorage.getItem("hivemind.highscore.asleep-by"); } catch (e) { /* private mode */ }
  const dare = (() => { const m = /^(\d{1,6})$/.exec(params.get("c") || ""); return m ? +m[1] : null; })();
  let seed = 30;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const GOOD = [
    { kind: "coffee", label: "coffee", wake: 13, col: "#c9844a" },
    { kind: "water", label: "cold water", wake: 11, col: "#6ec8ff" },
    { kind: "grapes", label: "grapes", wake: 9, col: "#8d6bff" },
    { kind: "remote", label: "the remote", wake: 8, col: "#ffd56a" }
  ];
  const BAD = [
    { kind: "pillow", label: "pillow", nap: 18, col: "#f2d7ea" },
    { kind: "blanket", label: "blanket", nap: 16, col: "#9eb6e8" },
    { kind: "eyes", label: "resting my eyes", nap: 20, col: "#c9b7ff" }
  ];

  function spawn() {
    const bad = rnd() < 0.42;
    const spec = bad ? BAD[Math.floor(rnd() * BAD.length)] : GOOD[Math.floor(rnd() * GOOD.length)];
    const pad = COARSE ? 48 : 42;
    let x = W * 0.5, y = H * 0.36;
    for (let n = 0; n < 16; n++) {
      x = pad + rnd() * Math.max(40, W - pad * 2);
      y = H * 0.26 + rnd() * H * 0.28;
      if (items.every((it) => Math.hypot(it.x - x, it.y - y) > 78)) break;
    }
    items.push({
      ...spec,
      bad,
      x, y,
      r: COARSE ? 36 : 32,
      t: 0,
      life: bad ? 2.5 : 2.2,
      bob: rnd() * TAU
    });
  }

  function begin() {
    const asked = /^(\d{1,9})$/.exec(params.get("seed") || "");
    seed = asked ? +asked[1] : CAPTURE ? 30 : Math.floor(Math.random() * 1e6) + 1;
    Object.assign(G, { state: "play", time: 0, sleep: 32, score: 0, grabs: 0, traps: 0, shake: 0 });
    items = []; parts = []; floats = []; sparks = [];
    nextSpawn = 0.15;
    $("title").hidden = true; $("end").hidden = true; $("hud").hidden = false;
    hud(); audio.start();
    float("stay awake", W * 0.5, H * 0.42, "#ffd56a");
  }
  let nextSpawn = 0;

  function float(text, x, y, col) { floats.push({ text, x, y, t: 0, col: col || "#fff" }); }
  function burst(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = 40 + Math.random() * 90;
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.45 + Math.random() * 0.3, col });
    }
  }

  function update(dt) {
    G.t += dt;
    if (G.state !== "play") { stepFx(dt); if (G.state === "title") idleSpark(dt); return; }
    G.time += dt;
    if (DEMO) autopilot();

    const rise = 8.4 + G.time * 0.14;
    G.sleep = clamp(G.sleep + rise * dt, 0, 100);
    G.score += dt * 12 * (G.sleep < 55 ? 1.4 : 1);

    nextSpawn -= dt;
    if (nextSpawn <= 0 && items.length < 5) {
      spawn();
      nextSpawn = Math.max(0.38, 0.72 - G.time * 0.008);
    }

    for (const it of items) {
      it.t += dt;
      it.bob += dt * 3;
      it.life -= dt;
      if (it.life <= 0) {
        it.dead = true;
        if (!it.bad) { G.sleep = clamp(G.sleep + 9, 0, 100); float("missed", it.x, it.y, "#ffb4be"); }
      }
    }
    items = items.filter((it) => !it.dead);
    stepFx(dt);
    hud();
    if (G.sleep >= 100) finish(false);
    else if (G.time >= ROUND) finish(true);
  }

  function idleSpark(dt) {
    if (CALM || rnd() > 0.08) return;
    sparks.push({ x: rnd() * W, y: H * 0.18, t: 0.8, col: rnd() > 0.5 ? "#ffd56a" : "#9df5e0" });
  }

  function stepFx(dt) {
    G.shake = Math.max(0, G.shake - dt * 3);
    parts.forEach((p) => { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 40 * dt; });
    parts = parts.filter((p) => p.t > 0);
    floats.forEach((f) => { f.t += dt; });
    floats = floats.filter((f) => f.t < 1);
    sparks.forEach((s) => { s.t -= dt; });
    sparks = sparks.filter((s) => s.t > 0);
  }

  function autopilot() {
    let pick = null;
    items.forEach((it) => {
      if (it.bad) return;
      if (!pick || it.life < pick.life) pick = it;
    });
    if (pick && pick.life < 1.65) tap(pick.x, pick.y);
  }

  function tap(x, y) {
    if (G.state !== "play" || DEMO && !CAPTURE && !params.has("demo")) return;
    let hit = null, bestD = 1e9;
    items.forEach((it) => {
      const d = Math.hypot(it.x - x, it.y - y);
      if (d < it.r + 10 && d < bestD) { bestD = d; hit = it; }
    });
    if (!hit) return;
    hit.dead = true;
    if (hit.bad) {
      G.sleep = clamp(G.sleep + hit.nap, 0, 100);
      G.traps++; G.shake = 1;
      burst(hit.x, hit.y, hit.col, 12);
      float("+" + hit.nap + " sleepy", hit.x, hit.y - 18, "#ff8aa0");
      audio.trap();
    } else {
      G.sleep = clamp(G.sleep - hit.wake, 0, 100);
      G.grabs++; G.score += 80 + Math.round((1 - hit.life / 2.05) * 40);
      burst(hit.x, hit.y, hit.col, 14);
      float("-" + hit.wake + " " + hit.label, hit.x, hit.y - 18, "#146b3a");
      audio.wake();
    }
    items = items.filter((it) => !it.dead);
    hud();
  }

  function hud() {
    const s = G.sleep;
    $("fill").style.transform = "scaleX(" + (1 - s / 100).toFixed(3) + ")";
    $("sleepLabel").textContent = s > 78 ? "nodding off" : s > 48 ? "heavy eyes" : "awake";
    const meter = document.querySelector(".meter");
    meter.classList.toggle("tired", s > 48 && s <= 78);
    meter.classList.toggle("gone", s > 78);
    const left = Math.max(0, ROUND - G.time);
    const clockMin = left > 18 ? 39 : left > 6 ? 59 : 0;
    const hour = left > 18 ? 11 : left > 6 ? 11 : 12;
    $("clock").textContent = hour + ":" + String(clockMin).padStart(2, "0");
    if (G.time >= ROUND - 0.05) $("clock").textContent = "12:00";
    $("score").textContent = Math.round(G.score).toLocaleString("en-US");
  }

  let result = null;
  function finish(won) {
    G.state = "end";
    const score = Math.round(G.score + (won ? (100 - G.sleep) * 8 : 0));
    const rank = !won
      ? (G.time < 8 ? "Asleep by 11:40" : G.time < 22 ? "Out before the countdown" : "Snored through almost midnight")
      : G.sleep < 35 ? "Wide awake at midnight" : G.traps === 0 ? "Made it, barely" : "Saw midnight, regretted the pillow";
    result = { score, won };
    let record = false;
    try {
      if (best == null || score > +best) { localStorage.setItem("hivemind.highscore.asleep-by", String(score)); best = String(score); record = true; }
    } catch (e) { /* private mode */ }
    $("hud").hidden = true;
    $("why").textContent = won ? "Midnight. Still awake." : "Asleep at " + clockNow() + ".";
    $("rank").textContent = rank;
    $("stats").textContent = score.toLocaleString("en-US") + " points · " + G.grabs + " wake-ups · " + G.traps + " traps" + (record ? " · new best" : best ? " · best " + Number(best).toLocaleString("en-US") : "");
    $("versus").textContent = dare == null ? "" : score > dare ? "You beat your friend by " + (score - dare).toLocaleString("en-US") : "Your friend is " + (dare - score).toLocaleString("en-US") + " ahead";
    $("post").href = "https://x.com/intent/post?text=" + encodeURIComponent((won ? "I stayed awake until midnight." : "I was asleep by " + clockNow() + ".") + "\nScore: " + score.toLocaleString("en-US") + ". " + rank + ".\n\nCan you stay up?") + "&url=" + encodeURIComponent(link());
    $("dareBtn").textContent = "Dare a friend";
    $("end").hidden = false;
  }
  function clockNow() {
    if (G.time >= ROUND) return "12:00";
    return G.time < 18 ? "11:40" : "11:59";
  }
  const link = () => location.origin + location.pathname + (result ? "?c=" + result.score : "");

  const audio = (() => {
    let ac, master, on = true;
    const tone = (f, len, type, vol, to) => {
      if (!ac) return;
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
    };
    return {
      start() {
        if (CAPTURE) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
          if (!ac) { ac = new AC(); master = ac.createGain(); master.gain.value = on ? 0.5 : 0; master.connect(ac.destination); }
          ac.resume();
        } catch (e) { ac = null; }
      },
      toggle() { on = !on; if (ac) master.gain.value = on ? 0.5 : 0; return on; },
      wake() { tone(620, 0.1, "triangle", 0.2, 920); },
      trap() { tone(240, 0.22, "sine", 0.18, 110); }
    };
  })();

  function resize() {
    DPR = CAPTURE ? 1 : Math.min(devicePixelRatio || 1, COARSE ? 1.6 : 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  }

  function drawPerson(cx, cy, scale, sleep) {
    const nod = (sleep / 100) * 0.35;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(nod);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#3d2a68";
    ctx.beginPath(); ctx.ellipse(0, 28, 34, 16, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#ffd7b0";
    ctx.beginPath(); ctx.arc(0, -8, 22, 0, TAU); ctx.fill();
    ctx.fillStyle = "#2a1848";
    ctx.beginPath(); ctx.moveTo(-16, -22); ctx.lineTo(0, -46); ctx.lineTo(16, -22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffd56a";
    ctx.beginPath(); ctx.arc(0, -46, 4, 0, TAU); ctx.fill();
    const shut = sleep > 70 || (G.state === "end" && G.sleep >= 100);
    ctx.strokeStyle = "#2a1848"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
    if (shut) {
      ctx.beginPath(); ctx.moveTo(-10, -8); ctx.lineTo(-3, -8); ctx.moveTo(3, -8); ctx.lineTo(10, -8); ctx.stroke();
    } else {
      ctx.fillStyle = "#2a1848";
      ctx.beginPath(); ctx.arc(-7, -9, 2.4, 0, TAU); ctx.arc(7, -9, 2.4, 0, TAU); ctx.fill();
    }
    ctx.beginPath();
    if (shut) ctx.arc(0, 4, 5, 0.15, Math.PI - 0.15);
    else ctx.arc(0, 2, 6, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.restore();
  }

  function drawItem(it) {
    const y = it.y + Math.sin(it.bob) * 5;
    const fade = clamp(it.life / 0.45, 0, 1);
    ctx.globalAlpha = fade;
    ctx.fillStyle = "rgba(0,0,0,.25)";
    ctx.beginPath(); ctx.ellipse(it.x, y + it.r * 0.85, it.r * 0.7, 7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = it.col;
    ctx.beginPath(); ctx.arc(it.x, y, it.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = it.bad ? "rgba(255,180,200,.9)" : "rgba(255,255,255,.7)"; ctx.lineWidth = 3; ctx.stroke();
    drawIcon(it.kind, it.x, y, it.r);
    ctx.textAlign = "center";
    ctx.font = "700 13px Fredoka, sans-serif";
    const tw = ctx.measureText(it.label).width;
    ctx.fillStyle = "rgba(20,12,40,.82)";
    ctx.fillRect(it.x - tw / 2 - 6, y - it.r - 20, tw + 12, 18);
    ctx.fillStyle = "#fff6ea";
    ctx.fillText(it.label, it.x, y - it.r - 6);
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#1b1040"); sky.addColorStop(0.55, "#3a2068"); sky.addColorStop(1, "#24143f");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "rgba(255, 213, 106, .9)";
    for (let i = 0; i < 9; i++) {
      const x = (i + 0.5) * (W / 9);
      ctx.beginPath(); ctx.arc(x, 78 + Math.sin(G.t * 2 + i) * 3, 4, 0, TAU); ctx.fill();
      if (i) { ctx.strokeStyle = "rgba(255,213,106,.35)"; ctx.beginPath(); ctx.moveTo(x - W / 9, 78); ctx.lineTo(x, 78); ctx.stroke(); }
    }

    sparks.forEach((s) => { ctx.globalAlpha = s.t; ctx.fillStyle = s.col; ctx.fillRect(s.x, s.y, 3, 3); });
    ctx.globalAlpha = 1;

    const couchY = H * (H > W ? 0.62 : 0.64);
    ctx.fillStyle = "#5b3d86";
    roundRect(W * 0.5 - Math.min(210, W * 0.38), couchY, Math.min(420, W * 0.76), H * 0.2, 28);
    ctx.fill();
    ctx.fillStyle = "#6d4a9c";
    roundRect(W * 0.5 - Math.min(190, W * 0.34), couchY - 18, Math.min(380, W * 0.68), 36, 16);
    ctx.fill();

    const sleepShow = G.state === "title" ? 62 + Math.sin(G.t * 1.4) * 8 : G.sleep;
    drawPerson(W * 0.5, couchY - 8, Math.min(1.35, W / 420), sleepShow);

    if (G.state === "title" || G.state === "play") {
      ctx.fillStyle = "rgba(255,246,234,.9)";
      ctx.font = "700 " + Math.round(Math.min(28, W * 0.045)) + "px Fredoka, sans-serif";
      ctx.textAlign = "center";
      if (G.state === "title") ctx.fillText("11:40", W * 0.5, couchY + H * 0.16);
    }

    const sh = CALM ? 0 : G.shake * 8;
    ctx.save();
    ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    items.forEach(drawItem);
    parts.forEach((p) => { ctx.globalAlpha = clamp(p.t * 2, 0, 1); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, TAU); ctx.fill(); });
    ctx.globalAlpha = 1;
    floats.forEach((f) => {
      ctx.globalAlpha = f.t > 0.7 ? (1 - f.t) / 0.3 : 1;
      ctx.font = "700 18px Fredoka, sans-serif"; ctx.textAlign = "center";
      ctx.lineWidth = 4; ctx.strokeStyle = "#140c28"; ctx.strokeText(f.text, f.x, f.y - f.t * 28);
      ctx.fillStyle = f.col; ctx.fillText(f.text, f.x, f.y - f.t * 28);
    });
    ctx.globalAlpha = 1;
    ctx.restore();

    if (G.state === "play" && G.sleep > 72) {
      ctx.fillStyle = "rgba(20, 10, 36, " + ((G.sleep - 72) / 90).toFixed(3) + ")";
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawIcon(kind, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "#1a1030";
    ctx.fillStyle = "#1a1030";
    if (kind === "coffee") {
      ctx.strokeRect(-8, -6, 14, 12);
      ctx.beginPath(); ctx.arc(8, 0, 4, -1.2, 1.2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-4, -10); ctx.quadraticCurveTo(-2, -14, -4, -17); ctx.moveTo(2, -10); ctx.quadraticCurveTo(4, -14, 2, -17); ctx.stroke();
    } else if (kind === "water") {
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(10, 2, 0, 12); ctx.quadraticCurveTo(-10, 2, 0, -12); ctx.fill();
    } else if (kind === "grapes") {
      ctx.fillStyle = "#f4e8ff";
      [[-6, 1], [0, -3], [6, 1], [-3, 7], [4, 7]].forEach(([gx, gy]) => { ctx.beginPath(); ctx.arc(gx, gy, 4, 0, TAU); ctx.fill(); });
      ctx.strokeStyle = "#f4e8ff"; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(3, -13); ctx.stroke();
    } else if (kind === "remote") {
      ctx.strokeRect(-7, -12, 14, 24);
      ctx.beginPath(); ctx.arc(0, -5, 2.2, 0, TAU); ctx.fill();
      ctx.fillRect(-3, 3, 6, 2); ctx.fillRect(-3, 8, 6, 2);
    } else if (kind === "pillow") {
      roundRect(-14, -8, 28, 16, 8); ctx.fill();
    } else if (kind === "blanket") {
      ctx.fillRect(-12, -10, 24, 20);
      ctx.strokeStyle = "#fff6ea"; ctx.beginPath(); ctx.moveTo(-12, -2); ctx.lineTo(12, -2); ctx.moveTo(-12, 5); ctx.lineTo(12, 5); ctx.stroke();
    } else {
      ctx.font = "700 16px Fredoka, sans-serif"; ctx.textAlign = "center"; ctx.fillText("zz", 0, 6);
    }
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function pointer(e) {
    audio.start();
    if (G.state !== "play" || DEMO) return;
    const rect = canvas.getBoundingClientRect();
    tap(e.clientX - rect.left, e.clientY - rect.top);
  }
  canvas.addEventListener("pointerdown", pointer);
  $("start").onclick = begin;
  $("again").onclick = begin;
  $("mute").onclick = () => $("mute").setAttribute("aria-pressed", String(audio.toggle()));
  $("dareBtn").onclick = async () => {
    const text = "I scored " + result.score.toLocaleString("en-US") + " trying to stay awake until midnight. Beat that.";
    try {
      if (navigator.share && COARSE) await navigator.share({ title: "Asleep by 11:40", text, url: link() });
      else { await navigator.clipboard.writeText(text + " " + link()); $("dareBtn").textContent = "Dare copied"; }
    } catch (err) { if (err && err.name !== "AbortError") prompt("Copy your dare:", link()); }
  };
  addEventListener("keydown", (e) => {
    if ((e.code === "Enter" || e.code === "Space") && G.state === "title" && !$("start").disabled) begin();
    if (e.code === "Enter" && G.state === "end") begin();
  });
  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => { G.hidden = document.hidden; });

  function tick(dt) { update(dt); draw(); }

  function boot() {
    resize();
    if (dare != null) { $("dare").hidden = false; $("dare").textContent = "A friend scored " + dare.toLocaleString("en-US") + ". Beat it."; }
    $("start").disabled = false; $("start").textContent = "Stay awake";
    if (CAPTURE) {
      window.__game = {
        step(dt) { tick(dt); },
        render() { draw(); },
        begin,
        finish,
        tap,
        get state() { return { state: G.state, sleep: +G.sleep.toFixed(1), score: Math.round(G.score), grabs: G.grabs, traps: G.traps, t: +G.time.toFixed(1), items: items.length }; }
      };
      for (let i = 0; i < 30; i++) tick(1 / 30);
      return;
    }
    let last = performance.now();
    (function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      if (!G.hidden) tick(dt);
    })(last);
  }
  const fonts = document.fonts && document.fonts.load ? document.fonts.load("700 40px Fredoka", "11:40") : Promise.resolve();
  Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]).then(boot, boot);
})();
