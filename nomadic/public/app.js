/* Nomadic traveler app. Town only. Messages only after both people accept. */
(function () {
  const STATES = ['Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming'];
  const TOWNS = {
    Oklahoma: 'Oklahoma City, Oklahoma',
    Arizona: 'Phoenix, Arizona',
    Texas: 'Amarillo, Texas',
    Colorado: 'Denver, Colorado',
    'New Mexico': 'Albuquerque, New Mexico',
    Kansas: 'Wichita, Kansas'
  };
  const SHELTERS = {
    Oklahoma: 'Oklahoma City Animal Welfare and local rescues. Call the shelter. Do not arrange a handoff with a stranger.',
    Arizona: 'Phoenix-area animal shelters and rescues. Use the shelter desk, not a private message.',
    default: 'Search for the city animal shelter or a known rescue. Do not meet someone from an app to pick up a dog.'
  };

  const SAMPLE = [
    { id: 's1', name: 'Martha', age: '60s', home: 'Oklahoma', town: 'Oklahoma City, Oklahoma', dog: true, note: 'Driving home to Tulsa tomorrow. Happy to talk about dog-friendly rest stops.', sample: true },
    { id: 's2', name: 'James', age: '50s', home: 'Oklahoma', town: 'Oklahoma City, Oklahoma', dog: false, note: 'Here for two nights. Looking for a public coffee shop conversation, not a campsite visit.', sample: true },
    { id: 's3', name: 'Luis', age: '40s', home: 'Texas', town: 'Oklahoma City, Oklahoma', dog: true, note: 'Traveling with a rescue dog. Glad to share which parks allow dogs.', sample: true },
    { id: 's4', name: 'Pat', age: '50s', home: 'Kansas', town: 'Oklahoma City, Oklahoma', dog: false, note: 'Passing through on the way to Colorado.', sample: true },
    { id: 's5', name: 'Elena', age: '30s', home: 'Oklahoma', town: 'Oklahoma City, Oklahoma', dog: false, note: 'Local for the week. Prefer messages first, then a daytime meetup downtown.', sample: true },
    { id: 's6', name: 'Robert', age: '60s', home: 'Arizona', town: 'Oklahoma City, Oklahoma', dog: true, note: 'Snowbird route. I keep to public places.', sample: true },
    { id: 's7', name: 'Nina', age: '40s', home: 'Colorado', town: 'Oklahoma City, Oklahoma', dog: false, note: 'Overnight stop only.', sample: true },
    { id: 's8', name: 'Carl', age: '50s', home: 'Oklahoma', town: 'Oklahoma City, Oklahoma', dog: true, note: 'Happy to point people to the city shelter if they want to adopt the right way.', sample: true },
    { id: 'a1', name: 'June', age: '60s', home: 'Arizona', town: 'Phoenix, Arizona', dog: true, note: 'Winter traveler. Public meetups only.', sample: true },
    { id: 'a2', name: 'Sam', age: '50s', home: 'Arizona', town: 'Phoenix, Arizona', dog: false, note: 'Here through January.', sample: true },
    { id: 't1', name: 'Owen', age: '40s', home: 'Texas', town: 'Amarillo, Texas', dog: false, note: 'Overnight on I-40.', sample: true },
    { id: 'c1', name: 'Beth', age: '50s', home: 'Colorado', town: 'Denver, Colorado', dog: true, note: 'Weekend traveler with a dog.', sample: true },
    { id: 'n1', name: 'Hugo', age: '30s', home: 'New Mexico', town: 'Albuquerque, New Mexico', dog: false, note: 'Passing through.', sample: true },
    { id: 'k1', name: 'Donna', age: '60s', home: 'Kansas', town: 'Wichita, Kansas', dog: false, note: 'Glad to share a public lunch spot.', sample: true }
  ];

  const $ = (id) => document.getElementById(id);
  const storeKey = 'nomadic.demo';

  const state = load() || {
    screen: 'welcome',
    agreed: false,
    profile: null,
    town: '',
    stateName: '',
    locationMode: '',
    filter: 'all',
    large: true,
    live: false,
    token: '',
    travelerId: '',
    livePeople: [],
    outgoing: [],
    incoming: ['s2'],
    connected: [],
    blocked: [],
    reports: [],
    threads: {}
  };

  function load() {
    try { return JSON.parse(localStorage.getItem(storeKey) || 'null'); } catch (e) { return null; }
  }
  function save() { localStorage.setItem(storeKey, JSON.stringify(state)); }

  async function api(path, options) {
    const headers = { 'content-type': 'application/json' };
    if (state.token) headers.authorization = 'Bearer ' + state.token;
    const res = await fetch(path, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Please try again.');
    return data;
  }

  function show(name) {
    state.screen = name;
    ['welcome','rules','profile','place','nearby','requests','messages','safety'].forEach((id) => {
      $(id).classList.toggle('hidden', id !== name);
    });
    const inApp = ['nearby','requests','messages','safety'].includes(name);
    $('nav').classList.toggle('hidden', !inApp);
    document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('on', b.dataset.go === name));
    if (name === 'nearby') renderNearby();
    if (name === 'requests') renderRequests();
    if (name === 'messages') renderThreads();
    if (name === 'safety') renderBlocked();
    save();
  }

  function person(id) {
    return SAMPLE.find((p) => p.id === id) || (state.livePeople || []).find((p) => p.id === id);
  }
  function visible(p) {
    if (!p || state.blocked.includes(p.id)) return false;
    if (p.town !== state.town) return false;
    if (state.filter === 'home') return p.home === state.stateName;
    if (state.filter === 'dog') return p.dog;
    return true;
  }

  function card(p, actions) {
    const el = document.createElement('article');
    el.className = 'card person';
    const title = document.createElement('h2');
    title.textContent = p.name + ', ' + p.age;
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = 'From ' + p.home + ' · Now in ' + p.town;
    const note = document.createElement('p');
    note.textContent = p.note;
    el.append(title, meta);
    if (p.sample) {
      const sample = document.createElement('span');
      sample.className = 'tag';
      sample.textContent = 'Sample traveler';
      el.append(sample);
    }
    if (p.dog) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = 'Traveling with a dog';
      el.append(tag);
    }
    el.append(note);
    actions.forEach((node) => el.append(node));
    return el;
  }

  function button(label, cls, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn' + (cls ? ' ' + cls : '');
    b.textContent = label;
    b.onclick = fn;
    return b;
  }

  async function refreshLive() {
    if (!state.live || !state.token || !state.town) return;
    const nearby = await api('/api/nearby?town=' + encodeURIComponent(state.town));
    const social = await api('/api/requests');
    state.livePeople = nearby.people || [];
    state.incomingLive = social.incoming || [];
    state.outgoingLive = social.outgoing || [];
    state.connectedLive = social.connected || [];
    save();
  }

  function renderNearby() {
    const draw = () => {
      $('townLabel').textContent = state.town || 'your town';
      $('nearbyLead').textContent = state.live
        ? 'These are travelers who checked in to this town, plus labeled sample travelers. Nomadic shows the town only, never a parking spot or a live pin.'
        : (state.stateName === 'Oklahoma'
          ? 'You are in Oklahoma. These sample travelers are in the same town. Nomadic does not show who is parked next to you.'
          : 'These sample travelers are in the same town. Nomadic shows the town only, never a parking spot or a live pin.');
      $('shelterText').textContent = SHELTERS[state.stateName] || SHELTERS.default;
      $('shelterCard').classList.toggle('hidden', !(state.profile && state.profile.rescue));
      const box = $('people');
      box.innerHTML = '';
      const live = (state.livePeople || []).filter(visible);
      const samples = SAMPLE.filter(visible);
      const list = live.concat(samples);
      if (!list.length) {
        const empty = document.createElement('p');
        empty.textContent = 'No travelers match this filter in this town yet.';
        box.append(empty);
        return;
      }
      list.forEach((p) => {
        const actions = [];
        const connected = p.sample ? state.connected.includes(p.id) : (state.connectedLive || []).some((c) => c.id === p.id);
        const waiting = p.sample ? state.outgoing.includes(p.id) : (state.outgoingLive || []).some((c) => c.id === p.id);
        if (connected) {
          actions.push(button('Open messages', 'primary', () => openThread(p.id)));
        } else if (waiting) {
          const wait = document.createElement('p');
          wait.className = 'hint';
          wait.textContent = 'Request sent. They cannot message you unless they accept.';
          actions.push(wait);
          if (p.sample) actions.push(button('Demo: sample traveler accepts', '', () => { sampleAccept(p.id); renderNearby(); }));
        } else {
          actions.push(button('Ask to connect', 'primary', () => ask(p.id)));
        }
        actions.push(button('Report or block', 'danger', () => report(p.id)));
        box.append(card(p, actions));
      });
    };
    if (state.live) refreshLive().then(draw).catch((err) => { $('nearbyLead').textContent = err.message; });
    else draw();
  }

  async function ask(id) {
    const p = person(id);
    if (p && !p.sample && state.live) {
      try {
        await api('/api/requests', { method: 'POST', body: JSON.stringify({ toId: id }) });
        await refreshLive();
        renderNearby();
      } catch (err) { alert(err.message); }
      return;
    }
    if (!state.outgoing.includes(id)) state.outgoing.push(id);
    save();
    renderNearby();
  }

  function sampleAccept(id) {
    state.outgoing = state.outgoing.filter((x) => x !== id);
    if (!state.connected.includes(id)) state.connected.push(id);
    if (!state.threads[id]) {
      state.threads[id] = [{ me: false, text: 'Thanks for connecting. If we meet, let’s use a public place in town.' }];
    }
    save();
  }

  async function report(id) {
    const reason = prompt('Why are you reporting this person? For example: creepy, asked for my location, asked for money.');
    if (reason == null) return;
    state.reports.push({ id, reason: String(reason).slice(0, 140), at: Date.now() });
    await block(id);
  }

  async function block(id) {
    const p = person(id);
    if (p && !p.sample && state.live) {
      try { await api('/api/blocks', { method: 'POST', body: JSON.stringify({ id, reason: 'blocked' }) }); }
      catch (err) { alert(err.message); return; }
    }
    if (!state.blocked.includes(id)) state.blocked.push(id);
    state.connected = state.connected.filter((x) => x !== id);
    state.outgoing = state.outgoing.filter((x) => x !== id);
    state.incoming = state.incoming.filter((x) => x !== id);
    delete state.threads[id];
    save();
    show(state.screen === 'messages' ? 'messages' : 'nearby');
  }

  function renderRequests() {
    const draw = () => {
      const incoming = $('incoming');
      const outgoing = $('outgoing');
      incoming.innerHTML = '';
      outgoing.innerHTML = '';
      const liveIn = state.incomingLive || [];
      const ins = state.incoming.filter((id) => !state.blocked.includes(id)).map(person).filter(Boolean);
      if (!ins.length && !liveIn.length) incoming.innerHTML = '<p>No requests waiting.</p>';
      liveIn.forEach((p) => {
        incoming.append(card(p, [
          button('Accept', 'primary', async () => {
            try {
              await api('/api/requests/' + p.requestId + '/accept', { method: 'POST', body: '{}' });
              await refreshLive();
              renderRequests();
            } catch (err) { alert(err.message); }
          }),
          button('Decline', '', async () => {
            try {
              await api('/api/requests/' + p.requestId + '/decline', { method: 'POST', body: '{}' });
              await refreshLive();
              renderRequests();
            } catch (err) { alert(err.message); }
          }),
          button('Report or block', 'danger', () => report(p.id))
        ]));
      });
      ins.forEach((p) => {
        incoming.append(card(p, [
          button('Accept', 'primary', () => {
            state.incoming = state.incoming.filter((x) => x !== p.id);
            if (!state.connected.includes(p.id)) state.connected.push(p.id);
            if (!state.threads[p.id]) state.threads[p.id] = [{ me: false, text: 'Glad you accepted. Happy to keep this to messages for now.' }];
            save();
            renderRequests();
          }),
          button('Decline', '', () => {
            state.incoming = state.incoming.filter((x) => x !== p.id);
            save();
            renderRequests();
          }),
          button('Report or block', 'danger', () => report(p.id))
        ]));
      });
      const liveOut = state.outgoingLive || [];
      const outs = state.outgoing.filter((id) => !state.blocked.includes(id)).map(person).filter(Boolean);
      if (!outs.length && !liveOut.length) outgoing.innerHTML = '<p>You have no requests waiting on someone else.</p>';
      liveOut.forEach((p) => outgoing.append(card(p, [])));
      outs.forEach((p) => outgoing.append(card(p, [
        button('Demo: sample traveler accepts', 'primary', () => { sampleAccept(p.id); renderRequests(); })
      ])));
    };
    if (state.live) refreshLive().then(draw).catch((err) => { $('incoming').textContent = err.message; });
    else draw();
  }

  function renderThreads() {
    const draw = () => {
      $('thread').classList.add('hidden');
      const box = $('threads');
      box.innerHTML = '';
      const ids = state.connected.filter((id) => !state.blocked.includes(id));
      const live = (state.connectedLive || []).filter((p) => !state.blocked.includes(p.id));
      if (!ids.length && !live.length) {
        box.innerHTML = '<p>No messages yet. Connect with someone first.</p>';
        return;
      }
      live.forEach((p) => box.append(card(p, [button('Open messages', 'primary', () => openThread(p.id))])));
      ids.forEach((id) => {
        const p = person(id);
        if (!p) return;
        box.append(card(p, [button('Open messages', 'primary', () => openThread(id))]));
      });
    };
    if (state.live) refreshLive().then(draw).catch((err) => { $('threads').textContent = err.message; });
    else draw();
  }

  async function openThread(id) {
    const p = person(id);
    const liveConnected = (state.connectedLive || []).some((c) => c.id === id);
    if (!p || state.blocked.includes(id)) return;
    if (p.sample && !state.connected.includes(id)) return;
    if (!p.sample && !liveConnected) return;
    show('messages');
    $('threads').innerHTML = '';
    $('thread').classList.remove('hidden');
    $('threadName').textContent = p.name + (p.sample ? ' (sample)' : '');
    $('threadBlock').onclick = () => block(id);
    const log = $('threadLog');
    log.innerHTML = '';
    let messages = state.threads[id] || [];
    if (!p.sample && state.live) {
      try {
        const data = await api('/api/threads/' + id);
        messages = data.messages || [];
      } catch (err) {
        alert(err.message);
        return;
      }
    }
    messages.forEach((m) => {
      const div = document.createElement('div');
      div.className = 'msg' + (m.me ? ' me' : '');
      div.textContent = m.text;
      log.append(div);
    });
    $('sendBtn').onclick = async () => {
      const text = $('draft').value.trim().slice(0, 280);
      if (!text) return;
      if (!p.sample && state.live) {
        try {
          await api('/api/threads/' + id, { method: 'POST', body: JSON.stringify({ text }) });
          $('draft').value = '';
          openThread(id);
        } catch (err) { alert(err.message); }
        return;
      }
      if (!state.threads[id]) state.threads[id] = [];
      state.threads[id].push({ me: true, text });
      $('draft').value = '';
      save();
      openThread(id);
    };
  }

  async function renderBlocked() {
    const box = $('blocked');
    box.innerHTML = '';
    let names = state.blocked.map((id) => {
      const p = person(id);
      return (p ? p.name : 'Traveler') + ' is blocked and cannot contact you.';
    });
    if (state.live && state.token) {
      try {
        const data = await api('/api/blocks');
        names = (data.people || []).map((p) => p.name + ' is blocked and cannot contact you.').concat(
          state.blocked.filter((id) => String(id).startsWith('s') || String(id).length < 8).map((id) => {
            const p = person(id);
            return (p ? p.name : 'Traveler') + ' is blocked and cannot contact you.';
          })
        );
      } catch (err) {
        box.textContent = err.message;
        return;
      }
    }
    if (!names.length) {
      box.innerHTML = '<p>You have not blocked anyone.</p>';
      return;
    }
    names.forEach((text) => {
      const row = document.createElement('p');
      row.textContent = text;
      box.append(row);
    });
  }

  function fillStates() {
    ['home', 'state'].forEach((id) => {
      const sel = $(id);
      sel.innerHTML = '';
      STATES.forEach((name) => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        if (name === 'Oklahoma') opt.selected = true;
        sel.append(opt);
      });
    });
  }

  async function setPlace(stateName, mode) {
    state.stateName = stateName;
    state.town = TOWNS[stateName] || (stateName + ', town hidden');
    state.locationMode = mode;
    if (state.live && state.token) {
      try {
        await api('/api/me', { method: 'PUT', body: JSON.stringify({ town: state.town, stateName }) });
      } catch (err) {
        alert(err.message);
        return;
      }
    }
    save();
    show('nearby');
  }

  function nearestState(lat, lon) {
    if (lat > 33.5 && lat < 37.1 && lon > -100.1 && lon < -94.3) return 'Oklahoma';
    if (lat > 31.2 && lat < 37.1 && lon > -114.9 && lon < -109.0) return 'Arizona';
    if (lat > 34.5 && lat < 36.6 && lon > -103.1 && lon < -99.9) return 'Texas';
    if (lat > 36.9 && lat < 41.1 && lon > -109.1 && lon < -102.0) return 'Colorado';
    return '';
  }

  async function detectLive() {
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      state.live = !!(data && data.live);
    } catch (e) {
      state.live = false;
    }
    const lead = $('welcomeLead');
    if (lead && state.live) {
      lead.textContent = 'Nomadic is for people on the road. If you are driving through Oklahoma, you can see travelers who checked in to the same town. You will see the town, not a campsite, a parking spot, or a live pin.';
    }
  }

  function bind() {
    fillStates();
    document.body.classList.toggle('large', state.large !== false);
    $('largeType').checked = state.large !== false;
    $('startBtn').onclick = () => show(state.agreed ? (state.profile ? (state.town ? 'nearby' : 'place') : 'profile') : 'rules');
    $('rulesBtn').onclick = () => {
      if (!$('agree').checked) { alert('Please confirm that you understand.'); return; }
      state.agreed = true;
      show('profile');
    };
    $('profileBtn').onclick = async () => {
      const name = $('name').value.trim().slice(0, 24);
      if (!name) { alert('Please enter a first name.'); return; }
      state.profile = { name, age: $('age').value, home: $('home').value, dog: $('dog').checked, rescue: $('rescue').checked };
      if (state.live) {
        try {
          const session = await api('/api/session', { method: 'POST', body: JSON.stringify(state.profile) });
          state.token = session.token;
          state.travelerId = session.id;
        } catch (err) {
          alert(err.message);
          return;
        }
      }
      save();
      show('place');
    };
    $('stateBtn').onclick = () => setPlace($('state').value, 'chosen');
    $('locateBtn').onclick = () => {
      if (!navigator.geolocation) {
        $('locateHint').textContent = 'This browser cannot share location. Please choose a state.';
        return;
      }
      $('locateHint').textContent = 'Waiting for permission…';
      navigator.geolocation.getCurrentPosition((pos) => {
        const found = nearestState(pos.coords.latitude, pos.coords.longitude);
        if (!found) {
          $('locateHint').textContent = 'Location allowed, but this app only has towns in a few states. Please choose a state.';
          return;
        }
        setPlace(found, 'approximate');
      }, () => {
        $('locateHint').textContent = 'Location was not shared. Please choose a state.';
      }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 0 });
    };
    $('filter').onchange = () => { state.filter = $('filter').value; save(); renderNearby(); };
    $('largeType').onchange = () => {
      state.large = $('largeType').checked;
      document.body.classList.toggle('large', state.large);
      save();
    };
    $('backThreads').onclick = () => renderThreads();
    $('resetBtn').onclick = () => {
      localStorage.removeItem(storeKey);
      location.reload();
    };
    document.querySelectorAll('.nav button').forEach((b) => b.onclick = () => show(b.dataset.go));

    if (state.profile) {
      $('name').value = state.profile.name || '';
      $('age').value = state.profile.age || '50s';
      $('home').value = state.profile.home || 'Oklahoma';
      $('dog').checked = !!state.profile.dog;
      $('rescue').checked = !!state.profile.rescue;
    }
    if (state.town && state.agreed && state.profile) show('nearby');
    else show('welcome');
  }

  detectLive().then(bind);
})();
