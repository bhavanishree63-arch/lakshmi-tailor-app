// BHAVANISHREE TAILORING SHOP — built-in Tamil keyboard (Tamil99 layout)
//
// • Opens automatically in Tamil whenever a text box is tapped.
// • The user can switch to English (ABC), symbols, or to the phone's own
//   keyboard (e.g. Desh Tamil Keyboard) — the choice is remembered.
// • Works offline; no outside files. Numeric fields (measurements, phone)
//   keep the normal number keypad.
// • On a computer, a physical keyboard also types Tamil99 while the Tamil
//   layer is active.
(function () {
  'use strict';

  var SETTING_KEY = 'keyboardMode';          // 'builtin' (default) | 'device'

  // ---------------- Tamil99 data ----------------
  // Rows follow the Tamil99 key positions of a QWERTY keyboard.
  var TAMIL = {
    q: 'ஆ', w: 'ஈ', e: 'ஊ', r: 'ஐ', t: 'ஏ', y: 'ள', u: 'ற', i: 'ன', o: 'ட', p: 'ண', '[': 'ச', ']': 'ஞ',
    a: 'அ', s: 'இ', d: 'உ', f: '\u0BCD', g: 'எ', h: 'க', j: 'ப', k: 'ம', l: 'த', ';': 'ந', "'": 'ய',
    z: 'ஔ', x: 'ஓ', c: 'ஒ', v: 'வ', b: 'ங', n: 'ல', m: 'ர', '/': 'ழ'
  };
  // Shift: Grantha letters and aytham; every other key keeps its base letter.
  var TAMIL_SHIFT = { q: 'ஸ', w: 'ஜ', e: 'ஷ', r: 'ஹ', t: 'க்ஷ', y: 'ஸ்ரீ', a: 'ஃ' };

  var ROWS_TAMIL = [
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', '[', ']'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', "'"],
    ['z', 'x', 'c', 'v', 'b', 'n', 'm', '/']
  ];
  var ROWS_ENGLISH = [
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
    ['z', 'x', 'c', 'v', 'b', 'n', 'm']
  ];
  var ROWS_SYMBOLS = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['-', '/', ':', ';', '(', ')', '₹', '&', '@', '"'],
    ['.', ',', '?', '!', "'", '%', '+', '=', '#']
  ];

  var VOWEL_SIGN = {
    'அ': '', 'ஆ': '\u0BBE', 'இ': '\u0BBF', 'ஈ': '\u0BC0', 'உ': '\u0BC1', 'ஊ': '\u0BC2',
    'எ': '\u0BC6', 'ஏ': '\u0BC7', 'ஐ': '\u0BC8', 'ஒ': '\u0BCA', 'ஓ': '\u0BCB', 'ஔ': '\u0BCC'
  };
  // Tamil99 auto-pulli: same hard consonant twice, or a nasal + its hard consonant.
  var PAIRS = { 'க': 'க', 'ங': 'க', 'ச': 'ச', 'ஞ': 'ச', 'ட': 'ட', 'ண': 'ட', 'த': 'த', 'ந': 'த', 'ப': 'ப', 'ம': 'ப', 'ற': 'ற', 'ன': 'ற' };
  var PULLI = '\u0BCD';

  function isConsonant(c) {
    return !!c && c >= '\u0B95' && c <= '\u0BB9';
  }

  // Pure helper (also used for testing): what text should be inserted for a Tamil99 key,
  // and how many characters before the caret it replaces.
  function tamilInsert(prevChar, ch) {
    if (Object.prototype.hasOwnProperty.call(VOWEL_SIGN, ch)) {
      if (isConsonant(prevChar)) return { text: VOWEL_SIGN[ch] };   // consonant + vowel → vowel sign
      return { text: ch };
    }
    if (isConsonant(prevChar) && isConsonant(ch) && PAIRS[prevChar] === ch) {
      return { text: PULLI + ch };                                  // க + க → க்க
    }
    return { text: ch };
  }

  // ---------------- state ----------------
  var state = {
    mode: 'builtin',
    layer: 'write',       // 'write' (handwriting) | 'tamil' | 'english' | 'symbols'
    shift: false,
    lastLetters: 'tamil',
    target: null,
    hiddenByUser: false
  };

  function getMode() {
    try {
      if (window.DB && DB.Settings) {
        var m = DB.Settings.get(SETTING_KEY, 'builtin');
        return m === 'device' ? 'device' : 'builtin';
      }
      var raw = JSON.parse(localStorage.getItem('bhavanishree.settings') || '{}');
      return raw[SETTING_KEY] === 'device' ? 'device' : 'builtin';
    } catch (e) { return 'builtin'; }
  }
  function saveMode(m) {
    try {
      if (window.DB && DB.Settings) { DB.Settings.set(SETTING_KEY, m); return; }
      var raw = JSON.parse(localStorage.getItem('bhavanishree.settings') || '{}');
      raw[SETTING_KEY] = m;
      localStorage.setItem('bhavanishree.settings', JSON.stringify(raw));
    } catch (e) { /* optional */ }
  }

  // ---------------- which fields get the keyboard ----------------
  function eligible(el) {
    // Only the customer name box (new / edit customer). Search boxes use the normal keyboard.
    if (!el || el.nodeType !== 1 || el.tagName !== 'INPUT') return false;
    if (el.disabled || el.readOnly) return false;
    return el.id === 'f-name';
  }

  function patchField(el) {
    if (!eligible(el)) return;
    el.setAttribute('lang', 'ta');
    if (state.mode === 'builtin') el.setAttribute('inputmode', 'none');
    else if (el.getAttribute('inputmode') === 'none') el.removeAttribute('inputmode');
  }
  function patchAll(root) {
    var list = (root || document).querySelectorAll('input, textarea');
    for (var i = 0; i < list.length; i++) patchField(list[i]);
  }

  // ---------------- text insertion ----------------
  function fire(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function insert(el, text, backspace) {
    var v = el.value;
    var s = el.selectionStart, e = el.selectionEnd;
    if (s == null) { s = e = v.length; }
    if (backspace && s === e) s = Math.max(0, s - backspace);
    el.value = v.slice(0, s) + text + v.slice(e);
    var pos = s + text.length;
    try { el.setSelectionRange(pos, pos); } catch (err) { /* ignore */ }
    fire(el);
  }
  function prevChar(el) {
    var s = el.selectionStart, e = el.selectionEnd;
    if (s == null || s !== e || s === 0) return '';
    return el.value.charAt(s - 1);
  }
  function backspace(el) {
    var v = el.value;
    var s = el.selectionStart, e = el.selectionEnd;
    if (s == null) return;
    if (s !== e) { insert(el, ''); return; }
    if (s === 0) return;
    // Delete one full Tamil letter (base + sign/pulli) per tap would surprise
    // users; delete one code point like every normal keyboard does.
    var n = 1;
    var c = v.charCodeAt(s - 1);
    if (c >= 0xDC00 && c <= 0xDFFF && s >= 2) n = 2;   // surrogate pair (emoji)
    el.value = v.slice(0, s - n) + v.slice(e);
    try { el.setSelectionRange(s - n, s - n); } catch (err) { /* ignore */ }
    fire(el);
  }

  function typeKey(el, key) {
    if (state.layer === 'tamil') {
      var ch = (state.shift && TAMIL_SHIFT[key]) || TAMIL[key];
      if (ch === undefined) { insert(el, key); }
      else { insert(el, tamilInsert(prevChar(el), ch).text); }
    } else if (state.layer === 'english') {
      insert(el, state.shift ? key.toUpperCase() : key);
    } else {
      insert(el, key);
    }
    if (state.shift) { state.shift = false; render(); }
  }

  // ---------------- keyboard UI ----------------
  var root, rowsEl, titleEl, writeBtn;
  var STYLE = [
    '.tkb{position:fixed;left:0;right:0;bottom:0;z-index:150;background:#f4ece1;border-top:1px solid #e0d2bf;',
    'box-shadow:0 -6px 20px rgba(75,45,30,.12);padding:6px 4px calc(8px + env(safe-area-inset-bottom,0px));',
    'user-select:none;-webkit-user-select:none;touch-action:manipulation;font-family:inherit}',
    '.tkb[hidden]{display:none}',
    '.tkb-bar{display:flex;align-items:center;gap:6px;padding:0 4px 6px}',
    '.tkb-title{font-size:13px;font-weight:700;color:#4f0f24;flex:1}',
    '.tkb-bar button{border:1px solid #d9c7ad;background:#fff;color:#6b1530;border-radius:8px;font-size:12.5px;',
    'padding:6px 10px;min-height:32px;cursor:pointer}',
    '.tkb-row{display:flex;gap:4px;margin-bottom:5px;justify-content:center}',
    '.tkb-key{flex:1 1 0;min-width:0;height:44px;border:0;border-radius:8px;background:#fff;color:#2c211d;',
    'font-size:19px;line-height:1;box-shadow:0 1px 0 rgba(0,0,0,.18);cursor:pointer;padding:0;font-family:inherit}',
    '.tkb-key:active{background:#eadcc6}',
    '.tkb-key.fn{background:#e3d3bd;font-size:14px;font-weight:700;color:#4f0f24}',
    '.tkb-key.on{background:#6b1530;color:#fff}',
    '.tkb-key.wide{flex:1.5 1 0}',
    '.tkb-key.space{flex:4 1 0;font-size:13px;color:#6b5b52}',
    '.tkb-key.go{background:#6b1530;color:#fff;font-size:14px}',
    'body.tkb-open{padding-bottom:var(--tkb-h,0px)}',
    '.tkb-set{display:flex;gap:8px;margin-top:8px}',
    '.tkb-set button{flex:1;border:1.5px solid #6b1530;background:#fff;color:#6b1530;border-radius:12px;',
    'padding:12px 8px;font-size:14.5px;font-weight:700;cursor:pointer;font-family:inherit}',
    '.tkb-set button.on{background:#6b1530;color:#fff}',
    '.tkb-cands{display:flex;gap:6px;min-height:44px;overflow-x:auto;padding:0 4px 6px;align-items:center}',
    '.tkb-cand{flex:0 0 auto;min-width:44px;height:38px;border:0;border-radius:8px;background:#fff;color:#2c211d;',
    'font-size:21px;padding:0 12px;box-shadow:0 1px 0 rgba(0,0,0,.18);cursor:pointer;font-family:inherit}',
    '.tkb-cand.clr{font-size:13px;color:#6b1530;font-weight:700;background:#e3d3bd}',
    '.tkb-msg{font-size:12.5px;color:#8a4b3c;padding:0 6px}',
    '.tkb-pad{position:relative;margin:0 4px 6px;height:150px;background:#fff;border:1px solid #d9c7ad;border-radius:10px}',
    '.tkb-pad canvas{display:block;width:100%;height:100%;touch-action:none;cursor:crosshair}',
    '.tkb-hint{position:absolute;left:0;right:0;bottom:8px;text-align:center;font-size:12.5px;color:#8a7a68;pointer-events:none}',
    '@media print{.tkb{display:none!important}}'
  ].join('');

  function build() {
    var st = document.createElement('style');
    st.textContent = STYLE;
    document.head.appendChild(st);

    root = document.createElement('div');
    root.className = 'tkb';
    root.hidden = true;
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'தமிழ் விசைப்பலகை');
    root.innerHTML =
      '<div class="tkb-bar">' +
      '<span class="tkb-title"></span>' +
      '<button type="button" data-act="device">சாதன விசைப்பலகை</button>' +
      '<button type="button" data-act="hide" aria-label="விசைப்பலகையை மறை">▼ மறை</button>' +
      '</div><div class="tkb-rows"></div>';
    document.body.appendChild(root);
    rowsEl = root.querySelector('.tkb-rows');
    titleEl = root.querySelector('.tkb-title');
    writeBtn = root.querySelector('[data-act="write"]');

    // Keep focus inside the text box while keys are tapped.
    var keep = function (e) { e.preventDefault(); };
    root.addEventListener('mousedown', keep);
    root.addEventListener('touchstart', function (e) {
      var k = e.target.closest && e.target.closest('[data-key],[data-act]');
      if (k) e.preventDefault();
    }, { passive: false });

    root.addEventListener('click', onTap);
    attachRepeat();
    render();
  }

  function keyBtn(label, attrs, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'tkb-key' + (cls ? ' ' + cls : '');
    b.textContent = label;
    for (var k in attrs) b.setAttribute(k, attrs[k]);
    return b;
  }

  function render() {
    if (!rowsEl) return;
    rowsEl.innerHTML = '';
    var layer = state.layer;
    if (writeBtn) writeBtn.hidden = layer === 'write';
    if (layer === 'write') { titleEl.textContent = 'கையெழுத்து'; renderWrite(); measure(); return; }
    var rows = layer === 'tamil' ? ROWS_TAMIL : layer === 'english' ? ROWS_ENGLISH : ROWS_SYMBOLS;
    titleEl.textContent = layer === 'tamil' ? 'தமிழ் 99' : layer === 'english' ? 'English' : 'எண் / குறியீடுகள்';

    rows.forEach(function (row, idx) {
      var div = document.createElement('div');
      div.className = 'tkb-row';
      var isLast = idx === 2;
      if (isLast && layer !== 'symbols') {
        div.appendChild(keyBtn('⇧', { 'data-act': 'shift', 'aria-label': 'Shift' }, 'fn wide' + (state.shift ? ' on' : '')));
      }
      row.forEach(function (k) {
        var label;
        if (layer === 'tamil') label = (state.shift && TAMIL_SHIFT[k]) || TAMIL[k];
        else if (layer === 'english') label = state.shift ? k.toUpperCase() : k;
        else label = k;
        if (label === PULLI) label = '\u25CC' + PULLI;     // show the pulli on a dotted circle
        div.appendChild(keyBtn(label, { 'data-key': k }, ''));
      });
      if (isLast) {
        div.appendChild(keyBtn('⌫', { 'data-act': 'back', 'aria-label': 'அழி' }, 'fn wide'));
      }
      rowsEl.appendChild(div);
    });

    var bottom = document.createElement('div');
    bottom.className = 'tkb-row';
    if (layer === 'symbols') {
      bottom.appendChild(keyBtn(state.lastLetters === 'tamil' ? 'தமிழ்' : 'ABC', { 'data-act': 'letters' }, 'fn wide'));
    } else {
      bottom.appendChild(keyBtn('?123', { 'data-act': 'symbols' }, 'fn wide'));
      bottom.appendChild(keyBtn(layer === 'tamil' ? 'ABC' : 'தமிழ்', { 'data-act': 'lang' }, 'fn wide'));
    }
    bottom.appendChild(keyBtn(',', { 'data-key': '__comma' }, ''));
    bottom.appendChild(keyBtn('இடைவெளி', { 'data-act': 'space' }, 'space'));
    bottom.appendChild(keyBtn('.', { 'data-key': '__dot' }, ''));
    bottom.appendChild(keyBtn(state.target && state.target.tagName === 'TEXTAREA' ? '↵' : 'முடிந்தது', { 'data-act': 'enter' }, 'go wide'));
    rowsEl.appendChild(bottom);

    measure();
  }

  function measure() {
    if (!root || root.hidden) return;
    document.documentElement.style.setProperty('--tkb-h', root.offsetHeight + 'px');
  }

  function onTap(e) {
    var btn = e.target.closest && e.target.closest('button');
    if (!btn || !root.contains(btn)) return;
    var el = state.target;
    var act = btn.getAttribute('data-act');
    var key = btn.getAttribute('data-key');

    if (act === 'device') { setMode('device'); return; }
    if (act === 'hide') { hide(true); if (el) el.blur(); return; }
    if (act === 'shift') { state.shift = !state.shift; render(); return; }
    if (act === 'lang') {
      state.layer = state.layer === 'tamil' ? 'english' : 'tamil';
      state.lastLetters = state.layer; state.shift = false; render(); return;
    }
    if (act === 'write') { state.layer = 'write'; state.shift = false; render(); return; }
    if (act === 'totype') { state.layer = state.lastLetters; state.shift = false; render(); return; }
    if (act === 'wclear') { clearInk(); return; }
    if (btn.hasAttribute('data-cand')) { if (el) { insert(el, btn.getAttribute('data-cand')); clearInk(); } return; }
    if (act === 'symbols') { state.layer = 'symbols'; state.shift = false; render(); return; }
    if (act === 'letters') { state.layer = state.lastLetters; render(); return; }
    if (!el) return;
    if (act === 'back') { backspace(el); return; }
    if (act === 'space') { insert(el, ' '); return; }
    if (act === 'enter') {
      if (el.tagName === 'TEXTAREA') insert(el, '\n');
      else { el.blur(); hide(false); }
      return;
    }
    if (key === '__comma') { insert(el, ','); return; }
    if (key === '__dot') { insert(el, '.'); return; }
    if (key) typeKey(el, key);
  }

  // Hold ⌫ to keep deleting.
  function attachRepeat() {
    var timer = null, delay = null;
    function stop() { clearTimeout(delay); clearInterval(timer); delay = timer = null; }
    root.addEventListener('pointerdown', function (e) {
      var b = e.target.closest && e.target.closest('[data-act="back"]');
      if (!b) return;
      delay = setTimeout(function () {
        timer = setInterval(function () { if (state.target) backspace(state.target); }, 70);
      }, 450);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { root.addEventListener(n, stop); });
  }


  // ---------------- handwriting (write with a finger) ----------------
  // Recognition uses Google Input Tools, so it needs an internet connection.
  // Without internet the user is told to switch to the typing keyboard.
  var HW_URL = 'https://inputtools.google.com/request?ime=handwriting&app=mobilesearch&cs=1&oe=UTF-8';
  var hw = { strokes: [], cur: null, t0: 0, timer: null, ctx: null, canvas: null, w: 0, h: 0, seq: 0, drawing: false, hint: null, strip: null };

  function renderWrite() {
    rowsEl.innerHTML = '';
    var strip = document.createElement('div');
    strip.className = 'tkb-cands';
    var pad = document.createElement('div');
    pad.className = 'tkb-pad';
    var canvas = document.createElement('canvas');
    var hint = document.createElement('div');
    hint.className = 'tkb-hint';
    hint.textContent = 'விரலால் இங்கே எழுதுங்கள்';
    pad.appendChild(canvas); pad.appendChild(hint);
    rowsEl.appendChild(strip);
    rowsEl.appendChild(pad);

    var bottom = document.createElement('div');
    bottom.className = 'tkb-row';
    bottom.appendChild(keyBtn(',', { 'data-key': '__comma' }, ''));
    bottom.appendChild(keyBtn('இடைவெளி', { 'data-act': 'space' }, 'space'));
    bottom.appendChild(keyBtn('⌫', { 'data-act': 'back', 'aria-label': 'அழி' }, 'fn wide'));
    bottom.appendChild(keyBtn('முடிந்தது', { 'data-act': 'enter' }, 'go wide'));
    rowsEl.appendChild(bottom);

    hw.strip = strip; hw.hint = hint; hw.canvas = canvas;
    hw.strokes = []; hw.cur = null; hw.drawing = false; clearTimeout(hw.timer);
    initPad(canvas);
  }

  function initPad(canvas) {
    var r = canvas.getBoundingClientRect();
    if (!r.width) return;                       // keyboard hidden; drawn again by show()
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#2c211d';
    hw.ctx = ctx; hw.w = r.width; hw.h = r.height;

    function pt(e) {
      var b = canvas.getBoundingClientRect();
      return { x: Math.round(e.clientX - b.left), y: Math.round(e.clientY - b.top) };
    }
    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      clearTimeout(hw.timer);
      var p = pt(e);
      if (!hw.strokes.length) hw.t0 = Date.now();
      hw.cur = { x: [p.x], y: [p.y], t: [Date.now() - hw.t0] };
      hw.strokes.push(hw.cur);
      hw.drawing = true;
      hw.hint.style.display = 'none';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.1, p.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!hw.drawing || !hw.cur) return;
      e.preventDefault();
      var p = pt(e);
      hw.cur.x.push(p.x); hw.cur.y.push(p.y); hw.cur.t.push(Date.now() - hw.t0);
      ctx.lineTo(p.x, p.y); ctx.stroke();
    });
    function end() {
      if (!hw.drawing) return;
      hw.drawing = false;
      clearTimeout(hw.timer);
      hw.timer = setTimeout(recognize, 700);     // recognise after a short pause
    }
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  function setStrip(items, msg) {
    var strip = hw.strip;
    if (!strip) return;
    strip.innerHTML = '';
    if (msg) {
      var m = document.createElement('span');
      m.className = 'tkb-msg'; m.textContent = msg;
      strip.appendChild(m);
    }
    (items || []).slice(0, 8).forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'tkb-cand'; b.textContent = c;
      b.setAttribute('data-cand', c);
      strip.appendChild(b);
    });
    if (hw.strokes.length) {
      var x = document.createElement('button');
      x.type = 'button'; x.className = 'tkb-cand clr'; x.textContent = '✕ அழி';
      x.setAttribute('data-act', 'wclear');
      strip.appendChild(x);
    }
  }

  function clearInk() {
    clearTimeout(hw.timer);
    hw.strokes = []; hw.cur = null; hw.drawing = false; hw.seq++;
    if (hw.ctx) hw.ctx.clearRect(0, 0, hw.w, hw.h);
    if (hw.hint) hw.hint.style.display = '';
    setStrip([], '');
  }

  function recognize() {
    if (!hw.strokes.length) return;
    if (navigator.onLine === false) {
      setStrip([], 'கையெழுத்துக்கு இணையம் தேவை — "சாதன விசைப்பலகை" தொட்டு தட்டச்சு செய்யுங்கள்.');
      return;
    }
    var seq = ++hw.seq;
    var body = JSON.stringify({
      options: 'enable_pre_space',
      requests: [{
        writing_guide: { writing_area_width: hw.w, writing_area_height: hw.h },
        ink: hw.strokes.map(function (s) { return [s.x, s.y, s.t]; }),
        language: 'ta'
      }]
    });
    var ctrl = window.AbortController ? new AbortController() : null;
    var tm = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    fetch(HW_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (seq !== hw.seq) return;               // newer writing since this request
        var list = d && d[0] === 'SUCCESS' && d[1] && d[1][0] && d[1][0][1];
        if (list && list.length) setStrip(list, '');
        else setStrip([], 'எழுத்து அடையாளம் தெரியவில்லை — மீண்டும் எழுதுங்கள்.');
      })
      .catch(function () {
        if (seq !== hw.seq) return;
        setStrip([], 'கையெழுத்துக்கு இணையம் தேவை — "சாதன விசைப்பலகை" தொட்டு தட்டச்சு செய்யுங்கள்.');
      })
      .then(function () { clearTimeout(tm); });
  }

  function show() {
    if (state.mode !== 'builtin' || !root) return;
    root.hidden = false;
    document.body.classList.add('tkb-open');
    render();
    var el = state.target;
    if (el && el.scrollIntoView) {
      setTimeout(function () { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* ignore */ } }, 60);
    }
  }
  function hide() {
    if (!root) return;
    root.hidden = true;
    document.body.classList.remove('tkb-open');
    document.documentElement.style.removeProperty('--tkb-h');
  }

  function setMode(m) {
    state.mode = m === 'device' ? 'device' : 'builtin';
    saveMode(state.mode);
    patchAll();
    var el = document.activeElement;
    if (state.mode === 'device') {
      hide();
      // Re-focus so the phone's own keyboard opens straight away.
      if (eligible(el)) { el.blur(); setTimeout(function () { el.focus(); }, 50); }
    } else if (eligible(el)) {
      state.target = el;
      show();
    }
    refreshSettings();
  }

  // ---------------- events ----------------
  function onFocusIn(e) {
    var el = e.target;
    if (!eligible(el)) return;
    patchField(el);
    state.target = el;
    if (state.mode === 'builtin') {
      if (el.getAttribute('inputmode') !== 'none') el.setAttribute('inputmode', 'none');
      show();
    }
  }
  function onFocusOut() {
    setTimeout(function () {
      var a = document.activeElement;
      if (eligible(a)) return;
      if (root && root.contains(a)) return;
      hide();
      state.target = null;
    }, 150);
  }

  // Physical keyboard (computer): type Tamil99 while the Tamil layer is on.
  function onKeyDown(e) {
    if (state.mode !== 'builtin' || state.layer !== 'tamil') return;
    var el = e.target;
    if (!eligible(el) || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    if (!e.key || e.key.length !== 1) return;
    var k = e.key.toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(TAMIL, k)) return;
    // Shift+letter gives Grantha letters where defined, otherwise the plain letter.
    var ch = (e.shiftKey && TAMIL_SHIFT[k]) || TAMIL[k];
    e.preventDefault();
    insert(el, tamilInsert(prevChar(el), ch).text);
  }

  // ---------------- settings card ----------------
  function settingsHTML() {
    return '<div class="section-title tkb-section">எழுத்து உள்ளீடு</div>' +
      '<div class="card tkb-card">' +
      '<div style="font-weight:700">தட்டச்சு விசைப்பலகை</div>' +
      '<div class="muted" style="font-size:13px;margin-top:2px;line-height:1.6">' +
      'வாடிக்கையாளர் பெயர் பெட்டியைத் தொட்டதும் கையெழுத்துப் பலகை (விரலால் எழுதலாம்) திறக்கும்; "தட்டச்சு" தொட்டால் தமிழ்99 விசைப்பலகை. விரும்பினால் உங்கள் தொலைபேசியின் விசைப்பலகைக்கு (எ.கா. Desh Tamil Keyboard) மாறலாம்.</div>' +
      '<div class="tkb-set">' +
      '<button type="button" data-mode="builtin">ஆப் கையெழுத்து / தமிழ் விசைப்பலகை</button>' +
      '<button type="button" data-mode="device">சாதன விசைப்பலகை</button>' +
      '</div></div>';
  }
  function refreshSettings() {
    var btns = document.querySelectorAll('.tkb-set button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-mode') === state.mode);
    }
  }
  // Called by app.js after the Settings screen has been drawn.
  function mountSettings(container) {
    if (!container || container.querySelector('.tkb-card')) return;
    var holder = document.createElement('div');
    holder.innerHTML = settingsHTML();
    var titles = container.querySelectorAll('.section-title');
    var before = null;
    for (var i = 0; i < titles.length; i++) {
      if (titles[i].textContent.indexOf('பயன்பாட்டு தகவல்') !== -1) { before = titles[i]; break; }
    }
    while (holder.firstChild) {
      if (before) container.insertBefore(holder.firstChild, before);
      else container.appendChild(holder.firstChild);
    }
    var btns = container.querySelectorAll('.tkb-set button');
    for (var j = 0; j < btns.length; j++) {
      btns[j].addEventListener('click', function (ev) { setMode(ev.currentTarget.getAttribute('data-mode')); });
    }
    refreshSettings();
  }

  // ---------------- start ----------------
  function init() {
    state.mode = getMode();
    build();
    patchAll();
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType !== 1) continue;
          if (n.matches && n.matches('input, textarea')) patchField(n);
          if (n.querySelectorAll) patchAll(n);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', measure);
  }

  window.TamilKB = {
    mountSettings: mountSettings,
    setMode: setMode,
    getMode: function () { return state.mode; },
    _tamilInsert: tamilInsert        // exposed for testing
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
