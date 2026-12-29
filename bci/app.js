/* Axon Review bench: simulate an exam, then review the array session. */
(function () {
  const $ = (id) => document.getElementById(id);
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
    drag: null
  };

  const raster = $('raster');
  const lfp = $('lfp');
  const arrayCanvas = $('arrayCanvas');
  const taskCanvas = $('taskCanvas');
  let raf = 0;
  let lastTs = 0;
  let cursor = { x: 0, y: 0 };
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
        drawIdle();
      };
      box.append(b);
    });
    $('examSummary').textContent = exam().summary;
  }

  function renderRuns() {
    const box = $('runList');
    box.innerHTML = '';
    if (!state.runs.length) {
      box.innerHTML = '<p class="small muted" style="padding:0 12px 12px">No runs yet. Simulate an exam to review it here.</p>';
      return;
    }
    state.runs.forEach((run, i) => {
      const b = document.createElement('button');
      b.className = 'run' + (i === state.selected ? ' on' : '');
      b.type = 'button';
      b.innerHTML = '<b></b><span></span>';
      b.querySelector('b').textContent = run.examName;
      b.querySelector('span').textContent = run.hits + '/' + run.trials + ' sample hits · seed ' + run.seed;
      b.onclick = () => openRun(i);
      box.append(b);
    });
  }

  function openRun(i) {
    state.selected = i;
    state.session = state.runs[i];
    state.viewStart = 0;
    state.viewSpan = Math.min(4, state.session.duration);
    state.marks = Lab.store.get('axon.marks.' + state.session.examId + '.' + state.session.seed, []) || [];
    $('note').value = Lab.store.get('axon.note.' + state.session.examId + '.' + state.session.seed, '') || '';
    renderRuns();
    drawReview();
    Lab.track('axon', 'reviews');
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
      if (health) v = health[chan.i].status === 'quiet' ? 0.08 : 0.7;
      const g = Math.round(36 + v * 200);
      ctx.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')';
      ctx.fillRect(x + 2, y + 2, cw - 4, ch - 4);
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
      const idx = live && live.cue ? live.cue.idx % 4 : 0;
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
      const dir = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], go: [0, 0], 'no-go': [0, 0] }[live.cue.cue];
      if (dir) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + dir[0] * 46, cy + dir[1] * 36);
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

  function drawLfpLive(t, live) {
    const { ctx, w, h } = fitCanvas(lfp);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const ids = [2, 5, 18, 21, 37, 42];
    ids.forEach((id, row) => {
      const y0 = (row + 0.5) * (h / ids.length);
      ctx.strokeStyle = id === state.channel ? '#ffffff' : '#8a8a8a';
      ctx.beginPath();
      for (let x = 0; x < w; x++) {
        const tt = t - (w - x) / 180;
        const amp = live && live.rates ? (live.rates[id] - 8) * 0.4 : 4;
        const y = y0 + Math.sin(tt * 14 + id) * (6 + amp) * state.gain + Math.sin(tt * 40) * 2;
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
    r.ctx.fillText('Run a simulation to fill the raster.', 16, 28);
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
    for (let i = 0; i < AxonSim.N; i++) {
      const y = i * rowH;
      if (i === state.channel) {
        ctx.fillStyle = '#1a1a1a';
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
      ctx.strokeStyle = '#ffffff';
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

  function fillMeta() {
    const s = state.session;
    $('meta').innerHTML = '';
    if (!s) return;
    [
      ['Exam', s.examName],
      ['Seed', String(s.seed)],
      ['Duration', s.duration.toFixed(1) + ' s'],
      ['Channels', String(AxonSim.N)],
      ['Sample decode', s.hits + ' / ' + s.trials],
      ['Quiet channels', String(s.quiet == null ? s.health.filter((h) => h.status !== 'ok').length : s.quiet)],
      ['Sample throughput', s.sampleBps == null ? '—' : s.sampleBps.toFixed(2) + ' bits/s'],
      ['Selected', AxonSim.CHANNELS[state.channel].id],
      ['Window', state.viewStart.toFixed(2) + '–' + (state.viewStart + state.viewSpan).toFixed(2) + ' s']
    ].forEach(([k, v]) => {
      const row = document.createElement('div');
      row.className = 'meta-row';
      row.innerHTML = '<span></span><b></b>';
      row.firstChild.textContent = k;
      row.lastChild.textContent = v;
      $('meta').append(row);
    });
    $('trialList').innerHTML = '';
    s.decode.forEach((d) => {
      const li = document.createElement('li');
      li.textContent = d.t.toFixed(1) + ' s · ' + d.intended + ' → ' + d.predicted + (d.acquireS ? ' · ' + d.acquireS.toFixed(2) + ' s' : '') + (d.ok ? '' : ' · miss');
      $('trialList').append(li);
    });
    $('healthList').innerHTML = '';
    s.health.filter((h) => h.status !== 'ok').forEach((h) => {
      const li = document.createElement('li');
      li.textContent = h.id + ' quiet · rms ' + h.rms.toFixed(1);
      $('healthList').append(li);
    });
    if (!$('healthList').children.length) {
      const li = document.createElement('li');
      li.textContent = 'No quiet channels on this run.';
      $('healthList').append(li);
    }
    $('markList').innerHTML = '';
    state.marks.forEach((m) => {
      const li = document.createElement('li');
      li.textContent = m.t.toFixed(2) + ' s · ' + m.text;
      $('markList').append(li);
    });
    $('clock').textContent = 'review';
    $('cueRead').textContent = s.examName;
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
    drawLfpLive(state.t, live);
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
      drawIdle();
      return;
    }
    const session = AxonSim.simulateExam(state.examId, state.seed);
    session.when = new Date().toISOString();
    state.runs.unshift(session);
    state.runs = state.runs.slice(0, 12);
    saveRuns();
    openRun(0);
    Lab.toast(session.examName + ' simulation saved to the worklist');
  }

  function canvasTime(canvas, clientX) {
    const r = canvas.getBoundingClientRect();
    const x = (clientX - r.left) / r.width;
    return state.viewStart + x * state.viewSpan;
  }

  function bind() {
    $('runBtn').onclick = () => { if (state.running) stopSim(false); else startSim(); };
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
        if (!state.running) drawReview();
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
      'Quiet channels: ' + s.health.filter((h) => h.status !== 'ok').map((h) => h.id).join(', '),
      'Sample throughput: ' + (s.sampleBps == null ? 'not a cursor run' : s.sampleBps.toFixed(2) + ' bits/s, simulated'),
      '',
      'Trials:'
    ];
    s.decode.forEach((d) => lines.push(d.t.toFixed(2) + '  ' + d.intended + ' -> ' + d.predicted));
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
    if (state.runs.length) openRun(0);
    else drawIdle();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
