const $ = (id) => document.getElementById(id);
const SLUG = "midnight";
const PLAY_URL = "https://raw.githack.com/alexnaughtonjr/HIVEMIND/main/games/midnight/index.html";

const QUERY = new URLSearchParams(location.search);
const CAPTURE = QUERY.has("capture");
const DEMO = QUERY.has("demo") || CAPTURE;

const ROUND = 60;
const FRENZY = 10;
const FINALE = 6;
const MAX_SHELLS = 3;
const RELOAD = 1.8;
const FREE_GAP = 0.24;
const SHELL_R = 1.6;
const GIANT_R = 3.4;
const CATCH_PAD = 0.32;
const FUSE = 0.1;
const CHAIN_STEP = 50;
const CHAIN_CAP = 10;
const CHEER_FULL = 38;
/* Every screen shape shows the same area of sky, so lantern density and scores stay comparable. */
const SKY_AREA = 364;
const FOV = 35;
const QUAY_Z = -14;
/* A true mirror would put high bursts below the screen edge. Squashing it keeps them in the water. */
const MIRROR_SQUASH = 0.5;

const FLOCKS = [1, 1, 2, 3, 3, 4, 5, 7];

const KINDS = {
  plain: { radius: 1.25, worth: 1 },
  gold: { radius: 2.5, worth: 2 },
  violet: { radius: 1.25, worth: 1 }
};

const HUES = [
  [1.0, 0.34, 0.24],
  [1.0, 0.55, 0.2],
  [1.0, 0.36, 0.52],
  [0.3, 0.9, 0.66],
  [0.36, 0.66, 1.0]
];
const GOLD = [1.0, 0.76, 0.3];
const VIOLET = [0.72, 0.46, 1.0];
const WHITE = [1.0, 0.95, 0.84];

const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093];

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function comma(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function comingYear() {
  const now = new Date();
  return now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
}

function showFail(message) {
  $("title").classList.add("hidden");
  const fail = $("fail");
  fail.classList.remove("hidden");
  fail.innerHTML = `${message} <a href="../../index.html">All games</a>`;
}

function hasWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch (err) {
    return false;
  }
}

/* ---------- sound ---------- */

function noiseBuffer(ac) {
  if (ac.__noise) return ac.__noise;
  const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  ac.__noise = buf;
  return buf;
}

function envelope(ac, out, t, peak, attack, dur) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  return g;
}

function osc(ac, out, t, type, from, to, dur, peak, attack) {
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  o.connect(envelope(ac, out, t, peak, attack || 0.008, dur));
  o.start(t);
  o.stop(t + dur + 0.02);
}

function hiss(ac, out, t, type, from, to, dur, peak, attack) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  src.loop = true;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  src.connect(f);
  f.connect(envelope(ac, out, t, peak, attack || 0.006, dur));
  src.start(t, Math.random() * 0.8);
  src.stop(t + dur + 0.02);
}

const SFX = {
  launch(ac, out, t) {
    osc(ac, out, t, "sine", 130, 48, 0.16, 0.24);
    hiss(ac, out, t, "bandpass", 500, 2600, 0.5, 0.05, 0.08);
  },
  boom(ac, out, t, size) {
    osc(ac, out, t, "sine", 105, 34, 0.42, 0.2 * size);
    hiss(ac, out, t, "lowpass", 1700, 120, 0.6, 0.17 * size);
  },
  note(ac, out, t, n) {
    const f = SCALE[Math.min(SCALE.length - 1, n)];
    osc(ac, out, t, "triangle", f, f, 0.34, 0.085);
    osc(ac, out, t, "sine", f * 2, f * 2, 0.2, 0.03);
  },
  crackle(ac, out, t) {
    for (let i = 0; i < 9; i += 1) hiss(ac, out, t + 0.12 + Math.random() * 0.6, "highpass", 3200, 2600, 0.035, 0.07, 0.002);
  },
  chain(ac, out, t, big) {
    [523.25, 659.25, 783.99, big ? 1046.5 : 987.77].forEach((f, i) => osc(ac, out, t + i * 0.06, "triangle", f, f, 0.4, 0.06));
  },
  giant(ac, out, t) {
    [392, 523.25, 783.99].forEach((f, i) => osc(ac, out, t + i * 0.09, "square", f, f, 0.24, 0.022));
  },
  empty(ac, out, t) {
    osc(ac, out, t, "square", 170, 120, 0.07, 0.025);
  },
  tick(ac, out, t, left) {
    const f = 330 + (10 - left) * 22;
    osc(ac, out, t, "triangle", f, f, 0.22, 0.13);
    osc(ac, out, t, "sine", 82, 60, 0.2, 0.2);
  },
  bell(ac, out, t) {
    [130.8, 261.6, 311.1, 392, 523.2, 784].forEach((f, i) => osc(ac, out, t, "sine", f, f * 0.998, 3.6 - i * 0.4, 0.13 / (1 + i * 0.45)));
  },
  crowd(ac, out, t) {
    hiss(ac, out, t, "bandpass", 700, 1100, 3.4, 0.11, 0.5);
    hiss(ac, out, t, "bandpass", 1500, 1200, 2.8, 0.05, 0.7);
  }
};

let audioCtx = null;
let audioOut = null;
let muted = false;
const audioLog = [];

function limiter(ac) {
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 6;
  comp.connect(ac.destination);
  return comp;
}

function audio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    if (!audioCtx) {
      audioCtx = window.__mobileAudio || new AC();
      audioOut = limiter(audioCtx);
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  } catch (err) {
    return null;
  }
}

let soundClock = 0;
function play(name, arg) {
  if (CAPTURE) {
    audioLog.push({ t: soundClock, name, arg });
    return;
  }
  if (muted) return;
  const ac = audio();
  if (ac && ac.state === "running") SFX[name](ac, audioOut, ac.currentTime + 0.005, arg);
}

/* ---------- shaders ----------
   Colors are written display-ready, so the picture matches with and without the bloom pass. */

