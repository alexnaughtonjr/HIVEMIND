(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const CAPTURE = params.has("capture");
  const DEMO = CAPTURE || params.has("demo");
  const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const COARSE = matchMedia("(pointer: coarse)").matches;
  const RUN = 40;
  const FAR = -120;
  const BEST_KEY = "hivemind.highscore.what-day-is-it";
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const DAYS = ["DEC 26", "DEC 27?", "TUESDAY-ISH", "THUNDAY", "DEC 28 (AGAIN)", "BLURSDAY", "SNACK O'CLOCK", "DEC 3?", "DEC 30, PROBABLY", "DEC 31"];
  const SNACK_WORDS = ["dinner", "also dinner", "breakfast pie", "cheese counts", "one more", "crumbs count", "second lunch", "who's counting"];
  const MISS_WORDS = ["left on read", "not my problem", "after the holidays", "didn't see it", "next year", "ignored", "nope"];
  const CHORES = {
    mail: ["circling back", "per my last email", "any update?", "gentle reminder"],
    alarm: ["6:00 AM", "rise and grind", "you're late"],
    gym: ["new year, new me", "leg day"],
    laptop: ["quick call?", "you're on mute", "got a sec?"],
    box: ["return this", "take the tree down", "thank-you notes"]
  };
  const SNACKS = ["cookie", "pizza", "cheese", "cane", "cocoa"];
  const FAKE_DAYS = ["Thunday", "Blursday", "The 34th", "Saturnday", "Second Sunday", "Yes", "Couch", "Leftoverday", "December 41st", "Half past pie"];
  const RANKS = [
    [0, "Someone who answered a work email"],
    [5000, "Up for a glass of water"],
    [15000, "A respectable napper"],
    [30000, "A professional loafer"],
    [50000, "A horizontal legend"],
    [80000, "One with the couch"],
    [110000, "No longer bound by time"]
  ];

  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* A dare link carries the course seed and the score to beat: ?c=<seed>-<score> */
  const dare = (function () {
    const m = /^(\d{1,6})-(\d{1,7})$/.exec(params.get("c") || "");
    return m ? { seed: Number(m[1]), score: Number(m[2]) } : null;
  })();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: CAPTURE });
  } catch (err) {
    $("title").hidden = true;
    $("fail").hidden = false;
    return;
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x3a1766, 50, 122);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
  scene.add(new THREE.HemisphereLight(0xffd9f2, 0x4a2a9c, 1.9));
  const key = new THREE.DirectionalLight(0xfff0cf, 2.4);
  key.position.set(4, 9, 8);
  scene.add(key);
  const rim = new THREE.PointLight(0xff5fae, 60, 30, 1.8);
  scene.add(rim);

  /* ---------- post: bloom, tone curve, vignette ---------- */
  const post = (function () {
    const vert = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
    const mk = (frag, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    const qs = new THREE.Scene();
    qs.add(quad);
    const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const bright = mk("uniform sampler2D t; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(min(c, vec3(6.0)) * smoothstep(0.85, 1.6, l), 1.0); }", { t: { value: null } });
    const blur = mk("uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec4 c = texture2D(t, vUv) * 0.227; c += (texture2D(t, vUv + d * 1.385) + texture2D(t, vUv - d * 1.385)) * 0.316; c += (texture2D(t, vUv + d * 3.231) + texture2D(t, vUv - d * 3.231)) * 0.0703; gl_FragColor = c; }", { t: { value: null }, d: { value: new THREE.Vector2() } });
    const out = mk([
      "uniform sampler2D t; uniform sampler2D b; uniform float woke; uniform float fade; varying vec2 vUv;",
      "void main(){",
      "  vec2 q = vUv - 0.5; float r = dot(q, q);",
      "  vec3 c;",
      "  c.r = texture2D(t, vUv - q * r * (0.012 + woke * 0.09)).r;",
      "  c.g = texture2D(t, vUv).g;",
      "  c.b = texture2D(t, vUv + q * r * (0.012 + woke * 0.09)).b;",
      "  c = c * 0.62 + texture2D(b, vUv).rgb * 0.5;",
      "  c = mix(c, vec3(1.0, 0.16, 0.22) * (0.25 + dot(c, vec3(0.33))), woke * smoothstep(0.05, 0.45, r) * 0.8);",
      "  c *= 1.0 - smoothstep(0.22, 0.75, r) * 0.55;",
      "  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);",
      "  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));",
      "  c = clamp(mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.22), 0.0, 1.0);",
      "  c = mix(c, vec3(1.0, 0.96, 0.88), fade);",
      "  gl_FragColor = vec4(c, 1.0);",
      "}"
    ].join("\n"), { t: { value: null }, b: { value: null }, woke: { value: 0 }, fade: { value: 0 } });
    let a, b1, b2;
    function pass(m, target) {
      quad.material = m;
      renderer.setRenderTarget(target);
      renderer.render(qs, qc);
    }
    return {
      uniforms: out.uniforms,
      resize(w, h) {
        [a, b1, b2].forEach((t) => t && t.dispose());
        const o = { type: THREE.HalfFloatType };
        a = new THREE.WebGLRenderTarget(w, h, { ...o, samples: 4 });
        const div = COARSE ? 5 : 4;
        b1 = new THREE.WebGLRenderTarget(Math.ceil(w / div), Math.ceil(h / div), { ...o, depthBuffer: false });
        b2 = b1.clone();
      },
      render() {
        renderer.setRenderTarget(a);
        renderer.render(scene, camera);
        bright.uniforms.t.value = a.texture;
        pass(bright, b1);
        for (let i = 1; i <= 2; i++) {
          blur.uniforms.t.value = b1.texture;
          blur.uniforms.d.value.set(i / b1.width, 0);
          pass(blur, b2);
          blur.uniforms.t.value = b2.texture;
          blur.uniforms.d.value.set(0, i / b1.height);
          pass(blur, b1);
        }
        out.uniforms.t.value = a.texture;
        out.uniforms.b.value = b1.texture;
        pass(out, null);
      }
    };
  })();

  /* ---------- helpers ---------- */
  const std = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });
  const glow = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k || 2), fog: false });
  function rbox(w, h, d, r) {
    const s = new THREE.Shape();
    const x = w / 2 - r, y = h / 2 - r;
    s.absarc(x, y, r, 0, Math.PI / 2);
    s.absarc(-x, y, r, Math.PI / 2, Math.PI);
    s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
    s.absarc(x, -y, r, Math.PI * 1.5, TAU);
    const b = Math.min(r * 0.6, d * 0.3);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - b * 2, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 6 });
    g.translate(0, 0, -(d - b * 2) / 2);
    return g;
  }
  function add(parent, geo, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(m);
    return m;
  }
  function canvasTex(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const FONT = (px) => "700 " + px + "px Fredoka, sans-serif";

  /* ---------- world ---------- */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { time: { value: 0 }, nap: { value: 0 } },
      vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: [
        "uniform float time; uniform float nap; varying vec3 p;",
        "float h(vec3 q){ return fract(sin(dot(q, vec3(12.99, 78.23, 37.72))) * 43758.55); }",
        "float n(vec3 q){ vec3 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);",
        "  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),",
        "             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }",
        "float fbm(vec3 q){ float s = 0.0, a = 0.5; for(int i = 0; i < 4; i++){ s += a * n(q); q = q * 2.1 + 3.7; a *= 0.5; } return s; }",
        "void main(){",
        "  float ang = atan(p.y, p.x), rad = length(p.xy);",
        "  float tw = ang + rad * 2.2 - time * 0.06;",
        "  vec3 q = vec3(cos(tw) * rad, sin(tw) * rad, p.z) * 2.6 + vec3(0.0, 0.0, time * 0.09);",
        "  float f = fbm(q + fbm(q * 1.4) * 1.3);",
        "  vec3 c = mix(vec3(0.02, 0.008, 0.085), vec3(0.2, 0.03, 0.33), smoothstep(0.3, 0.68, f));",
        "  c = mix(c, vec3(1.0, 0.28, 0.36), smoothstep(0.55, 0.9, f) * 0.7);",
        "  c = mix(c, vec3(0.05, 0.42, 0.55), smoothstep(0.55, 0.95, fbm(q * 1.7 + 9.0)) * 0.7);",
        "  c += vec3(1.0, 0.55, 0.3) * exp(-rad * 5.0) * step(p.z, 0.0) * 0.6;",
        "  c = mix(c, c.grb * vec3(1.0, 1.5, 1.7) + vec3(0.02, 0.05, 0.12), nap * 0.7);",
        "  gl_FragColor = vec4(c, 1.0);",
        "}"
      ].join("\n")
    })
  );
  scene.add(sky);

  /* String lights: a double helix the couch flies down the middle of. */
  const BULBS = COARSE ? 260 : 380;
  const bulbColors = [0xff1f3d, 0xffa51f, 0x12e07a, 0x1f8fff, 0xb43dff].map((c) => new THREE.Color(c).multiplyScalar(1.9));
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), BULBS);
  bulbs.frustumCulled = false;
  for (let i = 0; i < BULBS; i++) bulbs.setColorAt(i, bulbColors[i % 5]);
  scene.add(bulbs);
  const wires = [0, 1].map(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(150 * 3), 3));
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x1d5a48 }));
    l.frustumCulled = false;
    scene.add(l);
    return l;
  });

  const STARS = 420;
  const stars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.35, 1.8), transparent: true, opacity: 0.75 }), STARS);
  stars.frustumCulled = false;
  scene.add(stars);
  const starData = [];
  const vr = rng(7);
  for (let i = 0; i < STARS; i++) {
    const a = vr() * TAU, r = 5 + vr() * 30;
    starData.push([Math.cos(a) * r, Math.sin(a) * r, FAR + vr() * 135]);
  }

  let pages = [];
  let clockFace, hands = [];
  function buildSigns() {
    const labels = ["MONDAY?", "THUNDAY", "DEC 34", "???", "SUNDAY AGAIN", "BLURSDAY", "DEC 2⅞", "NAPDAY"];
    const texes = labels.map((l, i) => canvasTex(256, 300, (g, w, h) => {
      g.fillStyle = "#fffaf0";
      g.fillRect(0, 0, w, h);
      g.fillStyle = ["#ff5f7e", "#37c8ab", "#7a5cff", "#ff9f43"][i % 4];
      g.fillRect(0, 0, w, 66);
      g.fillStyle = "#fffaf0";
      [60, 196].forEach((x) => { g.beginPath(); g.arc(x, 33, 13, 0, TAU); g.fill(); });
      g.fillStyle = "#2a1454";
      g.textAlign = "center";
      const words = l.split(" ");
      g.font = FONT(words.some((s) => s.length > 6) ? 50 : 70);
      words.forEach((s, k) => g.fillText(s, w / 2, 195 + (k - (words.length - 1) / 2) * 70));
    }));
    const geo = new THREE.PlaneGeometry(2.6, 3.05, 6, 6);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.pow(Math.max(0, -pos.getY(i) + 0.4), 2) * 0.12 + Math.sin(pos.getX(i)) * 0.12);
    geo.computeVertexNormals();
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: texes[i % texes.length], side: THREE.DoubleSide, roughness: 0.9, emissive: 0xffffff, emissiveMap: texes[i % texes.length], emissiveIntensity: 0.16 }));
      const a = vr() * TAU, r = 8 + vr() * 8;
      m.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.85, FAR + vr() * 130);
      m.rotation.set(vr() * 6, vr() * 6, vr() * 6);
      m.userData = { sx: vr() - 0.5, sy: vr() - 0.5, sz: vr() - 0.5 };
      scene.add(m);
      pages.push(m);
    }

    /* The clock at the end of the week. Its numbers have given up. */
    const nums = ["12", "5", "5", "nap", "4", "?", "6", "pie", "8", "9", "idk", "1"];
    const face = canvasTex(1024, 1024, (g, w) => {
      g.translate(w / 2, w / 2);
      const grad = g.createRadialGradient(0, 0, 60, 0, 0, 500);
      grad.addColorStop(0, "#fff6d8");
      grad.addColorStop(1, "#ffcf87");
      g.fillStyle = "#ff5f7e";
      g.beginPath(); g.arc(0, 0, 510, 0, TAU); g.fill();
      g.fillStyle = grad;
      g.beginPath(); g.arc(0, 0, 462, 0, TAU); g.fill();
      g.fillStyle = "#3a1c6e";
      g.textAlign = "center";
      g.textBaseline = "middle";
      nums.forEach((s, i) => {
        const a = (i / 12) * TAU - Math.PI / 2;
        g.save();
        g.translate(Math.cos(a) * 365, Math.sin(a) * 365);
        g.rotate(Math.sin(i * 9.1) * 0.5);
        g.font = FONT(s.length > 2 ? 86 : 118);
        g.fillText(s, 0, 0);
        g.restore();
      });
    });
    clockFace = new THREE.Group();
    clockFace.add(new THREE.Mesh(new THREE.CircleGeometry(17, 64), new THREE.MeshBasicMaterial({ map: face, fog: false, color: new THREE.Color(1.05, 0.95, 0.85) })));
    const hm = new THREE.MeshBasicMaterial({ color: 0x3a1c6e, fog: false });
    [[1.1, 8], [0.7, 12]].forEach(([w, l], i) => {
      const g = new THREE.PlaneGeometry(w, l);
      g.translate(0, l / 2 - 0.8, 0);
      const h = new THREE.Mesh(g, hm);
      h.position.z = 0.2 + i * 0.1;
      clockFace.add(h);
      hands.push(h);
    });
    scene.add(clockFace);
  }

  /* ---------- couch, sleeper, cat ---------- */
  const couch = new THREE.Group();
  scene.add(couch);
  const rig = new THREE.Group();
  couch.add(rig);
  const teal = std(0x1f9e95), tealD = std(0x167a78), wood = std(0x8a4b2a), skin = std(0xf2b48c), hair = std(0x4a2a1a), cream = std(0xfff3dd), red = std(0xe63950);
  add(rig, rbox(3.7, 0.55, 1.5, 0.2), tealD, 0, -0.42, 0);
  [-0.88, 0.88].forEach((x) => add(rig, rbox(1.72, 0.36, 1.42, 0.15), teal, x, -0.02, 0.05));
  add(rig, rbox(3.7, 1.25, 0.5, 0.24), teal, 0, 0.42, -0.72, -0.12);
  [-1.98, 1.98].forEach((x) => add(rig, rbox(0.5, 0.95, 1.6, 0.22), tealD, x, 0.02, 0));
  [[-1.7, 0.55], [1.7, 0.55], [-1.7, -0.55], [1.7, -0.55]].forEach(([x, z]) => add(rig, new THREE.CylinderGeometry(0.09, 0.05, 0.4, 8), wood, x, -0.86, z));

  const head = new THREE.Group();
  head.position.set(-1.38, 0.52, 0.12);
  head.rotation.set(0.15, 0, 0.35);
  rig.add(head);
  add(rig, rbox(0.95, 0.3, 0.95, 0.14), cream, -1.42, 0.24, 0.05, 0, 0, 0.18);
  add(head, new THREE.SphereGeometry(0.4, 24, 18), skin);
  add(head, new THREE.SphereGeometry(0.415, 24, 12, 0, TAU, 0, 1.25), hair, 0, 0.01, -0.04, -0.5);
  add(head, new THREE.SphereGeometry(0.075, 12, 10), std(0xe99a78), 0, -0.03, 0.4);
  [-0.15, 0.15].forEach((x) => {
    add(head, new THREE.TorusGeometry(0.075, 0.017, 6, 12, Math.PI), hair, x, 0.07, 0.365, 0, 0, Math.PI);
    add(head, new THREE.SphereGeometry(0.07, 10, 8), std(0xff9a86), x * 1.6, -0.08, 0.31).scale.z = 0.4;
  });
  const mouth = add(head, new THREE.SphereGeometry(0.085, 12, 10), std(0x5a1626), 0, -0.19, 0.335);
  mouth.scale.z = 0.4;
  const hat = new THREE.Group();
  hat.position.set(0, 0.26, -0.03);
  hat.rotation.set(-0.2, 0, 0.35);
  head.add(hat);
  add(hat, new THREE.TorusGeometry(0.33, 0.095, 10, 24), cream, 0, 0, 0, Math.PI / 2);
  add(hat, new THREE.ConeGeometry(0.33, 0.62, 20), red, 0, 0.3, 0);
  const pom = new THREE.Group();
  pom.position.set(0, 0.52, 0);
  hat.add(pom);
  add(pom, new THREE.ConeGeometry(0.17, 0.5, 12), red, 0.16, 0.03, 0, 0, 0, -1.7);
  add(pom, new THREE.SphereGeometry(0.13, 12, 10), cream, 0.43, 0, 0);

  const feet = [-0.2, 0.22].map((z, i) => {
    const f = new THREE.Group();
    f.position.set(1.72, 0.42, z);
    rig.add(f);
    const sock = i ? std(0x46c98b) : red;
    add(f, new THREE.CapsuleGeometry(0.14, 0.3, 6, 12), sock, 0, 0.06, 0, 0, 0, 0.15);
    add(f, new THREE.TorusGeometry(0.142, 0.03, 6, 16), cream, 0, 0.04, 0, Math.PI / 2, 0.15);
    return f;
  });
  const arm = new THREE.Group();
  arm.position.set(-0.75, 0.3, 0.6);
  rig.add(arm);
  add(arm, new THREE.CapsuleGeometry(0.11, 0.5, 6, 10), std(0x5b7cff), 0, -0.24, 0.12, -0.25);
  add(arm, new THREE.SphereGeometry(0.13, 12, 10), skin, 0, -0.58, 0.2);
  add(arm, rbox(0.12, 0.4, 0.07, 0.03), std(0x22202c), 0.02, -0.74, 0.26, 0.2, 0, 0.3);

  const cat = new THREE.Group();
  cat.position.set(0.95, 1.06, -0.76);
  rig.add(cat);
  const orange = std(0xff9a3d), stripe = std(0xd96f1c);
  add(cat, new THREE.SphereGeometry(0.34, 18, 14), orange, 0, 0.16, 0).scale.set(1.35, 0.82, 0.85);
  [-0.12, 0.06, 0.24].forEach((x) => add(cat, new THREE.TorusGeometry(0.26, 0.03, 6, 14, Math.PI), stripe, x, 0.17, 0, 0, Math.PI / 2));
  const catHead = new THREE.Group();
  catHead.position.set(-0.42, 0.36, 0.08);
  cat.add(catHead);
  add(catHead, new THREE.SphereGeometry(0.23, 18, 14), orange).scale.set(1.08, 0.95, 0.95);
  [-0.13, 0.13].forEach((x) => {
    add(catHead, new THREE.ConeGeometry(0.085, 0.17, 4), orange, x, 0.22, 0, 0, Math.PI / 4, x > 0 ? -0.2 : 0.2);
    add(catHead, new THREE.SphereGeometry(0.058, 10, 8), glow(0xc8ff7a, 1.1), x * 0.75, 0.04, 0.19);
    add(catHead, new THREE.SphereGeometry(0.032, 8, 6), std(0x111111), x * 0.75, 0.04, 0.237);
  });
  add(catHead, new THREE.SphereGeometry(0.03, 8, 6), std(0xff7d8c), 0, -0.03, 0.225);
  const tail = new THREE.Group();
  tail.position.set(0.42, 0.1, 0.02);
  cat.add(tail);
  const tailBits = [];
  for (let i = 0; i < 7; i++) tailBits.push(add(tail, new THREE.SphereGeometry(0.085 - i * 0.004, 8, 6), i % 2 ? stripe : orange));

  const BLANKETS = [
    { a: "#ff7a59", b: "#ffd9a0", c: "#e4485f" },
    { a: "#37c8ab", b: "#e9fff5", c: "#1b8f8a" },
    { a: "#8f7bff", b: "#ffd0f0", c: "#5a43d6" }
  ];
  const blankets = [];
  function buildBlankets() {
    BLANKETS.forEach((p, k) => {
      const tex = canvasTex(512, 512, (g) => {
        for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
          g.fillStyle = [p.a, p.b, p.c][(x + y * 2) % 3];
          g.fillRect(x * 86, y * 86, 86, 86);
          g.strokeStyle = "rgba(60,20,90,.35)";
          g.setLineDash([9, 7]);
          g.lineWidth = 3;
          g.strokeRect(x * 86 + 8, y * 86 + 8, 70, 70);
          if ((x + y) % 2) {
            g.fillStyle = "rgba(255,255,255,.75)";
            g.font = FONT(44);
            g.textAlign = "center";
            g.fillText(["z", "★", "❄"][(x * y + k) % 3], x * 86 + 43, y * 86 + 58);
          }
        }
      });
      const geo = new THREE.PlaneGeometry(2.7, 1, 22, 20);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.95 }));
      m.frustumCulled = false;
      m.userData = { base: geo.attributes.position.array.slice(), k, off: 0 };
      rig.add(m);
      blankets.push(m);
    });
  }
  /* Drape profile runs back of the seat, over the sleeper, then off the front edge where it flaps. */
  function drape(m, t, wind) {
    const p = m.geometry.attributes.position, b = m.userData.base, lift = m.userData.k * 0.045;
    for (let i = 0; i < p.count; i++) {
      const x = b[i * 3], v = 0.5 - b[i * 3 + 1];
      const body = 0.46 + 0.1 * Math.sin(x * 1.5 + 1.1) + Math.sin(t * 1.7) * 0.03;
      let y, z;
      if (v < 0.55) {
        const a = (v / 0.55) * Math.PI;
        z = -0.52 - Math.cos(a) * 0.62 + 0.42;
        y = 0.2 + Math.pow(Math.sin(a), 0.7) * body;
      } else {
        const f = (v - 0.55) / 0.45;
        z = 0.52 + f * (0.28 + 0.85 * wind) + Math.sin(f * 5 - t * 11 + x * 1.3) * 0.13 * f * (0.5 + wind);
        y = 0.2 - f * (0.75 - 0.35 * wind) + Math.sin(f * 6 - t * 13 + x * 2.1) * 0.16 * f * (0.4 + wind);
      }
      p.setXYZ(i, x + 0.28, y + lift, z + lift);
    }
    p.needsUpdate = true;
    m.geometry.computeVertexNormals();
  }

  const zTexSprites = [];
  function buildZs() {
    const t = canvasTex(128, 128, (g) => {
      g.font = FONT(110);
      g.textAlign = "center";
      g.fillStyle = "#fff";
      g.fillText("z", 64, 92);
    });
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(1.3, 1.25, 1.6) }));
      s.userData.p = i / 4;
      rig.add(s);
      zTexSprites.push(s);
    }
  }

  const rainbow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 11, 1, 30),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { time: { value: 0 }, on: { value: 0 } },
      vertexShader: "uniform float time; varying vec2 vUv; void main(){ vUv = uv; vec3 p = position; float d = 0.5 - uv.y; p.z += sin(uv.y * 14.0 + time * 12.0) * 0.16 * (1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }",
      fragmentShader: "uniform float on; varying vec2 vUv; void main(){ float h = floor(vUv.x * 6.0) / 6.0; vec3 c = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); gl_FragColor = vec4(mix(c, vec3(1.0), 0.15) * 1.25, on * smoothstep(0.0, 0.55, vUv.y) * 0.8); }"
    })
  );
  rainbow.rotation.x = -Math.PI / 2;
  rainbow.position.set(0, -0.55, 5.6);
  couch.add(rainbow);

  /* ---------- items ---------- */
  const templates = {};
  const goodRing = new THREE.TorusGeometry(1.0, 0.045, 8, 40), goodRingM = glow(0xffc34d, 2.1);
  const badRingM = glow(0xff2d4d, 2.6);
  const badRing = (function () {
    const s = new THREE.Shape();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU, r = i % 2 ? 1.18 : 1.46;
      s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
    }
    const h = new THREE.Path();
    h.absarc(0, 0, 1.1, 0, TAU, true);
    s.holes.push(h);
    return new THREE.ShapeGeometry(s, 20);
  })();
  badRingM.side = THREE.DoubleSide;

  function buildTemplates() {
    const T = (name, fn) => {
      const g = new THREE.Group();
      const body = new THREE.Group();
      body.name = "body";
      g.add(body);
      fn(body);
      templates[name] = g;
    };
    const dark = std(0x2b2438), white = std(0xfffaf0), steel = std(0xb9bfd6, { metalness: 0.5, roughness: 0.35 });
    T("cookie", (g) => {
      add(g, new THREE.CylinderGeometry(0.66, 0.66, 0.18, 26), std(0xd99a4e, { emissive: 0x5a3008 }), 0, 0, 0, Math.PI / 2);
      [[0.2, 0.3], [-0.3, 0.15], [0.05, -0.2], [0.36, -0.12], [-0.2, -0.38], [-0.08, 0.44]].forEach(([x, y]) => [-0.1, 0.1].forEach((z) => add(g, new THREE.SphereGeometry(0.095, 8, 6), std(0x4a2412), x, y, z)));
    });
    T("pizza", (g) => {
      const s = new THREE.Shape();
      s.moveTo(0, -0.85); s.lineTo(0.6, 0.5); s.quadraticCurveTo(0, 0.72, -0.6, 0.5); s.lineTo(0, -0.85);
      const e = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
      add(g, e, std(0xffc94a, { emissive: 0x6b3c00 }), 0, 0, -0.06);
      add(g, new THREE.CapsuleGeometry(0.13, 1.05, 6, 10), std(0xc9823e), 0, 0.6, 0, 0, 0, Math.PI / 2);
      [[0.16, 0.25], [-0.2, 0.16], [0, -0.3]].forEach(([x, y]) => add(g, new THREE.CylinderGeometry(0.14, 0.14, 0.24, 14), std(0xd8323c), x, y, 0.02, Math.PI / 2));
    });
    T("cheese", (g) => {
      const s = new THREE.Shape();
      s.moveTo(-0.72, -0.4); s.lineTo(0.72, -0.4); s.lineTo(0.72, 0.42); s.lineTo(-0.72, -0.12);
      add(g, new THREE.ExtrudeGeometry(s, { depth: 0.62, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), std(0xffc21f, { emissive: 0x6b4300 }), 0, 0, -0.31);
      [[0.35, 0.02, 0.15], [-0.15, -0.2, 0.11], [0.5, -0.26, 0.08]].forEach(([x, y, r]) => [-0.33, 0.33].forEach((z) => add(g, new THREE.SphereGeometry(r, 12, 8), std(0xd98d00), x, y, z).scale.z = 0.35));
    });
    T("cane", (g) => {
      const c = new THREE.CatmullRomCurve3([[-0.05, -0.85], [-0.05, 0.2], [0.02, 0.6], [0.28, 0.78], [0.52, 0.58], [0.54, 0.34]].map(([x, y]) => new THREE.Vector3(x - 0.2, y, 0)));
      const t = canvasTex(64, 256, (x) => { x.fillStyle = "#fffaf0"; x.fillRect(0, 0, 64, 256); x.fillStyle = "#e63950"; for (let i = -2; i < 10; i++) { x.beginPath(); x.moveTo(0, i * 32); x.lineTo(64, i * 32 + 32); x.lineTo(64, i * 32 + 48); x.lineTo(0, i * 32 + 16); x.fill(); } });
      t.rotation = Math.PI / 2;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      add(g, new THREE.TubeGeometry(c, 34, 0.15, 10), new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, emissive: 0x33080c }));
    });
    T("cocoa", (g) => {
      add(g, new THREE.CylinderGeometry(0.48, 0.42, 0.85, 22), red);
      add(g, new THREE.TorusGeometry(0.26, 0.075, 8, 18), red, 0.52, 0, 0);
      add(g, new THREE.CylinderGeometry(0.43, 0.43, 0.04, 22), std(0x5a2f1a), 0, 0.42, 0);
      [[0.1, 0.1], [-0.17, 0.02], [0.02, -0.18]].forEach(([x, z]) => add(g, rbox(0.2, 0.2, 0.2, 0.06), white, x, 0.5, z, 0.3, x * 5));
    });
    T("moon", (g) => {
      const s = new THREE.Shape();
      s.absarc(0, 0, 0.9, 0.7, TAU - 0.7, false);
      s.absarc(0.62, 0, 0.6, TAU - 1.75, 1.75, true);
      add(g, new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 }), glow(0xcdb8ff, 1.7), 0, 0, -0.1);
    });
    T("mail", (g) => {
      add(g, rbox(1.7, 1.1, 0.16, 0.1), white);
      const f = new THREE.Shape();
      f.moveTo(-0.8, 0.5); f.lineTo(0, -0.12); f.lineTo(0.8, 0.5);
      add(g, new THREE.ShapeGeometry(f), std(0xd6d0ee, { side: THREE.DoubleSide }), 0, 0, 0.095);
      add(g, new THREE.SphereGeometry(0.29, 16, 12), glow(0xff2d4d, 1.5), 0.8, 0.52, 0.12);
      add(g, rbox(0.07, 0.3, 0.05, 0.02), white, 0.8, 0.52, 0.41);
    });
    T("alarm", (g) => {
      add(g, new THREE.CylinderGeometry(0.72, 0.72, 0.42, 28), red, 0, 0, 0, Math.PI / 2);
      add(g, new THREE.CylinderGeometry(0.58, 0.58, 0.44, 28), white, 0, 0, 0.015, Math.PI / 2);
      add(g, rbox(0.08, 0.46, 0.05, 0.02), dark, 0, 0.18, 0.26);
      add(g, rbox(0.08, 0.34, 0.05, 0.02), dark, 0.13, -0.05, 0.26, 0, 0, 1.9);
      [-0.48, 0.48].forEach((x) => {
        add(g, new THREE.SphereGeometry(0.3, 14, 8, 0, TAU, 0, Math.PI / 2), steel, x, 0.65, 0, 0, 0, -x * 1.3);
        add(g, new THREE.CylinderGeometry(0.06, 0.05, 0.4, 8), steel, x, -0.75, 0, 0, 0, x * 0.9);
      });
    });
    T("gym", (g) => {
      add(g, new THREE.CylinderGeometry(0.09, 0.09, 1.9, 12), steel, 0, 0, 0, 0, 0, Math.PI / 2);
      [[-0.66, 0.62], [0.66, 0.62], [-0.88, 0.46], [0.88, 0.46]].forEach(([x, r]) => add(g, new THREE.CylinderGeometry(r, r, 0.2, 20), dark, x, 0, 0, 0, 0, Math.PI / 2));
    });
    T("laptop", (g) => {
      add(g, rbox(1.6, 1.05, 0.1, 0.07), steel, 0, 0.3, 0, -0.12);
      add(g, new THREE.PlaneGeometry(1.42, 0.88), glow(0x59a8ff, 1.05), 0, 0.3, 0.065, -0.12);
      add(g, new THREE.SphereGeometry(0.17, 16, 10), white, 0, 0.42, 0.06).scale.z = 0.3;
      add(g, new THREE.SphereGeometry(0.31, 16, 8, 0, TAU, 0, Math.PI / 2), white, 0, -0.06, 0.09).scale.z = 0.2;
      add(g, rbox(1.6, 0.09, 0.95, 0.04), steel, 0, -0.27, 0.45);
    });
    T("box", (g) => {
      add(g, rbox(1.3, 1.05, 1.1, 0.06), std(0xb9814a));
      add(g, rbox(0.26, 1.08, 1.13, 0.04), std(0xe8cfa0));
      add(g, new THREE.PlaneGeometry(0.4, 0.3), white, 0.4, 0.22, 0.57);
    });
    SNACKS.forEach((k) => templates[k].add(new THREE.Mesh(goodRing, goodRingM)));
    Object.keys(CHORES).forEach((k) => {
      const r = new THREE.Mesh(badRing, badRingM);
      r.name = "ring";
      r.position.z = -0.35;
      templates[k].add(r);
    });
  }

  const labelTex = {};
  function chip(text) {
    if (labelTex[text]) return labelTex[text];
    const pad = 34, h = 96;
    const probe = document.createElement("canvas").getContext("2d");
    probe.font = FONT(56);
    const w = Math.ceil(probe.measureText(text).width) + pad * 2;
    const t = canvasTex(w, h, (g) => {
      g.fillStyle = "#e6294a";
      g.beginPath(); g.roundRect(0, 0, w, h, 44); g.fill();
      g.fillStyle = "#fff";
      g.font = FONT(56);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, w / 2, h / 2 + 3);
    });
    t.userData = { ratio: w / h };
    return (labelTex[text] = t);
  }

  const pool = {};
  let items = [];
  function spawn(kind, nx, ny, z, phrase) {
    const list = pool[kind] || (pool[kind] = []);
    let o = list.pop();
    if (!o) {
      const g = templates[kind].clone();
      o = { kind, g, body: g.getObjectByName("body"), ring: g.getObjectByName("ring"), bad: !!CHORES[kind] };
      if (o.bad) {
        o.label = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, fog: false }));
        o.label.position.set(0, 1.95, 0.2);
        g.add(o.label);
      }
      scene.add(g);
    }
    o.g.visible = true;
    o.g.scale.setScalar(1);
    o.nx = nx; o.ny = ny; o.z = z; o.spin = nx * 7 + z; o.dead = false; o.passed = false;
    if (o.bad) {
      const t = chip(phrase);
      o.label.material.map = t;
      o.label.material.needsUpdate = true;
      o.label.scale.set(0.72 * t.userData.ratio, 0.72, 1);
    }
    items.push(o);
    return o;
  }
  function retire(o) {
    o.g.visible = false;
    pool[o.kind].push(o);
  }

  const gates = [];
  function spawnGate(text, z) {
    const g = new THREE.Group();
    const hue = [0xff4d8d, 0x46e6c8, 0xffc34d, 0x8f7bff][gates.length % 4];
    add(g, new THREE.TorusGeometry(9.2, 0.16, 8, 72), glow(hue, 2.4));
    add(g, new THREE.TorusGeometry(9.9, 0.07, 8, 72), glow(0xffffff, 1.4));
    const t = canvasTex(1024, 200, (c, w, h) => {
      c.font = FONT(text.length > 12 ? 104 : 150);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = "#fff";
      c.fillText(text, w / 2, h / 2);
    });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.73), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(hue).multiplyScalar(1.4).addScalar(0.5) }));
    s.position.y = camera.aspect < 0.8 ? 5.4 : 6.1;
    s.scale.setScalar(camera.aspect < 0.8 ? 0.62 : 1);
    g.add(s);
    g.position.z = z;
    g.userData = { sign: s, t };
    scene.add(g);
    gates.push(g);
  }
  function dropGate(g) {
    scene.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    g.userData.t.dispose();
  }

  const CRUMBS = 160;
  const crumbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), new THREE.MeshBasicMaterial({ color: 0xffffff }), CRUMBS);
  crumbs.frustumCulled = false;
  const crumb = [];
  for (let i = 0; i < CRUMBS; i++) {
    crumb.push({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
    crumbs.setColorAt(i, new THREE.Color(1, 1, 1));
  }
  scene.add(crumbs);
  let crumbAt = 0;
  const cTmp = new THREE.Color();
  function burst(x, y, z, color, n, power) {
    for (let i = 0; i < n; i++) {
      const c = crumb[crumbAt];
      const a = Math.random() * TAU, u = Math.random() * 2 - 1, r = power * (0.5 + Math.random());
      c.life = 0.55 + Math.random() * 0.4;
      c.x = x; c.y = y; c.z = z;
      c.vx = Math.cos(a) * r; c.vy = u * r + 2; c.vz = Math.sin(a) * r + 5;
      crumbs.setColorAt(crumbAt, cTmp.set(color).multiplyScalar(1.7));
      crumbAt = (crumbAt + 1) % CRUMBS;
    }
    crumbs.instanceColor.needsUpdate = true;
  }

  /* ---------- floating words ---------- */
  const pops = [];
  for (let i = 0; i < 12; i++) {
    const el = document.createElement("span");
    $("pops").appendChild(el);
    pops.push({ el, t: 9, x: 0, y: 0, d: 1 });
  }
  let popAt = 0;
  const pv = new THREE.Vector3();
  function pop(text, cls, x, y, d) {
    const p = pops[popAt = (popAt + 1) % pops.length];
    pv.set(x, y, 0).project(camera);
    p.el.textContent = text;
    p.el.className = cls;
    const w = p.el.offsetWidth;
    p.x = clamp((pv.x * 0.5 + 0.5) * innerWidth, w / 2 + 8, innerWidth - w / 2 - 8);
    p.y = clamp((-pv.y * 0.5 + 0.5) * innerHeight, 110, innerHeight - 40);
    p.t = 0;
    p.d = d || 0.9;
  }
  function stepPops(dt) {
    pops.forEach((p) => {
      if (p.t > p.d) return;
      p.t += dt;
      const k = p.t / p.d;
      const s = k < 0.18 ? 0.5 + (k / 0.18) * 0.65 : Math.max(1, 1.15 - (k - 0.18) * 0.8);
      p.el.style.opacity = k >= 1 ? 0 : k > 0.65 ? (1 - k) / 0.35 : 1;
      p.el.style.transform = "translate(" + p.x + "px," + (p.y - k * 70) + "px) translate(-50%,-50%) scale(" + s.toFixed(3) + ")";
    });
  }

  /* ---------- sound ---------- */
  const audio = (function () {
    let ac, master, on = true, next = 0, beat = 0;
    const chords = [[220, 261.6, 329.6, 392], [174.6, 220, 261.6, 329.6], [130.8, 196, 246.9, 329.6], [196, 246.9, 293.7, 349.2]];
    const scale = [0, 2, 4, 7, 9];
    function tone(f, t, len, type, vol, to) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, len * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + len + 0.05);
    }
    return {
      start() {
        if (CAPTURE) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
          if (!ac) {
            ac = new AC();
            master = ac.createGain();
            master.gain.value = on ? 0.5 : 0;
            const c = ac.createDynamicsCompressor();
            master.connect(c).connect(ac.destination);
          }
          ac.resume();
        } catch (err) { ac = null; }
      },
      sleep() { if (ac) ac.suspend(); },
      wake() { if (ac) ac.resume(); },
      toggle() { on = !on; if (ac) master.gain.value = on ? 0.5 : 0; return on; },
      tick(nap) {
        if (!ac || ac.state !== "running") return;
        if (next < ac.currentTime) next = ac.currentTime + 0.05;
        while (next < ac.currentTime + 0.15) {
          const b = beat % 8, ch = chords[Math.floor(beat / 8) % 4];
          if (b === 0) ch.forEach((f) => tone(f, next, 2.6, "sine", 0.07));
          if (b === 0 || b === 5) tone(110, next, 0.25, "sine", 0.4, 45);
          if (b % 4 === 2) tone(1900, next, 0.05, "triangle", 0.03);
          tone(ch[(beat * 3) % 4] * (nap ? 4 : 2), next, 0.35, "triangle", nap ? 0.07 : 0.035);
          if (b === 0) tone(ch[0] / 2, next, 1.1, "triangle", 0.16);
          next += nap ? 0.21 : 0.3;
          beat++;
        }
      },
      munch(n) { if (ac) { const k = Math.min(n, 20); const f = 330 * Math.pow(2, (scale[k % 5] + 12 * Math.floor(k / 5)) / 12); tone(f, ac.currentTime, 0.18, "triangle", 0.2); tone(f * 2, ac.currentTime + 0.04, 0.12, "sine", 0.08); } },
      whoosh() { if (ac) tone(700, ac.currentTime, 0.16, "sine", 0.06, 260); },
      alarm() { if (ac) for (let i = 0; i < 4; i++) tone(i % 2 ? 880 : 1175, ac.currentTime + i * 0.09, 0.08, "square", 0.13); },
      moon() { if (ac) [523, 659, 784, 1047].forEach((f, i) => tone(f, ac.currentTime + i * 0.07, 0.5, "sine", 0.16)); }
    };
  })();

  /* ---------- game state ---------- */
  let state = "title";
  let time = 0, clock = 0, runT = 0, dist = 0, speed = 20;
  let score = 0, shown = 0, combo = 0, lives = 3, eaten = 0, ignored = 0, nap = 0, woke = 0, safe = 0;
  let seed = 1, rand = rng(1), nextWave = 0, nextDay = 0, dayText = "", dayFx = 0, moonsLeft = 0, lastScore = 0;
  let rx = 5, ryLo = -2.2, ryHi = 2.8, camZ = 10;
  const pos = { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0 };
  const keys = {};
  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch (err) { /* Private mode: the best is not kept. */ }

  const wx = (n) => n * rx;
  const wy = (n) => lerp(ryLo, ryHi, (n + 1) / 2);
  const pick = (a) => a[Math.floor(rand() * a.length)];

  function clearItems() {
    items.forEach(retire);
    items = [];
    gates.splice(0).forEach(dropGate);
  }

  function begin() {
    clearItems();
    seed = dare ? dare.seed : Math.floor(Math.random() * 999999) + 1;
    if (CAPTURE) seed = Number(params.get("seed")) || 26;
    rand = rng(seed);
    score = shown = combo = eaten = ignored = nap = woke = runT = 0;
    lives = 3; safe = 0; nextWave = 0.2; nextDay = 0; moonsLeft = 2; speed = 24;
    pos.x = pos.y = pos.tx = pos.ty = 0;
    /* Fill the runway so the first snack arrives within two seconds. */
    snackArc(pick(SNACKS), 0, 0, -46);
    [-72, -96].forEach(wave);
    blankets.forEach((b) => { b.visible = true; b.userData.off = 0; b.position.set(0, 0, 0); b.rotation.set(0, 0, 0); });
    state = "play";
    show(null);
    $("hud").hidden = false;
    hud();
    audio.start();
  }

  function show(id) {
    ["title", "paused", "quiz", "end"].forEach((s) => { $(s).hidden = s !== id; });
  }

  function wave(z) {
    const p = runT / RUN, r = rand();
    if (moonsLeft && runT > (moonsLeft === 2 ? 9 : 25)) {
      moonsLeft--;
      spawn("moon", rand() * 1.2 - 0.6, rand() * 1.2 - 0.6, z);
      return;
    }
    const cx = rand() * 1.7 - 0.85, cy = rand() * 1.7 - 0.85;
    if (r < 0.5) {
      snackArc(pick(SNACKS), cx * 0.6, cy * 0.6, z);
      if (rand() < 0.35 + p * 0.5) chore(-cx, -cy, z - 9);
    } else if (r < 0.8) {
      const n = 2 + Math.floor(p * 2.6 + rand());
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + cx * 3;
        chore(Math.cos(a) * 0.72, Math.sin(a) * 0.72, z - i * 1.5);
      }
      spawn(pick(SNACKS), 0, 0, z - 2);
    } else {
      const gap = Math.floor(rand() * 3) - 1;
      [-1, 0, 1].forEach((c) => {
        if (c === gap) for (let i = 0; i < 3; i++) spawn(pick(SNACKS), c * 0.85, cy * 0.5, z - i * 3.4);
        else chore(c * 0.85, cy * 0.7, z);
      });
    }
  }
  function snackArc(kind, cx, cy, z) {
    const n = 5 + Math.floor(rand() * 3), a = rand() * TAU, bend = 0.35 + rand() * 0.45;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) - 0.5;
      spawn(kind, clamp(cx + Math.sin(a + t * 3.4) * bend, -1, 1), clamp(cy + Math.cos(a + t * 3.4) * bend, -1, 1), z - i * 4.2);
    }
  }
  function chore(nx, ny, z) {
    const k = pick(Object.keys(CHORES));
    spawn(k, clamp(nx, -1, 1), clamp(ny, -1, 1), z, pick(CHORES[k]));
  }

  function hud() {
    $("combo").textContent = combo > 1 ? "×" + Math.min(10, 1 + Math.floor(combo / 4)) + " · " + combo + (innerWidth > 600 ? " snacks" : "") : "";
    [...$("blankets").children].forEach((el, i) => el.classList.toggle("gone", i >= lives));
    $("blankets").setAttribute("aria-label", lives + " blankets left");
  }

  function eat(o) {
    combo++; eaten++;
    const m = Math.min(10, 1 + Math.floor(combo / 4)), v = 50 * m * (nap > 0 ? 2 : 1);
    score += v;
    burst(wx(o.nx), wy(o.ny), 0, 0xffb648, 9, 4);
    if (combo % 4 === 0) pop(SNACK_WORDS[(combo / 4 + eaten) % SNACK_WORDS.length | 0] + " +" + v, "good", pos.x, pos.y + 1.9);
    audio.munch(combo);
    hud();
  }

  function hit(o) {
    lives--;
    combo = 0; woke = 1; safe = 1.4;
    const b = blankets[lives];
    if (b) b.userData.off = 0.001;
    burst(pos.x, pos.y, 0, 0xff4d5e, 24, 7);
    pop(["WHO SAID THAT", "HUH?!", "I'M UP, I'M UP"][lives] || "HUH?!", "bad", pos.x, pos.y + 1.6, 1.2);
    audio.alarm();
    hud();
    if (lives <= 0) finish(false);
  }

  function dreamMode() {
    nap = 5.5;
    pop("DO NOT DISTURB", "moon", pos.x, pos.y + 1.8, 1.6);
    burst(pos.x, pos.y, 0, 0xcdb8ff, 30, 8);
    audio.moon();
  }

  let made = false, endT = 0;
  function finish(ok) {
    made = ok;
    endT = 0;
    state = "ending";
  }

  function quiz() {
    state = "quiz";
    $("hud").hidden = true;
    $("quizKicker").textContent = made ? "You made it to January. Final question." : "You woke up. Final question.";
    const real = new Date().toLocaleDateString("en-US", { weekday: "long" });
    const opts = FAKE_DAYS.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    opts.splice(Math.floor(Math.random() * 4), 0, real);
    $("answers").replaceChildren(...opts.map((d) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = d;
      b.onclick = () => results(d !== real, d);
      return b;
    }));
    show("quiz");
  }

  function results(right, said) {
    state = "end";
    if (right) score += 2000;
    lastScore = score;
    let rank = RANKS[0][1];
    RANKS.forEach(([n, r]) => { if (score >= n) rank = r; });
    const record = score > best;
    if (record) {
      best = score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* Private mode: the best is not kept. */ }
    }
    $("verdict").textContent = right ? "“" + said + ".” Correct! +2,000" : "“" + said + ".” Nobody asked for the real one.";
    $("rank").textContent = rank;
    $("final").textContent = score.toLocaleString("en-US");
    $("stats").textContent = eaten + " leftovers · " + ignored + " responsibilities ignored" + (record ? " · new best" : " · best " + best.toLocaleString("en-US"));
    $("versus").textContent = dare ? (score > dare.score ? "You out-napped your friend by " + (score - dare.score).toLocaleString("en-US") : "Your friend is still " + (dare.score - score).toLocaleString("en-US") + " lazier than you") : "";
    const url = link();
    $("post").href = "https://x.com/intent/post?text=" + encodeURIComponent("I ate " + eaten + " leftovers and ignored " + ignored + " responsibilities.\nOfficial result: " + rank + ".\n\nWhat day is it?") + "&url=" + encodeURIComponent(url);
    $("dareBtn").textContent = "Dare a friend";
    show("end");
  }

  const link = () => location.origin + location.pathname + "?c=" + seed + "-" + lastScore;

  /* ---------- autopilot for the title screen and captures ---------- */
  function autopilot() {
    let bestC = Infinity, bx = 0, by = 0;
    for (let i = -4; i <= 4; i++) for (let j = -3; j <= 3; j++) {
      const x = (i / 4) * rx, y = wy(j / 3);
      let c = Math.hypot(x - pos.x, y - pos.y) * 0.06 + Math.hypot(x, y) * 0.02;
      for (const o of items) {
        if (o.dead || o.z > 1.5 || o.z < -30) continue;
        const d = Math.hypot((wx(o.nx) - x) / 1.5, wy(o.ny) - y), near = 1 - -o.z / 34;
        if (o.bad) { if (d < 2.1 && nap < 0.5) c += (2.1 - d) * 9 * near; }
        else if (o.z > -22) c -= Math.max(0, 1.9 - d) * near * (o.kind === "moon" ? 5 : 1.5);
      }
      if (c < bestC) { bestC = c; bx = x; by = y; }
    }
    pos.tx = lerp(pos.tx, bx, 0.22);
    pos.ty = lerp(pos.ty, by, 0.22);
  }

  /* ---------- step ---------- */
  const mtx = new THREE.Matrix4(), mq = new THREE.Quaternion(), mp = new THREE.Vector3(), ms = new THREE.Vector3(), me = new THREE.Euler();
  let twist = 0;

  function step(dt) {
    time += dt;
    const live = state === "play";
    if (live) {
      runT += dt;
      speed = (24 + (runT / RUN) * 17) * (nap > 0 ? 1.35 : 1);
    } else if (state === "ending") {
      endT += dt;
      speed = made ? speed + dt * 60 : Math.max(5, speed - dt * 45);
      if (endT > (made ? 1.5 : 1.3)) { clearItems(); speed = 14; quiz(); }
    } else {
      speed = lerp(speed, state === "title" ? 20 : 12, Math.min(1, dt * 2));
      if (state === "title") clock += dt;
    }
    dist += speed * dt;
    nap = Math.max(0, nap - dt);
    safe = Math.max(0, safe - dt);
    woke = Math.max(0, woke - dt * 1.3);

    if (live || state === "title") {
      nextWave -= dt;
      if (nextWave <= 0 && (!live || runT < RUN - 2.6)) {
        wave(FAR);
        nextWave = live ? lerp(1.0, 0.62, runT / RUN) : 1.1;
      }
    }
    if (live) {
      const idx = Math.floor(runT / (RUN / DAYS.length));
      if (idx >= nextDay && idx < DAYS.length) {
        dayText = DAYS[idx];
        dayFx = 0.7;
        nextDay = idx + 1;
        if (idx + 1 < DAYS.length) spawnGate(DAYS[idx + 1], -(RUN / DAYS.length) * speed);
      }
      if (runT >= RUN) finish(true);
    }

    /* steering */
    if (DEMO ? state !== "end" : state === "title") autopilot();
    else if (live) {
      const kx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      const ky = (keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0);
      pos.tx = clamp(pos.tx + kx * dt * 13, -rx, rx);
      pos.ty = clamp(pos.ty + ky * dt * 11, ryLo, ryHi);
    } else { pos.tx *= 0.96; pos.ty *= 0.96; }
    const k = 1 - Math.exp(-dt * 11), ox = pos.x, oy = pos.y;
    pos.x = lerp(pos.x, pos.tx, k);
    pos.y = lerp(pos.y, pos.ty, k);
    pos.vx = lerp(pos.vx, (pos.x - ox) / Math.max(dt, 1e-3), 0.25);
    pos.vy = lerp(pos.vy, (pos.y - oy) / Math.max(dt, 1e-3), 0.25);

    /* items */
    const dz = speed * dt;
    for (const o of items) {
      o.z += dz;
      const x = wx(o.nx), y = wy(o.ny);
      o.g.position.set(x, y + (o.bad ? 0 : Math.sin(time * 3 + o.spin) * 0.12), o.z);
      const grow = clamp((o.z - FAR) / 22, 0.01, 1);
      o.g.scale.setScalar(grow * (o.bad ? 0.95 : 0.85) * clamp(1 - (o.z - 1.5) / 4.5, 0.001, 1));
      if (o.bad) {
        o.body.rotation.set(Math.sin(time * 2 + o.spin) * 0.15, Math.sin(time * 2.6 + o.spin) * 0.4, o.kind === "alarm" ? Math.sin(time * 55) * 0.12 : Math.sin(time * 3 + o.spin) * 0.12);
        o.ring.rotation.z = time * 1.6 + o.spin;
      } else o.body.rotation.y = o.kind === "moon" ? Math.sin(time * 2) * 0.5 : time * 2.2 + o.spin;
      if (o.z > 6) o.dead = true;
      if (!(live || state === "title") || o.dead) continue;
      const dx = Math.abs(x - pos.x), dy = Math.abs(y - pos.y);
      if (!o.bad) {
        if (nap > 0 && o.z > -26 && o.z < 1) {
          o.nx = lerp(o.nx, pos.x / rx, dt * 7);
          o.ny = lerp(o.ny, ((pos.y - ryLo) / (ryHi - ryLo)) * 2 - 1, dt * 7);
        }
        if (o.z > -1.6 && o.z < 1.9 && dx < 2.5 && dy < 1.75) {
          o.dead = true;
          if (live) o.kind === "moon" ? dreamMode() : eat(o);
        }
      } else if (live && !o.passed) {
        if (o.z > -1.0 && o.z < 1.1 && dx < 2.05 && dy < 1.35) {
          o.passed = true;
          if (nap > 0) { o.dead = true; ignored++; score += 150; burst(x, y, 0, 0xcdb8ff, 14, 8); pop("blocked +150", "moon", x, y); }
          else if (safe <= 0) { o.dead = true; hit(o); if (state !== "play") break; }
        } else if (o.z >= 1.1) {
          o.passed = true;
          ignored++;
          if (dx < 3.5 && dy < 2.7) {
            score += 100;
            pop(MISS_WORDS[ignored % MISS_WORDS.length] + " +100", "miss", x, y);
            audio.whoosh();
          }
        }
      }
    }
    items = items.filter((o) => (o.dead ? (retire(o), false) : true));
    for (let i = gates.length - 1; i >= 0; i--) {
      gates[i].position.z += dz;
      gates[i].children[0].rotation.z = time;
      if (gates[i].position.z > 12) dropGate(gates.splice(i, 1)[0]);
    }

    animate(dt, dz);
    if (live) {
      shown = lerp(shown, score, Math.min(1, dt * 12));
      if (score - shown < 1) shown = score;
      $("score").textContent = Math.round(shown).toLocaleString("en-US");
      $("bar").style.transform = "scaleX(" + (runT / RUN).toFixed(4) + ")";
      dayFx = Math.max(0, dayFx - dt);
      const junk = "?!#7ZDAY";
      $("day").textContent = dayFx > 0.25 ? [...dayText].map((c, i) => (c !== " " && (i * 0.05 + 0.25 < dayFx) ? junk[Math.floor(time * 24 + i * 3) % junk.length] : c)).join("") : dayText;
      audio.tick(nap > 0);
    }
    stepPops(dt);
  }

  function animate(dt, dz) {
    sky.material.uniforms.time.value = time;
    const napOn = clamp(nap * 2, 0, 1);
    sky.material.uniforms.nap.value = lerp(sky.material.uniforms.nap.value, napOn, Math.min(1, dt * 5));
    twist += dt * 0.12;

    const gap = 145 / BULBS * 2, slide = dist % (gap * 5);
    for (let i = 0; i < BULBS; i++) {
      const arm = i % 2, n = (i - arm) / 2, z = 14 - n * gap + slide;
      const a = (dist - z) * 0.045 + arm * Math.PI + twist - dist * 0.045;
      const r = 11.5 + Math.sin(z * 0.1 + time) * 0.8;
      const pulse = 1 + 0.35 * Math.sin(time * 6 + n * 0.9);
      mtx.makeScale(pulse, pulse, pulse);
      mtx.setPosition(Math.cos(a) * r, Math.sin(a) * r * 0.86, z);
      bulbs.setMatrixAt(i, mtx);
    }
    bulbs.instanceMatrix.needsUpdate = true;
    wires.forEach((l, arm) => {
      const p = l.geometry.attributes.position;
      for (let i = 0; i < 150; i++) {
        const z = 14 - i, a = -z * 0.045 + arm * Math.PI + twist, r = 11.7 + Math.sin(z * 0.1 + time) * 0.8;
        p.setXYZ(i, Math.cos(a) * r, Math.sin(a) * r * 0.86, z);
      }
      p.needsUpdate = true;
    });

    const len = CALM ? 1 : clamp(speed * 0.07, 0.8, 7);
    starData.forEach((s, i) => {
      s[2] += dz * 1.25;
      if (s[2] > 14) s[2] -= 135;
      mtx.makeScale(1, 1, len);
      mtx.setPosition(s[0], s[1], s[2]);
      stars.setMatrixAt(i, mtx);
    });
    stars.instanceMatrix.needsUpdate = true;
    pages.forEach((m) => {
      m.position.z += dz * 0.8;
      m.scale.setScalar(clamp((6 - m.position.z) / 8, 0.001, 1));
      if (m.position.z > 6) m.position.z -= 126;
      m.rotation.x += m.userData.sx * dt * 2.4;
      m.rotation.y += m.userData.sy * dt * 2.4;
      m.rotation.z += m.userData.sz * dt * 1.6;
    });

    const prog = state === "play" ? runT / RUN : state === "ending" && made ? 1 : 0.35;
    let cz = lerp(-190, -112, prog * prog);
    if (state === "ending" && made) cz = lerp(-112, 6, Math.pow(clamp(endT / 1.4, 0, 1), 2));
    clockFace.position.set(Math.sin(time * 0.3) * 3, 5 + Math.sin(time * 0.4) * 2, cz);
    clockFace.rotation.z = Math.sin(time * 0.5) * 0.25;
    hands[0].rotation.z = Math.sin(time * 0.9) * 5;
    hands[1].rotation.z = -time * 3.1 + Math.sin(time * 1.7) * 3;

    /* couch */
    const bank = CALM ? 0.4 : 1;
    couch.position.set(pos.x, pos.y + Math.sin(time * 2.1) * 0.09, 0);
    couch.rotation.set(clamp(pos.vy * 0.022, -0.4, 0.4) + 0.1, clamp(-pos.vx * 0.012, -0.3, 0.3), (clamp(-pos.vx * 0.036, -0.6, 0.6) + Math.sin(time * 1.3) * 0.04) * bank);
    if (nap > 0 && !CALM) couch.rotation.z += nap > 4.7 ? (5.5 - nap) / 0.8 * TAU : 0;
    if (woke > 0) couch.position.x += Math.sin(time * 60) * woke * 0.16;
    couch.visible = !(safe > 0 && safe < 1.1 && Math.floor(time * 9) % 2 === 0 && state === "play");
    const wind = clamp(speed / 40, 0.2, 1.1);
    blankets.forEach((b) => {
      if (!b.visible) return;
      drape(b, time + b.userData.k, wind);
      if (b.userData.off) {
        b.userData.off += dt;
        const o = b.userData.off;
        b.position.set(o * 3, o * 7, o * 9);
        b.rotation.set(o * 4, o * 2, o * 3);
        if (o > 1.1) b.visible = false;
      }
    });
    const breath = Math.sin(time * 1.7);
    mouth.scale.set(0.8 + breath * 0.35, 0.9 + breath * 0.6, 0.4);
    head.rotation.z = 0.35 + breath * 0.04 + clamp(pos.vx * 0.01, -0.2, 0.2);
    pom.rotation.z = Math.sin(time * 7) * 0.25 - clamp(pos.vx * 0.05, -0.7, 0.7);
    feet.forEach((f, i) => { f.rotation.z = Math.sin(time * 3 + i * 2) * 0.12; });
    arm.rotation.set(-0.25 - wind * 0.5 + Math.sin(time * 5) * 0.08, 0, Math.sin(time * 3.2) * 0.15 - clamp(pos.vx * 0.03, -0.5, 0.5));
    catHead.rotation.set(0, Math.sin(time * 0.8) * 0.5, -couch.rotation.z * 0.9);
    tailBits.forEach((t, i) => t.position.set(0.09 * i, 0.012 * i * i, Math.sin(time * 4 - i * 0.6) * 0.03 * i));
    zTexSprites.forEach((s) => {
      s.userData.p = (s.userData.p + dt * 0.42) % 1;
      const p = s.userData.p;
      s.position.set(-1.3 + Math.sin(p * 7) * 0.22 + p * 0.5, 1.05 + p * 1.9, 0.3 + p * 1.6);
      s.scale.setScalar(0.3 + p * 0.55);
      s.material.opacity = woke > 0.1 ? 0 : Math.sin(p * Math.PI);
    });
    rainbow.material.uniforms.time.value = time;
    rainbow.material.uniforms.on.value = napOn;
    rim.position.set(pos.x - 4, pos.y + 1.5, -3);

    crumb.forEach((c, i) => {
      if (c.life > 0) {
        c.life -= dt;
        c.vy -= 9 * dt;
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      }
      const s = Math.max(0, Math.min(1, c.life * 2.4));
      mtx.compose(mp.set(c.x, c.y, c.z), mq.setFromEuler(me.set(c.life * 9, c.life * 7, 0)), ms.setScalar(s));
      crumbs.setMatrixAt(i, mtx);
    });
    crumbs.instanceMatrix.needsUpdate = true;

    /* camera */
    const sway = CALM ? 0 : 1, shake = woke * woke * 0.35 * sway;
    camera.position.set(pos.x * 0.42 + Math.sin(time * 71) * shake, 4.3 + pos.y * 0.42 + Math.cos(time * 63) * shake, camZ);
    camera.lookAt(pos.x * 0.3, 0.3 + pos.y * 0.36, -16);
    camera.rotation.z += -pos.vx * 0.004 * sway;
    const fov = baseFov + (sway * (napOn * 9 + (state === "ending" && made ? endT * 16 : 0)));
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov = lerp(camera.fov, fov, Math.min(1, dt * 6));
      camera.updateProjectionMatrix();
    }
    post.uniforms.woke.value = woke;
    post.uniforms.fade.value = state === "ending" && made ? Math.pow(clamp((endT - 0.8) / 0.7, 0, 1), 2) : Math.max(0, post.uniforms.fade.value - dt * 1.6);
  }

  let baseFov = 60;
  function resize() {
    const w = innerWidth, h = innerHeight, asp = w / h;
    renderer.setPixelRatio(CAPTURE ? devicePixelRatio : Math.min(devicePixelRatio || 1, COARSE ? 1.6 : 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = asp;
    baseFov = asp < 0.8 ? 74 : 60;
    camZ = asp < 0.8 ? 13.5 : 10;
    const halfH = Math.tan((baseFov * Math.PI) / 360) * camZ;
    rx = clamp((halfH * asp - 1.6) * 1.35, 2.3, 5.6);
    ryLo = asp < 0.8 ? -3.4 : -2.3;
    ryHi = asp < 0.8 ? 4.2 : 3.0;
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.resize(s.x, s.y);
  }

  /* ---------- input ---------- */
  let touch = null;
  const view = $("view");
  view.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse") { touch = { id: e.pointerId, x: e.clientX, y: e.clientY }; view.setPointerCapture(e.pointerId); }
  });
  addEventListener("pointermove", (e) => {
    if (state !== "play" || DEMO) return;
    if (e.pointerType === "mouse") {
      pos.tx = clamp((e.clientX / innerWidth - 0.5) * 2.5, -1, 1) * rx;
      pos.ty = lerp(ryHi, ryLo, clamp((e.clientY / innerHeight - 0.18) / 0.68, 0, 1));
    } else if (touch && e.pointerId === touch.id) {
      const g = (rx * 2.9) / Math.min(innerWidth, 620);
      pos.tx = clamp(pos.tx + (e.clientX - touch.x) * g, -rx, rx);
      pos.ty = clamp(pos.ty - (e.clientY - touch.y) * g, ryLo, ryHi);
      touch.x = e.clientX;
      touch.y = e.clientY;
    }
  });
  const lift = (e) => { if (touch && e.pointerId === touch.id) touch = null; };
  addEventListener("pointerup", lift);
  addEventListener("pointercancel", lift);
  addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (/^Arrow|^Space$/.test(e.code) && state === "play") e.preventDefault();
    if (e.code === "KeyP" || e.code === "Escape") pauseToggle();
  });
  addEventListener("keyup", (e) => { keys[e.code] = false; });
  function pauseToggle() {
    if (state === "play") { state = "paused"; show("paused"); audio.sleep(); $("resume").focus(); }
    else if (state === "paused") { state = "play"; show(null); audio.wake(); }
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden && state === "play") pauseToggle(); });
  $("pauseBtn").onclick = pauseToggle;
  $("resume").onclick = pauseToggle;
  $("mute").onclick = () => $("mute").setAttribute("aria-pressed", String(audio.toggle()));
  $("start").onclick = begin;
  $("again").onclick = begin;
  $("dareBtn").onclick = async () => {
    const text = "I scored " + lastScore.toLocaleString("en-US") + " by staying asleep. Beat that.";
    try {
      if (navigator.share && COARSE) await navigator.share({ title: "What Day Is It?", text, url: link() });
      else { await navigator.clipboard.writeText(text + " " + link()); $("dareBtn").textContent = "Dare copied"; }
    } catch (err) {
      if (err && err.name !== "AbortError") prompt("Copy your dare:", link());
    }
  };
  addEventListener("resize", resize);

  /* ---------- boot ---------- */
  function boot() {
    buildSigns();
    buildBlankets();
    buildZs();
    buildTemplates();
    resize();
    if (dare) {
      $("dare").hidden = false;
      $("dare").textContent = "A friend dares you to beat " + dare.score.toLocaleString("en-US");
    }
    rand = rng(5);
    for (let z = -30; z > FAR; z -= 24) wave(z);
    $("start").disabled = false;
    $("start").textContent = "Stay asleep";
    if (CAPTURE) {
      window.__game = { step, render() { post.render(); renderer.getContext().finish(); }, begin, quiz, results, finish, get state() { return { state, runT, score, lives, eaten, ignored, nap, items: items.length, rx }; } };
      return;
    }
    if (DEMO) begin();
    let last = performance.now();
    (function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (document.hidden || state === "paused") return;
      step(dt);
      post.render();
    })(last);
  }
  const fontReady = document.fonts && document.fonts.load ? document.fonts.load("700 40px Fredoka", "What Day") : Promise.resolve();
  Promise.race([fontReady, new Promise((r) => setTimeout(r, 2500))]).then(boot, boot);
})();
