(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const CAPTURE = params.has("capture");
  const DEMO = CAPTURE || params.has("demo");
  const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const COARSE = matchMedia("(pointer: coarse)").matches;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- the walker: two legs, one hip ---------- */
  const L1 = 0.47, L2 = 0.47, FOOT = 0.3, SOLE = 0.045;
  const OFFICE = 34;
  const START_T = 8 * 3600 + 41 * 60, LATE_T = 9 * 3600;

  function level(p, s) {
    let a = p[0], b = p[1];
    if (a > b) { const t = a; a = b; b = t; }
    if (s <= a) return 0;
    if (s >= b) return 1;
    const u = (s - a) / (b - a);
    return u * u * (3 - 2 * u);
  }
  /* Ground height along the street. Everything is flat enough to walk. */
  function ground(s) {
    return 0.34 * level([3.5, 9], s) - 0.34 * level([9, 15], s)
      + 0.7 * level([17, 21], s) - 0.7 * level([27, 31], s)
      + 0.16 * Math.sin(s * 1.7) * level([31, 34], s) * (1 - level([43, 46], s));
  }

  const walker = {
    s: 0, h: 1.2, vs: 0, vh: 0, th: 0, rate: 0, down: false,
    leg: { L: freshLeg(1), R: freshLeg(1) },
    support: "L"
  };
  function freshLeg(s) { return { s, y: ground(s) + SOLE, a: -0.3, b: 0.3, lift: 0, swing: null, cool: 0 }; }

  function solveLeg(leg, hs, hh) {
    const dx = leg.s - hs, dy = leg.y - hh;
    const d = clamp(Math.hypot(dx, dy), 0.05, L1 + L2 - 0.002);
    const base = Math.atan2(dx, -dy);
    const A = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const B = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
    leg.a = base + A;
    leg.b = leg.a - (Math.PI - B);
  }

  const swing = { on: null };
  function stepLeg(k, now) {
    if (walker.down || swing.on) return false;
    const other = k === "L" ? "R" : "L";
    const from = walker.leg[k].s;
    const slope = ground(walker.s + 0.5) - ground(walker.s - 0.5);
    const stride = clamp(0.95 - Math.max(0, slope) * 0.5, 0.52, 1.05) * (walker.leg[k].s > walker.leg[other].s + 0.04 ? 0.42 : 1);
    const to = Math.min(from + 1.15, Math.max(from + 0.22, walker.s + stride));
    swing.on = { k, from, to, t: 0, dur: 0.16 };
    walker.support = other;
    const same = walker.support === k;
    walker.rate += (walker.support === k ? 1.1 : 0.28) * (walker.th >= 0 ? 1 : -1);
    return true;
  }

  function physics(dt, now, t) {
    if (walker.down) {
      walker.fallT = (walker.fallT || 0) + dt;
      walker.th = lerp(walker.th, walker.fallDir * 1.45, Math.min(1, dt * 10));
      walker.h = lerp(walker.h, ground(walker.s) + 0.26, Math.min(1, dt * 9));
      if (walker.fallT > 1.05) getUp();
    } else {
      if (swing.on) {
        const w = swing.on;
        w.t += dt;
        const u = Math.min(1, w.t / w.dur), e = u * u * (3 - 2 * u);
        walker.leg[w.k].s = lerp(w.from, w.to, e);
        walker.leg[w.k].lift = Math.sin(u * Math.PI) * 0.24;
        if (u >= 1) { walker.leg[w.k].lift = 0; swing.on = null; landed(w.k); }
      }
      const mid = (walker.leg.L.s + walker.leg.R.s) / 2;
      walker.s = lerp(walker.s, mid + 0.03, Math.min(1, dt * 16));
      walker.h = lerp(walker.h, ground(walker.s) + 0.95 - Math.abs(walker.th) * 0.04, Math.min(1, dt * 12));
      if (game.state === "play") {
        walker.idle = (walker.idle || 0) + (swing.on ? 0 : dt);
        const slope = ground(walker.s + 0.5) - ground(walker.s - 0.5);
        walker.rate += (-walker.th * 6.5 - walker.rate * 2.4) * dt;
        walker.rate += (Math.sin(t * 2.2) + Math.sin(t * 5.3) * 0.45) * Math.min(1, walker.idle / 1.2) * dt * 2.4;
        walker.rate -= slope * 2.2 * dt;
        walker.th += walker.rate * dt;
        if (Math.abs(walker.th) > (swing.on ? 0.7 : 0.52)) faceplant();
      } else walker.th *= 0.92;
    }
    for (const k of ["L", "R"]) {
      const leg = walker.leg[k];
      leg.y = ground(leg.s) + SOLE + (leg.lift || 0);
      solveLeg(leg, walker.s, walker.h);
    }
  }

  function faceplant() {
    walker.down = true;
    walker.fallT = 0;
    walker.fallDir = walker.th >= 0 ? 1 : -1;
    swing.on = null;
    game.falls++;
    game.shake = 1;
    audio.bonk();
    say(["face", "oof", "the sidewalk missed you", "you forgot falling??"][game.falls % 4]);
    hud();
  }
  function getUp() {
    walker.down = false;
    walker.fallT = 0;
    walker.th = 0; walker.rate = 0; walker.idle = 0;
    walker.leg.L = freshLeg(walker.s - 0.14);
    walker.leg.R = freshLeg(walker.s + 0.14);
    walker.support = "L";
  }

  function landed(k) {
    game.steps++;
    audio.step();
    puff(walker.leg[k].s);
    const now = game.clockT;
    if (now - game.lastStep < 0.62 && now - game.lastStep > 0.12) game.rhythm++; else game.rhythm = 0;
    game.lastStep = now;
    if (game.rhythm === 6) say("you remembered walking");
    if (game.rhythm === 16) say("LOOK AT YOU GO");
    hud();
  }

  /* ---------- game ---------- */
  const game = { state: "title", t: 0, clockT: 0, steps: 0, falls: 0, rhythm: 0, lastStep: -9, shake: 0, seed: 1 };
  let best = null;
  try { best = localStorage.getItem("hivemind.highscore.first-day-back"); } catch (e) { /* private mode */ }
  const dare = (function () {
    const m = /^(\d{1,5})-(\d{1,2})$/.exec(params.get("c") || "");
    return m ? { time: Number(m[1]), falls: Number(m[2]) } : null;
  })();

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 3600) + ":" + String(Math.floor(sec / 60) % 60).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
  }

  function begin() {
    game.state = "play"; game.clockT = 0; game.steps = 0; game.falls = 0; game.rhythm = 0; game.lastStep = -9;
    walker.s = 0; walker.h = 0.95; walker.th = 0; walker.rate = 0; walker.idle = 0; walker.down = false;
    getUp();
    $("title").hidden = true; $("end").hidden = true; $("hud").hidden = false; $("pads").hidden = false;
    hud();
    audio.start();
  }

  function hud() {
    $("steps").textContent = game.steps;
    $("falls").textContent = game.falls;
    const left = Math.max(0, OFFICE - walker.s);
    $("clock").textContent = fmt(START_T + game.clockT * 14);
  }

  let lastResult = null;
  function finish() {
    game.state = "end";
    const arrive = START_T + game.clockT * 14;
    const late = arrive >= LATE_T;
    const rank = game.falls >= 6 ? "Arrived on all fours"
      : game.falls >= 3 ? "Professional faceplanter"
      : game.falls >= 1 ? "Mostly upright"
      : late ? "Late, but graceful"
      : game.steps < 95 ? "You remembered legs" : "Suspiciously good at walking";
    lastResult = { time: Math.round(game.clockT), falls: game.falls, steps: game.steps, rank, arrive };
    const key = String(lastResult.time).padStart(4, "0");
    let record = false;
    try {
      if (!best || key < best.slice(0, 4)) { localStorage.setItem("hivemind.highscore.first-day-back", key + "-" + game.falls); best = key; record = true; }
    } catch (e) { /* private mode */ }
    $("hud").hidden = true; $("pads").hidden = true;
    $("arrive").textContent = "You got to work at " + fmt(arrive) + (late ? ". Late." : ". On time!");
    $("rank").textContent = rank;
    $("stats").textContent = game.steps + " steps · " + game.falls + (game.falls === 1 ? " faceplant" : " faceplants") + (record ? " · new best time" : "");
    $("versus").textContent = !dare ? "" : lastResult.time < dare.time ? "You beat your friend by " + (dare.time - lastResult.time) + " seconds" : "Your friend got there " + Math.max(0, lastResult.time - dare.time) + " seconds sooner";
    $("post").href = "https://x.com/intent/post?text=" + encodeURIComponent("First day back after the holidays.\n" + game.steps + " steps, " + game.falls + (game.falls === 1 ? " faceplant" : " faceplants") + ", arrived " + fmt(arrive) + ".\nOfficial result: " + rank + ".\n\nCan you walk?") + "&url=" + encodeURIComponent(link());
    $("dareBtn").textContent = "Dare a friend";
    $("end").hidden = false;
  }
  const link = () => location.origin + location.pathname + (lastResult ? "?c=" + lastResult.time + "-" + lastResult.falls : "");

  /* ---------- autopilot ---------- */
  const auto = { next: 0.4 };
  function autopilot(now) {
    if (walker.down || swing.on || now < auto.next) return;
    const back = walker.leg.L.s <= walker.leg.R.s ? "L" : "R";
    if (game.state === "play" && Math.sin(game.clockT * 0.67) > 0.992) { auto.next = now + 1.35; return; }
    stepLeg(back, now);
    const slope = ground(walker.s + 0.6) - ground(walker.s);
    auto.next = now + (slope > 0.04 ? 0.18 : 0.22);
    if (game.state === "play" && Math.abs(Math.sin(game.clockT * 1.31)) > 0.997) stepLeg(back === "L" ? "R" : "L", now + 1);
  }

  /* ---------- words ---------- */
  const words = [];
  let wordAt = 0;
  function say(text) {
    if (!words.length) return;
    const w = words[wordAt = (wordAt + 1) % words.length];
    w.text = text; w.t = 0;
  }

  /* ---------- sound ---------- */
  const audio = (function () {
    let ac, master, on = true;
    function tone(f, len, type, vol, to) {
      if (!ac) return;
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
    }
    return {
      start() {
        if (CAPTURE) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try { if (!ac) { ac = new AC(); master = ac.createGain(); master.gain.value = on ? 0.6 : 0; master.connect(ac.destination); } ac.resume(); } catch (e) { ac = null; }
      },
      toggle() { on = !on; if (ac) master.gain.value = on ? 0.6 : 0; return on; },
      step() { tone(140 + Math.random() * 30, 0.08, "triangle", 0.25, 70); },
      bonk() { tone(220, 0.3, "sawtooth", 0.18, 50); tone(90, 0.4, "sine", 0.3, 40); }
    };
  })();

  /* ---------- drawing ---------- */
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: true, preserveDrawingBuffer: CAPTURE }); }
  catch (e) { $("title").innerHTML = "<p class='lead'>This browser can't draw the street. Try another browser.</p>"; return; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !COARSE;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcfe6f5);
  scene.fog = new THREE.Fog(0xcfe6f5, 22, 60);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9db58a, 1.6));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
  scene.add(sun, sun.target);

  const M = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
  function mesh(geo, mat, parent, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    (parent || scene).add(m);
    return m;
  }
  function canvasTex(w, h, draw) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  /* street ribbon that follows the ground */
  function ribbon(width, yOff, mat, zEdge) {
    const N = 420, pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const s = -12 + (i / N) * 90, y = ground(s) + yOff;
      pos.push(s, y, -width / 2, s, y, width / 2);
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  const puffPool = [];
  function puff(s) {
    const p = puffPool.find((q) => q.life <= 0);
    if (!p) return;
    p.life = 0.5; p.m.position.set(s, ground(s) + 0.05, 0.1); p.m.visible = true;
  }

  const world = { people: [], extras: [] };
  function buildWorld() {
    ribbon(2.2, 0, M(0xb9b3a6), 0);
    ribbon(30, -0.02, M(0x8fbf6a), 0);
    const road = ribbon(7, -0.12, M(0x4b4f57));
    road.position.z = -4.7;

    const wall = [0xf4d7a1, 0xf2b5a0, 0xbcd7ee, 0xd8c7ee, 0xf6e7c1];
    for (let i = 0, s = -10; s < 70; i++, s += 4.2 + (i % 3)) {
      const h = 3.2 + ((i * 7) % 5) * 0.9, w = 3.4;
      const b = mesh(new THREE.BoxGeometry(w, h, 3), M(wall[i % wall.length]), scene, s, ground(s) + h / 2 - 0.05, -8.2);
      for (let r = 0; r < Math.floor(h / 1.1); r++) for (let c = -1; c <= 1; c++) {
        const win = mesh(new THREE.PlaneGeometry(0.55, 0.7), new THREE.MeshBasicMaterial({ color: (i + r + c) % 3 ? 0x6fa8dc : 0xffe08a }), b, c * 1.0, -h / 2 + 0.9 + r * 1.1, 1.51);
        win.castShadow = false;
      }
    }
    for (let s = 1; s < 60; s += 7) {
      const x = s + 2.5;
      mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.2, 7), M(0x6b4a2f), scene, x, ground(x) + 1.1, -1.5);
      mesh(new THREE.IcosahedronGeometry(0.85, 1), M(s % 14 === 1 ? 0x4f9a4a : 0x6fb35a), scene, x, ground(x) + 2.5, -1.5);
    }
    /* puddle after the hill */
    const puddle = mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshStandardMaterial({ color: 0x7fb3d9, roughness: 0.1, metalness: 0.2 }), scene, 32.6, ground(32.6) + 0.012, 0);
    puddle.rotation.x = -Math.PI / 2; puddle.scale.y = 0.45; puddle.castShadow = false;

    /* bus that never waits */
    const bus = new THREE.Group();
    mesh(new THREE.BoxGeometry(4.6, 1.7, 1.6), M(0x2f80ed), bus, 0, 1.15, 0);
    mesh(new THREE.BoxGeometry(4.2, 0.6, 1.62), new THREE.MeshStandardMaterial({ color: 0xdff1ff, roughness: 0.2 }), bus, 0, 1.55, 0);
    [-1.5, 1.5].forEach((x) => [-0.8, 0.8].forEach((z) => { const w = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 16), M(0x222222), bus, x, 0.34, z); w.rotation.x = Math.PI / 2; }));
    scene.add(bus);
    world.bus = bus;

    /* office */
    const office = new THREE.Group();
    mesh(new THREE.BoxGeometry(7, 9, 4), M(0x7f93ad), office, 0, 4.5, 0);
    for (let r = 0; r < 7; r++) for (let c = -2; c <= 2; c++) { const w = mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({ color: 0xe8f4ff }), office, c * 1.25, 1.4 + r * 1.1, 2.01); w.castShadow = false; }
    mesh(new THREE.BoxGeometry(1.6, 2.4, 0.2), M(0x3b2a20), office, 0, 1.2, 2.05);
    const sign = mesh(new THREE.PlaneGeometry(4.4, 1), new THREE.MeshBasicMaterial({ map: canvasTex(512, 128, (g, w, h) => { g.fillStyle = "#1d2a3a"; g.fillRect(0, 0, w, h); g.fillStyle = "#fff"; g.font = "700 84px Fredoka, sans-serif"; g.textAlign = "center"; g.fillText("OFFICE", w / 2, 94); }) }), office, 0, 3.3, 2.06);
    sign.castShadow = false;
    office.position.set(OFFICE + 2.4, ground(OFFICE), -3.3);
    scene.add(office);

    /* signs */
    [["BRAIN: OFFLINE", 4.6], ["HILL. YES, A HILL.", 16.2], ["PUDDLE. IT SEES YOU.", 30.6]].forEach(([text, s]) => {
      const g = new THREE.Group();
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), M(0x555555), g, 0, 0.8, 0);
      const p = mesh(new THREE.PlaneGeometry(2.55, 0.58), new THREE.MeshBasicMaterial({ map: canvasTex(512, 128, (c, w, h) => { c.fillStyle = "#ffd84d"; c.fillRect(0, 0, w, h); c.strokeStyle = "#1d2a3a"; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10); c.fillStyle = "#1d2a3a"; c.font = "700 " + (text.length > 18 ? 38 : 50) + "px Fredoka, sans-serif"; c.textAlign = "center"; c.fillText(text, w / 2, 84); }) }), g, 0, 1.6, 0.02);
      p.castShadow = false;
      g.position.set(s, ground(s), -1.5);
      scene.add(g);
    });

    /* people who already remember how to walk */
    for (let i = 0; i < 5; i++) world.people.push(makePerson(i));

    for (let i = 0; i < 14; i++) {
      const m = mesh(new THREE.CircleGeometry(0.16, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }), scene);
      m.rotation.x = -Math.PI / 2; m.visible = false;
      puffPool.push({ m, life: 0 });
    }
  }

  function makePerson(i) {
    const g = new THREE.Group();
    const col = [0xe07a5f, 0x3d5a80, 0x81b29a, 0xf2cc8f, 0x9b5de5][i];
    mesh(new THREE.CapsuleGeometry(0.2, 0.5, 4, 10), M(col), g, 0, 1.0, 0);
    mesh(new THREE.SphereGeometry(0.2, 14, 12), M(0xf1c27d), g, 0, 1.58, 0);
    const legs = [-0.1, 0.1].map((z) => mesh(new THREE.CapsuleGeometry(0.07, 0.5, 3, 8), M(0x2b2d42), g, 0, 0.4, z));
    scene.add(g);
    return { g, legs, s: 8 + i * 9, dir: i % 2 ? -1 : 1, z: i % 2 ? -0.75 : 0.75, v: 1.3 + (i % 3) * 0.2, phase: i };
  }

  /* the hero */
  const hero = new THREE.Group();
  const hipG = new THREE.Group();
  hero.add(hipG);
  scene.add(hero);
  const skin = M(0xf1c27d), coat = M(0xd6453a), pants = M(0x2f4a6d), shoeM = [M(0xffffff), M(0x3a86ff)];
  mesh(new THREE.CapsuleGeometry(0.27, 0.44, 6, 14), coat, hipG, 0, 0.36, 0);
  mesh(new THREE.SphereGeometry(0.21, 18, 14), skin, hipG, 0.02, 0.86, 0);
  mesh(new THREE.SphereGeometry(0.215, 18, 10, 0, TAU, 0, 1.2), M(0x3b2a20), hipG, 0, 0.9, -0.02);
  const eyeMat = M(0x1d2a3a);
  [-0.07, 0.07].forEach((z) => mesh(new THREE.SphereGeometry(0.03, 8, 6), eyeMat, hipG, 0.19, 0.9, z));
  const mouth = mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 10, Math.PI), eyeMat, hipG, 0.2, 0.8, 0);
  mouth.rotation.set(0, Math.PI / 2, Math.PI);
  const tie = mesh(new THREE.BoxGeometry(0.05, 0.34, 0.08), M(0xf2c14e), hipG, 0.24, 0.36, 0);
  const arms = [-1, 1].map((side) => {
    const a = new THREE.Group(); a.position.set(0, 0.58, side * 0.3); hipG.add(a);
    mesh(new THREE.CapsuleGeometry(0.06, 0.42, 3, 8), coat, a, 0, -0.26, 0);
    mesh(new THREE.SphereGeometry(0.07, 8, 6), skin, a, 0, -0.52, 0);
    return a;
  });
  const cup = mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.14, 10), M(0xffffff), arms[1], 0.02, -0.58, 0);
  const legMesh = {};
  ["L", "R"].forEach((k, i) => {
    const thigh = mesh(new THREE.CapsuleGeometry(0.085, L1 - 0.17, 4, 10), pants, scene);
    const shin = mesh(new THREE.CapsuleGeometry(0.07, L2 - 0.14, 4, 10), pants, scene);
    const shoe = mesh(new THREE.BoxGeometry(FOOT, 0.1, 0.15), shoeM[i], scene);
    legMesh[k] = { thigh, shin, shoe, z: i ? 0.13 : -0.13 };
  });
  const shadow = mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x1d2a3a, transparent: true, opacity: 0.18 }), scene);
  shadow.rotation.x = -Math.PI / 2; shadow.castShadow = false;

  const wordSprites = [];
  function buildWords() {
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
      sp.visible = false; sp.scale.set(2.4, 0.6, 1);
      scene.add(sp);
      wordSprites.push(sp);
      words.push({ sp, text: "", t: 9 });
    }
  }
  function drawWords(dt) {
    words.forEach((w) => {
      if (w.t === 0 && w.text) {
        const tex = canvasTex(512, 128, (g, W, H) => { g.font = "700 64px Fredoka, sans-serif"; g.textAlign = "center"; g.lineWidth = 12; g.strokeStyle = "#1d2a3a"; g.strokeText(w.text, W / 2, 86); g.fillStyle = "#fff"; g.fillText(w.text, W / 2, 86); });
        if (w.sp.material.map) w.sp.material.map.dispose();
        w.sp.material.map = tex; w.sp.material.needsUpdate = true;
        w.sp.visible = true;
        w.text = "";
      }
      w.t += dt;
      if (w.t > 1.2) { w.sp.visible = false; return; }
      w.sp.position.set(walker.s + 0.3, walker.h + 1.35 + w.t * 0.6, 0.4);
      w.sp.material.opacity = w.t > 0.9 ? (1.2 - w.t) / 0.3 : 1;
    });
  }

  function placeLimb(m, x0, y0, x1, y1, z) {
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
    dv.set(x1 - x0, y1 - y0, 0);
    m.quaternion.setFromUnitVectors(UP, dv.normalize());
  }

  const UP = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3();
  function drawHero() {
    hero.position.set(walker.s, walker.h, 0);
    hero.rotation.z = -walker.th * 0.85;
    hero.rotation.y = -0.7;
    const bob = swing.on ? Math.sin(Math.min(1, swing.on.t / swing.on.dur) * Math.PI) : 0;
    arms[0].rotation.z = walker.th * 1.4 + (walker.support === "R" ? 0.45 : -0.25) * (swing.on ? 1 : 0.15) + Math.sin(game.t * 10) * Math.min(1, Math.abs(walker.th) * 2) * 0.3;
    arms[1].rotation.z = walker.th * 1.4 + (walker.support === "L" ? 0.45 : -0.25) * (swing.on ? 1 : 0.15) - Math.sin(game.t * 10) * Math.min(1, Math.abs(walker.th) * 2) * 0.3;
    tie.rotation.z = walker.th;
    mouth.scale.setScalar(1 + Math.abs(walker.th) * 1.5 + (walker.down ? 0.8 : 0));
    ["L", "R"].forEach((k) => {
      const leg = walker.leg[k], L = legMesh[k];
      const hx = walker.s, hy = walker.h;
      const kx = hx + Math.sin(leg.a) * L1, ky = hy - Math.cos(leg.a) * L1;
      const ax = kx + Math.sin(leg.b) * L2, ay = ky - Math.cos(leg.b) * L2;
      placeLimb(L.thigh, hx, hy, kx, ky, L.z);
      placeLimb(L.shin, kx, ky, ax, ay, L.z);
      L.shoe.position.set(ax + 0.08, Math.max(ground(ax) + 0.05, ay - 0.02), L.z);
      L.shoe.rotation.z = 0;
    });
    shadow.position.set(walker.s, ground(walker.s) + 0.015, 0);
    shadow.material.opacity = walker.down ? 0.1 : 0.2;
  }

  function stepWorld(dt) {
    world.people.forEach((p) => {
      p.s += p.dir * p.v * dt;
      if (p.s > 64) p.s = -8; if (p.s < -8) p.s = 64;
      p.phase += dt * p.v * 6;
      p.g.position.set(p.s, ground(p.s), p.z);
      p.g.rotation.y = p.dir > 0 ? 0 : Math.PI;
      p.legs[0].rotation.z = Math.sin(p.phase) * 0.6;
      p.legs[1].rotation.z = -Math.sin(p.phase) * 0.6;
      p.g.position.y += Math.abs(Math.sin(p.phase)) * 0.04;
    });
    const bt = (game.t * 6) % 80;
    world.bus.position.set(70 - bt, ground(70 - bt) - 0.12, -4.7);
    puffPool.forEach((p) => {
      if (p.life <= 0) return;
      p.life -= dt;
      p.m.scale.setScalar(1 + (0.5 - p.life) * 3);
      p.m.material.opacity = Math.max(0, p.life) * 1.2;
      if (p.life <= 0) p.m.visible = false;
    });
  }

  let camX = 0;
  function frame() {
    const w = innerWidth, h = innerHeight, aspect = w / h;
    const portrait = aspect < 0.9;
    camera.aspect = aspect;
    camera.fov = portrait ? 62 : 38;
    camera.updateProjectionMatrix();
    const dist = portrait ? 6.4 : 6.2;
    camX = lerp(camX, walker.s + (portrait ? 0.3 : 1.3), 0.12);
    const shake = CALM ? 0 : game.shake * 0.25;
    game.shake = Math.max(0, game.shake - 0.04);
    camera.position.set(camX + (Math.random() - 0.5) * shake, (portrait ? 2.3 : 2.0) + ground(walker.s) * 0.6, dist);
    camera.lookAt(camX, 1.0 + ground(walker.s) * 0.6, 0);
    sun.position.set(walker.s + 4, 12, 8);
    sun.target.position.set(walker.s, 0, 0);
    renderer.render(scene, camera);
  }

  function resize() {
    renderer.setPixelRatio(CAPTURE ? 1 : Math.min(devicePixelRatio || 1, COARSE ? 1.6 : 2));
    renderer.setSize(innerWidth, innerHeight, false);
  }

  /* ---------- input ---------- */
  function press(k) {
    if (game.state !== "play" || DEMO) return;
    audio.start();
    if (walker.down) return;
    stepLeg(k, game.clockT);
  }
  addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "KeyA" || e.code === "ArrowLeft") { press("L"); e.preventDefault(); }
    if (e.code === "KeyD" || e.code === "ArrowRight" || e.code === "Space") { press("R"); e.preventDefault(); }
    if ((e.code === "Enter" || e.code === "Space") && game.state === "title" && !$("start").disabled) begin();
    if ((e.code === "Enter" || e.code === "Space") && game.state === "end") begin();
  });
  $("view").addEventListener("pointerdown", (e) => {
    if (game.state !== "play") return;
    press(e.clientX < innerWidth / 2 ? "L" : "R");
  });
  [...$("pads").children].forEach((b) => {
    b.addEventListener("pointerdown", (e) => { e.stopPropagation(); b.classList.add("down"); press(b.dataset.leg); });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => b.addEventListener(ev, () => b.classList.remove("down")));
  });
  $("start").onclick = begin;
  $("again").onclick = begin;
  $("mute").onclick = () => $("mute").setAttribute("aria-pressed", String(audio.toggle()));
  $("dareBtn").onclick = async () => {
    const text = "I got to work in " + lastResult.time + " seconds with " + lastResult.falls + " faceplants. Beat that.";
    try {
      if (navigator.share && COARSE) await navigator.share({ title: "First Day Back", text, url: link() });
      else { await navigator.clipboard.writeText(text + " " + link()); $("dareBtn").textContent = "Dare copied"; }
    } catch (err) { if (err && err.name !== "AbortError") prompt("Copy your dare:", link()); }
  };
  addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => { if (document.hidden) game.hidden = true; else game.hidden = false; });

  /* ---------- loop ---------- */
  function tick(dt) {
    game.t += dt;
    if (game.state === "play" || game.state === "title" || game.state === "end") {
      if (game.state === "play") {
        game.clockT += dt;
        if (DEMO) autopilot(game.clockT);
        if (walker.s >= OFFICE) finish();
      } else if (DEMO && game.state === "title") {
        autopilot(game.t);
      }
      const n = Math.max(1, Math.ceil(dt / 0.008));
      for (let i = 0; i < n; i++) physics(dt / n, game.state === "play" ? game.clockT : game.t, game.t);
      if (game.state === "play") hud();
    }
    stepWorld(dt);
    drawHero();
    drawWords(dt);
    $("flash").style.opacity = game.shake > 0.6 ? (game.shake - 0.6) * 0.8 : 0;
    frame();
  }

  function boot() {
    buildWorld();
    buildWords();
    resize();
    getUp();
    walker.h = 0.95;
    if (dare) { $("dare").hidden = false; $("dare").textContent = "A friend got there in " + dare.time + " seconds with " + dare.falls + " faceplants"; }
    $("start").disabled = false;
    $("start").textContent = "Walk to work";
    if (CAPTURE) {
      window.__game = {
        step(dt) { tick(dt); },
        render() { frame(); renderer.getContext().finish(); },
        begin, finish,
        press(k) { if (!walker.down) stepLeg(k, game.clockT); },
        get state() { return { state: game.state, s: +walker.s.toFixed(2), steps: game.steps, falls: game.falls, th: +walker.th.toFixed(2), down: walker.down, t: +game.clockT.toFixed(2) }; }
      };
      for (let i = 0; i < 30; i++) tick(1 / 30);
      return;
    }
    let last = performance.now();
    (function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      if (game.hidden) return;
      tick(dt);
    })(last);
  }
  const fonts = document.fonts && document.fonts.load ? document.fonts.load("700 40px Fredoka", "First Day") : Promise.resolve();
  Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]).then(boot, boot);
})();
