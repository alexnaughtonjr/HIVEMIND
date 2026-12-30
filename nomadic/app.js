/* Nomadic traveler demo. Sample people only. Location stays approximate and on this device. */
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
    { id: 's1', name: 'Martha', age: '60s', home: 'Oklahoma', town: 'Oklahoma City, Oklahoma', dog: true, note: 'Driving home to Tulsa tomorrow. Happy to talk about dog-friendly rest stops.' },
    { id: 's2', name: 'James', age: '50s', home: 'Oklahoma', town: 'Oklahoma City, Oklahoma', dog: false, note: 'Here for two nights. Looking for a public coffee shop conversation, not a campsite visit.' },
    { id: 's3', name: 'Luis', age: '40s', home: 'Texas', town: 'Oklahoma City, Oklahoma', dog: true, note: 'Traveling with a rescue dog. Glad to share which parks allow dogs.' },
    { id: 's4', name: 'Pat', age: '50s', home: 'Kansas', town: 'Oklahoma City, Oklahoma', dog: false, note: 'Passing through on the way to Colorado.' },
    { id: 's5', name: 'Elena', age: '30s', home: 'Oklahoma', town: 'Oklahoma City, Oklahoma', dog: false, note: 'Local for the week. Prefer messages first, then a daytime meetup downtown.' },
    { id: 's6', name: 'Robert', age: '60s', home: 'Arizona', town: 'Oklahoma City, Oklahoma', dog: true, note: 'Snowbird route. I keep to public places.' },
    { id: 's7', name: 'Nina', age: '40s', home: 'Colorado', town: 'Oklahoma City, Oklahoma', dog: false, note: 'Overnight stop only.' },
    { id: 's8', name: 'Carl', age: '50s', home: 'Oklahoma', town: 'Oklahoma City, Oklahoma', dog: true, note: 'Happy to point people to the city shelter if they want to adopt the right way.' },
    { id: 'a1', name: 'June', age: '60s', home: 'Arizona', town: 'Phoenix, Arizona', dog: true, note: 'Winter traveler. Public meetups only.' },
    { id: 'a2', name: 'Sam', age: '50s', home: 'Arizona', town: 'Phoenix, Arizona', dog: false, note: 'Here through January.' },
    { id: 't1', name: 'Owen', age: '40s', home: 'Texas', town: 'Amarillo, Texas', dog: false, note: 'Overnight on I-40.' },
    { id: 'c1', name: 'Beth', age: '50s', home: 'Colorado', town: 'Denver, Colorado', dog: true, note: 'Weekend traveler with a dog.' },
    { id: 'n1', name: 'Hugo', age: '30s', home: 'New Mexico', town: 'Albuquerque, New Mexico', dog: false, note: 'Passing through.' },
    { id: 'k1', name: 'Donna', age: '60s', home: 'Kansas', town: 'Wichita, Kansas', dog: false, note: 'Glad to share a public lunch spot.' }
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

  function person(id) { return SAMPLE.find((p) => p.id === id); }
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

  function renderNearby() {
    $('townLabel').textContent = state.town || 'your town';
    const local = state.stateName === 'Oklahoma'
      ? 'You are in Oklahoma. These sample travelers are in the same town. Nomadic does not show who is parked next to you.'
      : 'These sample travelers are in the same town. Nomadic shows the town only, never a parking spot or a live pin.';
    $('nearbyLead').textContent = local;
    $('shelterText').textContent = SHELTERS[state.stateName] || SHELTERS.default;
    $('shelterCard').classList.toggle('hidden', !(state.profile && state.profile.rescue));
    const box = $('people');
    box.innerHTML = '';
    const list = SAMPLE.filter(visible);
    if (!list.length) {
      const empty = document.createElement('p');
      empty.textContent = 'No sample travelers match this filter in this town.';
      box.append(empty);
      return;
    }
    list.forEach((p) => {
      const actions = [];
      if (state.connected.includes(p.id)) {
        actions.push(button('Open messages', 'primary', () => openThread(p.id)));
      } else if (state.outgoing.includes(p.id)) {
        const wait = document.createElement('p');
        wait.className = 'hint';
        wait.textContent = 'Request sent. They cannot message you unless they accept.';
        actions.push(wait);
        actions.push(button('Demo: sample traveler accepts', '', () => { sampleAccept(p.id); renderNearby(); }));
      } else {
        actions.push(button('Ask to connect', 'primary', () => ask(p.id)));
      }
      actions.push(button('Report or block', 'danger', () => report(p.id)));
      box.append(card(p, actions));
    });
  }

  function ask(id) {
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

  function report(id) {
    const reason = prompt('Why are you reporting this person? For example: creepy, asked for my location, asked for money.');
    if (reason == null) return;
    state.reports.push({ id, reason: String(reason).slice(0, 140), at: Date.now() });
    block(id);
  }

  function block(id) {
    if (!state.blocked.includes(id)) state.blocked.push(id);
    state.connected = state.connected.filter((x) => x !== id);
    state.outgoing = state.outgoing.filter((x) => x !== id);
    state.incoming = state.incoming.filter((x) => x !== id);
    delete state.threads[id];
    save();
    show(state.screen === 'messages' ? 'messages' : 'nearby');
  }

  function renderRequests() {
    const incoming = $('incoming');
    const outgoing = $('outgoing');
    incoming.innerHTML = '';
    outgoing.innerHTML = '';
    const ins = state.incoming.filter((id) => !state.blocked.includes(id)).map(person).filter(Boolean);
    if (!ins.length) incoming.innerHTML = '<p>No requests waiting.</p>';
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
    const outs = state.outgoing.filter((id) => !state.blocked.includes(id)).map(person).filter(Boolean);
    if (!outs.length) outgoing.innerHTML = '<p>You have no requests waiting on someone else.</p>';
    outs.forEach((p) => outgoing.append(card(p, [
      button('Demo: sample traveler accepts', 'primary', () => { sampleAccept(p.id); renderRequests(); })
    ])));
  }

  function renderThreads() {
    $('thread').classList.add('hidden');
    const box = $('threads');
    box.innerHTML = '';
    const ids = state.connected.filter((id) => !state.blocked.includes(id));
    if (!ids.length) {
      box.innerHTML = '<p>No messages yet. Connect with someone first.</p>';
      return;
    }
    ids.forEach((id) => {
      const p = person(id);
      if (!p) return;
      box.append(card(p, [button('Open messages', 'primary', () => openThread(id))]));
    });
  }

  function openThread(id) {
    const p = person(id);
    if (!p || !state.connected.includes(id) || state.blocked.includes(id)) return;
    show('messages');
    $('threads').innerHTML = '';
    $('thread').classList.remove('hidden');
    $('threadName').textContent = p.name;
    $('threadBlock').onclick = () => block(id);
    const log = $('threadLog');
    log.innerHTML = '';
    (state.threads[id] || []).forEach((m) => {
      const div = document.createElement('div');
      div.className = 'msg' + (m.me ? ' me' : '');
      div.textContent = m.text;
      log.append(div);
    });
    $('sendBtn').onclick = () => {
      const text = $('draft').value.trim().slice(0, 280);
      if (!text) return;
      if (!state.threads[id]) state.threads[id] = [];
      state.threads[id].push({ me: true, text });
      $('draft').value = '';
      save();
      openThread(id);
    };
  }

  function renderBlocked() {
    const box = $('blocked');
    box.innerHTML = '';
    if (!state.blocked.length) {
      box.innerHTML = '<p>You have not blocked anyone.</p>';
      return;
    }
    state.blocked.forEach((id) => {
      const p = person(id);
      const row = document.createElement('p');
      row.textContent = (p ? p.name : 'Traveler') + ' is blocked and cannot contact you in this demo.';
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

  function setPlace(stateName, mode) {
    state.stateName = stateName;
    state.town = TOWNS[stateName] || (stateName + ', town hidden');
    state.locationMode = mode;
    save();
    show('nearby');
  }

  function nearestState(lat, lon) {
    // Coarse demo map: pick a sample town from a rough box. Never store the coordinates.
    if (lat > 33.5 && lat < 37.1 && lon > -100.1 && lon < -94.3) return 'Oklahoma';
    if (lat > 31.2 && lat < 37.1 && lon > -114.9 && lon < -109.0) return 'Arizona';
    if (lat > 34.5 && lat < 36.6 && lon > -103.1 && lon < -99.9) return 'Texas';
    if (lat > 36.9 && lat < 41.1 && lon > -109.1 && lon < -102.0) return 'Colorado';
    return '';
  }

  function bind() {
    fillStates();
    document.body.classList.toggle('large', state.large !== false);
    $('largeType').checked = state.large !== false;
    $('startBtn').onclick = () => show(state.agreed ? (state.profile ? (state.town ? 'nearby' : 'place') : 'profile') : 'rules');
    $('rulesBtn').onclick = () => {
      if (!$('agree').checked) { alert('Please confirm you understand the safety notes.'); return; }
      state.agreed = true;
      show('profile');
    };
    $('profileBtn').onclick = () => {
      const name = $('name').value.trim().slice(0, 24);
      if (!name) { alert('Please enter a first name.'); return; }
      state.profile = { name, age: $('age').value, home: $('home').value, dog: $('dog').checked, rescue: $('rescue').checked };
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
        // Drop the precise reading immediately.
        if (!found) {
          $('locateHint').textContent = 'Location allowed, but this demo only has sample towns in a few states. Please choose a state.';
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

  bind();
})();
