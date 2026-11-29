const $ = (id) => document.getElementById(id);
const SLUG = "glint";
const LEGACY = "games.glint.best";

const QUERY = new URLSearchParams(location.search);
const DEBUG = QUERY.has("debug");
const CAPTURE = QUERY.has("capture");

const START_Z = 3;
const BUOY_Z = 230;
const X_LIM = 6.5;
const VEIN = 1.25;
const LILY_R = 1.22;
const REED_R = 1.12;
const WIN_R = 2.55;
const GLIDE_START = 82;
const PULSE_TIME = 1.42;
const PERFECT = 0.64;
const LILY_COUNT = 9;

const POINTS = { perfect: 120, good: 70, slip: 25 };
const GLIDE_ADD = { perfect: 10, good: 3, slip: -18 };
const TRAVEL = { perfect: 5.55, good: 4.15, slip: 2.35 };
const AIR = { perfect: 0.62, good: 0.48, slip: 0.32 };
const HOP = { perfect: 1.12, good: 0.66, slip: 0.28 };

const LILIES = [];
const REEDS = [];
for (let i = 0; i < LILY_COUNT; i += 1) {
  const side = i % 2 === 0 ? 1 : -1;
  LILIES.push({ x: side * (1.62 + (i % 3) * 0.28), z: 28 + i * 22 });
}
for (let i = 0; i < 9; i += 1) {
  const side = i % 2 === 0 ? -1 : 1;
  REEDS.push({ x: side * (4.4 + (i % 2) * 0.4), z: 40 + i * 21 });
}
REEDS.push({ x: 2.75, z: 170 });
REEDS.push({ x: -2.75, z: 204 });

const held = new Set();
const pressed = new Set();
const touch = { x: 0, y: 0, on: false };
let pointerSteer = 0;
let pointerActive = false;
let flickQueued = false;
let debugSteer = null;

window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
  if (e.repeat || held.has(e.code)) return;
  held.add(e.code);
  pressed.add(e.code);
});

window.addEventListener("keyup", (e) => {
  held.delete(e.code);
});

window.addEventListener("blur", () => {
  held.clear();
  pressed.clear();
  touch.on = false;
  pointerActive = false;
});

function consume(code) {
  if (!pressed.has(code)) return false;
  pressed.delete(code);
  return true;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function damp(current, target, dt, speed) {
  return lerp(current, target, 1 - Math.exp(-(speed || 6) * dt));
}

function readBest() {
  try {
    if (!window.HivemindHighscore) return null;
    return window.HivemindHighscore.get(SLUG, LEGACY);
  } catch (err) {
    return null;
  }
}

function commitBest(value) {
  try {
    if (!window.HivemindHighscore) return { best: null, improved: false };
    return window.HivemindHighscore.submit(SLUG, value, { mode: "max", legacy: LEGACY });
  } catch (err) {
    return { best: null, improved: false };
  }
}

function bestText(n) {
  return "BEST: " + (n == null ? "—" : String(n));
}

function showFail(message) {
  const fail = $("fail");
  const title = $("title");
  if (title) title.classList.add("hidden");
  if (!fail) return;
  fail.classList.remove("hidden");
  fail.innerHTML = `${message} <a href="../../index.html">All games</a>`;
}

function hasWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
  } catch (err) {
    return false;
  }
}

function steerAxis() {
  let x = 0;
  if (held.has("KeyA") || held.has("ArrowLeft")) x -= 1;
  if (held.has("KeyD") || held.has("ArrowRight")) x += 1;
  if (x !== 0) return clamp(x, -1, 1);
  if (debugSteer != null) return clamp(debugSteer, -1, 1);
  if (touch.on) return clamp(touch.x, -1, 1);
  if (pointerActive) return clamp(pointerSteer, -1, 1);
  return 0;
}

let audioCtx = null;
let muted = false;
let pad = null;

function audio() {
  if (muted) return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    if (!audioCtx) audioCtx = window.__mobileAudio || new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  } catch (err) {
    return null;
  }
}

function tone(freq, dur, type, gain) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type || "sine";
  osc.frequency.setValueAtTime(Math.max(40, freq), t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain || 0.05, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function chord(freqs) {
  freqs.forEach((f, i) => {
    setTimeout(() => tone(f, 0.2, "triangle", 0.045), i * 70);
  });
}

function splash(quality) {
  const ac = audio();
  if (!ac) return;
  const dur = quality === "perfect" ? 0.18 : 0.12;
  const n = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < n; i += 1) {
    const e = 1 - i / n;
    data[i] = (Math.random() * 2 - 1) * e * e;
  }
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = quality === "perfect" ? 1400 : 700;
  filter.Q.value = 0.7;
  const g = ac.createGain();
  g.gain.value = quality === "slip" ? 0.04 : 0.07;
  src.connect(filter);
  filter.connect(g);
  g.connect(ac.destination);
  src.start();
  if (quality === "perfect") tone(880, 0.12, "triangle", 0.05);
  else if (quality === "good") tone(640, 0.09, "sine", 0.035);
  else tone(180, 0.1, "sine", 0.03);
}

function startPad() {
  const ac = audio();
  if (!ac || pad) return;
  try {
    const g = ac.createGain();
    g.gain.value = 0.012;
    g.connect(ac.destination);
    const o1 = ac.createOscillator();
    const o2 = ac.createOscillator();
    o1.type = "sine";
    o2.type = "sine";
    o1.frequency.value = 196;
    o2.frequency.value = 246.9;
    o1.connect(g);
    o2.connect(g);
    o1.start();
    o2.start();
    pad = { o1, o2, g };
  } catch (err) {
    pad = null;
  }
}

function stopPad() {
  if (!pad) return;
  try {
    pad.o1.stop();
    pad.o2.stop();
  } catch (err) {
    /* already stopped */
  }
  pad = null;
}

function softTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.45, "rgba(255,255,255,0.4)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function skyTexture() {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 512;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, "#9ec4e4");
  grd.addColorStop(0.32, "#f6d7b0");
  grd.addColorStop(0.52, "#f3b06a");
  grd.addColorStop(0.72, "#ef8a45");
  grd.addColorStop(1, "#e07038");
  g.fillStyle = grd;
  g.fillRect(0, 0, 16, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function cloudTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const g = c.getContext("2d");
  g.clearRect(0, 0, 128, 64);
  g.fillStyle = "rgba(255,244,220,0.9)";
  g.beginPath();
  g.ellipse(40, 36, 28, 14, 0, 0, Math.PI * 2);
  g.ellipse(68, 32, 34, 18, 0, 0, Math.PI * 2);
  g.ellipse(96, 38, 22, 12, 0, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function boot() {
  if (typeof THREE === "undefined") {
    showFail("This browser could not load the 3D library, so Glint cannot start.");
    return;
  }
  if (!hasWebGL()) {
    showFail("This browser has no WebGL context, so Glint cannot start.");
    return;
  }

  const canvas = $("view");
  const phone = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 820;
  if (phone) document.body.classList.add("touch");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const baseFov = phone ? 48 : 38;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !phone,
      alpha: false,
      powerPreference: phone ? "low-power" : "high-performance",
      failIfMajorPerformanceCaveat: false,
      preserveDrawingBuffer: CAPTURE
    });
  } catch (err) {
    showFail("This browser has no WebGL context, so Glint cannot start.");
    return;
  }
  if (!renderer.getContext()) {
    showFail("This browser has no WebGL context, so Glint cannot start.");
    return;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.setClearColor(0xe0904a, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf0a15c);
  scene.fog = new THREE.FogExp2(0xf0a15c, 0.011);
  const fogColor = new THREE.Color(0xf0a15c);

  const camera = new THREE.PerspectiveCamera(baseFov, 1, 0.1, 320);

  const hemi = new THREE.HemisphereLight(0xffe0c2, 0x1a4544, 0.95);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffc27a, 1.55);
  sunLight.position.set(8, 12, 30);
  scene.add(sunLight);
  scene.add(sunLight.target);
  const fill = new THREE.DirectionalLight(0xfff0d4, 0.85);
  fill.position.set(0, 4, -6);
  scene.add(fill);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(170, phone ? 20 : 28, phone ? 14 : 18),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, depthWrite: false, fog: false })
  );
  scene.add(sky);

  const glowMap = softTexture();
  const sunCore = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowMap,
    color: 0xfff1c8,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending
  }));
  sunCore.scale.set(11, 11, 1);
  scene.add(sunCore);
  const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowMap,
    color: 0xffb15a,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending
  }));
  sunHalo.scale.set(26, 26, 1);
  scene.add(sunHalo);

  const waterUniforms = {
    uTime: { value: 0 },
    uAmp: { value: reduceMotion ? 0.05 : (phone ? 0.11 : 0.16) }
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: false,
    depthWrite: true,
    vertexShader: [
      "uniform float uTime;",
      "uniform float uAmp;",
      "varying vec3 vWorld;",
      "varying vec3 vN;",
      "varying float vFog;",
      "void main() {",
      "  vec3 p = position;",
      "  float w1 = sin(p.x * 0.18 + uTime * 1.25);",
      "  float w2 = sin(p.y * 0.13 - uTime * 0.85);",
      "  float w3 = sin((p.x + p.y) * 0.07 + uTime * 0.55);",
      "  p.z += (w1 * 0.55 + w2 * 0.35 + w3 * 0.25) * uAmp;",
      "  float dx = cos(p.x * 0.18 + uTime * 1.25) * 0.18 * 0.55 * uAmp;",
      "  float dy = cos(p.y * 0.13 - uTime * 0.85) * 0.13 * 0.35 * uAmp;",
      "  vec3 n = normalize(vec3(-dx, -dy, 1.0));",
      "  vec4 world = modelMatrix * vec4(p, 1.0);",
      "  vWorld = world.xyz;",
      "  vN = normalize(mat3(modelMatrix) * n);",
      "  float dist = length(world.xyz - cameraPosition);",
      "  vFog = smoothstep(34.0, 120.0, dist);",
      "  gl_Position = projectionMatrix * viewMatrix * world;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "varying vec3 vWorld;",
      "varying vec3 vN;",
      "varying float vFog;",
      "void main() {",
      "  vec3 N = normalize(vN);",
      "  vec3 V = normalize(cameraPosition - vWorld);",
      "  vec3 L = normalize(vec3(0.25, 0.42, 0.87));",
      "  float ndv = clamp(dot(N, V), 0.0, 1.0);",
      "  float fres = pow(1.0 - ndv, 2.6);",
      "  float spec = pow(max(dot(reflect(-L, N), V), 0.0), 140.0);",
      "  float vein = exp(-abs(vWorld.x) * 0.55);",
      "  vec3 deep = vec3(0.03, 0.22, 0.28);",
      "  vec3 shallow = vec3(0.16, 0.58, 0.52);",
      "  vec3 gold = vec3(1.0, 0.72, 0.30);",
      "  vec3 col = mix(deep, shallow, fres * 0.72 + 0.12);",
      "  col = mix(col, gold, vein * 0.55);",
      "  col += gold * spec * 0.55;",
      "  col += vec3(1.0, 0.84, 0.55) * fres * 0.08;",
      "  vec3 fogCol = vec3(0.94, 0.63, 0.36);",
      "  col = mix(col, fogCol, clamp(vFog, 0.0, 1.0));",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n")
  });
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(78, 320, phone ? 28 : 56, phone ? 40 : 90),
    waterMat
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, 130);
  scene.add(water);

  const sandMat = new THREE.MeshStandardMaterial({ color: 0xc48a52, roughness: 0.92 });
  const nearShore = new THREE.Mesh(new THREE.BoxGeometry(22, 0.5, 10), sandMat);
  nearShore.position.set(0, -0.18, -3.2);
  scene.add(nearShore);
  const farShore = new THREE.Mesh(new THREE.BoxGeometry(28, 1.4, 14), new THREE.MeshStandardMaterial({ color: 0x6a4038, roughness: 0.9 }));
  farShore.position.set(0, -0.2, BUOY_Z + 10);
  scene.add(farShore);

  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4228, roughness: 0.78 });
  const dock = new THREE.Group();
  for (let i = 0; i < 6; i += 1) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 3.2), wood);
    plank.position.set(-0.9 + i * 0.36, 0.22, -1.6);
    dock.add(plank);
  }
  for (let i = 0; i < 3; i += 1) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 6), wood);
    post.position.set(i === 2 ? 0.9 : -0.9, 0.15, -3 + i * 1.5);
    dock.add(post);
  }
  scene.add(dock);

  const dockLamp = new THREE.PointLight(0xffb15a, 1.4, 8, 2);
  dockLamp.position.set(0.2, 1.15, -0.2);
  scene.add(dockLamp);
  const dockBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffe1a8, emissive: 0xffb15a, emissiveIntensity: 1.4, roughness: 0.35 })
  );
  dockBulb.position.copy(dockLamp.position);
  scene.add(dockBulb);

  const hillMat = new THREE.MeshStandardMaterial({ color: 0x8d4e48, roughness: 1 });
  [[-16, 230, 14], [12, 246, 18], [-6, 260, 16], [22, 236, 12]].forEach((h) => {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(h[2], 16, 12), hillMat);
    hill.position.set(h[0], -h[2] * 0.55, h[1]);
    scene.add(hill);
  });

  const pineGeo = new THREE.ConeGeometry(1.15, 3.4, 6);
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x243028, roughness: 0.92 });
  const pines = new THREE.InstancedMesh(pineGeo, pineMat, 42);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 42; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (12.5 + (i % 5) * 1.3);
    const z = -8 + (i * 19) % 260;
    dummy.position.set(x, 1.5, z);
    dummy.scale.setScalar(0.85 + (i % 4) * 0.18);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    pines.setMatrixAt(i, dummy.matrix);
  }
  pines.instanceMatrix.needsUpdate = true;
  scene.add(pines);

  const cattailGeo = new THREE.ConeGeometry(0.045, 0.85, 4);
  const cattailMat = new THREE.MeshStandardMaterial({ color: 0x3d5c38, roughness: 0.88 });
  const cattails = new THREE.InstancedMesh(cattailGeo, cattailMat, 70);
  for (let i = 0; i < 70; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    dummy.position.set(side * (7.4 + (i % 4) * 0.45), 0.4, (i * 7.3) % 250);
    dummy.rotation.set(0, 0, side * 0.12);
    dummy.scale.setScalar(0.8 + (i % 3) * 0.25);
    dummy.updateMatrix();
    cattails.setMatrixAt(i, dummy.matrix);
  }
  cattails.instanceMatrix.needsUpdate = true;
  scene.add(cattails);

  const cloudMap = cloudTexture();
  const clouds = [];
  for (let i = 0; i < 6; i += 1) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudMap,
      color: 0xfff6ea,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      fog: false
    }));
    sprite.position.set(-18 + i * 8, 16 + (i % 3) * 2.2, 40 + i * 28);
    sprite.scale.set(16 + (i % 3) * 6, 7, 1);
    scene.add(sprite);
    clouds.push(sprite);
  }

  const lilyPadGeo = new THREE.CircleGeometry(1.05, 10);
  const lilyPadMat = new THREE.MeshStandardMaterial({ color: 0x3f9a62, roughness: 0.62, side: THREE.DoubleSide });
  const petalGeo = new THREE.SphereGeometry(0.11, 6, 5);
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xffb7c8, roughness: 0.48, emissive: 0x5a2030, emissiveIntensity: 0.25 });
  const flowerGeo = new THREE.SphereGeometry(0.14, 8, 6);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xfff3d4, emissive: 0xffb15a, emissiveIntensity: 0.85, roughness: 0.4 });
  const lilies = LILIES.map((spec, index) => {
    const group = new THREE.Group();
    const pad = new THREE.Mesh(lilyPadGeo, lilyPadMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.05;
    group.add(pad);
    const petals = [];
    for (let p = 0; p < 6; p += 1) {
      const petal = new THREE.Mesh(petalGeo, petalMat);
      const a = (p / 6) * Math.PI * 2 + index;
      petal.position.set(Math.cos(a) * 0.22, 0.14, Math.sin(a) * 0.22);
      petal.scale.set(1.45, 0.42, 0.85);
      group.add(petal);
      petals.push(petal);
    }
    const flower = new THREE.Mesh(flowerGeo, flowerMat.clone());
    flower.position.y = 0.2;
    group.add(flower);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowMap,
      color: 0xffd0a0,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    glow.position.y = 0.35;
    glow.scale.set(1.5, 1.5, 1);
    group.add(glow);
    group.position.set(spec.x, 0, spec.z);
    scene.add(group);
    return { mesh: group, flower, glow, petals, x: spec.x, z: spec.z, taken: false, spin: index };
  });

  const reedMat = new THREE.MeshStandardMaterial({ color: 0x1b3324, roughness: 0.9 });
  const reedGeo = new THREE.ConeGeometry(0.055, 1, 4);
  const ribbonMat = new THREE.MeshBasicMaterial({ color: 0xc4483a, side: THREE.DoubleSide });
  const reeds = REEDS.map((spec) => {
    const group = new THREE.Group();
    for (let i = 0; i < 6; i += 1) {
      const h = 0.85 + (i % 3) * 0.28;
      const stalk = new THREE.Mesh(reedGeo, reedMat);
      stalk.scale.set(1, h, 1);
      const a = (i / 6) * Math.PI * 2;
      stalk.position.set(Math.cos(a) * 0.28, h * 0.5, Math.sin(a) * 0.28);
      stalk.rotation.z = Math.cos(a) * 0.18;
      group.add(stalk);
    }
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), ribbonMat);
    ribbon.position.set(0.12, 1.15, 0);
    group.add(ribbon);
    group.position.set(spec.x, 0, spec.z);
    scene.add(group);
    return { mesh: group, ribbon, x: spec.x, z: spec.z };
  });

  const lampPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.1, 1.7, 7),
    wood
  );
  lampPost.position.set(0, 0.85, BUOY_Z);
  scene.add(lampPost);
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffb15a, emissiveIntensity: 1.8, roughness: 0.28 })
  );
  lampBulb.position.set(0, 1.75, BUOY_Z);
  scene.add(lampBulb);
  const lampLight = new THREE.PointLight(0xffc27a, 3.2, 16, 2);
  lampLight.position.copy(lampBulb.position);
  scene.add(lampLight);
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowMap,
    color: 0xffc46a,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  lampGlow.position.copy(lampBulb.position);
  lampGlow.scale.set(3.4, 3.4, 1);
  scene.add(lampGlow);
  const lampRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.035, 8, 40),
    new THREE.MeshBasicMaterial({ color: 0xffe1a8, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  lampRing.rotation.x = Math.PI / 2;
  lampRing.position.set(0, 0.08, BUOY_Z);
  scene.add(lampRing);

  const stone = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.42, 0.09, 16),
    new THREE.MeshStandardMaterial({ color: 0xffe6c4, roughness: 0.45, metalness: 0.02, emissive: 0xff8a32, emissiveIntensity: 0.9 })
  );
  const mica = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xfff8ea })
  );
  mica.position.set(0.12, 0.06, 0.08);
  const stoneGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowMap,
    color: 0xffe1a8,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  stoneGlow.scale.set(0.62, 0.62, 1);
  stoneGlow.position.y = 0.12;
  stone.add(disc, mica, stoneGlow);
  scene.add(stone);

  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 16),
    new THREE.MeshBasicMaterial({ color: 0x042028, transparent: true, opacity: 0.38, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  scene.add(blob);

  function makeRing(color, opacity) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.042, 8, 56),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    mesh.rotation.x = Math.PI / 2;
    scene.add(mesh);
    return mesh;
  }
  const liveRing = makeRing(0xfff6df, 0.95);
  const marker = makeRing(0xffe1a8, 0.95);
  const markerGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff6df })
  );
  scene.add(markerGem);
  const RING_MIN = 0.62;
  const RING_GROW = 0.55;
  const sweetScale = RING_MIN + PERFECT * RING_GROW;
  const sweetGroup = new THREE.Group();
  const beadGeo = new THREE.SphereGeometry(0.055, 6, 5);
  const beadMat = new THREE.MeshBasicMaterial({ color: 0xffe1a8 });
  for (let i = 0; i < 12; i += 1) {
    const bead = new THREE.Mesh(beadGeo, beadMat);
    const a = (i / 12) * Math.PI * 2;
    bead.position.set(Math.cos(a) * sweetScale, 0.11, Math.sin(a) * sweetScale);
    sweetGroup.add(bead);
  }
  scene.add(sweetGroup);

  const ripples = [];
  for (let i = 0; i < 6; i += 1) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.03, 6, 40),
      new THREE.MeshBasicMaterial({
        color: 0xffe2b0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    ripples.push({ mesh, life: 0 });
  }

  const sparks = [];
  for (let i = 0; i < 36; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: glowMap,
      color: 0xffe1b0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const mesh = new THREE.Sprite(mat);
    mesh.visible = false;
    scene.add(mesh);
    sparks.push({ mesh, life: 0, vel: new THREE.Vector3(), gravity: 3 });
  }

  const motes = [];
  for (let i = 0; i < 18; i += 1) {
    const mesh = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowMap,
      color: i % 4 === 0 ? 0xfff6df : 0xffc46a,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    mesh.scale.setScalar(0.12 + (i % 3) * 0.05);
    scene.add(mesh);
    motes.push({
      mesh,
      x: (Math.random() - 0.5) * 10,
      y: 0.4 + Math.random() * 3.2,
      z: (Math.random() - 0.5) * 10,
      speed: 0.15 + Math.random() * 0.35,
      drift: (Math.random() - 0.5) * 0.25
    });
  }

  const birds = [];
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x2a1c18 });
  for (let i = 0; i < 3; i += 1) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), birdMat);
    body.scale.set(1.8, 0.65, 0.8);
    const wingGeo = new THREE.BoxGeometry(0.42, 0.025, 0.12);
    const wingL = new THREE.Mesh(wingGeo, birdMat);
    const wingR = new THREE.Mesh(wingGeo, birdMat);
    wingL.position.x = -0.26;
    wingR.position.x = 0.26;
    group.add(body, wingL, wingR);
    scene.add(group);
    birds.push({
      mesh: group,
      wingL,
      wingR,
      x: -14 + i * 6,
      y: 5.5 + i * 0.8,
      z: 18 + i * 22,
      speed: 2.2 + i * 0.4,
      flap: i
    });
  }

  const gustStreaks = [];
  for (let i = 0; i < 8; i += 1) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 0.06),
      new THREE.MeshBasicMaterial({
        color: 0xffe1a8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    gustStreaks.push(mesh);
  }

  let bloom = null;
  try {
    if (window.LabBloom) {
      bloom = window.LabBloom(renderer, scene, camera, {
        threshold: phone ? 0.84 : 0.78,
        strength: phone ? 0.28 : 0.4,
        div: phone ? 4 : 2
      });
    }
  } catch (err) {
    bloom = null;
  }

  const state = {
    mode: "title",
    motion: "rest",
    x: 0,
    z: START_Z,
    y: 0.12,
    vx: 0,
    glide: GLIDE_START,
    score: 0,
    skips: 0,
    lilies: 0,
    combo: 0,
    pulse: 0,
    time: 0,
    hint: 3.4,
    call: 0,
    shake: 0,
    warned: false,
    gustIn: 7.5,
    gustTime: 0,
    gustDir: 1,
    ended: false,
    reason: "",
    air: null,
    sinkT: 0,
    celebrate: 0,
    inWindow: false,
    lock: 0,
    best: readBest()
  };

  const camPos = new THREE.Vector3(0, 3.3, START_Z - 7);
  const look = new THREE.Vector3(0, 0.4, START_Z + 8);
  camera.position.copy(camPos);

  function resize() {
    const view = window.viewSize ? window.viewSize() : {
      w: window.innerWidth,
      h: window.innerHeight
    };
    camera.aspect = view.w / Math.max(1, view.h);
    camera.updateProjectionMatrix();
    const ratio = Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(view.w, view.h, false);
    if (bloom) bloom.resize();
  }

  function paintBest() {
    const node = $("best");
    const title = $("titleBest");
    const text = bestText(state.best);
    if (node) node.textContent = text;
    if (title) title.textContent = text;
  }

  function paintHud() {
    $("score").textContent = String(state.score);
    $("skips").textContent = String(state.skips);
    $("lilies").textContent = state.lilies + "/" + LILY_COUNT;
    const left = Math.max(0, Math.round(BUOY_Z - state.z));
    $("lamp").textContent = left + "m";
    const bar = $("glideBar");
    const g = clamp(state.glide / 100, 0, 1);
    bar.style.transform = "scaleX(" + g.toFixed(3) + ")";
    bar.style.background = state.glide < 30
      ? "linear-gradient(90deg, #c4483a, #e07a3a)"
      : "linear-gradient(90deg, #c4483a, #e3b341)";
    const beat = $("beatBar");
    if (beat) {
      const shown = state.motion === "rest" && state.mode === "play" ? clamp(state.pulse, 0, 1) : 0;
      beat.style.transform = "scaleX(" + shown.toFixed(3) + ")";
    }
  }

  function say(text) {
    const node = $("callout");
    if (!node) return;
    node.textContent = text;
    node.classList.remove("hidden");
    state.call = 0.95;
  }

  function flash(color, amount) {
    const node = $("flash");
    if (!node) return;
    node.style.background = color;
    node.style.opacity = String(amount);
  }

  function setModal(on) {
    document.body.classList.toggle("modal", on);
  }

  function spawnRipple(x, z, power) {
    const ripple = ripples.find((item) => item.life <= 0) || ripples[0];
    ripple.life = 0.7;
    ripple.power = power;
    ripple.mesh.visible = true;
    ripple.mesh.position.set(x, 0.07, z);
    ripple.mesh.scale.setScalar(0.15);
    ripple.mesh.material.opacity = 0.8 * power;
    ripple.mesh.material.color.set(power > 0.8 ? 0xfff1c8 : 0xffe2b0);
  }

  function burst(x, y, z, color, count, up) {
    let left = count;
    for (let i = 0; i < sparks.length && left > 0; i += 1) {
      const spark = sparks[i];
      if (spark.life > 0) continue;
      spark.life = 0.35 + Math.random() * 0.35;
      spark.gravity = up ? 2.2 : 5;
      spark.mesh.visible = true;
      spark.mesh.position.set(x, y, z);
      spark.mesh.material.color.set(color);
      spark.mesh.material.opacity = 1;
      const a = Math.random() * Math.PI * 2;
      const sp = 0.8 + Math.random() * 2.4;
      spark.vel.set(Math.cos(a) * sp, 0.8 + Math.random() * (up ? 2.4 : 1.2), Math.sin(a) * sp);
      left -= 1;
    }
  }

  function zoneAt(x, z) {
    for (let i = 0; i < reeds.length; i += 1) {
      const reed = reeds[i];
      const dx = reed.x - x;
      const dz = reed.z - z;
      if (dx * dx + dz * dz < REED_R * REED_R) return "reed";
    }
    for (let i = 0; i < lilies.length; i += 1) {
      const lily = lilies[i];
      if (lily.taken) continue;
      const dx = lily.x - x;
      const dz = lily.z - z;
      if (dx * dx + dz * dz < LILY_R * LILY_R) return "lily";
    }
    const dx = x;
    const dz = BUOY_Z - z;
    if (dx * dx + dz * dz < WIN_R * WIN_R || (z >= BUOY_Z - 1.4 && Math.abs(x) < 2.35)) return "lamp";
    if (Math.abs(x) < VEIN) return "vein";
    return "open";
  }

  function resetWorld() {
    state.motion = "rest";
    state.x = 0;
    state.z = START_Z;
    state.y = 0.12;
    state.vx = 0;
    state.glide = GLIDE_START;
    state.score = 0;
    state.skips = 0;
    state.lilies = 0;
    state.combo = 0;
    state.pulse = 0;
    state.hint = 3.4;
    state.call = 0;
    state.shake = 0;
    state.warned = false;
    state.gustIn = 7.5;
    state.gustTime = 0;
    state.ended = false;
    state.reason = "";
    state.air = null;
    state.sinkT = 0;
    state.celebrate = 0;
    state.inWindow = false;
    state.lock = 0;
    lampLight.intensity = 2.6;
    lilies.forEach((lily) => {
      lily.taken = false;
      lily.mesh.visible = true;
      lily.flower.material.emissiveIntensity = 0.85;
      lily.glow.visible = true;
      lily.petals.forEach((petal) => {
        petal.visible = true;
      });
    });
    stone.rotation.set(0, 0, 0);
    $("end").classList.add("hidden");
    $("pause").classList.add("hidden");
    $("endRecord").classList.add("hidden");
    $("callout").classList.add("hidden");
    paintHud();
  }

  function showTitle() {
    state.mode = "title";
    setModal(true);
    $("title").classList.remove("hidden");
    $("hud").hidden = true;
    $("pause").classList.add("hidden");
    $("end").classList.add("hidden");
    $("hint").classList.add("hidden");
    paintBest();
  }

  function begin() {
    resetWorld();
    state.mode = "play";
    state.best = readBest();
    setModal(false);
    $("title").classList.add("hidden");
    $("hud").hidden = false;
    $("pauseBtn").textContent = "Pause";
    $("pauseBtn").setAttribute("aria-pressed", "false");
    const hint = $("hint");
    hint.classList.remove("hidden");
    paintBest();
    paintHud();
    startPad();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function pause() {
    if (state.mode !== "play") return;
    state.mode = "pause";
    setModal(true);
    $("pause").classList.remove("hidden");
    $("pauseBtn").textContent = "Resume";
    $("pauseBtn").setAttribute("aria-pressed", "true");
  }

  function resume() {
    if (state.mode !== "pause") return;
    state.mode = "play";
    setModal(false);
    $("pause").classList.add("hidden");
    $("pauseBtn").textContent = "Pause";
    $("pauseBtn").setAttribute("aria-pressed", "false");
  }

  function finish(kind) {
    if (state.ended) return;
    state.ended = true;
    state.mode = "end";
    state.reason = kind;
    if (kind === "lamp") {
      state.score += 600 + Math.round(state.glide) * 10;
    }
    const result = commitBest(state.score);
    if (result.best != null) state.best = result.best;
    paintBest();
    paintHud();
    setModal(true);
    $("pause").classList.add("hidden");
    $("end").classList.remove("hidden");
    $("hint").classList.add("hidden");
    const record = $("endRecord");
    record.classList.toggle("hidden", !result.improved);
    const bestShown = result.best == null ? "—" : String(result.best);
    $("endScore").textContent = "SCORE " + state.score + "  ·  BEST " + bestShown;
    if (kind === "lamp") {
      $("endKicker").textContent = "lamp";
      $("endTitle").textContent = "The lamp takes it";
      $("endText").textContent = "The stone tags the lamp. Perfect skips, lilies, the vein, and the glide you kept are all in the score.";
      chord([523, 659, 784, 1046]);
      flash("#fff1c8", 0.55);
    } else if (kind === "bank") {
      $("endKicker").textContent = "bank";
      $("endTitle").textContent = "Dark bank";
      $("endText").textContent = "The stone scrapes onto the shore, wide of the lamp. Points already skipped still stand.";
      tone(160, 0.22, "sine", 0.04);
    } else {
      $("endKicker").textContent = "sunk";
      $("endTitle").textContent = "The lake keeps it";
      $("endText").textContent = "The glide went out and the lake took the stone. Points already skipped still stand.";
      tone(140, 0.24, "triangle", 0.04);
    }
  }

  function qualityOf(pulse) {
    const d = Math.abs(pulse - PERFECT);
    if (d < 0.05) return "perfect";
    if (d < 0.11) return "good";
    return "slip";
  }

  function flick() {
    if (state.mode !== "play" || state.motion !== "rest") return;
    const quality = qualityOf(state.pulse);
    state.skips += 1;
    const dur = AIR[quality];
    const x1 = clamp(state.x + state.vx * dur * 0.85, -X_LIM, X_LIM);
    const z1 = state.z + TRAVEL[quality];
    state.air = {
      t: 0,
      dur,
      x0: state.x,
      z0: state.z,
      x1,
      z1,
      height: HOP[quality],
      quality
    };
    state.motion = "air";
    state.pulse = 0;
    state.inWindow = false;
    splash(quality);
    spawnRipple(state.x, state.z, quality === "perfect" ? 0.7 : 0.4);
    if (quality === "perfect") state.shake = Math.max(state.shake, 0.06);
  }

  function land() {
    const quality = state.air.quality;
    state.x = state.air.x1;
    state.z = state.air.z1;
    state.y = 0.1;
    state.motion = "rest";
    state.pulse = 0;
    state.air = null;

    let reedHit = false;
    let lilyHit = null;
    reeds.forEach((reed) => {
      const dx = reed.x - state.x;
      const dz = reed.z - state.z;
      if (dx * dx + dz * dz < REED_R * REED_R) reedHit = true;
    });
    if (!reedHit) {
      lilies.forEach((lily) => {
        if (lily.taken || lilyHit) return;
        const dx = lily.x - state.x;
        const dz = lily.z - state.z;
        if (dx * dx + dz * dz < LILY_R * LILY_R) lilyHit = lily;
      });
    }
    const vein = !reedHit && Math.abs(state.x) < VEIN;
    let pts = reedHit ? 10 : POINTS[quality];
    state.glide = clamp(state.glide + (reedHit ? -30 : GLIDE_ADD[quality]), 0, 100);
    const drowned = state.glide <= 0;

    if (reedHit) {
      state.combo = 0;
      state.shake = 0.22;
      burst(state.x, 0.3, state.z, 0xc4483a, 12, false);
      spawnRipple(state.x, state.z, 0.45);
      flash("#ffb4a8", 0.32);
      say("SNAG");
      tone(110, 0.16, "sine", 0.05);
    } else if (!drowned) {
      if (vein) {
        pts += 50;
        state.glide = clamp(state.glide + 6, 0, 100);
      }
      if (lilyHit) {
        lilyHit.taken = true;
        state.lilies += 1;
        pts += 200;
        state.glide = clamp(state.glide + 14, 0, 100);
        lilyHit.flower.material.emissiveIntensity = 0.15;
        lilyHit.glow.visible = false;
        lilyHit.petals.forEach((petal) => {
          petal.visible = false;
        });
        burst(lilyHit.x, 0.4, lilyHit.z, 0xffb7c8, 14, true);
        tone(740, 0.14, "triangle", 0.05);
      }
      if (quality === "perfect") state.combo += 1;
      else state.combo = 0;
      let glint = false;
      if (state.combo > 0 && state.combo % 3 === 0) {
        pts += 80;
        glint = true;
      }
      state.shake = Math.max(state.shake, quality === "perfect" ? 0.1 : 0.04);
      burst(state.x, 0.2, state.z, quality === "perfect" ? 0xfff1c8 : 0xffd59a, quality === "perfect" ? 16 : 8, false);
      spawnRipple(state.x, state.z, quality === "perfect" ? 1 : 0.65);
      if (quality === "perfect") flash("#fff1c8", glint ? 0.5 : 0.34);
      if (glint) say("GLINT +" + pts);
      else if (lilyHit && quality === "perfect") say("LILY +" + pts);
      else if (lilyHit) say("LILY +" + pts);
      else if (quality === "perfect") say("PERFECT +" + pts);
      else if (vein) say("VEIN +" + pts);
      else say("+" + pts);
    }

    state.score += pts;
    state.lock = 0.18;
    paintHud();

    const dx = state.x;
    const dz = BUOY_Z - state.z;
    const won = dx * dx + dz * dz < WIN_R * WIN_R || (state.z >= BUOY_Z - 1.2 && Math.abs(state.x) < 2.4);
    if (won) {
      state.motion = "celebrate";
      state.celebrate = 0.48;
      state.shake = 0.12;
      lampLight.intensity = 8;
      burst(0, 1.6, BUOY_Z, 0xfff1c8, 18, true);
      return;
    }
    if (state.z > BUOY_Z + 4.5) {
      state.motion = "sink";
      state.reason = "bank";
      state.sinkT = 0.7;
      return;
    }
    if (state.glide <= 0) {
      state.motion = "sink";
      state.reason = "sink";
      state.sinkT = 0.55;
      say("sunk");
    } else if (state.glide < 28 && !state.warned && state.call <= 0) {
      state.warned = true;
      say("low glide");
    } else if (state.glide > 42) {
      state.warned = false;
    }
  }

  function update(dt) {
    state.time += dt;
    waterUniforms.uTime.value = state.time;
    const playing = state.mode === "play";
    const steer = playing ? steerAxis() : 0;

    if (playing && state.motion === "rest") {
      state.vx += steer * 13.5 * dt;
      state.vx *= Math.exp(-3.5 * dt);
      state.x += state.vx * dt;
      if (state.z > 86) {
        state.gustIn -= dt;
        if (state.gustIn <= 0) {
          state.gustDir = Math.random() < 0.5 ? -1 : 1;
          state.gustTime = 0.85;
          state.gustIn = 6.4 + Math.random() * 1.6;
          say(state.gustDir > 0 ? "GUST →" : "← GUST");
        }
        if (state.gustTime > 0) {
          state.vx += state.gustDir * 6.5 * dt;
          state.gustTime -= dt;
        }
      }
      state.x = clamp(state.x, -X_LIM, X_LIM);
      state.pulse += dt / PULSE_TIME;
      const windowNow = Math.abs(state.pulse - PERFECT) < 0.05;
      if (windowNow && !state.inWindow) tone(980, 0.045, "sine", 0.028);
      state.inWindow = windowNow;
      if (state.pulse > PERFECT + 0.14) state.glide = Math.max(0, state.glide - 14 * dt);
      if (state.pulse >= 1 || state.glide <= 0) {
        if (state.glide <= 0) {
          state.motion = "sink";
          state.reason = "sink";
          state.sinkT = 0.75;
          say("sunk");
        } else {
          state.pulse = 1;
          flick();
        }
      }
      state.hint = Math.max(0, state.hint - dt);
    } else if (playing && state.motion === "air" && state.air) {
      state.vx += steer * 6.5 * dt;
      state.vx *= Math.exp(-1.6 * dt);
      state.air.x1 = clamp(state.air.x0 + state.vx * state.air.dur * 0.85, -X_LIM, X_LIM);
      state.air.t += dt;
      const u = clamp(state.air.t / state.air.dur, 0, 1);
      state.x = lerp(state.air.x0, state.air.x1, u);
      state.z = lerp(state.air.z0, state.air.z1, u);
      state.y = Math.sin(u * Math.PI) * state.air.height;
      stone.rotation.x = Math.sin(state.air.t * 8) * (state.air.quality === "perfect" ? 0.55 : 0.3);
      stone.rotation.z = lerp(stone.rotation.z, -steer * 0.35, 0.2);
      if (u >= 1) land();
    } else if (playing && state.motion === "celebrate") {
      state.celebrate -= dt;
      state.x = damp(state.x, 0, dt, 4);
      state.z = damp(state.z, BUOY_Z, dt, 4);
      state.y = Math.abs(Math.sin(state.time * 10)) * 0.35;
      lampLight.intensity = 6 + Math.sin(state.time * 20) * 1.5;
      if (state.celebrate <= 0) finish("lamp");
    } else if (playing && state.motion === "sink") {
      state.sinkT -= dt;
      state.y -= dt * 0.85;
      stone.rotation.x += dt * 4;
      if (state.sinkT <= 0) finish(state.reason || "sink");
    } else if (state.mode === "title") {
      state.y = 0.12 + Math.sin(state.time * 2) * 0.03;
    }

    state.lock = Math.max(0, state.lock - dt);
    if (state.lock > 0) {
      flickQueued = false;
      pressed.delete("Space");
    } else if (playing && (consume("Space") || flickQueued) && state.motion === "rest") {
      flick();
    }
    flickQueued = false;

    if (state.motion === "rest") {
      state.y = 0.1 + Math.sin(state.time * 3) * 0.025;
      stone.rotation.x = damp(stone.rotation.x, 0, dt, 8);
      stone.rotation.z = damp(stone.rotation.z, -steer * 0.25, dt, 6);
    }

    stone.position.set(state.x, Math.max(-0.4, state.y), state.z);
    stone.rotation.y += dt * 0.4;
    const lift = clamp(state.y, 0, 1.2);
    blob.position.set(state.x, 0.04, state.z);
    blob.scale.setScalar(Math.max(0.25, 1 - lift * 0.55));
    blob.material.opacity = state.y < 0 ? 0 : 0.22;

    const showRings = playing && state.motion === "rest";
    liveRing.visible = showRings;
    sweetGroup.visible = showRings;
    marker.visible = showRings;
    markerGem.visible = showRings;
    if (showRings) {
      const liveScale = RING_MIN + state.pulse * RING_GROW;
      liveRing.position.set(state.x, 0.08, state.z);
      sweetGroup.position.set(state.x, 0, state.z);
      liveRing.scale.setScalar(Math.max(0.2, liveScale));
      const near = Math.abs(state.pulse - PERFECT) < 0.05;
      liveRing.material.color.set(near ? 0xffffff : 0xfff6df);
      liveRing.material.opacity = near ? 1 : 0.8;
      beadMat.color.set(near ? 0xffffff : 0xffe1a8);
      const predictX = clamp(state.x + state.vx * AIR.perfect * 0.85, -X_LIM, X_LIM);
      const predictZ = state.z + TRAVEL.perfect;
      marker.position.set(predictX, 0.08, predictZ);
      const zone = zoneAt(predictX, predictZ);
      const zoneColor = {
        reed: 0xff6b5a,
        lily: 0xffb7c8,
        lamp: 0xffffff,
        vein: 0xffe1a8,
        open: 0xffe1a8
      }[zone];
      marker.material.color.set(zoneColor);
      marker.scale.setScalar(zone === "lily" || zone === "lamp" ? 0.62 : 0.48);
      markerGem.position.set(predictX, 0.42 + Math.sin(state.time * 5) * 0.06, predictZ);
      markerGem.rotation.y += dt * 1.5;
      markerGem.material.color.set(zoneColor);
    }

    lilies.forEach((lily) => {
      lily.mesh.position.y = Math.sin(state.time * 1.5 + lily.spin) * 0.03;
      if (!lily.taken) lily.mesh.rotation.y += dt * 0.15;
    });
    reeds.forEach((reed) => {
      reed.mesh.rotation.z = Math.sin(state.time * 1.3 + reed.z) * 0.05;
      reed.ribbon.rotation.y = Math.sin(state.time * 2 + reed.x) * 0.4;
    });

    ripples.forEach((ripple) => {
      if (ripple.life <= 0) return;
      ripple.life -= dt;
      const u = 1 - ripple.life / 0.7;
      ripple.mesh.scale.setScalar(0.2 + u * (1.6 + ripple.power));
      ripple.mesh.material.opacity = Math.max(0, ripple.life * 1.1);
      if (ripple.life <= 0) ripple.mesh.visible = false;
    });

    sparks.forEach((spark) => {
      if (spark.life <= 0) return;
      spark.life -= dt;
      spark.vel.y -= spark.gravity * dt;
      spark.mesh.position.addScaledVector(spark.vel, dt);
      spark.mesh.material.opacity = Math.max(0, spark.life * 2);
      const s = 0.08 + Math.max(0, spark.life) * 0.28;
      spark.mesh.scale.set(s, s, 1);
      if (spark.life <= 0) spark.mesh.visible = false;
    });

    const gusting = state.gustTime > 0;
    gustStreaks.forEach((streak, index) => {
      streak.visible = gusting && playing;
      if (!gusting) return;
      const spread = (index - 3.5) * 0.55;
      streak.position.set(state.x + state.gustDir * (index * 0.4) + spread, 0.12, state.z + 1.2 + (index % 3) * 0.7);
      streak.material.opacity = 0.18 + (index % 3) * 0.06;
      streak.scale.x = state.gustDir;
    });

    lampLight.intensity = state.motion === "celebrate"
      ? lampLight.intensity
      : 2.4 + Math.sin(state.time * 3) * 0.45 + clamp((80 - (BUOY_Z - state.z)) / 28, 0, 3);
    lampBulb.material.emissiveIntensity = 1.5 + Math.sin(state.time * 4) * 0.35;
    lampRing.scale.setScalar(1 + Math.sin(state.time * 2.4) * 0.06);
    dockLamp.intensity = 1.2 + Math.sin(state.time * 3.5) * 0.25;

    const anchorX = state.x;
    const anchorZ = state.z;
    let desired;
    let lookAt;
    if (state.mode === "title" && !reduceMotion) {
      const ang = state.time * 0.16;
      desired = new THREE.Vector3(Math.sin(ang) * 5.2, 3.15, START_Z - 4.5 + Math.cos(ang) * 1.6);
      lookAt = new THREE.Vector3(0, 0.35, START_Z + 9);
    } else {
      desired = new THREE.Vector3(anchorX * 0.92, 4.15 + lift * 0.1, anchorZ - 5.35);
      lookAt = new THREE.Vector3(anchorX * 0.96, 0.22, anchorZ + 4.7);
    }
    const follow = 1 - Math.exp(-3.4 * dt);
    camPos.lerp(desired, follow);
    look.lerp(lookAt, follow);
    camera.position.copy(camPos);
    if (state.shake > 0 && !reduceMotion) {
      camera.position.x += Math.sin(state.time * 48) * state.shake;
      camera.position.y += Math.cos(state.time * 40) * state.shake * 0.45;
      state.shake = Math.max(0, state.shake - dt);
    }
    camera.lookAt(look);
    if (!reduceMotion) camera.rotateZ(-steer * 0.035);

    const punch = playing && state.motion === "air" && state.air && state.air.quality === "perfect" ? 2.2 : 0;
    const nextFov = damp(camera.fov, baseFov - punch, dt, 6);
    if (Math.abs(nextFov - camera.fov) > 0.01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    sunLight.position.set(anchorX + 6, 18, anchorZ + 36);
    sunLight.target.position.set(anchorX, 0, anchorZ + 6);
    sunLight.target.updateMatrixWorld();
    fill.position.set(camera.position.x, camera.position.y + 2, camera.position.z);
    sky.position.copy(camera.position);
    sunCore.position.set(anchorX * 0.15 + 2, 22, anchorZ + 90);
    sunHalo.position.copy(sunCore.position);

    motes.forEach((mote) => {
      mote.y -= mote.speed * dt * (reduceMotion ? 0.2 : 1);
      mote.x += mote.drift * dt;
      if (mote.y < 0.15) {
        mote.y = 2.6 + Math.random() * 2;
        mote.x = (Math.random() - 0.5) * 10;
      }
      mote.mesh.position.set(anchorX + mote.x, mote.y, anchorZ + mote.z);
    });

    birds.forEach((bird) => {
      bird.x += bird.speed * dt;
      if (bird.x > 16) bird.x = -16;
      bird.mesh.position.set(bird.x, bird.y + Math.sin(state.time + bird.flap) * 0.25, bird.z);
      const flap = Math.sin(state.time * 9 + bird.flap) * 0.7;
      bird.wingL.rotation.z = flap;
      bird.wingR.rotation.z = -flap;
    });

    if (!reduceMotion) {
      clouds.forEach((cloud, index) => {
        cloud.position.x += dt * (0.15 + index * 0.02);
        if (cloud.position.x > 30) cloud.position.x = -30;
      });
    }

    if (state.call > 0) {
      state.call -= dt;
      if (state.call <= 0) $("callout").classList.add("hidden");
    }
    const flashNode = $("flash");
    if (flashNode) {
      const current = parseFloat(flashNode.style.opacity || "0");
      if (current > 0) flashNode.style.opacity = String(Math.max(0, current - dt * 1.6));
    }
    const hint = $("hint");
    if (hint) hint.classList.toggle("hidden", !(playing && state.hint > 0 && state.call <= 0 && state.motion === "rest"));
    if (playing) paintHud();
  }

  function renderFrame() {
    if (bloom) bloom.render();
    else renderer.render(scene, camera);
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.033, (now - last) / 1000) || 0.016;
    last = now;
    if (state.mode !== "pause") update(dt);
    renderFrame();
    requestAnimationFrame(loop);
  }

  resize();
  window.addEventListener("resize", resize);

  $("start").disabled = false;
  $("start").textContent = "Cast";
  $("start").addEventListener("click", begin);
  $("pauseBtn").addEventListener("click", () => {
    if (state.mode === "play") pause();
    else if (state.mode === "pause") resume();
  });
  $("resume").addEventListener("click", resume);
  $("restart").addEventListener("click", begin);
  $("retry").addEventListener("click", begin);
  $("muteBtn").addEventListener("click", () => {
    muted = !muted;
    $("muteBtn").textContent = muted ? "Muted" : "Sound";
    $("muteBtn").setAttribute("aria-pressed", muted ? "true" : "false");
    if (muted) stopPad();
    else if (state.mode === "play" || state.mode === "pause") startPad();
  });

  const flickBtn = $("flickBtn");
  flickBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    flickQueued = true;
    document.body.classList.add("touch");
  });

  wireStick();
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const rect = canvas.getBoundingClientRect();
    pointerSteer = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2.15, -1, 1);
    pointerActive = true;
  });
  canvas.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "touch") return;
    pointerActive = false;
    pointerSteer = 0;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (e.target !== canvas) return;
    if (state.mode !== "play") return;
    flickQueued = true;
  });

  window.addEventListener("keydown", (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (state.mode === "title" && (e.code === "Enter" || e.code === "Space") && !$("start").disabled) {
      pressed.delete("Space");
      pressed.delete("Enter");
      begin();
      return;
    }
    if ((e.code === "Enter" || e.code === "KeyR") && state.mode === "end") {
      pressed.delete(e.code);
      begin();
      return;
    }
    if (e.code === "KeyP" || e.code === "Escape") {
      if (state.mode === "play") pause();
      else if (state.mode === "pause") resume();
    }
    if (e.code === "KeyR" && (state.mode === "play" || state.mode === "pause")) begin();
    if (e.code === "KeyM") $("muteBtn").click();
  });

  paintBest();
  showTitle();

  if (DEBUG) {
    window.__glint = {
      snapshot() {
        return {
          mode: state.mode,
          motion: state.motion,
          x: state.x,
          z: state.z,
          y: state.y,
          glide: state.glide,
          score: state.score,
          skips: state.skips,
          lilies: state.lilies,
          combo: state.combo,
          pulse: state.pulse,
          lock: state.lock,
          reason: state.reason
        };
      },
      begin,
      pause,
      resume,
      steer(v) { debugSteer = v; },
      clearSteer() { debugSteer = null; },
      flick() { flickQueued = true; },
      place(x, z, glide) {
        state.x = x;
        state.z = z;
        if (glide != null) state.glide = glide;
        state.motion = "rest";
        state.air = null;
        state.pulse = PERFECT - 0.02;
        state.lock = 0;
        state.vx = 0;
        state.y = 0.12;
        state.hint = 0;
      }
    };
  }

  requestAnimationFrame(loop);
}

function wireStick() {
  const stick = $("stick");
  const nub = $("nub");
  if (!stick || !nub) return;
  let id = null;

  function move(e) {
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clamp((e.clientX - cx) / 46, -1, 1);
    const dy = clamp((e.clientY - cy) / 46, -1, 1);
    touch.on = true;
    touch.x = dx;
    touch.y = -dy;
    stick.setAttribute("aria-valuenow", dx.toFixed(2));
    nub.style.transform = "translate(" + (dx * 36) + "px, " + (dy * 36) + "px)";
  }

  stick.addEventListener("pointerdown", (e) => {
    id = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    move(e);
    document.body.classList.add("touch");
  });
  stick.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    move(e);
  });
  function end(e) {
    if (e.pointerId !== id) return;
    id = null;
    touch.on = false;
    touch.x = 0;
    touch.y = 0;
    nub.style.transform = "translate(0, 0)";
  }
  stick.addEventListener("pointerup", end);
  stick.addEventListener("pointercancel", end);
}

if (typeof THREE === "undefined") {
  showFail("This browser could not load the 3D library, so Glint cannot start.");
} else if (!hasWebGL()) {
  showFail("This browser has no WebGL context, so Glint cannot start.");
} else {
  boot();
}
