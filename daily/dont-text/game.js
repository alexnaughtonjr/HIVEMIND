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
  const ROUND = 32;

  const canvas = $("view"), ctx = canvas.getContext("2d");
  let W = 0, H = 0, DPR = 1;

  const LINES = [
    "u up?", "happy new year", "we should talk", "miss the old days",
    "you free later?", "thinking about you", "one last time?", "call me at midnight",
    "i still have your hoodie", "saw your story", "can we start over", "just checking in"
  ];

  const G = { state: "title", t: 0, time: 0, score: 0, saves: 0, sent: 0, lives: 3, shake: 0, hidden: false, flash: 0 };
  let texts = [], parts = [], floats = [];
  let best = null;
  try { best = localStorage.getItem("hivemind.highscore.dont-text"); } catch (e) { /* private mode */ }
  const dare = (() => { const m = /^(\d{1,6})$/.exec(params.get("c") || ""); return m ? +m[1] : null; })();
  let seed = 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let nextSpawn = 0;

  function phone() {
    const w = Math.min(340, W * 0.86);
    const h = Math.min(H * 0.62, w * 1.72);
    return { x: (W - w) / 2, y: H * (H > W ? 0.16 : 0.18), w, h };
  }

  function spawn() {
    const p = phone();
    const label = LINES[Math.floor(rnd() * LINES.length)];
    const wide = Math.min(p.w - 36, 28 + label.length * 9);
    texts.push({
      label,
      x: p.x + 18 + rnd() * Math.max(8, p.w - wide - 36),
      y: p.y + p.h - 78,
      w: wide,
      h: COARSE ? 46 : 42,
      vy: 62 + G.time * 2.1 + rnd() * 16,
      t: 0
    });
  }

  function begin() {
    const asked = /^(\d{1,9})$/.exec(params.get("seed") || "");
    seed = asked ? +asked[1] : CAPTURE ? 31 : Math.floor(Math.random() * 1e6) + 1;
    Object.assign(G, { state: "play", time: 0, score: 0, saves: 0, sent: 0, lives: 3, shake: 0, flash: 0 });
    texts = []; parts = []; floats = [];
    nextSpawn = 0.2;
    $("title").hidden = true; $("end").hidden = true; $("hud").hidden = false;
    hud(); audio.start();
    float("do not send", W * 0.5, H * 0.46, "#ffd56a");
  }

  function float(text, x, y, col) { floats.push({ text, x, y, t: 0, col: col || "#fff" }); }
  function burst(x, y, col) {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * TAU, s = 30 + Math.random() * 80;
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.4 + Math.random() * 0.25, col });
    }
  }

  function update(dt) {
    G.t += dt;
    if (G.state === "title") {
      if (texts.length < 3 && Math.floor(G.t * 2) !== Math.floor((G.t - dt) * 2)) spawnTitle();
      texts.forEach((tx) => { tx.y -= 28 * dt; tx.t += dt; });
      texts = texts.filter((tx) => tx.y > H * 0.18);
      stepFx(dt);
      return;
    }
    if (G.state !== "play") { stepFx(dt); return; }
    G.time += dt;
    G.score += dt * 8;
    if (DEMO) autopilot();

    nextSpawn -= dt;
    if (nextSpawn <= 0 && texts.length < 6) {
      spawn();
      nextSpawn = Math.max(0.38, 0.95 - G.time * 0.016);
    }

    const limit = phone().y + 54;
    for (const tx of texts) {
      tx.t += dt;
      tx.y -= tx.vy * dt;
      if (tx.y < limit) {
        tx.dead = true;
        G.sent++; G.lives--; G.shake = 1; G.flash = 1;
        float("SENT", tx.x + tx.w / 2, tx.y, "#ff6b8a");
        audio.sent();
      }
    }
    texts = texts.filter((tx) => !tx.dead);
    stepFx(dt);
    hud();
    if (G.lives <= 0) finish(false);
    else if (G.time >= ROUND) finish(true);
  }

  function spawnTitle() {
    const p = phone();
    const label = LINES[Math.floor((G.t * 3) % LINES.length)];
    texts.push({ label, x: p.x + 28, y: p.y + p.h * 0.48, w: Math.min(p.w - 56, 40 + label.length * 9), h: 40, vy: 0, t: 0 });
  }

  function stepFx(dt) {
    G.shake = Math.max(0, G.shake - dt * 3);
    G.flash = Math.max(0, G.flash - dt * 2.4);
    parts.forEach((p) => { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; });
    parts = parts.filter((p) => p.t > 0);
    floats.forEach((f) => { f.t += dt; });
    floats = floats.filter((f) => f.t < 0.9);
  }

  function autopilot() {
    let pick = null;
    texts.forEach((tx) => { if (!pick || tx.y < pick.y) pick = tx; });
    if (pick && pick.y < phone().y + phone().h * 0.42) tap(pick.x + pick.w / 2, pick.y + pick.h / 2);
  }

  function tap(x, y) {
    if (G.state !== "play") return;
    let hit = null;
    for (let i = texts.length - 1; i >= 0; i--) {
      const tx = texts[i];
      if (x >= tx.x - 8 && x <= tx.x + tx.w + 8 && y >= tx.y - 8 && y <= tx.y + tx.h + 8) { hit = tx; break; }
    }
    if (!hit) return;
    hit.dead = true;
    G.saves++;
    G.score += 100 + Math.round((1 - hit.y / H) * 40);
    burst(hit.x + hit.w / 2, hit.y + hit.h / 2, "#7ddea2");
    float("deleted", hit.x + hit.w / 2, hit.y, "#146b3a");
    audio.del();
    texts = texts.filter((tx) => !tx.dead);
    hud();
  }

  function hud() {
    $("saves").textContent = String(G.saves);
    $("score").textContent = Math.round(G.score).toLocaleString("en-US");
    $("lives").textContent = G.lives === 1 ? "1 chance left" : G.lives + " chances left";
    const left = Math.max(0, ROUND - G.time);
    $("clock").textContent = left > 8 ? "11:59" : left > 0.2 ? "11:59" : "12:00";
    if (G.time < 10) $("clock").textContent = "11:58";
    else if (G.time < ROUND) $("clock").textContent = "11:59";
    else $("clock").textContent = "12:00";
  }

  let result = null;
  function finish(won) {
    G.state = "end";
    const score = Math.round(G.score + (won ? G.lives * 120 : 0));
    const rank = !won
      ? (G.time < 8 ? "Texted them before 11:59" : G.time < 20 ? "Sent the hoodie text" : "Almost made it to midnight")
      : G.sent === 0 ? "Phone stayed in your pocket" : G.lives === 1 ? "One text got weirdly close" : "Made it to midnight unsent";
    result = { score, won };
    let record = false;
    try {
      if (best == null || score > +best) { localStorage.setItem("hivemind.highscore.dont-text", String(score)); best = String(score); record = true; }
    } catch (e) { /* private mode */ }
    $("hud").hidden = true;
    $("why").textContent = won ? "Midnight. Nothing sent." : G.sent + " text" + (G.sent === 1 ? "" : "s") + " went out.";
    $("rank").textContent = rank;
    $("stats").textContent = score.toLocaleString("en-US") + " points · " + G.saves + " deleted · " + G.sent + " sent" + (record ? " · new best" : best ? " · best " + Number(best).toLocaleString("en-US") : "");
    $("versus").textContent = dare == null ? "" : score > dare ? "You beat your friend by " + (score - dare).toLocaleString("en-US") : "Your friend is " + (dare - score).toLocaleString("en-US") + " ahead";
    $("post").href = "https://x.com/intent/post?text=" + encodeURIComponent((won ? "I did not text my ex on New Year's Eve." : "I texted my ex on New Year's Eve.") + "\nScore: " + score.toLocaleString("en-US") + ". " + rank + ".\n\nCan you keep the phone down?") + "&url=" + encodeURIComponent(link());
    $("dareBtn").textContent = "Dare a friend";
    $("end").hidden = false;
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
          if (!ac) { ac = new AC(); master = ac.createGain(); master.gain.value = on ? 0.45 : 0; master.connect(ac.destination); }
          ac.resume();
        } catch (e) { ac = null; }
      },
      toggle() { on = !on; if (ac) master.gain.value = on ? 0.45 : 0; return on; },
      del() { tone(520, 0.08, "triangle", 0.16, 780); },
      sent() { tone(220, 0.2, "sawtooth", 0.12, 90); }
    };
  })();

  function resize() {
    DPR = CAPTURE ? 1 : Math.min(devicePixelRatio || 1, COARSE ? 1.6 : 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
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

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#2a1030"); bg.addColorStop(1, "#120816");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    if (!CALM) {
      for (let i = 0; i < 18; i++) {
        const x = (i * 97 + G.t * 12) % W;
        const y = (i * 53 + Math.sin(G.t + i) * 8) % (H * 0.3);
        ctx.fillStyle = i % 2 ? "rgba(255,213,106,.55)" : "rgba(255,93,138,.4)";
        ctx.fillRect(x, y, 3, 3);
      }
    }

    const p = phone();
    const sh = CALM ? 0 : G.shake * 7;
    ctx.save();
    ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    ctx.fillStyle = "#1b1224";
    roundRect(p.x, p.y, p.w, p.h, 28); ctx.fill();
    ctx.strokeStyle = "#ff5d8a"; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = "#0e0a14";
    roundRect(p.x + 12, p.y + 12, p.w - 24, p.h - 24, 20); ctx.fill();

    ctx.fillStyle = "#fff4ea";
    ctx.font = "700 16px Fredoka, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Drafts", p.x + p.w / 2, p.y + 40);
    ctx.fillStyle = "#ff5d8a";
    ctx.fillRect(p.x + 18, p.y + 50, p.w - 36, 3);

    ctx.save();
    roundRect(p.x + 12, p.y + 12, p.w - 24, p.h - 24, 20);
    ctx.clip();
    texts.forEach((tx) => {
      ctx.fillStyle = "#3a2448";
      roundRect(tx.x, tx.y, tx.w, tx.h, 16); ctx.fill();
      ctx.fillStyle = "#fff4ea";
      ctx.font = "700 16px Fredoka, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(tx.label, tx.x + 14, tx.y + tx.h * 0.66);
    });
    ctx.restore();

    ctx.fillStyle = "rgba(255, 93, 138, .9)";
    ctx.fillRect(p.x + 22, p.y + 54, p.w - 44, 2);
    ctx.fillStyle = "#ffd0dc";
    ctx.font = "700 12px Fredoka, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("sends if it crosses", p.x + p.w / 2, p.y + 68);

    parts.forEach((pt) => { ctx.globalAlpha = clamp(pt.t * 2, 0, 1); ctx.fillStyle = pt.col; ctx.beginPath(); ctx.arc(pt.x, pt.y, 3.2, 0, TAU); ctx.fill(); });
    ctx.globalAlpha = 1;
    floats.forEach((f) => {
      ctx.globalAlpha = f.t > 0.6 ? (0.9 - f.t) / 0.3 : 1;
      ctx.font = "700 18px Fredoka, sans-serif"; ctx.textAlign = "center";
      ctx.lineWidth = 4; ctx.strokeStyle = "#120816"; ctx.strokeText(f.text, f.x, f.y - f.t * 24);
      ctx.fillStyle = f.col; ctx.fillText(f.text, f.x, f.y - f.t * 24);
    });
    ctx.globalAlpha = 1;
    ctx.restore();

    if (G.flash > 0 && !CALM) {
      ctx.fillStyle = "rgba(255, 70, 110, " + (G.flash * 0.18).toFixed(3) + ")";
      ctx.fillRect(0, 0, W, H);
    }
  }

  canvas.addEventListener("pointerdown", (e) => {
    audio.start();
    if (G.state !== "play" || DEMO) return;
    const rect = canvas.getBoundingClientRect();
    tap(e.clientX - rect.left, e.clientY - rect.top);
  });
  $("start").onclick = begin;
  $("again").onclick = begin;
  $("mute").onclick = () => $("mute").setAttribute("aria-pressed", String(audio.toggle()));
  $("dareBtn").onclick = async () => {
    const text = "I scored " + result.score.toLocaleString("en-US") + " not texting my ex. Beat that.";
    try {
      if (navigator.share && COARSE) await navigator.share({ title: "Don't Text Your Ex", text, url: link() });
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
    $("start").disabled = false; $("start").textContent = "Keep the phone down";
    if (CAPTURE) {
      window.__game = {
        step(dt) { tick(dt); },
        render() { draw(); },
        begin, finish, tap,
        get state() { return { state: G.state, score: Math.round(G.score), saves: G.saves, sent: G.sent, lives: G.lives, t: +G.time.toFixed(1), texts: texts.length }; }
      };
      for (let i = 0; i < 24; i++) tick(1 / 30);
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
  const fonts = document.fonts && document.fonts.load ? document.fonts.load("700 40px Fredoka", "Don't") : Promise.resolve();
  Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]).then(boot, boot);
})();
