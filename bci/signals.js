/* Axon Review sample engine. Simulated array sessions only — not implant recordings. */
(function (global) {
  const N = 64;
  const COLS = 8;
  const ROWS = 8;

  const EXAMS = [
    {
      id: 'array-check',
      name: 'Array check',
      minutes: 'about 20 s',
      summary: 'Noise floor, channel health, and a pass map before a longer run.',
      cues: ['settle', 'noise floor', 'channel map']
    },
    {
      id: 'baseline',
      name: 'Resting baseline',
      minutes: 'about 16 s',
      summary: 'Spontaneous firing with no task cue, used as the comparison run.',
      cues: ['rest']
    },
    {
      id: 'reach',
      name: 'Attempted reach',
      minutes: 'about 24 s',
      summary: 'Cued directions. A subset of channels modulates with the intended reach.',
      cues: ['left', 'right', 'up', 'down', 'left', 'right']
    },
    {
      id: 'cursor',
      name: 'Cursor grid',
      minutes: 'about 22 s',
      summary: 'Acquire targets on a grid. The report shows hits and a simulated throughput.',
      cues: ['target 1', 'target 2', 'target 3', 'target 4', 'target 5', 'target 6']
    },
    {
      id: 'click',
      name: 'Click decode',
      minutes: 'about 18 s',
      summary: 'Left, right, and middle click cues. The sample decoder reports the click it chose.',
      cues: ['left click', 'right click', 'middle click', 'left click', 'right click', 'middle click']
    },
    {
      id: 'calibration',
      name: 'Decoder calibration',
      minutes: 'about 24 s',
      summary: 'Repeated directions used to fit a sample tuning map.',
      cues: ['left', 'right', 'up', 'down', 'left', 'right', 'up', 'down']
    }
  ];

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function channelMeta(i) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    // Sample tuning: left/right on columns, up/down on rows. Illustrated, not a real map.
    const tune = {
      left: col < 3 ? 1 : 0.15,
      right: col > 4 ? 1 : 0.15,
      up: row < 3 ? 1 : 0.15,
      down: row > 4 ? 1 : 0.15,
      click: (col + row) % 2 === 0 ? 0.9 : 0.25
    };
    return { i, col, row, id: 'E' + String(i + 1).padStart(2, '0'), tune };
  }

  const CHANNELS = Array.from({ length: N }, (_, i) => channelMeta(i));

  function examById(id) {
    return EXAMS.find((e) => e.id === id) || EXAMS[0];
  }

  function buildTimeline(exam) {
    const events = [];
    let t = 0.6;
    exam.cues.forEach((cue, idx) => {
      events.push({ t, cue, idx });
      t += exam.id === 'cursor' ? 2.4 : exam.id === 'baseline' ? 12 : exam.id === 'array-check' ? 5.2 : 3.2;
    });
    return { events, duration: t + 0.8 };
  }

  function cueAt(timeline, t) {
    let cur = null;
    for (const ev of timeline.events) if (t >= ev.t) cur = ev;
    return cur;
  }

  function ratesAt(exam, timeline, t, rngNoise) {
    const cue = cueAt(timeline, t);
    const active = cue && t - cue.t < 1.8;
    const rates = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const ch = CHANNELS[i];
      let rate = 8 + (i % 5);
      if (exam.id === 'array-check') rate = 4 + (i % 3);
      if (exam.id === 'baseline') rate = 10 + (i % 7);
      if (active && (exam.id === 'reach' || exam.id === 'calibration' || exam.id === 'cursor')) {
        const dir = exam.id === 'cursor' ? ['left', 'up', 'right', 'down'][cue.idx % 4] : cue.cue;
        rate += 28 * (ch.tune[dir] || 0);
      }
      if (active && exam.id === 'click') rate += 22 * ch.tune.click;
      if (exam.id === 'array-check' && (i === 11 || i === 46)) rate = 0.4; // two quiet sample channels
      rates[i] = rate;
    }
    return { rates, cue, active };
  }

  function simulateExam(examId, seed) {
    const exam = examById(examId);
    const timeline = buildTimeline(exam);
    const sr = 1000;
    const bin = 0.02; // 20 ms raster bins for review
    const bins = Math.ceil(timeline.duration / bin);
    const rng = mulberry32(seed || 1);
    const spikes = Array.from({ length: N }, () => []);
    const counts = Array.from({ length: N }, () => new Uint16Array(bins));
    const lfpIds = [2, 5, 18, 21, 37, 42, 53, 60];
    const lfp = {};
    lfpIds.forEach((id) => { lfp[CHANNELS[id].id] = new Float32Array(Math.round(timeline.duration * 250)); });

    for (let b = 0; b < bins; b++) {
      const t = b * bin;
      const { rates } = ratesAt(exam, timeline, t);
      for (let i = 0; i < N; i++) {
        // Poisson-ish count in the bin
        const lambda = rates[i] * bin;
        let c = 0;
        // small lambda: keep it cheap
        if (rng() < Math.min(0.95, lambda)) c = 1 + (rng() < lambda - 0.5 ? 1 : 0);
        counts[i][b] = c;
        for (let k = 0; k < c; k++) spikes[i].push(t + rng() * bin);
      }
    }

    const lfpN = lfp[CHANNELS[lfpIds[0]].id].length;
    for (let s = 0; s < lfpN; s++) {
      const t = s / 250;
      const { rates, cue, active } = ratesAt(exam, timeline, t);
      lfpIds.forEach((id, k) => {
        const ch = CHANNELS[id];
        let v = Math.sin(2 * Math.PI * (18 + k) * t) * 6;
        v += Math.sin(2 * Math.PI * 9 * t + k) * 3;
        v += (rng() - 0.5) * 4;
        if (active && cue) v += (rates[id] - 10) * 0.35;
        lfp[ch.id][s] = v;
      });
    }

    const decode = [];
    timeline.events.forEach((ev) => {
      const intended = ev.cue;
      let predicted = intended;
      let ok = true;
      let acquireS = null;
      if (exam.id === 'click') {
        const clicks = ['left click', 'right click', 'middle click'];
        predicted = rng() > 0.12 ? intended : clicks[(clicks.indexOf(intended) + 1) % 3];
        ok = predicted === intended;
      } else if (exam.id === 'reach' || exam.id === 'calibration') {
        const dirs = ['left', 'right', 'up', 'down'];
        predicted = rng() > 0.14 ? intended : dirs[(dirs.indexOf(intended) + 1) % 4];
        ok = predicted === intended;
      } else if (exam.id === 'cursor') {
        acquireS = 0.72 + rng() * 0.85;
        predicted = rng() > 0.1 ? 'hit' : 'miss';
        ok = predicted === 'hit';
      } else if (exam.id === 'array-check') {
        predicted = 'mapped';
      } else {
        predicted = 'stable';
      }
      decode.push({ t: ev.t + 1.1, intended, predicted, ok, acquireS, score: ok ? 0.82 + rng() * 0.15 : 0.42 + rng() * 0.2 });
    });

    const health = CHANNELS.map((ch) => {
      const quiet = ch.i === 11 || ch.i === 46;
      return { id: ch.id, rms: quiet ? 2.1 : 11 + (ch.i % 6), status: quiet ? 'quiet' : 'ok' };
    });

    return {
      examId: exam.id,
      examName: exam.name,
      seed: seed || 1,
      duration: timeline.duration,
      bin,
      bins,
      channels: CHANNELS,
      spikes,
      counts,
      lfp,
      lfpRate: 250,
      events: timeline.events,
      decode,
      health,
      hits: decode.filter((d) => d.ok).length,
      trials: decode.length,
      quiet: health.filter((h) => h.status !== 'ok').length,
      sampleBps: sampleThroughput(exam.id, decode)
    };
  }

  function sampleThroughput(examId, decode) {
    if (examId !== 'cursor') return null;
    const hits = decode.filter((d) => d.ok && d.acquireS);
    if (!hits.length) return 0;
    const mean = hits.reduce((sum, d) => sum + d.acquireS, 0) / hits.length;
    // Simulated grid throughput only. Not a participant score.
    return Math.log2(8) / mean;
  }

  function liveSample(examId, seed, t) {
    const exam = examById(examId);
    const timeline = buildTimeline(exam);
    const { rates, cue, active } = ratesAt(exam, timeline, t);
    return { exam, timeline, rates, cue, active, duration: timeline.duration };
  }

  global.AxonSim = { EXAMS, CHANNELS, N, COLS, ROWS, examById, simulateExam, liveSample, buildTimeline };
})(window);