const SKY_VERT = "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const SKY_FRAG = `
  varying vec2 vP;
  uniform vec3 uFlash; uniform float uTime; uniform float uPx;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main(){
    float h = clamp(vP.y / 62.0, 0.0, 1.0);
    vec3 c = mix(vec3(0.13, 0.085, 0.17), vec3(0.035, 0.05, 0.13), smoothstep(0.0, 0.4, h));
    c = mix(c, vec3(0.012, 0.018, 0.055), smoothstep(0.35, 1.0, h));
    vec2 cell = floor(vP / 1.5);
    vec2 f = fract(vP / 1.5) - 0.5;
    float r = hash(cell);
    vec2 off = vec2(hash(cell + 3.1), hash(cell + 7.7)) * 0.7 - 0.35;
    float s = smoothstep(uPx, 0.0, length(f - off)) * step(0.72, r);
    s *= 0.45 + 0.35 * sin(uTime * (1.0 + r * 2.0) + r * 60.0);
    c += s * vec3(0.8, 0.86, 1.0) * smoothstep(0.1, 0.4, h);
    c += uFlash * (0.1 + 0.1 * (1.0 - h));
    gl_FragColor = vec4(c, 1.0);
  }`;

const CITY_VERT = `
  attribute vec3 aDim; attribute vec3 aInfo;
  varying vec3 vL; varying vec3 vN; varying vec3 vDim; varying vec3 vInfo;
  void main(){
    vN = normal; vDim = aDim; vInfo = aInfo;
    vec3 p = position * aDim; p.y += aDim.y * 0.5;
    vL = p;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  }`;
const CITY_FRAG = `
  varying vec3 vL; varying vec3 vN; varying vec3 vDim; varying vec3 vInfo;
  uniform vec3 uFlash;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main(){
    float side = step(0.5, abs(vN.x));
    float far = vInfo.y;
    float up = clamp(vL.y / 6.5, 0.0, 1.0);
    vec3 base = mix(vec3(0.028, 0.034, 0.075), vec3(0.075, 0.066, 0.13), far);
    vec3 c = base * (1.0 - 0.35 * side);
    c += uFlash * (0.06 + 0.3 * up) * (1.0 - 0.55 * far) * (1.0 - 0.4 * side);
    float across = mix(vL.x + vDim.x * 0.5, vL.z + vDim.z * 0.5, side);
    vec2 grid = vec2(across / 0.27, vL.y / 0.33);
    vec2 id = floor(grid);
    vec2 g = fract(grid);
    float win = smoothstep(0.2, 0.3, g.x) * smoothstep(0.8, 0.7, g.x) * smoothstep(0.24, 0.34, g.y) * smoothstep(0.8, 0.7, g.y);
    float lit = step(1.0 - vInfo.z, hash(id + vInfo.x * 17.0 + side * 5.0));
    float warm = hash(id * 1.7 + vInfo.x);
    vec3 glow = mix(vec3(1.0, 0.66, 0.32), vec3(0.75, 0.86, 1.0), step(0.82, warm)) * (0.35 + 0.55 * hash(id + 9.0));
    float body = step(vL.y, vDim.y - 0.22) * step(0.3, vL.y) * (1.0 - step(0.5, abs(vN.y)));
    c += glow * win * lit * body * (1.0 - 0.62 * far);
    gl_FragColor = vec4(c, 1.0);
  }`;

const FACE_FRAG = `
  varying vec2 vUv; uniform float uSec; uniform vec3 uFlash;
  float hand(vec2 p, float a, float len, float w){
    vec2 d = vec2(sin(a), cos(a));
    float along = dot(p, d);
    float off = abs(p.x * d.y - p.y * d.x);
    return smoothstep(w, w * 0.4, off) * step(-0.12, along) * step(along, len);
  }
  void main(){
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    vec3 c = mix(vec3(1.0, 0.93, 0.74), vec3(0.95, 0.72, 0.4), r * r);
    float a = atan(p.x, p.y);
    float seg = 6.2831853 / 12.0;
    float tick = abs(mod(a + seg * 0.5, seg) - seg * 0.5) * r;
    c = mix(c, vec3(0.12, 0.07, 0.06), smoothstep(0.05, 0.025, tick) * step(0.72, r) * step(r, 0.9));
    float m = -0.10472 * (1.0 - uSec / 60.0);
    vec3 ink = vec3(0.1, 0.06, 0.06);
    c = mix(c, ink, hand(p, m / 12.0, 0.46, 0.1));
    c = mix(c, ink, hand(p, m, 0.72, 0.075));
    c = mix(c, vec3(0.85, 0.12, 0.12), hand(p, uSec * 0.10472, 0.8, 0.045));
    c = mix(c, vec3(0.16, 0.11, 0.14), smoothstep(0.92, 0.95, r));
    gl_FragColor = vec4(c * 0.92 + uFlash * 0.1, 1.0);
  }`;

const UV_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";

const WATER_VERT = "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";
const WATER_FRAG = `
  varying vec3 vW;
  uniform sampler2D uMirror; uniform vec2 uRes; uniform float uTime; uniform vec3 uFlash;
  float wave(vec2 p){
    return sin(p.x * 1.1 + p.y * 2.3 + uTime * 0.9) * 0.4
      + sin(p.x * -2.3 + p.y * 5.1 + uTime * 1.5) * 0.3
      + sin(p.x * 4.7 + p.y * 9.0 - uTime * 2.1) * 0.2
      + sin(p.x * 9.1 - p.y * 17.0 + uTime * 2.9) * 0.12;
  }
  void main(){
    vec2 uv = gl_FragCoord.xy / uRes;
    float near = clamp((vW.z + 14.0) / 24.0, 0.0, 1.0);
    float w = wave(vW.xz);
    vec2 shift = vec2(w * 0.004, w * (0.007 + 0.022 * near));
    vec3 c = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float k = float(i) - 2.0;
      c += texture2D(uMirror, clamp(uv + shift + vec2(0.0, k * 0.011 * (0.4 + near)), 0.002, 0.998)).rgb;
    }
    c /= 5.0;
    c = c * vec3(0.8, 0.86, 1.0) * (1.05 - 0.3 * near) + vec3(0.006, 0.011, 0.028);
    c += uFlash * 0.05 * smoothstep(0.35, 1.0, w);
    gl_FragColor = vec4(c, 1.0);
  }`;

const CROWD_FRAG = `
  varying vec2 vUv; uniform sampler2D uMap; uniform vec3 uFlash;
  void main(){
    vec4 t = texture2D(uMap, vUv);
    if (t.a < 0.4) discard;
    float above = texture2D(uMap, vUv + vec2(0.0, 0.045)).a;
    vec3 c = vec3(0.012, 0.015, 0.035) + uFlash * (0.05 + 0.75 * (1.0 - above));
    c = mix(c, vec3(0.8, 0.9, 1.0), t.r);
    gl_FragColor = vec4(c, 1.0);
  }`;

const LANTERN_VERT = `
  attribute vec3 aTint; attribute float aHeat;
  varying float vY; varying vec3 vTint; varying float vHeat; varying float vEdge;
  void main(){
    vY = position.y; vTint = aTint; vHeat = aHeat;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vec3 n = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
    vEdge = abs(n.z);
    gl_Position = projectionMatrix * mv;
  }`;
const LANTERN_FRAG = `
  varying float vY; varying vec3 vTint; varying float vHeat; varying float vEdge;
  void main(){
    float low = smoothstep(0.5, -0.45, vY);
    vec3 c = vTint * (0.42 + 0.5 * low) * (0.6 + 0.4 * vEdge) + vec3(1.0, 0.82, 0.5) * pow(low, 3.0) * 0.6;
    gl_FragColor = vec4(c + vHeat * vec3(0.9, 0.85, 0.7), 1.0);
  }`;

const SPARK_VERT = `
  attribute vec3 aVel; attribute vec3 aCol; attribute vec4 aWhen; attribute vec3 aMisc;
  uniform float uTime; uniform float uPixels;
  varying vec3 vCol;
  void main(){
    float t = uTime - aWhen.x - aWhen.w;
    float life = aWhen.y;
    if (t < 0.0 || t > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vCol = vec3(0.0); return; }
    float k = aWhen.z;
    vec3 p;
    if (k < 0.0) {
      float u = clamp(t / 0.8, 0.0, 1.0);
      p = mix(position, aVel, 1.0 - pow(1.0 - u, 3.0));
      float drop = max(0.0, t - life * 0.62);
      p.y -= drop * drop * aMisc.y;
    } else {
      float e = (1.0 - exp(-k * t)) / k;
      p = position + aVel * e;
      p.y -= aMisc.y * (t - e) / k;
    }
    float u = t / life;
    float n = fract(sin(dot(position.xy + aVel.xy, vec2(12.9, 78.2)) + floor(uTime * 22.0) * 3.7) * 43758.5);
    float twinkle = mix(1.0, step(0.45, n) * 1.7, aMisc.z * smoothstep(0.35, 0.6, u));
    float hot = smoothstep(0.16, 0.0, t);
    vCol = mix(aCol, vec3(dot(aCol, vec3(0.6))) + 0.2, hot * 0.7) * pow(1.0 - u, 1.1) * twinkle;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aMisc.x * uPixels / -mv.z, 1.5, 60.0);
    gl_Position = projectionMatrix * mv;
  }`;
const SPARK_FRAG = `
  varying vec3 vCol;
  void main(){
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float a = smoothstep(0.42, 0.1, d) + 0.32 * (1.0 - d) * (1.0 - d);
    gl_FragColor = vec4(vCol * a, 1.0);
  }`;

const RING_FRAG = `
  varying vec2 vUv; uniform float uAlpha; uniform float uWidth; uniform vec3 uColor;
  void main(){
    float r = length(vUv * 2.0 - 1.0);
    float a = smoothstep(uWidth, 0.0, abs(r - 0.94)) + 0.06 * step(r, 0.94);
    a += smoothstep(0.07, 0.03, r) * 0.9;
    gl_FragColor = vec4(uColor * a * uAlpha, 1.0);
  }`;

function crowdTexture() {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 100, 2048, 28);
  g.lineCap = "round";
  g.strokeStyle = "#000";
  let x = 0;
  while (x < 2048) {
    const r = rand(8, 11);
    const y = rand(48, 72);
    g.fillStyle = "#000";
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    if (Math.random() < 0.22) {
      g.beginPath();
      g.arc(x, y - r, r * 0.42, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.ellipse(x, y + r + 25, r * 1.75, 27, 0, 0, Math.PI * 2);
    g.fill();
    const roll = Math.random();
    if (roll < 0.34) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const hx = x + side * rand(12, 18);
      const hy = y - rand(20, 34);
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x + side * r * 1.3, y + r + 8);
      g.lineTo(hx, hy);
      g.stroke();
      if (roll < 0.13) {
        g.fillStyle = "#ff0000";
        g.fillRect(hx - 5, hy - 9, 10, 14);
      }
    }
    x += rand(19, 33);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function textPoints(text, step) {
  const c = document.createElement("canvas");
  c.width = 400;
  c.height = 130;
  const g = c.getContext("2d");
  g.font = "800 128px system-ui, -apple-system, \"Segoe UI\", Roboto, Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 200, 68);
  const data = g.getImageData(0, 0, 400, 130).data;
  const pts = [];
  for (let y = 0; y < 130; y += step) {
    for (let x = 0; x < 400; x += step) {
      if (data[(y * 400 + x) * 4 + 3] > 130) pts.push([(x - 200) / 400, (65 - y) / 400]);
    }
  }
  return pts;
}

/* ---------- game ---------- */

function boot() {
  const canvas = $("view");
  const phone = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 820;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: CAPTURE
    });
  } catch (err) {
    showFail("This browser has no WebGL context, so Midnight cannot start.");
    return;
  }

  const scene = new THREE.Scene();
  const world = new THREE.Group();
  scene.add(world);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 200);

  const uFlash = { value: new THREE.Vector3() };
  const uTime = { value: 0 };
  const uSec = { value: 0 };
  const uPixels = { value: 800 };
  const uRes = { value: new THREE.Vector2(1, 1) };
  const uStarPx = { value: 0.05 };

  function shader(vertexShader, fragmentShader, uniforms, extra) {
    return new THREE.ShaderMaterial(Object.assign({ vertexShader, fragmentShader, uniforms, toneMapped: false }, extra));
  }

  function still(mesh, parent) {
    mesh.frustumCulled = false;
    (parent || world).add(mesh);
    return mesh;
  }

  const skyGeo = new THREE.PlaneGeometry(260, 130);
  skyGeo.translate(0, 65, 0);
  const sky = still(new THREE.Mesh(skyGeo, shader(SKY_VERT, SKY_FRAG, { uFlash, uTime, uPx: uStarPx }, { depthWrite: false, side: THREE.DoubleSide })));
  sky.position.z = -60;
  sky.renderOrder = -10;

  const TOWER_X = 3.4;
  const blocks = [];
  function row(z, far, minH, maxH, density) {
    let x = -46;
    while (x < 46) {
      const w = rand(1.5, 3.3);
      const mid = x + w / 2;
      const h = rand(minH, maxH) * (0.8 + 0.35 * Math.cos(mid * 0.16));
      if (far || Math.abs(mid - TOWER_X) > 1.1 + w / 2) {
        blocks.push({ x: mid, z: z + rand(-0.8, 0.4), w: w * 0.96, h, d: 1.8, far, density });
        if (h > maxH * 0.72 && !far) blocks.push({ x: mid, z: z + 0.1, w: w * 0.5, h: h + rand(0.5, 1.1), d: 0.9, far, density });
      }
      x += w;
    }
  }
  row(-25, 1, 4.6, 9.4, 0.3);
  row(QUAY_Z - 1.4, 0, 1.6, 4.9, 0.42);
  blocks.push({ x: TOWER_X, z: QUAY_Z - 0.7, w: 1.9, h: 4.5, d: 1.7, far: 0, density: 0.16 });
  blocks.push({ x: TOWER_X, z: QUAY_Z - 0.6, w: 2.4, h: 0.5, d: 2.0, far: 0, density: 0, lift: 6.7 });
  blocks.push({ x: TOWER_X, z: QUAY_Z - 0.7, w: 2.2, h: 2.3, d: 1.8, far: 0, density: 0, lift: 4.4 });
  [-1.6, 1.6].forEach((dx) => blocks.push({ x: TOWER_X + dx, z: QUAY_Z - 1.2, w: 2.2, h: 1.9 + dx * 0.25, d: 1.6, far: 0, density: 0.4 }));
  blocks.push({ x: 0, z: QUAY_Z + 0.4, w: 120, h: 0.24, d: 1.2, far: 0, density: 0 });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.setAttribute("aDim", new THREE.InstancedBufferAttribute(new Float32Array(blocks.flatMap((b) => [b.w, b.h, b.d])), 3));
  boxGeo.setAttribute("aInfo", new THREE.InstancedBufferAttribute(new Float32Array(blocks.flatMap((b) => [Math.random() * 40, b.far, b.density])), 3));
  const city = still(new THREE.InstancedMesh(boxGeo, shader(CITY_VERT, CITY_FRAG, { uFlash }, { side: THREE.DoubleSide }), blocks.length));
  const dummy = new THREE.Object3D();
  blocks.forEach((b, i) => {
    dummy.position.set(b.x, b.lift || 0, b.z);
    dummy.updateMatrix();
    city.setMatrixAt(i, dummy.matrix);
  });

  const roofGeo = new THREE.ConeGeometry(1.55, 2.1, 4);
  roofGeo.rotateY(Math.PI / 4);
  const flat = (color, lift) => shader(UV_VERT,
    "varying vec2 vUv; uniform vec3 uColor; uniform vec3 uFlash; void main(){ gl_FragColor = vec4(uColor + uFlash * " + lift.toFixed(2) + " * vUv.y, 1.0); }",
    { uColor: { value: new THREE.Vector3(...color) }, uFlash }, { side: THREE.DoubleSide });
  const roof = still(new THREE.Mesh(roofGeo, flat([0.05, 0.06, 0.11], 0.35)));
  roof.position.set(TOWER_X, 8.2, QUAY_Z - 0.7);
  const face = still(new THREE.Mesh(new THREE.PlaneGeometry(1.86, 1.86), shader(UV_VERT, FACE_FRAG, { uSec, uFlash }, { side: THREE.DoubleSide })));
  face.position.set(TOWER_X, 5.55, QUAY_Z + 0.25);

  const barge = new THREE.Group();
  const hullMat = flat([0.02, 0.022, 0.045], 0.22);
  const hull = still(new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.42, 1.4), hullMat), barge);
  hull.position.y = 0.2;
  for (let i = 0; i < 9; i += 1) {
    const tube = still(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.55, 8), hullMat), barge);
    tube.position.set(-1.8 + i * 0.45, 0.62, 0);
    tube.rotation.z = (4 - i) * 0.05;
  }
  world.add(barge);

  const mirror = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
  const water = still(new THREE.Mesh(new THREE.PlaneGeometry(160, 60), shader(WATER_VERT, WATER_FRAG, { uMirror: { value: mirror.texture }, uRes, uTime, uFlash })), scene);
  water.rotation.x = -Math.PI / 2;
  water.position.z = QUAY_Z + 1 + 30;

  const crowdTex = crowdTexture();
  const crowd = still(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shader(UV_VERT, CROWD_FRAG, { uMap: { value: crowdTex }, uFlash })), scene);

  /* lanterns */
  const MAX_LANTERNS = 72;
  const lanternGeo = new THREE.LatheGeometry(
    [[0.2, -0.5], [0.3, -0.42], [0.38, 0.05], [0.4, 0.28], [0.3, 0.46], [0.02, 0.54]].map((p) => new THREE.Vector2(p[0], p[1])), 12);
  const tintAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_LANTERNS * 3), 3);
  const heatAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_LANTERNS), 1);
  lanternGeo.setAttribute("aTint", tintAttr);
  lanternGeo.setAttribute("aHeat", heatAttr);
  const lanternMesh = still(new THREE.InstancedMesh(lanternGeo, shader(LANTERN_VERT, LANTERN_FRAG, {}, { side: THREE.DoubleSide }), MAX_LANTERNS));

  const haloGeo = new THREE.BufferGeometry();
  const haloPos = new THREE.BufferAttribute(new Float32Array(MAX_LANTERNS * 3), 3);
  const haloCol = new THREE.BufferAttribute(new Float32Array(MAX_LANTERNS * 3), 3);
  haloGeo.setAttribute("position", haloPos);
  haloGeo.setAttribute("aCol", haloCol);
  const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
  const halos = still(new THREE.Points(haloGeo, shader(
    "attribute vec3 aCol; varying vec3 vCol; uniform float uPixels; void main(){ vCol = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(60.0, 2.5 * uPixels / -mv.z); gl_Position = projectionMatrix * mv; }",
    "varying vec3 vCol; void main(){ float d = min(1.0, length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4(vCol * (1.0 - d) * (1.0 - d) * 0.42, 1.0); }",
    { uPixels }, additive)));

  /* sparks: one ring buffer, animated on the GPU */
  const CAP = phone ? 18000 : 40000;
  const LAGS = phone ? 5 : 8;
  const LAG_GAP = phone ? 0.026 : 0.02;
  const STARS = phone ? 46 : 68;
  const sparkGeo = new THREE.BufferGeometry();
  const attrs = {
    position: new THREE.BufferAttribute(new Float32Array(CAP * 3), 3),
    aVel: new THREE.BufferAttribute(new Float32Array(CAP * 3), 3),
    aCol: new THREE.BufferAttribute(new Float32Array(CAP * 3), 3),
    aWhen: new THREE.BufferAttribute(new Float32Array(CAP * 4).fill(-99), 4),
    aMisc: new THREE.BufferAttribute(new Float32Array(CAP * 3), 3)
  };
  Object.keys(attrs).forEach((key) => {
    attrs[key].setUsage(THREE.DynamicDrawUsage);
    sparkGeo.setAttribute(key, attrs[key]);
  });
  const sparkMesh = still(new THREE.Points(sparkGeo, shader(SPARK_VERT, SPARK_FRAG, { uTime, uPixels }, Object.assign({ depthTest: false }, additive))));
  sparkMesh.renderOrder = 5;
  halos.renderOrder = 4;
  let head = 0;
  let dirtyFrom = 0;
  let dirtyCount = 0;

  function writeSpark(x, y, z, vx, vy, vz, r, g, b, delay, life, drag, lag, size, gravity, twinkle) {
    const i = head;
    head = (head + 1) % CAP;
    dirtyCount += 1;
    attrs.position.array.set([x, y, z], i * 3);
    attrs.aVel.array.set([vx, vy, vz], i * 3);
    attrs.aCol.array.set([r, g, b], i * 3);
    attrs.aWhen.array.set([uTime.value + delay, life, drag, lag], i * 4);
    attrs.aMisc.array.set([size, gravity, twinkle], i * 3);
  }

  function star(x, y, z, vx, vy, vz, col, life, drag, size, gravity, twinkle, lags) {
    const n = lags || LAGS;
    for (let l = 0; l < n; l += 1) {
      const fade = Math.pow(1 - l / n, 1.4);
      writeSpark(x, y, z, vx, vy, vz, col[0] * fade, col[1] * fade, col[2] * fade, 0, life, drag, l * LAG_GAP, size * (0.55 + 0.45 * fade), gravity, twinkle);
    }
  }

  function flushSparks() {
    if (!dirtyCount) return;
    const count = Math.min(dirtyCount, CAP);
    const wraps = dirtyFrom + count > CAP;
    Object.keys(attrs).forEach((key) => {
      const a = attrs[key];
      a.clearUpdateRanges();
      if (!wraps) a.addUpdateRange(dirtyFrom * a.itemSize, count * a.itemSize);
      a.needsUpdate = true;
    });
    dirtyFrom = head;
    dirtyCount = 0;
  }

  /* aim rings */
  function ringMesh() {
    const mat = shader(UV_VERT, RING_FRAG, { uAlpha: { value: 0 }, uWidth: { value: 0.03 }, uColor: { value: new THREE.Vector3(1, 0.86, 0.6) } }, Object.assign({ depthTest: false }, additive));
    const mesh = still(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene);
    mesh.visible = false;
    mesh.renderOrder = 6;
    return mesh;
  }
  const reticle = ringMesh();
  const markers = Array.from({ length: 12 }, ringMesh);

  /* view */
  const view = { W: 26, H: 14, yc: 5.6, D: 22, px: 1, w: 1, h: 1 };
  let bloom = null;

  function fit() {
    const box = window.viewSize ? window.viewSize() : { w: window.innerWidth, h: window.innerHeight };
    const aspect = box.w / Math.max(1, box.h);
    view.w = box.w;
    view.h = box.h;
    view.H = clamp(Math.sqrt(SKY_AREA / aspect), 12.4, 30);
    view.W = view.H * aspect;
    view.D = view.H / 2 / Math.tan((FOV * Math.PI) / 360);
    view.yc = view.H * 0.4;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const dpr = Math.min(window.devicePixelRatio || 1, phone ? 1.75 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(box.w, box.h, false);
    renderer.getDrawingBufferSize(uRes.value);
    mirror.setSize(Math.max(2, Math.floor(uRes.value.x / 2)), Math.max(2, Math.floor(uRes.value.y / 2)));
    uPixels.value = uRes.value.y / (2 * Math.tan((FOV * Math.PI) / 360));
    uStarPx.value = clamp(((view.D + 60) / uPixels.value) * 1.1, 0.02, 0.2);

    const nearZ = view.D * 0.3;
    const halfH = (view.D - nearZ) * Math.tan((FOV * Math.PI) / 360);
    const tall = halfH * 2 * (aspect < 1 ? 0.075 : 0.13);
    crowd.scale.set(halfH * 2 * aspect * 1.08, tall, 1);
    crowd.position.set(0, view.yc - halfH + tall * 0.4, nearZ);
    crowd.userData.y = crowd.position.y;
    crowdTex.repeat.set(1, 1);
    const span = (crowd.scale.x / tall) * (128 / 2048);
    const uv = crowd.geometry.attributes.uv;
    [[0, 1], [span, 1], [0, 0], [span, 0]].forEach((p, i) => uv.setXY(i, p[0], p[1]));
    uv.needsUpdate = true;
  }
  fit();
  try {
    if (window.LabBloom && !phone) bloom = window.LabBloom(renderer, scene, camera, { threshold: 0.6, strength: 0.6, div: 3 });
  } catch (err) {
    bloom = null;
  }
  function resize() {
    fit();
    if (bloom) bloom.resize();
  }
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", resize);

  /* state */
  const state = {
    mode: "title",
    time: 0,
    left: ROUND,
    score: 0,
    shown: 0,
    shells: MAX_SHELLS,
    reload: 0,
    gap: 0,
    cheer: 0,
    giant: false,
    lit: 0,
    bestChain: 0,
    fired: 0,
    call: 0,
    hint: 0,
    count: 0,
    lastTick: 99,
    finale: 0,
    shake: 0,
    crowd: 0,
    spawn: 0,
    demo: 0,
    best: null
  };
  const lanterns = [];
  const shells = [];
  const bursts = [];
  const embers = [];
  let chains = [];
  const finaleQueue = [];

  const aim = { x: 0, y: 8, visible: false };
  const pointer = { down: false };
  const held = new Set();

  try {
    state.best = window.HivemindHighscore ? window.HivemindHighscore.get(SLUG) : null;
  } catch (err) {
    state.best = null;
  }

  function paintBest() {
    const text = "BEST: " + (state.best == null ? "—" : comma(state.best));
    $("best").textContent = text;
    $("titleBest").textContent = text;
  }
  paintBest();

  const top = () => view.yc + view.H / 2;
  const floor = () => view.H * 0.17;

  /* floating chain numbers */
  const pops = Array.from({ length: 26 }, () => {
    const el = document.createElement("span");
    $("pops").appendChild(el);
    return { el, life: 0, x: 0, y: 0, size: 1 };
  });
  let popAt = 0;
  function pop(x, y, text, size, color) {
    const p = pops[popAt];
    popAt = (popAt + 1) % pops.length;
    p.life = 0.85;
    p.x = ((x + view.W / 2) / view.W) * view.w;
    p.y = ((top() - y) / view.H) * view.h;
    p.size = size;
    p.el.textContent = text;
    p.el.style.color = color || "";
  }

  function say(text, hold) {
    const el = $("callout");
    el.textContent = text;
    el.classList.remove("hidden");
    state.call = hold || 1.2;
  }

  /* Lanterns fly in flocks that share a drift, so clusters read at a glance and sometimes cross. */
  function addFlock(anywhere) {
    const size = pick(FLOCKS);
    const low = floor();
    const high = anywhere ? top() - 1.6 : low + (top() - low) * 0.42;
    const edge = Math.min(view.W * 0.3, 0.8 + Math.sqrt(size) * 0.5);
    const cx = rand(-view.W / 2 + edge, view.W / 2 - edge);
    const cy = rand(low, high);
    const phase = Math.random() * 6.28;
    const rise = rand(0.034, 0.066);
    const sweep = rand(0.5, 1.15);
    const turn = Math.random() * 6.28;
    for (let i = 0; i < size && lanterns.length < MAX_LANTERNS; i += 1) {
      const roll = Math.random();
      const kind = roll < 0.07 ? "gold" : roll < 0.14 ? "violet" : "plain";
      const reach = Math.sqrt(i) * 0.95;
      lanterns.push({
        x: cx + Math.cos(turn + i * 2.4) * reach,
        y: cy + Math.sin(turn + i * 2.4) * reach,
        z: rand(-0.35, 0.35),
        rise: rise * rand(0.94, 1.06),
        sweep,
        phase,
        wobble: Math.random() * 6.28,
        kind,
        color: kind === "gold" ? GOLD : kind === "violet" ? VIOLET : pick(HUES),
        grow: 0,
        fuse: -1,
        chain: null
      });
    }
    return size;
  }

  function newChain() {
    const chain = { count: 0, points: 0, live: 0, x: 0, y: 0, done: false };
    chains.push(chain);
    return chain;
  }

  function lightSky(color, power) {
    const p = power * (reduceMotion ? 0.35 : 1);
    uFlash.value.x = Math.min(0.75, uFlash.value.x + color[0] * p);
    uFlash.value.y = Math.min(0.75, uFlash.value.y + color[1] * p);
    uFlash.value.z = Math.min(0.75, uFlash.value.z + color[2] * p);
  }

  function drawBurst(x, y, radius, color, style, richness) {
    const n = Math.round(STARS * (richness || 1));
    const drag = 3.1;
    const inner = style === "double" ? pick([WHITE, GOLD, HUES[4], HUES[2]]) : color;
    const tilt = rand(0, Math.PI);
    const lean = rand(0.25, 0.6);
    for (let i = 0; i < n; i += 1) {
      let dx;
      let dy;
      let dz;
      let speed = radius * drag * rand(0.96, 1.12);
      let col = color;
      let life = rand(0.95, 1.5);
      let gravity = 1.6;
      let twinkle = 0.55;
      let size = phone ? 0.38 : 0.33;
      if (style === "ring" && i % 4) {
        const a = (i / n) * Math.PI * 2;
        const rx = Math.cos(a);
        const ry = Math.sin(a) * lean;
        dx = rx * Math.cos(tilt) - ry * Math.sin(tilt);
        dy = rx * Math.sin(tilt) + ry * Math.cos(tilt);
        dz = Math.sin(a) * 0.6;
        speed = radius * drag * 1.12;
      } else {
        const v = 1 - (2 * (i + 0.5)) / n;
        const a = i * 2.39996 + tilt;
        const s = Math.sqrt(1 - v * v);
        dx = Math.cos(a) * s;
        dy = v;
        dz = Math.sin(a) * s;
        if (style === "ring") {
          speed *= 0.42;
          col = WHITE;
        }
        if (style === "double" && i % 3 === 0) {
          speed *= 0.5;
          col = inner;
        }
      }
      if (style === "willow") {
        life = rand(1.7, 2.6);
        gravity = 4.4;
        twinkle = 0.9;
        size = phone ? 0.32 : 0.28;
      }
      star(x, y, 0, dx * speed, dy * speed, dz * speed, col, life, drag, size, gravity, twinkle);
    }
    for (let i = 0; i < 2; i += 1) writeSpark(x, y, 0.2, 0, 0, 0, 0.5, 0.44, 0.34, 0, 0.2, 1, 0, 1.3, 0, 0);
  }

  function explode(x, y, radius, color, chain, style, loud) {
    chain.live += 1;
    bursts.push({ x, y, max: radius, r: 0, age: 0, life: 0.95, chain });
    drawBurst(x, y, radius, color, style, clamp(radius / 2, 0.6, 1.7));
    lightSky(color, 0.14 + radius * 0.05);
    play("boom", loud);
    state.shake = Math.min(0.24, state.shake + radius * 0.02);
  }

  function popLantern(l) {
    const spec = KINDS[l.kind];
    const chain = l.chain;
    chain.count += 1;
    chain.x = l.x;
    chain.y = l.y;
    const points = CHAIN_STEP * Math.min(CHAIN_CAP, chain.count) * spec.worth;
    chain.points += points;
    state.score += points;
    state.lit += 1;
    if (!state.giant && state.mode === "play" && state.left > FRENZY) {
      state.cheer += 1 + chain.count * 0.12;
      if (state.cheer >= CHEER_FULL) {
        state.cheer = 0;
        state.giant = true;
        play("giant");
        say("Giant shell ready");
      }
    }
    const style = l.kind === "gold" ? "willow" : l.kind === "violet" ? "double" : pick(["sphere", "sphere", "double", "ring"]);
    explode(l.x, l.y, spec.radius, l.color, chain, style, clamp(0.4 + spec.radius * 0.12, 0, 0.85));
    if (l.kind === "gold") play("crackle");
    if (l.kind === "violet") {
      const base = Math.random() * 6.28;
      for (let i = 0; i < 5; i += 1) {
        const a = base + (i / 5) * Math.PI * 2;
        chain.live += 1;
        embers.push({ x: l.x, y: l.y, vx: Math.cos(a) * 6.2, vy: Math.sin(a) * 6.2, age: 0, life: 0.5, chain });
      }
    }
    play("note", chain.count - 1);
    if (chain.count > 1) pop(l.x, l.y + 0.5, "×" + chain.count, Math.min(2, 0.9 + chain.count * 0.06), l.kind === "gold" ? "#ffd98a" : "");
  }

  function endChain(chain) {
    chain.done = true;
    state.bestChain = Math.max(state.bestChain, chain.count);
    if (chain.count >= 5 && state.mode === "play") {
      say((chain.count >= 14 ? "Whole harbor! " : chain.count >= 9 ? "Huge chain " : "Chain ") + "×" + chain.count + "  +" + comma(chain.points));
      play("chain", chain.count >= 9);
      state.crowd = Math.min(1, state.crowd + chain.count * 0.07);
    }
  }

  function fire(x, y) {
    if (state.mode !== "play") return false;
    const free = state.left <= FRENZY;
    if (state.gap > 0) return false;
    if (!free && state.shells <= 0) {
      play("empty");
      state.gap = 0.12;
      return false;
    }
    const tx = clamp(x, -view.W / 2 + 0.3, view.W / 2 - 0.3);
    const ty = clamp(y, floor() * 0.8, top() - 0.3);
    if (!free) state.shells -= 1;
    state.gap = free ? FREE_GAP : 0.1;
    state.fired += 1;
    state.hint = 0;
    const giant = state.giant;
    state.giant = false;
    const sx = clamp(tx * 0.16, -1.8, 1.8);
    const dist = Math.hypot(tx - sx, ty - 0.8);
    shells.push({
      sx, sy: 0.85, tx, ty, age: 0, time: 0.26 + 0.4 * (dist / view.H), giant,
      bend: rand(-0.35, 0.35), color: giant ? GOLD : pick(HUES)
    });
    for (let i = 0; i < 7; i += 1) star(sx, 0.9, 0, rand(-1.4, 1.4), rand(2, 7), rand(-1, 1), GOLD, rand(0.2, 0.45), 4, 0.22, 3, 0.5, 2);
    lightSky(GOLD, 0.04);
    play("launch");
    return true;
  }

  function clearWorld() {
    lanterns.length = 0;
    shells.length = 0;
    bursts.length = 0;
    embers.length = 0;
    finaleQueue.length = 0;
    chains = [];
    attrs.aWhen.array.fill(-99);
    dirtyFrom = 0;
    dirtyCount = CAP;
  }

  function begin() {
    clearWorld();
    Object.assign(state, {
      mode: "play", left: ROUND, score: 0, shown: 0, shells: MAX_SHELLS, reload: 0, gap: 0.12, cheer: 0, giant: false,
      lit: 0, bestChain: 0, fired: 0, call: 0, hint: 6, count: 0, lastTick: 99, finale: 0, shake: 0, crowd: 0, spawn: 0, demo: 0.5
    });
    pointer.down = false;
    held.clear();
    while (lanterns.length < 18) addFlock(true);
    ["title", "pause", "end", "callout"].forEach((id) => $(id).classList.add("hidden"));
    $("hud").hidden = false;
    $("callout").classList.remove("high");
    document.body.classList.remove("modal");
    if (!CAPTURE) audio();
    paintHud();
  }

  function pause() {
    if (state.mode !== "play") return;
    state.mode = "pause";
    pointer.down = false;
    held.clear();
    $("pause").classList.remove("hidden");
    document.body.classList.add("modal");
  }

  function resume() {
    if (state.mode !== "pause") return;
    state.mode = "play";
    state.gap = 0.12;
    $("pause").classList.add("hidden");
    document.body.classList.remove("modal");
  }

  function strikeMidnight() {
    state.mode = "finale";
    state.finale = 0;
    state.left = 0;
    state.shells = 0;
    pointer.down = false;
    $("hud").hidden = true;
    $("callout").classList.add("high");
    play("bell");
    play("crowd");
    state.crowd = 1;
    say("Happy New Year!", 3.4);
    const chain = newChain();
    chain.finale = true;
    lanterns.forEach((l) => {
      if (l.fuse >= 0) return;
      l.finale = true;
      l.chain = chain;
      l.fuse = 0.05 + Math.hypot(l.x, l.y - view.yc) * 0.075;
    });

    const width = Math.min(view.W * 1.05, 22);
    const cy = view.yc + view.H * 0.17;
    const pts = textPoints(String(comingYear()), phone ? 5 : 4);
    finaleQueue.push({
      at: 0.95,
      run() {
        pts.forEach((p) => {
          const col = Math.random() < 0.25 ? WHITE : GOLD;
          const tx = p[0] * width + rand(-0.05, 0.05);
          const ty = cy + p[1] * width + rand(-0.05, 0.05);
          writeSpark(rand(-0.3, 0.3), cy, 0.3, tx, ty, 0.3, col[0] * 1.5, col[1] * 1.5, col[2] * 1.5, Math.random() * 0.12, rand(4.4, 5.6), -1, 0, phone ? 0.5 : 0.42, 1.5, 0.4);
        });
        lightSky(GOLD, 0.6);
        play("boom", 1);
        play("crackle");
      }
    });
    for (let i = 0; i < 13; i += 1) {
      const side = i % 2 ? 1 : -1;
      finaleQueue.push({
        at: 1.3 + i * 0.36,
        run() {
          const x = side * view.W * rand(0.2, 0.46);
          const y = view.yc + view.H * rand(-0.16, -0.02);
          const color = pick(HUES);
          drawBurst(x, y, rand(1.7, 2.6), color, pick(["sphere", "double", "willow"]), 1);
          lightSky(color, 0.2);
          play("boom", 0.6);
        }
      });
    }
  }

  function finish() {
    state.mode = "end";
    let result = null;
    try {
      result = window.HivemindHighscore ? window.HivemindHighscore.submit(SLUG, state.score, { mode: "max" }) : null;
    } catch (err) {
      result = null;
    }
    if (result && result.best != null) state.best = result.best;
    paintBest();
    $("endTitle").textContent = "Happy " + comingYear();
    $("endRecord").classList.toggle("hidden", !(result && result.improved));
    $("endScore").textContent = comma(state.score);
    $("endStats").textContent = state.lit + " lanterns · longest chain ×" + state.bestChain + (state.best == null ? "" : " · best " + comma(state.best));
    const text = "I lit " + state.lit + " lanterns in the last minute of the year. Longest chain ×" + state.bestChain + ", score " + comma(state.score) + ". Beat that 🎆";
    $("share").href = "https://x.com/intent/post?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(PLAY_URL);
    $("end").classList.remove("hidden");
    $("hud").hidden = true;
    $("callout").classList.add("hidden");
    document.body.classList.add("modal");
  }

  function paintHud() {
    const sec = clamp(ROUND - Math.ceil(state.left), 0, 60);
    $("clock").textContent = sec >= 60 ? "12:00:00" : "11:59:" + String(sec).padStart(2, "0");
    $("clock").classList.toggle("late", state.left <= FRENZY);
    $("score").textContent = comma(state.shown);
    const free = state.left <= FRENZY;
    const box = $("shells");
    box.classList.toggle("free", free);
    box.classList.toggle("giant", state.giant);
    Array.from(box.children).forEach((el, i) => el.classList.toggle("on", free || i < state.shells));
    $("cheerBar").style.transform = "scaleX(" + (state.giant ? 1 : clamp(state.cheer / CHEER_FULL, 0, 1)) + ")";
  }

  /* The demo player looks for the spot with the most lanterns, leading them by the climb time. */
  function demoPlay(dt) {
    state.demo -= dt;
    if (state.demo > 0) return;
    const free = state.left <= FRENZY;
    if (!free && state.shells <= 0) return;
    const radius = state.giant ? GIANT_R : SHELL_R;
    let bestSpot = null;
    let bestN = 0;
    lanterns.forEach((a) => {
      if (a.fuse >= 0) return;
      let n = 0;
      let sx = 0;
      let sy = 0;
      lanterns.forEach((b) => {
        if (b.fuse >= 0 || Math.hypot(a.x - b.x, a.y - b.y) > radius * 0.85) return;
        n += b.kind === "plain" ? 1 : 1.7;
        sx += b.x;
        sy += b.y;
      });
      if (n > bestN) {
        const m = lanterns.filter((b) => b.fuse < 0 && Math.hypot(a.x - b.x, a.y - b.y) <= radius * 0.85).length;
        bestN = n;
        bestSpot = { x: sx / m, y: sy / m + 0.4 };
      }
    });
    const want = free ? 2 : state.shells === MAX_SHELLS ? 3 : 4;
    if (bestSpot && bestN >= want) {
      aim.x = bestSpot.x;
      aim.y = bestSpot.y;
      fire(bestSpot.x, bestSpot.y);
      state.demo = free ? rand(0.2, 0.32) : rand(0.4, 0.8);
    } else {
      state.demo = 0.12;
    }
  }

  function moveLanterns(dt) {
    const t = state.time;
    const halfW = view.W / 2 - 0.5;
    for (let i = lanterns.length - 1; i >= 0; i -= 1) {
      const l = lanterns[i];
      l.grow = Math.min(1, l.grow + dt * 1.8);
      let vx = l.sweep * Math.sin(l.phase + t * 0.42) + 0.16 * Math.sin(l.wobble + t * 0.9);
      const vy = l.rise * view.H + 0.1 * Math.sin(l.wobble * 2 + t * 0.8);
      if (l.x > halfW) vx -= (l.x - halfW) * 2 + 0.4;
      if (l.x < -halfW) vx += (-halfW - l.x) * 2 + 0.4;
      l.x += vx * dt;
      l.y += vy * dt;
      l.sway = vx * 0.16;
      if (l.fuse >= 0) {
        l.fuse -= dt;
        if (l.fuse < 0) {
          lanterns.splice(i, 1);
          if (l.finale) {
            state.score += CHAIN_STEP;
            state.lit += 1;
            drawBurst(l.x, l.y, KINDS[l.kind].radius, l.color, pick(["sphere", "ring", "double"]), 0.8);
            lightSky(l.color, 0.12);
            play("boom", 0.5);
          } else {
            popLantern(l);
            l.chain.live -= 1;
          }
        }
        continue;
      }
      if (l.y > top() + 0.7) lanterns.splice(i, 1);
    }
  }

  function step(dt) {
    state.time += dt;
    uTime.value += dt;
    soundClock += dt;
    const playing = state.mode === "play";

    if (playing) {
      state.left -= dt;
      const free = state.left <= FRENZY;
      state.gap = Math.max(0, state.gap - dt);
      if (state.shells < MAX_SHELLS) {
        state.reload += dt;
        if (state.reload >= RELOAD) {
          state.reload = 0;
          state.shells += 1;
        }
      }
      const kx = (held.has("ArrowRight") || held.has("KeyD") ? 1 : 0) - (held.has("ArrowLeft") || held.has("KeyA") ? 1 : 0);
      const ky = (held.has("ArrowUp") || held.has("KeyW") ? 1 : 0) - (held.has("ArrowDown") || held.has("KeyS") ? 1 : 0);
      if (kx || ky) {
        aim.visible = true;
        aim.x = clamp(aim.x + kx * dt * 13, -view.W / 2 + 0.4, view.W / 2 - 0.4);
        aim.y = clamp(aim.y + ky * dt * 13, floor(), top() - 0.4);
      }
      if (free && (pointer.down || held.has("Space")) && state.gap <= 0) fire(aim.x, aim.y);
      if (DEMO) demoPlay(dt);

      const progress = 1 - state.left / ROUND;
      const target = free ? 34 : 19 + progress * 10;
      state.spawn += dt * clamp((target - lanterns.length) * (free ? 1.1 : 0.34), 0.7, free ? 9 : 5);
      while (state.spawn >= 1) {
        state.spawn -= addFlock(false);
      }

      const tick = Math.ceil(state.left);
      if (tick <= FRENZY && tick >= 1 && tick !== state.lastTick) {
        if (tick === FRENZY) say("Free shells! Hold and drag");
        state.lastTick = tick;
        state.count = 1;
        $("count").textContent = String(tick);
        play("tick", tick);
      }
      if (state.left <= 0) strikeMidnight();
    } else if (state.mode === "title") {
      state.spawn += dt * (lanterns.length < 20 ? 3 : 0.5);
      while (state.spawn >= 1) {
        state.spawn -= addFlock(true);
      }
      state.demo -= dt;
      if (state.demo <= 0) {
        state.demo = rand(1.3, 2.6);
        const color = pick(HUES);
        drawBurst(rand(-0.46, 0.46) * view.W, view.yc + rand(0.02, 0.4) * view.H, rand(1.4, 2.6), color, pick(["sphere", "double", "ring", "willow"]), 1);
        lightSky(color, 0.2);
      }
    } else if (state.mode === "finale") {
      state.finale += dt;
      for (let i = finaleQueue.length - 1; i >= 0; i -= 1) {
        if (state.finale >= finaleQueue[i].at) finaleQueue.splice(i, 1)[0].run();
      }
      if (state.finale >= FINALE) finish();
    }

    moveLanterns(dt);

    for (let i = shells.length - 1; i >= 0; i -= 1) {
      const s = shells[i];
      s.age += dt;
      const u = clamp(s.age / s.time, 0, 1);
      const e = 1 - Math.pow(1 - u, 1.7);
      const px = s.x == null ? s.sx : s.x;
      const py = s.y == null ? s.sy : s.y;
      s.x = s.sx + (s.tx - s.sx) * e + Math.sin(u * Math.PI) * s.bend;
      s.y = s.sy + (s.ty - s.sy) * e;
      const heat = s.giant ? 0.5 : 0.34;
      writeSpark(s.x, s.y, 0, 0, 0, 0, 0.8, 0.7, 0.5, 0, 0.05, 1, 0, heat * 1.4, 0, 0);
      for (let k = 0; k < (s.giant ? 9 : 6); k += 1) {
        const along = Math.random();
        writeSpark(px + (s.x - px) * along + rand(-0.04, 0.04), py + (s.y - py) * along, 0, rand(-0.5, 0.5), rand(-1.6, -0.3), 0, 1, 0.66, 0.3, 0, rand(0.25, 0.6), 2, 0, heat * 0.55, 1.5, 0.8);
      }
      if (u >= 1) {
        shells.splice(i, 1);
        explode(s.tx, s.ty, s.giant ? GIANT_R : SHELL_R, s.color, newChain(), s.giant ? "willow" : "sphere", s.giant ? 1 : 0.75);
        if (s.giant) play("crackle");
      }
    }

    for (let i = embers.length - 1; i >= 0; i -= 1) {
      const e = embers[i];
      e.age += dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      writeSpark(e.x, e.y, 0, 0, -0.5, 0, 0.8, 0.6, 1, 0, 0.35, 2, 0, 0.3, 1, 0.6);
      if (e.age >= e.life) {
        embers.splice(i, 1);
        explode(e.x, e.y, 0.95, VIOLET, e.chain, "sphere", 0.3);
        e.chain.live -= 1;
      }
    }

    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const b = bursts[i];
      b.age += dt;
      b.r = b.max * (1 - Math.pow(1 - clamp(b.age / 0.34, 0, 1), 3));
      if (state.mode === "play" || state.mode === "finale") {
        lanterns.forEach((l) => {
          if (l.fuse >= 0 || l.grow < 0.5) return;
          if (Math.hypot(l.x - b.x, l.y - b.y) < b.r + CATCH_PAD) {
            l.fuse = FUSE;
            l.chain = b.chain;
            b.chain.live += 1;
          }
        });
      }
      if (b.age >= b.life) {
        bursts.splice(i, 1);
        b.chain.live -= 1;
      }
    }
    chains = chains.filter((c) => {
      if (c.finale) return false;
      if (c.live > 0) return true;
      endChain(c);
      return false;
    });

    const decay = Math.exp(-3.6 * dt);
    uFlash.value.multiplyScalar(decay);
    state.shake *= Math.exp(-7 * dt);
    state.crowd = Math.max(0, state.crowd - dt * 0.35);
    state.shown += (state.score - state.shown) * (1 - Math.exp(-10 * dt));
    if (state.score - state.shown < 1) state.shown = state.score;
    if (state.call > 0) {
      state.call -= dt;
      if (state.call <= 0) $("callout").classList.add("hidden");
    }
    state.hint = Math.max(0, state.hint - dt);
    $("hint").classList.toggle("hidden", !(playing && state.hint > 0));
    state.count = Math.max(0, state.count - dt * 1.25);
    const count = $("count");
    count.style.opacity = String(state.count * 0.3);
    count.style.transform = "scale(" + (1.25 - state.count * 0.35) + ")";
    pops.forEach((p) => {
      if (p.life <= 0) return;
      p.life = Math.max(0, p.life - dt);
      const grow = Math.min(1, (0.85 - p.life) * 9);
      p.el.style.opacity = String(Math.min(1, p.life * 3));
      p.el.style.transform = `translate(${p.x}px, ${p.y - (0.85 - p.life) * 34}px) translate(-50%, -50%) scale(${p.size * (0.5 + 0.5 * grow)})`;
    });
    if (state.mode === "play" || state.mode === "finale") paintHud();
  }

  function pose() {
    const t = state.time;
    for (let i = 0; i < MAX_LANTERNS; i += 1) {
      const l = lanterns[i];
      if (!l) {
        dummy.position.set(0, -500, 0);
        dummy.scale.setScalar(0.0001);
        haloCol.setXYZ(i, 0, 0, 0);
        haloPos.setXYZ(i, 0, -500, 0);
      } else {
        const ease = l.grow * l.grow * (3 - 2 * l.grow);
        const size = (l.kind === "gold" ? 1.24 : l.kind === "violet" ? 1.04 : 0.92) * ease;
        dummy.position.set(l.x, l.y, l.z);
        dummy.rotation.set(0, l.wobble + t * 0.3, -(l.sway || 0) + 0.05 * Math.sin(t * 1.4 + l.wobble));
        dummy.scale.setScalar(size * (l.fuse >= 0 ? 1.2 : 1));
        const flicker = l.kind === "violet" ? 0.75 + 0.35 * Math.sin(t * 11 + l.wobble) : 0.92 + 0.08 * Math.sin(t * 7 + l.wobble);
        const c = l.color;
        const glow = flicker * ease * (l.kind === "gold" ? 1.7 : 1);
        tintAttr.setXYZ(i, c[0] * flicker, c[1] * flicker, c[2] * flicker);
        heatAttr.setX(i, l.fuse >= 0 && !l.finale ? 0.28 : 0);
        haloPos.setXYZ(i, l.x, l.y - 0.1, 0);
        haloCol.setXYZ(i, c[0] * glow, c[1] * glow, c[2] * glow);
      }
      dummy.updateMatrix();
      lanternMesh.setMatrixAt(i, dummy.matrix);
    }
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    lanternMesh.instanceMatrix.needsUpdate = true;
    tintAttr.needsUpdate = true;
    heatAttr.needsUpdate = true;
    haloPos.needsUpdate = true;
    haloCol.needsUpdate = true;

    uSec.value = state.mode === "title" ? 0 : ROUND - Math.max(0, state.left);
    barge.position.y = Math.sin(t * 0.9) * 0.04;
    crowd.position.y = crowd.userData.y + Math.abs(Math.sin(t * 9)) * crowd.scale.y * 0.1 * state.crowd;

    reticle.visible = state.mode === "play" && aim.visible;
    reticle.position.set(aim.x, aim.y, 0.5);
    reticle.scale.setScalar(state.giant ? GIANT_R : SHELL_R);
    reticle.material.uniforms.uAlpha.value = state.shells > 0 || state.left <= FRENZY ? 0.42 : 0.14;
    markers.forEach((m, i) => {
      const s = shells[i];
      m.visible = !!s;
      if (!s) return;
      const u = clamp(s.age / s.time, 0, 1);
      m.position.set(s.tx, s.ty, 0.5);
      m.scale.setScalar((s.giant ? GIANT_R : SHELL_R) * (1.25 - 0.25 * u));
      m.material.uniforms.uAlpha.value = 0.3 + 0.3 * u;
    });

    const shake = reduceMotion ? 0 : state.shake;
    camera.position.set(Math.sin(t * 47) * shake, view.yc + Math.cos(t * 39) * shake, view.D);
    camera.lookAt(camera.position.x, camera.position.y, 0);
  }

  function draw() {
    flushSparks();
    water.visible = false;
    crowd.visible = false;
    const wasReticle = reticle.visible;
    reticle.visible = false;
    const shownMarkers = markers.filter((m) => m.visible);
    shownMarkers.forEach((m) => { m.visible = false; });
    world.scale.y = -MIRROR_SQUASH;
    renderer.setRenderTarget(mirror);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    world.scale.y = 1;
    water.visible = true;
    crowd.visible = true;
    reticle.visible = wasReticle;
    shownMarkers.forEach((m) => { m.visible = true; });
    if (bloom) bloom.render();
    else renderer.render(scene, camera);
  }

  let last = performance.now();
  function loop(now) {
    if (CAPTURE) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (state.mode !== "pause") step(dt);
    pose();
    draw();
    requestAnimationFrame(loop);
  }

  if (DEMO) {
    window.__midnight = {
      begin, step, state, lanterns, SFX, limiter, audioLog,
      frame(dt) {
        step(dt);
        pose();
        draw();
      }
    };
  }

  /* input */
  function toSky(e) {
    const rect = canvas.getBoundingClientRect();
    aim.x = ((e.clientX - rect.left) / rect.width - 0.5) * view.W;
    aim.y = view.yc + (0.5 - (e.clientY - rect.top) / rect.height) * view.H;
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    toSky(e);
    aim.visible = e.pointerType === "mouse";
    pointer.down = true;
    fire(aim.x, aim.y);
  });
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" && !pointer.down) return;
    toSky(e);
    if (e.pointerType === "mouse") aim.visible = true;
  });
  ["pointerup", "pointercancel"].forEach((name) => window.addEventListener(name, () => { pointer.down = false; }));
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const playing = state.mode === "play";
    if (playing && (e.code === "Space" || e.code.startsWith("Arrow"))) e.preventDefault();
    if (e.repeat) return;
    if (state.mode === "title" && (e.code === "Enter" || e.code === "Space")) {
      e.preventDefault();
      begin();
      return;
    }
    if (playing) {
      held.add(e.code);
      if (e.code === "Space") {
        aim.visible = true;
        fire(aim.x, aim.y);
      }
    }
    if (e.code === "KeyP" || e.code === "Escape") {
      if (playing) pause();
      else resume();
    }
    if (e.code === "KeyR" && state.mode !== "title") begin();
    if (e.code === "KeyM") $("muteBtn").click();
  });
  window.addEventListener("keyup", (e) => held.delete(e.code));
  window.addEventListener("blur", () => {
    held.clear();
    pointer.down = false;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });

  $("start").addEventListener("click", begin);
  $("retry").addEventListener("click", begin);
  $("restart").addEventListener("click", begin);
  $("resume").addEventListener("click", resume);
  $("pauseBtn").addEventListener("click", (e) => {
    e.currentTarget.blur();
    pause();
  });
  $("muteBtn").addEventListener("click", (e) => {
    muted = !muted;
    e.currentTarget.textContent = muted ? "Muted" : "Sound";
    e.currentTarget.setAttribute("aria-pressed", String(muted));
    e.currentTarget.blur();
  });

  while (lanterns.length < 18) addFlock(true);
  $("start").disabled = false;
  $("start").textContent = "Light the sky";
  if (DEMO) begin();
  requestAnimationFrame(loop);
}

if (typeof THREE === "undefined") {
  showFail("This browser could not load the 3D library, so Midnight cannot start.");
} else if (!hasWebGL()) {
  showFail("This browser has no WebGL context, so Midnight cannot start.");
} else {
  boot();
}
