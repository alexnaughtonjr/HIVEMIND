/* Axon Review sample engine. Simulated array sessions only. Not implant recordings. */
(function (global) {
  const N = 64;
  const COLS = 8;
  const ROWS = 8;
  const QUIET = [11, 46];
  const NOISY = 30;
  const DIRS = ['left', 'right', 'up', 'down'];
  const CLICKS = ['left click', 'right click', 'middle click'];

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
      summary: 'Spontaneous firing with no task cue. Later runs compare against this.',
      cues: ['rest']
    },
    {
      id: 'reach',
      name: 'Attempted reach',
      minutes: 'about 24 s',
      summary: 'Cued directions. The sample decode is read from the response window.',
      cues: ['left', 'right', 'up', 'down', 'left', 'right']
    },
    {
      id: 'calibration',
      name: 'Decoder calibration',
      minutes: 'about 28 s',
      summary: 'Repeated directions used to fit a sample tuning map.',
      cues: ['left', 'right', 'up', 'down', 'left', 'right', 'up', 'down']
    },
    {
      id: 'cursor',
      name: 'Cursor grid',
      minutes: 'about 22 s',
      summary: 'Acquire targets on a grid. Throughput in the report is simulated.',
      cues: ['target 1', 'target 2', 'target 3', 'target 4', 'target 5', 'target 6']
    },
    {
      id: 'click',
      name: 'Click decode',
      minutes: 'about 18 s',
      summary: 'Left, right, and middle click cues, each next to the sample decode.',
      cues: ['left click', 'right click', 'middle click', 'left click', 'right click', 'middle click']
    },
    {
      id: 'go-nogo',
      name: 'Go / no-go',
      minutes: 'about 22 s',
      summary: 'Go cues ask for a response. No-go cues should stay quiet.',
      cues: ['go', 'no-go', 'go', 'go', 'no-go', 'go']
    },
    {
      id: 'fatigue',
      name: 'Fatigue check',
      minutes: 'about 28 s',
      summary: 'Repeated reaches. Compare channel yield at the start and the end.',
      cues: ['left', 'right', 'up', 'down', 'left', 'right', 'up', 'down']
    }
  ];

  const DEMO = [
    { examId: 'array-check', seed: 17, title: 'Array check', look: 'Confirm E12 and E47 are quiet, and E31 is noisy.' },
    { examId: 'baseline', seed: 21, title: 'Resting baseline', look: 'This run is the comparison. No cue should modulate the array.' },
    { examId: 'calibration', seed: 2, title: 'Decoder calibration', look: 'Use Next miss, then read the tuning for the selected channel.' },
    { examId: 'cursor', seed: 1, title: 'Cursor grid', look: 'Check hits, misses, and the simulated throughput line.' },
    { examId: 'click', seed: 4, title: 'Click decode', look: 'Compare left, right, and middle cues with the sample decode.' },
    { examId: 'go-nogo', seed: 2, title: 'Go / no-go', look: 'A miss is a go that stayed quiet, or a no-go that moved.' },
    { examId: 'fatigue', seed: 2, title: 'Fatigue check', look: 'Compare early yield with late yield. Four more channels drop late.' }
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
    const tune = {
      left: col < 3 ? 1 : 0.15,
      right: col > 4 ? 1 : 0.15,
      up: row < 3 ? 1 : 0.15,
      down: row > 4 ? 1 : 0.15,
      'left click': col < 3 ? 1 : 0.12,
      'right click': col > 4 ? 1 : 0.12,
      'middle click': col >= 3 && col <= 4 ? 1 : 0.12,
      go: 0.85,
      click: (col + row) % 2 === 0 ? 0.9 : 0.25
    };
    return { i, col, row, id: 'E' + String(i + 1).padStart(2, '0'), tune };
  }

  const CHANNELS = Array.from({ length: N }, (_, i) => channelMeta(i));

  function examById(id) {
    return EXAMS.find((e) => e.id === id) || EXAMS[0];
  }

  function stepFor(exam) {
    if (exam.id === 'cursor') return 2.4;
    if (exam.id === 'baseline') return 12;
    if (exam.id === 'array-check') return 5.2;
    if (exam.id === 'calibration' || exam.id === 'fatigue') return 3.0;
    return 3.2;
  }

  function buildTimeline(exam) {
    const events = [];
    let t = 0.6;
    exam.cues.forEach((cue, idx) => {
      events.push({ t, cue, idx, t0: t, t1: t + 1.4 });
      t += stepFor(exam);
    });
    return { events, duration: t + 0.8 };
  }

  function cueAt(timeline, t) {
    let cur = null;
    for (const ev of timeline.events) if (t >= ev.t) cur = ev;
    return cur;
  }

  function fatigueGain(exam, timeline, t) {
    if (exam.id !== 'fatigue') return 1;
    const p = Math.min(1, t / timeline.duration);
    return 1 - 0.55 * p;
  }

  function trialGain(seed, cue) {
    if (!cue) return 1;
    const rng = mulberry32(((seed || 1) * 1009 + cue.idx * 17) >>> 0);
    return rng() < 0.22 ? 0.04 : 1;
  }

  function intendedDir(exam, cue) {
    if (!cue) return null;
    if (exam.id === 'cursor') return DIRS[cue.idx % 4];
    if (DIRS.indexOf(cue.cue) >= 0) return cue.cue;
    return null;
  }

  function ratesAt(exam, timeline, t, seed) {
    const cue = cueAt(timeline, t);
    const active = !!(cue && t - cue.t < 1.8 && t >= cue.t);
    const gain = fatigueGain(exam, timeline, t) * trialGain(seed, active ? cue : null);
    const rates = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const ch = CHANNELS[i];
      let rate = 8 + (i % 5);
      if (exam.id === 'array-check') rate = 4 + (i % 3);
      if (exam.id === 'baseline') rate = 10 + (i % 7);
      if (active && (exam.id === 'reach' || exam.id === 'calibration' || exam.id === 'cursor' || exam.id === 'fatigue')) {
        rate += 28 * gain * (ch.tune[intendedDir(exam, cue)] || 0);
      }
      if (active && exam.id === 'click') rate += 24 * gain * (ch.tune[cue.cue] || 0);
      if (active && exam.id === 'go-nogo' && cue.cue === 'go') rate += 26 * gain * ch.tune.go;
      if (active && exam.id === 'go-nogo' && cue.cue === 'no-go' && gain < 1) rate += 22 * ch.tune.go;
      if (QUIET.indexOf(i) >= 0) rate = 0.4;
      if (exam.id === 'fatigue' && t > timeline.duration * 0.55 && (i === 18 || i === 37 || i === 53 || i === 60)) rate = 0.4;
      if (i === NOISY && exam.id !== 'baseline') rate += 6;
      rates[i] = rate;
    }
    return { rates, cue, active };
  }

  function countSpikes(spikes, ch, t0, t1) {
    let n = 0;
    const list = spikes[ch];
    for (let k = 0; k < list.length; k++) if (list[k] >= t0 && list[k] < t1) n++;
    return n;
  }

  function windowRates(spikes, t0, t1) {
    const dt = Math.max(0.05, t1 - t0);
    const rates = new Float32Array(N);
    for (let i = 0; i < N; i++) rates[i] = countSpikes(spikes, i, t0, t1) / dt;
    return rates;
  }

  function meanWhere(rates, pred) {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < N; i++) {
      if (!pred(CHANNELS[i])) continue;
      sum += rates[i];
      n++;
    }
    return n ? sum / n : 0;
  }

  function predictDirection(rates) {
    const scores = {
      left: meanWhere(rates, (ch) => ch.col < 3),
      right: meanWhere(rates, (ch) => ch.col > 4),
      up: meanWhere(rates, (ch) => ch.row < 3),
      down: meanWhere(rates, (ch) => ch.row > 4)
    };
    let best = 'left';
    DIRS.forEach((dir) => { if (scores[dir] > scores[best]) best = dir; });
    return { predicted: best, scores };
  }

  function predictClick(rates) {
    const scores = {
      'left click': meanWhere(rates, (ch) => ch.col < 3),
      'right click': meanWhere(rates, (ch) => ch.col > 4),
      'middle click': meanWhere(rates, (ch) => ch.col >= 3 && ch.col <= 4)
    };
    let best = 'left click';
    CLICKS.forEach((name) => { if (scores[name] > scores[best]) best = name; });
    return { predicted: best, scores };
  }

  function meanRate(rates) {
    let sum = 0;
    for (let i = 0; i < N; i++) sum += rates[i];
    return sum / N;
  }

  function lfpRms(buf) {
    if (!buf || !buf.length) return 0;
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length);
  }

  function confusionOf(decode, labels) {
    const matrix = {};
    labels.forEach((row) => {
      matrix[row] = {};
      labels.forEach((col) => { matrix[row][col] = 0; });
    });
    decode.forEach((d) => {
      if (!matrix[d.intended] || matrix[d.intended][d.predicted] == null) return;
      matrix[d.intended][d.predicted] += 1;
    });
    return { labels, matrix };
  }

  function tuningOf(exam, spikes, events) {
    if (exam.id !== 'reach' && exam.id !== 'calibration' && exam.id !== 'fatigue' && exam.id !== 'cursor') return null;
    return CHANNELS.map((ch) => {
      const rates = {};
      DIRS.forEach((dir) => { rates[dir] = []; });
      events.forEach((ev) => {
        const dir = intendedDir(exam, ev);
        if (!dir) return;
        rates[dir].push(countSpikes(spikes, ch.i, ev.t0, ev.t1) / (ev.t1 - ev.t0));
      });
      const mean = {};
      let best = 'left';
      DIRS.forEach((dir) => {
        const vals = rates[dir];
        mean[dir] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        if (mean[dir] > mean[best]) best = dir;
      });
      const depth = mean[best] - Math.min(mean.left, mean.right, mean.up, mean.down);
      return { id: ch.id, preferred: best, depth, rates: mean };
    });
  }

  function yieldSplit(exam, timeline, spikes) {
    if (exam.id !== 'fatigue') return null;
    const mid = timeline.duration / 2;
    function active(t0, t1) {
      let n = 0;
      for (let i = 0; i < N; i++) {
        const rate = countSpikes(spikes, i, t0, t1) / Math.max(0.05, t1 - t0);
        if (rate >= 3) n++;
      }
      return n;
    }
    const span = timeline.duration;
    return { early: active(0.2, span * 0.4), late: active(span * 0.7, span - 0.2), channels: N };
  }

  function simulateExam(examId, seed) {
    const exam = examById(examId);
    const timeline = buildTimeline(exam);
    const bin = 0.02;
    const bins = Math.ceil(timeline.duration / bin);
    const rng = mulberry32(seed || 1);
    const spikes = Array.from({ length: N }, () => []);
    const counts = Array.from({ length: N }, () => new Uint16Array(bins));
    const lfpIds = [2, 5, 18, 21, 30, 37, 42, 53, 60];
    const lfp = {};
    lfpIds.forEach((id) => { lfp[CHANNELS[id].id] = new Float32Array(Math.round(timeline.duration * 250)); });

    for (let b = 0; b < bins; b++) {
      const t = b * bin;
      const { rates } = ratesAt(exam, timeline, t, seed);
      for (let i = 0; i < N; i++) {
        const lambda = rates[i] * bin;
        let c = 0;
        if (rng() < Math.min(0.95, lambda)) c = 1 + (rng() < lambda - 0.5 ? 1 : 0);
        counts[i][b] = c;
        for (let k = 0; k < c; k++) spikes[i].push(t + rng() * bin);
      }
    }

    const lfpN = lfp[CHANNELS[lfpIds[0]].id].length;
    for (let s = 0; s < lfpN; s++) {
      const t = s / 250;
      const { rates, cue, active } = ratesAt(exam, timeline, t, seed);
      lfpIds.forEach((id, k) => {
        const ch = CHANNELS[id];
        let v = Math.sin(2 * Math.PI * (18 + k) * t) * 6;
        v += Math.sin(2 * Math.PI * 9 * t + k) * 3;
        v += (rng() - 0.5) * 4;
        if (id === NOISY) v += (rng() - 0.5) * 16;
        if (QUIET.indexOf(id) >= 0) v *= 0.12;
        if (active && cue) v += (rates[id] - 10) * 0.35;
        lfp[ch.id][s] = v;
      });
    }

    const baselineRates = windowRates(spikes, 0.05, 0.55);
    const decode = timeline.events.map((ev) => {
      const rates = windowRates(spikes, ev.t0, ev.t1);
      const intended = ev.cue;
      let predicted = intended;
      let ok = true;
      let acquireS = null;
      let scores = null;
      if (exam.id === 'click') {
        const guess = predictClick(rates);
        predicted = guess.predicted;
        scores = guess.scores;
        ok = predicted === intended;
      } else if (exam.id === 'reach' || exam.id === 'calibration' || exam.id === 'fatigue') {
        const guess = predictDirection(rates);
        predicted = guess.predicted;
        scores = guess.scores;
        ok = predicted === intended;
      } else if (exam.id === 'cursor') {
        const guess = predictDirection(rates);
        const want = intendedDir(exam, ev);
        ok = guess.predicted === want;
        predicted = ok ? 'hit' : 'miss';
        scores = guess.scores;
        acquireS = ok ? 0.55 + (1 - Math.min(1, (guess.scores[want] || 0) / 40)) * 0.9 : null;
      } else if (exam.id === 'go-nogo') {
        const rate = meanRate(rates);
        predicted = rate > 14 ? 'go' : 'no-go';
        ok = predicted === intended;
        scores = { rate };
      } else if (exam.id === 'array-check') {
        predicted = 'mapped';
      } else {
        predicted = 'stable';
      }
      return {
        t: ev.t,
        t0: ev.t0,
        t1: ev.t1,
        intended,
        predicted,
        ok,
        acquireS,
        scores,
        rate: meanRate(rates),
        delta: meanRate(rates) - meanRate(baselineRates)
      };
    });

    const sessionRates = windowRates(spikes, 0, timeline.duration);
    const health = CHANNELS.map((ch) => {
      const rms = lfp[ch.id] ? lfpRms(lfp[ch.id]) : 4 + sessionRates[ch.i] * 0.35;
      let status = 'ok';
      const lateQuiet = exam.id === 'fatigue' && countSpikes(spikes, ch.i, timeline.duration * 0.7, timeline.duration - 0.2) / Math.max(0.05, timeline.duration * 0.3 - 0.2) < 2;
      if (QUIET.indexOf(ch.i) >= 0 || sessionRates[ch.i] < 2 || lateQuiet) status = 'quiet';
      else if (ch.i === NOISY) status = 'noisy';
      return {
        id: ch.id,
        i: ch.i,
        rms,
        rate: sessionRates[ch.i],
        baseline: baselineRates[ch.i],
        status
      };
    });

    const labels = exam.id === 'click' ? CLICKS
      : exam.id === 'go-nogo' ? ['go', 'no-go']
      : exam.id === 'cursor' ? null
      : (exam.id === 'reach' || exam.id === 'calibration' || exam.id === 'fatigue') ? DIRS
      : null;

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
      quiet: health.filter((h) => h.status === 'quiet').length,
      noisy: health.filter((h) => h.status === 'noisy').length,
      sampleBps: sampleThroughput(exam.id, decode),
      confusion: labels ? confusionOf(decode, labels) : null,
      tuning: tuningOf(exam, spikes, timeline.events),
      yieldSplit: yieldSplit(exam, timeline, spikes),
      baselineRate: meanRate(baselineRates)
    };
  }

  function sampleThroughput(examId, decode) {
    if (examId !== 'cursor') return null;
    const hits = decode.filter((d) => d.ok && d.acquireS);
    if (!hits.length) return 0;
    const mean = hits.reduce((sum, d) => sum + d.acquireS, 0) / hits.length;
    return Math.log2(8) / mean;
  }

  function liveSample(examId, seed, t) {
    const exam = examById(examId);
    const timeline = buildTimeline(exam);
    const sample = ratesAt(exam, timeline, t, seed);
    return {
      exam,
      timeline,
      rates: sample.rates,
      cue: sample.cue,
      active: sample.active,
      duration: timeline.duration,
      dir: intendedDir(exam, sample.cue)
    };
  }

  function liveTrace(examId, seed, t, channel, gain) {
    const exam = examById(examId);
    const timeline = buildTimeline(exam);
    const { rates, cue, active } = ratesAt(exam, timeline, t, seed);
    const id = channel;
    let v = Math.sin(2 * Math.PI * (18 + (id % 7)) * t) * 6;
    v += Math.sin(2 * Math.PI * 9 * t + id) * 3;
    if (id === NOISY) v += Math.sin(t * 70) * 8;
    if (QUIET.indexOf(id) >= 0) v *= 0.12;
    if (active && cue) v += (rates[id] - 10) * 0.35;
    return v * (gain || 1);
  }

  global.AxonSim = {
    EXAMS, CHANNELS, N, COLS, ROWS, DEMO, DIRS,
    examById, simulateExam, liveSample, liveTrace, buildTimeline
  };
})(typeof window !== 'undefined' ? window : global);
