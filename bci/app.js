/* Axon Review bench: simulate an exam, then review the array session. */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const state = {
    examId: 'reach',
    seed: 17,
    running: false,
    t: 0,
    speed: 1,
    session: null,
    runs: [],
    selected: 0,
    tool: 'pan',
    viewStart: 0,
    viewSpan: 4,
    gain: 1,
    channel: 21,
    marks: [],
    drag: null,
    trial: 0,
    demo: params.get('demo') === '1',
    demoStep: Math.max(0, Math.min(AxonSim.DEMO.length, Number(params.get('step') || 0)))
  };

  const raster = $('raster');
  const lfp = $('lfp');
  const arrayCanvas = $('arrayCanvas');
  const taskCanvas = $('taskCanvas');
  let raf = 0;
  let lastTs = 0;
  let cursor = { x: 0.5, y: 0.5 };
  let liveSpikes = Array.from({ length: 64 }, () => []);

  function exam() { return AxonSim.examById(state.examId); }

  function saveRuns() {
    Lab.store.set('axon.runs', state.runs.map((r) => ({
      examId: r.examId, seed: r.seed, hits: r.hits, trials: r.trials, when: r.when
    })));
  }

  function loadRuns() {
    const saved = Lab.store.get('axon.runs', []) || [];
    state.runs = saved.map((r) => {
      const session = AxonSim.simulateExam(r.examId, r.seed);
      session.when = r.when;
      return session;
    });
  }

  function renderExamList() {
    const box = $('examList');
    box.innerHTML = '';
    AxonSim.EXAMS.forEach((ex) => {
      const b = document.createElement('button');
      b.className = 'exam' + (ex.id === state.examId ? ' on' : '');
      b.type = 'button';
      b.innerHTML = '<b></b><span></span>';
      b.querySelector('b').textContent = ex.name;
      b.querySelector('span').textContent = ex.minutes;
      b.onclick = () => {
        if (state.running) stopSim(false);
        state.examId = ex.id;
        $('examSummary').textContent = ex.summary;
        renderExamList();
        if (!state.session) drawIdle();
      };
      box.append(b);
    });
    $('examSummary').textContent = exam().summary;
  }

  function renderRuns() {
    const box = $('runList');
    box.innerHTML = '';
    if (!state.runs.length) {
      box.innerHTML = '<p class="small muted" style="padding:0 12px 12px">No runs yet. Simulate an exam, or start the guided demo.</p>';
      return;
    }
    state.runs.forEach((run, i) => {
      const b = document.createElement('button');
      b.className = 'run' + (i === state.selected ? ' on' : '');
      b.type = 'button';
      b.innerHTML = '<b></b><span></span>';
      b.querySelector('b').textContent = run.examName;
      const extra = run.examId === 'cursor' || run.examId === 'reach' || run.examId === 'calibration' || run.examId === 'click' || run.examId === 'go-nogo' || run.examId === 'fatigue'
        ? run.hits + '/' + run.trials + ' sample hits'
        : run.quiet + ' quiet';
      b.querySelector('span').textContent = extra + ' · seed ' + run.seed;
      b.onclick = () => openRun(i);
      box.append(b);
    });
  }

  function rememberSession(session) {
    const key = session.examId + '.' + session.seed;
    state.marks = Lab.store.get('axon.marks.' + key, []) || [];
    $('note').value = Lab.store.get('axon.note.' + key, '') || '';
  }

  function openRun(i) {
    state.selected = i;
    state.session = state.runs[i];
    state.examId = state.session.examId;
    state.trial = 0;
    state.viewStart = 0;
    state.viewSpan = Math.min(4, state.session.duration);
    rememberSession(state.session);
    renderExamList();
    renderRuns();
    drawReview();
    Lab.track('axon', 'reviews');
  }

  function openPrepared(examId, seed) {
    let idx = state.runs.findIndex((r) => r.examId === examId && r.seed === seed);
    if (idx < 0) {
      const session = AxonSim.simulateExam(examId, seed);
      session.when = new Date().toISOString();
      state.runs.unshift(session);
      state.runs = state.runs.slice(0, 16);
      saveRuns();
      idx = 0;
    }
    openRun(idx);
  }

  function fitCanvas(c) {
    const r = c.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(r.width * dpr));
    const h = Math.max(2, Math.floor(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return { ctx: c.getContext('2d'), w, h, dpr };
  }

  function drawArray(rates, health) {
    const { ctx, w, h } = fitCanvas(arrayCanvas);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const pad = 16 * (window.devicePixelRatio || 1);
    const cw = (w - pad * 2) / AxonSim.COLS;
    const ch = (h - pad * 2) / AxonSim.ROWS;
    AxonSim.CHANNELS.forEach((chan) => {
      const x = pad + chan.col * cw;
      const y = pad + chan.row * ch;
      let v = 0.15;
      if (rates) v = Math.min(1, rates[chan.i] / 40);
      if (health) {
        const st = health[chan.i].status;
        v = st === 'quiet' ? 0.08 : st === 'noisy' ? 0.42 : 0.72;
      }
      const g = Math.round(36 + v * 200);
      ctx.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')';
      ctx.fillRect(x + 2, y + 2, cw - 4, ch - 4);
      if (health && health[chan.i].status === 'noisy') {
        ctx.strokeStyle = '#ffffff';
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(x + 3, y + 3, cw - 6, ch - 6);
        ctx.setLineDash([]);
      }
      if (chan.i === state.channel) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
      }
    });
  }

  function drawTask(live) {
    const { ctx, w, h } = fitCanvas(taskCanvas);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#3b3b3b';
    ctx.strokeRect(8, 8, w - 16, h - 16);
    const cx = w / 2, cy = h / 2;
    ctx.fillStyle = '#a3a3a3';
    ctx.font = '12px Helvetica Neue, Helvetica, Arial, sans-serif';
    const cue = live && live.cue ? live.cue.cue : (state.running ? '…' : (state.session ? 'review' : 'ready'));
    ctx.fillText(exam().name, 16, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = '22px Helvetica Neue, Helvetica, Arial, sans-serif';
    ctx.fillText(String(cue), 16, h - 20);

    if (state.examId === 'cursor') {
      const targets = [[0.22, 0.32], [0.5, 0.28], [0.78, 0.32], [0.78, 0.68], [0.5, 0.72], [0.22, 0.68]];
      const idx = live && live.cue ? live.cue.idx % targets.length : (state.session ? state.trial % targets.length : 0);
      targets.forEach((p, i) => {
        ctx.beginPath();
        ctx.arc(p[0] * w, p[1] * h, 10, 0, Math.PI * 2);
        ctx.strokeStyle = i === idx ? '#ffffff' : '#3b3b3b';
        ctx.stroke();
      });
      if (live && live.cue) {
        const target = targets[idx];
        const pull = live.active ? 0.08 : 0.02;
        cursor.x += (target[0] - cursor.x) * pull;
        cursor.y += (target[1] - cursor.y) * pull;
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cursor.x * w, cursor.y * h, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (live && live.cue && live.active) {
      const dir = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], go: [0, -1], 'no-go': [0, 0] }[live.cue.cue];
      if (dir && (dir[0] || dir[1])) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + dir[0] * 46, cy + dir[1] * 36);
        ctx.stroke();
      } else if (live.cue.cue === 'no-go') {
        ctx.strokeStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, cy, 22, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawRasterLive(t, rates, dt) {
    const span = 4;
    const t0 = Math.max(0, t - span);
    for (let i = 0; i < AxonSim.N; i++) {
      const n = Math.round((rates[i] || 0) * dt);
      for (let k = 0; k < n; k++) liveSpikes[i].push(t - dt + Math.random() * dt);
      liveSpikes[i] = liveSpikes[i].filter((ts) => ts >= t0 - 0.05);
    }
    const { ctx, w, h } = fitCanvas(raster);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const rowH = h / AxonSim.N;
    for (let i = 0; i < AxonSim.N; i++) {
      const y = i * rowH;
      if (i === state.channel) {
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(0, y, w, rowH);
      }
      ctx.fillStyle = '#ffffff';
      liveSpikes[i].forEach((ts) => {
        if (ts < t0 || ts > t) return;
        const x = ((ts - t0) / span) * w;
        ctx.fillRect(x, y + 1, 1.5, Math.max(1, rowH - 2));
      });
    }
  }

  function drawLfpLive(t) {
    const { ctx, w, h } = fitCanvas(lfp);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const ids = [2, 5, 18, 21, 30, 37];
    ids.forEach((id, row) => {
      const y0 = (row + 0.5) * (h / ids.length);
      ctx.strokeStyle = id === state.channel ? '#ffffff' : '#8a8a8a';
      ctx.beginPath();
      for (let x = 0; x < w; x++) {
        const tt = t - (w - x) / 180;
        const y = y0 - AxonSim.liveTrace(state.examId, state.seed, Math.max(0, tt), id, state.gain) * 1.2;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = '#a3a3a3';
      ctx.font = '11px Helvetica Neue, Helvetica, Arial, sans-serif';
      ctx.fillText(AxonSim.CHANNELS[id].id, 8, y0 - 10);
    });
  }

  function drawIdle() {
    drawArray(null, null);
    drawTask(null);
    const r = fitCanvas(raster);
    r.ctx.fillStyle = '#000000';
    r.ctx.fillRect(0, 0, r.w, r.h);
    r.ctx.fillStyle = '#a3a3a3';
    r.ctx.font = '14px Helvetica Neue, Helvetica, Arial, sans-serif';
    r.ctx.fillText('Run a simulation, or start the guided demo.', 16, 28);
    const l = fitCanvas(lfp);
    l.ctx.fillStyle = '#000000';
    l.ctx.fillRect(0, 0, l.w, l.h);
    $('clock').textContent = 'idle';
    $('cueRead').textContent = exam().name;
  }

  function drawReview() {
    const s = state.session;
    if (!s) { drawIdle(); return; }
    drawArray(null, s.health);
    drawTask(null);
    drawReviewRaster();
    drawReviewLfp();
    fillMeta();
  }

  function drawReviewRaster() {
    const s = state.session;
    const { ctx, w, h } = fitCanvas(raster);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const rowH = h / AxonSim.N;
    const t0 = state.viewStart;
    const t1 = state.viewStart + state.viewSpan;
    const trial = s.decode[state.trial];
    if (trial) {
      const x0 = ((trial.t0 - t0) / state.viewSpan) * w;
      const x1 = ((trial.t1 - t0) / state.viewSpan) * w;
      ctx.fillStyle = '#161616';
      ctx.fillRect(x0, 0, Math.max(1, x1 - x0), h);
    }
    for (let i = 0; i < AxonSim.N; i++) {
      const y = i * rowH;
      if (i === state.channel) {
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(0, y, w, rowH);
      }
      ctx.fillStyle = '#ffffff';
      s.spikes[i].forEach((ts) => {
        if (ts < t0 || ts > t1) return;
        const x = ((ts - t0) / state.viewSpan) * w;
        ctx.fillRect(x, y + 1, 1.5, Math.max(1, rowH - 2));
      });
    }
    s.events.forEach((ev) => {
      if (ev.t < t0 || ev.t > t1) return;
      const x = ((ev.t - t0) / state.viewSpan) * w;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    });
    state.marks.forEach((m) => {
      if (m.t < t0 || m.t > t1) return;
      const x = ((m.t - t0) / state.viewSpan) * w;
      ctx.strokeStyle = '#bdbdbd';
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    });
  }

  function drawReviewLfp() {
    const s = state.session;
    const { ctx, w, h } = fitCanvas(lfp);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const ids = Object.keys(s.lfp);
    const t0 = state.viewStart;
    const t1 = state.viewStart + state.viewSpan;
    ids.forEach((id, row) => {
      const buf = s.lfp[id];
      const y0 = (row + 0.5) * (h / ids.length);
      ctx.strokeStyle = AxonSim.CHANNELS[state.channel].id === id ? '#ffffff' : '#8a8a8a';
      ctx.beginPath();
      const i0 = Math.max(0, Math.floor(t0 * s.lfpRate));
      const i1 = Math.min(buf.length - 1, Math.ceil(t1 * s.lfpRate));
      for (let i = i0; i <= i1; i++) {
        const x = ((i / s.lfpRate - t0) / state.viewSpan) * w;
        const y = y0 - buf[i] * state.gain * 1.4;
        if (i === i0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = '#a3a3a3';
      ctx.font = '11px Helvetica Neue, Helvetica, Arial, sans-serif';
      ctx.fillText(id, 8, y0 - 12);
    });
  }

  function jumpToTrial(i) {
    const s = state.session;
    if (!s || !s.decode[i]) return;
    state.trial = i;
    const cue = s.decode[i];
    state.viewSpan = Math.min(state.viewSpan, 3.2);
    state.viewStart = Math.max(0, Math.min(s.duration - state.viewSpan, cue.t0 - 0.35));
    drawReview();
  }

  function baselineRun() {
    return state.runs.find((r) => r.examId === 'baseline') || null;
  }

  function fillMeta() {
    const s = state.session;
    $('meta').innerHTML = '';
    if (!s) return;
    const health = s.health[state.channel];
    const base = baselineRun();
    const rows = [
      ['Exam', s.examName],
      ['Seed', String(s.seed)],
      ['Duration', s.duration.toFixed(1) + ' s'],
      ['Sample decode', s.hits + ' / ' + s.trials],
      ['Quiet channels', String(s.quiet)],
      ['Noisy channels', String(s.noisy || 0)],
      ['Sample throughput', s.sampleBps == null ? '—' : s.sampleBps.toFixed(2) + ' bits/s'],
      ['Selected', health.id + ' · ' + health.status],
      ['Channel rate', health.rate.toFixed(1) + ' Hz'],
      ['Window', state.viewStart.toFixed(2) + '–' + (state.viewStart + state.viewSpan).toFixed(2) + ' s']
    ];
    if (s.yieldSplit) rows.push(['Yield, early / late', s.yieldSplit.early + ' / ' + s.yieldSplit.late]);
    if (base && s.examId !== 'baseline') {
      const delta = health.rate - base.health[state.channel].rate;
      rows.push(['Vs baseline', (delta >= 0 ? '+' : '') + delta.toFixed(1) + ' Hz']);
    }
    rows.forEach(([k, v]) => {
      const row = document.createElement('div');
      row.className = 'meta-row';
      row.innerHTML = '<span></span><b></b>';
      row.firstChild.textContent = k;
      row.lastChild.textContent = v;
      $('meta').append(row);
    });

    $('trialList').innerHTML = '';
    s.decode.forEach((d, i) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'trial' + (i === state.trial ? ' on' : '') + (d.ok ? '' : ' miss');
      const miss = !d.ok && d.predicted !== 'miss' ? ' · miss' : '';
      b.textContent = d.t.toFixed(1) + ' s · ' + d.intended + ' → ' + d.predicted + (d.acquireS ? ' · ' + d.acquireS.toFixed(2) + ' s' : '') + miss;
      b.onclick = () => jumpToTrial(i);
      li.append(b);
      $('trialList').append(li);
    });

    $('healthList').innerHTML = '';
    const flagged = s.health.filter((h) => h.status !== 'ok');
    flagged.forEach((h) => {
      const li = document.createElement('li');
      li.textContent = h.id + ' ' + h.status + ' · ' + h.rate.toFixed(1) + ' Hz · rms ' + h.rms.toFixed(1);
      $('healthList').append(li);
    });
    if (!flagged.length) {
      const li = document.createElement('li');
      li.textContent = 'No quiet or noisy channels on this run.';
      $('healthList').append(li);
    }

    const conf = $('confusion');
    conf.innerHTML = '';
    if (s.confusion) {
      const table = document.createElement('table');
      const head = document.createElement('tr');
      head.append(document.createElement('th'));
      s.confusion.labels.forEach((lab) => {
        const th = document.createElement('th');
        th.textContent = lab;
        head.append(th);
      });
      table.append(head);
      s.confusion.labels.forEach((row) => {
        const tr = document.createElement('tr');
        const rh = document.createElement('th');
        rh.textContent = row;
        tr.append(rh);
        s.confusion.labels.forEach((col) => {
          const td = document.createElement('td');
          td.textContent = String(s.confusion.matrix[row][col]);
          if (row !== col && s.confusion.matrix[row][col]) td.className = 'miss';
          tr.append(td);
        });
        table.append(tr);
      });
      conf.append(table);
    } else {
      conf.textContent = 'No confusion table for this exam.';
    }

    const tune = $('tuning');
    tune.innerHTML = '';
    if (s.tuning) {
      const selected = s.tuning[state.channel];
      const line = document.createElement('p');
      line.className = 'small';
      line.textContent = selected.id + ' preferred ' + selected.preferred + ' · depth ' + selected.depth.toFixed(1) + ' Hz';
      tune.append(line);
      AxonSim.DIRS.forEach((dir) => {
        const row = document.createElement('div');
        row.className = 'meta-row';
        row.innerHTML = '<span></span><b></b>';
        row.firstChild.textContent = dir;
        row.lastChild.textContent = selected.rates[dir].toFixed(1) + ' Hz';
        tune.append(row);
      });
    } else {
      tune.textContent = 'Tuning is shown on reach, calibration, cursor, and fatigue runs.';
    }

    $('markList').innerHTML = '';
    state.marks.forEach((m) => {
      const li = document.createElement('li');
      li.textContent = m.t.toFixed(2) + ' s · ' + m.text;
      $('markList').append(li);
    });
    $('clock').textContent = 'review';
    $('cueRead').textContent = s.examName;
    renderDemo();
  }

  function tick(ts) {
    if (!state.running) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000) * state.speed;
    lastTs = ts;
    state.t += dt;
    const live = AxonSim.liveSample(state.examId, state.seed, state.t);
    drawArray(live.rates, null);
    drawTask(live);
    drawRasterLive(state.t, live.rates, dt);
    drawLfpLive(state.t);
    $('clock').textContent = state.t.toFixed(1) + ' / ' + live.duration.toFixed(1) + ' s';
    $('cueRead').textContent = live.cue ? live.cue.cue : 'settle';
    if (state.t >= live.duration) {
      stopSim(true);
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  function startSim() {
    state.running = true;
    state.t = 0;
    lastTs = 0;
    liveSpikes = Array.from({ length: 64 }, () => []);
    cursor = { x: 0.5, y: 0.5 };
    state.seed = (state.seed + 1) % 100000;
    $('runBtn').textContent = 'Stop';
    Lab.track('axon', 'sims');
    raf = requestAnimationFrame(tick);
  }

  function stopSim(completed) {
    state.running = false;
    cancelAnimationFrame(raf);
    $('runBtn').textContent = 'Run simulation';
    if (!completed) {
      if (state.session) drawReview();
      else drawIdle();
      return;
    }
    const session = AxonSim.simulateExam(state.examId, state.seed);
    session.when = new Date().toISOString();
    state.runs.unshift(session);
    state.runs = state.runs.slice(0, 16);
    saveRuns();
    openRun(0);
    Lab.toast(session.examName + ' simulation saved to the worklist');
  }

  function canvasTime(canvas, clientX) {
    const r = canvas.getBoundingClientRect();
    const x = (clientX - r.left) / r.width;
    return state.viewStart + x * state.viewSpan;
  }

  function renderDemo() {
    const bar = $('demoBar');
    if (!state.demo) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    const step = AxonSim.DEMO[state.demoStep];
    if (!step) {
      $('demoTitle').textContent = 'Demo complete';
      $('demoLook').textContent = 'Export the session report. That file is the artifact a reviewer would keep. Simulated sessions only.';
      $('demoNext').textContent = 'Restart demo';
      return;
    }
    $('demoTitle').textContent = 'Demo ' + (state.demoStep + 1) + ' of ' + AxonSim.DEMO.length + ' · ' + step.title;
    $('demoLook').textContent = step.look;
    $('demoNext').textContent = state.demoStep === AxonSim.DEMO.length - 1 ? 'Finish demo' : 'Next step';
  }

  function loadDemoStep() {
    const step = AxonSim.DEMO[state.demoStep];
    if (!step) return;
    openPrepared(step.examId, step.seed);
  }

  function bind() {
    $('runBtn').onclick = () => { if (state.running) stopSim(false); else startSim(); };
    $('demoBtn').onclick = () => {
      state.demo = true;
      state.demoStep = 0;
      history.replaceState(null, '', 'bench.html?demo=1');
      loadDemoStep();
    };
    $('demoNext').onclick = () => {
      if (state.demoStep >= AxonSim.DEMO.length) {
        state.demoStep = 0;
        loadDemoStep();
        return;
      }
      if (state.demoStep === AxonSim.DEMO.length - 1) {
        state.demoStep = AxonSim.DEMO.length;
        renderDemo();
        return;
      }
      state.demoStep += 1;
      loadDemoStep();
    };
    $('missBtn').onclick = () => {
      if (!state.session) { Lab.toast('Review a run first'); return; }
      const start = state.trial + 1;
      for (let n = 0; n < state.session.decode.length; n++) {
        const i = (start + n) % state.session.decode.length;
        if (!state.session.decode[i].ok) { jumpToTrial(i); return; }
      }
      Lab.toast('No misses on this run');
    };
    $('speed').onchange = () => { state.speed = Number($('speed').value); };
    $('gain').oninput = () => { state.gain = Number($('gain').value); if (!state.running) drawReview(); };
    $('exportBtn').onclick = exportReport;
    if ($('printBtn')) $('printBtn').onclick = () => { if (!state.session) { Lab.toast('Review a run first'); return; } window.print(); };
    $('note').addEventListener('input', () => {
      if (!state.session) return;
      Lab.store.set('axon.note.' + state.session.examId + '.' + state.session.seed, $('note').value);
    });
    document.querySelectorAll('[data-tool]').forEach((b) => {
      b.onclick = () => {
        state.tool = b.dataset.tool;
        document.querySelectorAll('[data-tool]').forEach((x) => x.classList.toggle('on', x === b));
      };
    });

    arrayCanvas.addEventListener('click', (e) => {
      const r = arrayCanvas.getBoundingClientRect();
      const col = Math.floor(((e.clientX - r.left) / r.width) * AxonSim.COLS);
      const row = Math.floor(((e.clientY - r.top) / r.height) * AxonSim.ROWS);
      const i = row * AxonSim.COLS + col;
      if (i >= 0 && i < AxonSim.N) {
        state.channel = i;
        if (!state.running && state.session) drawReview();
        else if (!state.running) drawIdle();
      }
    });

    raster.addEventListener('pointerdown', (e) => {
      if (state.running || !state.session) return;
      raster.setPointerCapture(e.pointerId);
      state.drag = { x: e.clientX, start: state.viewStart };
      if (state.tool === 'measure' || state.tool === 'annotate') {
        const t = canvasTime(raster, e.clientX);
        if (state.tool === 'annotate') {
          const text = ($('markText').value || 'mark').trim().slice(0, 40);
          state.marks.push({ t, text });
          Lab.store.set('axon.marks.' + state.session.examId + '.' + state.session.seed, state.marks);
        } else if (!state.measureA) {
          state.measureA = t;
          Lab.toast('Measure start ' + t.toFixed(2) + ' s');
        } else {
          const dt = Math.abs(t - state.measureA) * 1000;
          Lab.toast(dt.toFixed(0) + ' ms');
          state.marks.push({ t: state.measureA, text: dt.toFixed(0) + ' ms' });
          state.measureA = null;
          Lab.store.set('axon.marks.' + state.session.examId + '.' + state.session.seed, state.marks);
        }
        drawReview();
      }
    });
    raster.addEventListener('pointermove', (e) => {
      if (!state.drag || state.tool !== 'pan' || !state.session) return;
      const r = raster.getBoundingClientRect();
      const dx = (e.clientX - state.drag.x) / r.width;
      state.viewStart = Math.max(0, Math.min(state.session.duration - state.viewSpan, state.drag.start - dx * state.viewSpan));
      drawReviewRaster();
      drawReviewLfp();
    });
    raster.addEventListener('pointerup', () => { state.drag = null; });
    raster.addEventListener('wheel', (e) => {
      if (!state.session || state.running) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 0.9 : 1.1;
      state.viewSpan = Math.max(0.4, Math.min(state.session.duration, state.viewSpan * factor));
      state.viewStart = Math.min(state.viewStart, state.session.duration - state.viewSpan);
      drawReview();
    }, { passive: false });

    window.addEventListener('resize', () => { if (state.running) return; if (state.session) drawReview(); else drawIdle(); });
  }

  function exportReport() {
    const s = state.session;
    if (!s) { Lab.toast('Review a run first'); return; }
    const lines = [
      'Axon Review run report',
      'Exam: ' + s.examName,
      'Seed: ' + s.seed,
      'Duration: ' + s.duration.toFixed(1) + ' s',
      'Sample decode: ' + s.hits + ' / ' + s.trials,
      'Quiet channels: ' + s.health.filter((h) => h.status === 'quiet').map((h) => h.id).join(', '),
      'Noisy channels: ' + s.health.filter((h) => h.status === 'noisy').map((h) => h.id).join(', '),
      'Sample throughput: ' + (s.sampleBps == null ? 'not a cursor run' : s.sampleBps.toFixed(2) + ' bits/s, simulated'),
      ''
    ];
    if (s.yieldSplit) lines.push('Yield early / late: ' + s.yieldSplit.early + ' / ' + s.yieldSplit.late, '');
    if (s.confusion) {
      lines.push('Confusion (intended rows):');
      lines.push('  ' + s.confusion.labels.join(' | '));
      s.confusion.labels.forEach((row) => {
        lines.push(row + '  ' + s.confusion.labels.map((col) => s.confusion.matrix[row][col]).join(' | '));
      });
      lines.push('');
    }
    lines.push('Trials:');
    s.decode.forEach((d) => lines.push(d.t.toFixed(2) + '  ' + d.intended + ' -> ' + d.predicted + (d.ok ? '' : '  miss')));
    if (state.marks.length) {
      lines.push('', 'Marks:');
      state.marks.forEach((m) => lines.push(m.t.toFixed(2) + '  ' + m.text));
    }
    const note = ($('note').value || '').trim();
    if (note) lines.push('', 'Notes:', note);
    lines.push('', 'Simulated session. Not a recording from a person or an implant.');
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'axon-' + s.examId + '-' + s.seed + '.txt';
    a.click();
    Lab.track('axon', 'exports');
  }

  function boot() {
    Lab.track('axon', 'visits');
    loadRuns();
    renderExamList();
    renderRuns();
    bind();
    renderDemo();
    if (state.demo) loadDemoStep();
    else if (state.runs.length) openRun(0);
    else drawIdle();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
