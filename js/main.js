/* main: boot and UI wiring for the Noir Node board.
 * Exposes the UI object used by Agent:
 *   UI.setState(st): LEDs, status row, signals along the wires
 *   UI.setAnswer(res, opts): fill s60-out (+ typewriter reveal)
 *   UI.startReveal / revealAnswer / finishReveal
 *   UI.spawnChildren(entries, round) / UI.cancelSpawn() / UI.collapseChildren()
 *   UI.setMode(mode): s60-in mode row
 *   UI.showIndex() / UI.hideIndex() / UI.toggleBar()
 *
 * The board is a Noir Node canvas (js/noir-node.js, the design system's own
 * engine): viscous drag, wheel zoom, pan, ports and wires, click-to-enlarge,
 * and the overflow rule (a text node whose answer does not fit turns into a
 * long text node in place).
 *
 * Windows:
 *   s60-in    input node (text field, REC / SEND)
 *   s60-self  portrait image node (9:16), the face
 *   s60-out   text node (1:1); a long answer spills into a long text node
 *   memories  one long text node per document (height follows the text,
 *             capped at 3:4, "+" opens it to 9:16, then it scrolls; a click
 *             opens it large), its pictures and recordings chained to its
 *             right as image nodes. One row per memory.
 */

const LABELS = {
  output: n => 's60-out-' + String(n).padStart(2, '0'),
  mem: id => String(id).toLowerCase(),
  // attachment title from its file name: "frontier-warning.jpg" → "frontier-warning"
  attach: att => att.split('/').pop().replace(/\.[^.]*$/, '').toLowerCase().replace(/[_\s]+/g, '-')
};

const UI = (() => {
  const $ = id => document.getElementById(id);
  const IDS = { input: 's60-in', self: 's60-self', out: 's60-out' };
  const MAIN = new Set(Object.values(IDS));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const delay = ms => new Promise(r => setTimeout(r, ms));
  const param = (key, value, inPort, outPort) => ({ key, value, in: !!inPort, out: !!outPort });

  let cv = null;                 // the Noir Node canvas
  let inputApi, selfApi, outApi; // outApi = the s60-out text node (a spill swaps it out)
  let outBody;                   // its output body (text node well)
  let field, recBtn;
  let touched = false;           // the visitor has panned / zoomed: stop auto-framing
  let reservedRight = 0;         // screen px kept clear by the open memory bar
  let children = [];             // ids of the windows the current round brought out
  let docIds = [];               // the memory nodes among them (one per row)

  /* ============================ the board ============================ */

  function buildBoard(onSend, onRec) {
    cv = NoirNode.Canvas($('board'), {
      path: '/romaluo.agent',
      hint: 'click: open · esc: close · drag: pan · wheel: zoom · F: fit',
      minZoom: 0.2,
      maxZoom: 2.5,
      onSpawn: () => {},                       // double-click on empty canvas: nothing
      canRemove: api => !MAIN.has(api.id)      // Delete never removes the three main windows
    });

    // s60-in: free height; clicking it does not open it large (it is the control)
    const input = NoirNode.Body.input({ placeholder: 'enter input', onSend, onRec });
    field = input.field;
    recBtn = input.rec;
    field.id = 'query';
    inputApi = cv.addNode({
      id: IDS.input, title: 's60-in', width: window.innerWidth < 700 ? 320 : 420, body: input,
      params: [param('mode', 'static'), param('status', 'idle', false, true)]
    });
    inputApi.el.classList.add('nn-nofocus');

    // s60-self: portrait image node, the face lives in .portrait
    const viewer = document.createElement('div');
    viewer.className = 'nn-viewer';
    const frame = document.createElement('div');
    frame.className = 'nn-viewer__frame';
    const portrait = document.createElement('div');
    portrait.className = 'portrait';
    portrait.id = 'portrait';
    frame.appendChild(portrait);
    viewer.appendChild(frame);
    selfApi = cv.addNode({
      id: IDS.self, title: 's60-self', shape: 'portrait', width: 320, body: viewer,
      params: [param('name', 'romaluo.digital', true), param('memory', '…', false, true)]
    });
    selfApi.el.classList.add('nn-nofocus');

    // s60-out: text node; an answer that does not fit spills into a long text node
    outBody = NoirNode.Body.output({ placeholder: 'waiting for input…' });
    outApi = cv.addNode({
      id: IDS.out, title: LABELS.output(1), shape: 'square', body: outBody, led: 'off',
      params: [param('artifact', 'answer', true), param('type', 'text / plain', false, true)]
    });

    // a click on a window that does not open large still closes the one that is open
    [inputApi, selfApi].forEach(a => a.el.addEventListener('click', () => { if (cv.focused()) cv.blur(); }));

    placeMain();
    cv.connect(IDS.input + '.status', IDS.self + '.name', { draw: false });
    cv.connect(IDS.self + '.memory', IDS.out + '.artifact', { draw: false });

    // the visitor takes over the view by panning (empty space) or zooming
    cv.root.addEventListener('pointerdown', () => { touched = true; });
    cv.root.addEventListener('wheel', () => { touched = true; }, { passive: true });
    // the wheel inside the text field scrolls it, never zooms the board
    field.addEventListener('wheel', ev => ev.stopPropagation(), { passive: true });

    home(true);
    return portrait;
  }

  // s60-in · s60-self · s60-out side by side, vertically centred on the
  // portrait, with enough run between them for calm single-arc wires
  function placeMain() {
    const GAP = 120;
    const w = id => cv.node(id).el.offsetWidth, h = id => cv.node(id).el.offsetHeight;
    const sh = h(IDS.self);
    cv.moveTo(IDS.self, 0, 0, true);
    cv.moveTo(IDS.input, -(w(IDS.input) + GAP), Math.round((sh - h(IDS.input)) / 2), true);
    cv.moveTo(IDS.out, w(IDS.self) + GAP, Math.round((sh - h(IDS.out)) / 2), true);
  }

  // frame the main windows and the memory column (not every picture: the
  // rows can run long; drag to follow them). The zoom stays where text is
  // readable (≥ 0.75 on a desktop screen); when that cannot hold everything,
  // the view centres on s60-out's fan of wires and the rest is a drag away.
  function home(instant) {
    frameBoxes(children.map(id => cv.box(id)), docIds.map(id => cv.box(id)), instant, docIds.length ? outPort().y : null);
  }
  // pick the most the screen can hold at a readable zoom: the main windows +
  // every memory window; else the main windows + the memory column; else
  // s60-out + the memory column (the newest part of the conversation). The
  // rest is a drag away.
  function frameBoxes(all, docs, instant, centreY) {
    all = all.filter(Boolean);
    docs = docs.filter(Boolean);
    const small = window.innerWidth < 700;
    // a phone shows the three main windows whole (pinch to read); memories
    // come in at a zoom where their text is legible
    const minZ = small ? (docs.length ? 0.4 : 0.2) : 0.75, pad = small ? 16 : 56;
    const vw = window.innerWidth - 2 * pad - reservedRight, vh = window.innerHeight - 2 * pad - 24;
    const union = bs => {
      const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y));
      const x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    };
    const main = [...MAIN].map(id => cv.box(id));
    const tiers = [union([...main, ...all]), union([...main, ...docs])];
    if (docs.length) tiers.push(union([cv.box(IDS.out), ...docs]));
    const r = tiers.find(t => t.w * minZ <= vw && t.h * minZ <= vh) ||
              tiers.find(t => t.w * minZ <= vw) || tiers[tiers.length - 1];
    cv.frame(r, { minZ, maxZ: 1, pad, padR: reservedRight, centreY, instant });
  }

  // the node currently standing at s60-out: the text node, or the long text
  // node it spilled into (or its enlarged copy while it is open large)
  const outNow = () => cv.node(IDS.out) || outApi;
  // set the same thing on the text node and on whatever stands in for it, so
  // nothing is stale when the spill swaps them back
  function onOut(fn) {
    fn(outApi);
    const now = outNow();
    if (now !== outApi) fn(now);
  }

  // a window open large is closed before its content changes
  async function unfocus(ids) {
    const f = cv.focused();
    if (!f || (ids && !ids.includes(f))) return;
    cv.blur();
    await delay(calm ? 30 : 470);
  }

  /* ============================ state ============================ */

  let signalTimer = null;
  function signals(st) {
    clearInterval(signalTimer);
    signalTimer = null;
    const from = st === 'thinking' ? IDS.input + '.status' : st === 'speaking' ? IDS.self + '.memory' : null;
    if (!from || calm) return;
    cv.pulse(from);
    signalTimer = setInterval(() => cv.pulse(from), st === 'thinking' ? 1100 : 1500);
  }

  // LEDs are white or off (no colour): pulse = working, on = live
  function setState(st) {
    const s = st === 'showing' ? 'idle' : st;
    inputApi.setParam('status', s);
    inputApi.setLed(st === 'listening' ? 'pulse' : 'on');
    selfApi.setLed(st === 'thinking' ? 'pulse' : 'on');
    onOut(a => a.setLed(st === 'speaking' ? 'pulse' : (answerText ? 'on' : 'off')));
    signals(st);
  }

  function setMode(mode) { inputApi.setParam('mode', mode); }

  async function lastModified(url) {
    try {
      const r = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      const lm = r.headers.get('Last-Modified');
      if (!lm) return 'unknown';
      const d = new Date(lm);
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch (e) { return 'unknown'; }
  }

  async function buildSelfMeta() {
    selfApi.setParam('memory', await lastModified('content/manifest.json'));
  }

  /* ============================ s60-out ============================ */

  let answerCount = 0;
  let answerText = '';
  let shown = 0;
  let revealTimer = null;

  async function setAnswer(res, opts = {}) {
    stopReveal();
    await unfocus([IDS.out]);
    answerCount++;
    answerText = res.text || '';
    const title = LABELS.output(answerCount);
    const artifact = opts.entry ? Memory.label(opts.entry).toLowerCase() : 'answer';
    const label = a => { a.setTitle(title); a.setParam('artifact', artifact); a.setLed('on'); };
    onOut(label);
    // measured on the whole answer: it either fits the text node, or the node
    // turns into a long text node now, before the reveal starts, so nothing
    // jumps mid-sentence
    outBody.setText(answerText, false, answerText);
    onOut(label);
    const now = outNow();
    if (now.isLong) now.expand(false);
    shown = opts.reveal ? 0 : answerText.length;
    paint();
  }

  // where the answer text is drawn right now
  function revealEl() {
    const now = outNow();
    return now.isLong ? now.body : outBody.well;
  }
  let paints = 0;
  function paint() {
    const el = revealEl();
    if (!el) return;
    el.textContent = answerText.slice(0, shown);
    // the long text node re-checks its fade and "+" when its box changes; once
    // it is at its cap the box stops changing, so nudge it now and then
    const now = outNow();
    if (now.isLong && (++paints % 8 === 0 || shown >= answerText.length)) {
      now.el.dispatchEvent(new Event('transitionend'));
    }
  }

  /* typewriter reveal: speech-boundary driven (charIndex) with a uniform
   * fallback pace; the two merge by taking the furthest position. */
  function startReveal(text, estMs) {
    answerText = text;
    stopReveal();
    const t0 = performance.now();
    revealTimer = setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / Math.max(1, estMs));
      revealAnswer(Math.floor(p * answerText.length));
      if (p >= 1) stopReveal();
    }, 50);
  }

  function revealAnswer(n) {
    const next = Math.max(shown, Math.min(n, answerText.length));
    if (next === shown) return;
    shown = next;
    paint();
  }

  function finishReveal() {
    stopReveal();
    if (shown < answerText.length) { shown = answerText.length; paint(); }
  }

  function stopReveal() {
    if (revealTimer) { clearInterval(revealTimer); revealTimer = null; }
  }

  /* ============================ memory windows ============================ */

  let spawnGen = 0;
  let spawnRound = null;

  function mediaUrl(entry, att) {
    return new URL(att, new URL(entry.file, document.baseURI)).href;
  }
  const isImage = att => /\.(jpe?g|png|webp|gif)$/i.test(att);

  // natural aspect of an attachment (≤ 2.5 s; landscape when unknown)
  function probe(url, image) {
    return new Promise(resolve => {
      const done = (w, h) => resolve(w && h ? w / h : 16 / 9);
      setTimeout(() => done(0, 0), 2500);
      if (image) {
        const img = new Image();
        img.onload = () => done(img.naturalWidth, img.naturalHeight);
        img.onerror = () => done(0, 0);
        img.src = url;
      } else {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight);
        v.onerror = () => done(0, 0);
        v.src = url;
      }
    });
  }

  // image node content for an attachment. A picture far from the frame's
  // ratio is shown whole (contain on the well) instead of losing its edges.
  function mediaBody(url, image, alt, ar) {
    const el = document.createElement('div');
    el.className = 'nn-viewer';
    const frame = document.createElement('div');
    frame.className = 'nn-viewer__frame';
    el.appendChild(frame);
    if (image) {
      const img = document.createElement('img');
      img.className = 'nn-viewer__img';
      img.alt = alt;
      img.draggable = false;
      img.decoding = 'async';
      img.src = url;
      frame.appendChild(img);
      const fit = () => {
        const fw = frame.clientWidth, fh = frame.clientHeight;
        if (!fw || !fh) return;
        img.classList.toggle('is-contain', Math.abs(Math.log(ar / (fw / fh))) > Math.log(1.3));
      };
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(frame);
    } else {
      const v = document.createElement('video');
      v.className = 'nn-nodrag nn-nofocus';   // its controls work; the title and rows drag / open it
      v.controls = true;
      v.preload = 'metadata';
      v.playsInline = true;
      v.draggable = false;
      v.src = url;
      frame.appendChild(v);
    }
    return { el, kind: 'image', detail: () => mediaBody(url, image, alt, ar) };
  }

  function mimeOf(att) {
    const ext = ((att.match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
    if (isImage(att)) return 'image / ' + (ext === 'jpg' ? 'jpeg' : ext);
    return 'video / ' + (ext || 'mp4');
  }

  // one memory: its document as a long text node + its attachments
  async function buildGroup(entry) {
    let text = '';
    try { text = Markdown.toText(await Memory.fetchDoc(entry)); } catch (e) { /* fall back below */ }
    if (!text.trim()) text = entry.answer || entry.title;
    const doc = NoirNode.LongTextNode({ id: 'mem-' + entry.id, title: LABELS.mem(entry.id), text, led: 'on' });
    const atts = await Promise.all((entry.attachments || []).map(async (att, k) => {
      const url = mediaUrl(entry, att), image = isImage(att);
      const ar = await probe(url, image);
      return NoirNode.Node({
        id: 'att-' + entry.id + '-' + k,
        title: LABELS.attach(att),
        shape: ar >= 1 ? 'landscape' : 'portrait',
        body: mediaBody(url, image, entry.title, ar),
        led: 'on',
        params: [param('file', att.split('/').pop().toLowerCase(), true), param('type', mimeOf(att), false, true)]
      });
    }));
    return { entry, doc, atts };
  }

  // size and port positions of a window before it goes on the board
  let staging = null;
  function measure(api) {
    if (!staging) {
      staging = document.createElement('div');
      staging.style.cssText = 'position:absolute;left:-20000px;top:0;visibility:hidden;pointer-events:none;';
      document.body.appendChild(staging);
    }
    staging.appendChild(api.el);
    const r = api.el.getBoundingClientRect();
    const ports = {};
    for (const k in api.ports) {
      for (const dir of ['in', 'out']) {
        const p = api.ports[k][dir];
        if (!p) continue;
        const q = p.getBoundingClientRect();
        ports[dir] = ports[dir] || { key: k, x: q.left + q.width / 2 - r.left, y: q.top + q.height / 2 - r.top };
      }
    }
    const m = { api, w: api.el.offsetWidth, h: api.el.offsetHeight, ports };
    // a long text node can open ("+") up to 9:16: keep that much room below it
    m.hMax = m.h;
    if (api.isLong) {
      const cap = api.el.style.maxHeight;
      api.el.style.maxHeight = 'none';
      m.hMax = Math.min(api.el.offsetHeight, Math.round(m.w * 16 / 9));
      api.el.style.maxHeight = cap;
    }
    api.el.remove();
    return m;
  }

  // where s60-out's out port is, in world px
  function outPort() {
    const now = outNow(), b = cv.box(IDS.out);
    const p = now.ports && now.ports.type && now.ports.type.out;
    if (!p) return { x: b.x + b.w, y: b.y + b.h - 30 };
    const z = cv.view().z, r = now.el.getBoundingClientRect(), q = p.getBoundingClientRect();
    return { x: b.x + (q.left + q.width / 2 - r.left) / z, y: b.y + (q.top + q.height / 2 - r.top) / z };
  }

  /* §layout: one row per memory, to the right of s60-out.
   * A row is the memory's long text node, then its attachments, all top-
   * aligned, each wired from the one before. The horizontal run between two
   * windows is max(GAP_X, 0.4 × the drop between their ports), so every wire
   * stays one calm arc (the design system's curvature rule). Rows stack with
   * ROW_GAP between them and the stack is centred on s60-out's out port,
   * which fans one wire to each memory. */
  const GAP_X = 110, ROW_GAP = 64, ROOM = 28;
  function layout(groups) {
    const rows = groups.map(g => {
      const doc = measure(g.doc);
      const items = [{ m: doc, x: 0, y: 0 }];
      let out = { x: doc.ports.out.x, y: doc.ports.out.y, key: doc.ports.out.key, id: g.doc.id };
      const links = [];
      for (const a of g.atts) {
        const m = measure(a);
        const run = Math.max(GAP_X, Math.abs(m.ports.in.y - out.y) * 0.4 + 24);
        const it = { m, x: out.x + run - m.ports.in.x, y: 0 };
        items.push(it);
        links.push({ from: out.id + '.' + out.key, to: a.id + '.' + m.ports.in.key });
        out = { x: it.x + m.ports.out.x, y: it.y + m.ports.out.y, key: m.ports.out.key, id: a.id };
      }
      const top = Math.min(...items.map(i => i.y)), bottom = Math.max(...items.map(i => i.y + i.m.hMax));
      return { g, doc, items, links, top, bottom };
    });

    // stack the rows, then centre the memory in-ports on s60-out's out port
    let cursor = 0;
    rows.forEach(r => { r.dy = cursor - r.top; cursor += (r.bottom - r.top) + ROW_GAP; });
    const op = outPort();
    const ins = rows.map(r => r.dy + r.doc.ports.in.y);
    const shift = op.y - (Math.min(...ins) + Math.max(...ins)) / 2;
    const drop = Math.max(...ins.map(y => Math.abs(y + shift - op.y)));
    let colX = op.x + Math.max(140, drop * 0.4 + 40) - rows[0].doc.ports.in.x;

    const place = () => rows.flatMap(r => r.items.map(i => ({
      api: i.m.api, x: colX + i.x, y: shift + r.dy + i.y, w: i.m.w, h: i.m.h
    })));
    // never land on a window already on the board (the visitor may have moved them)
    const others = [...MAIN].map(id => cv.box(id)).filter(Boolean);
    const hits = (a, b) => a.x < b.x + b.w + ROOM && b.x < a.x + a.w + ROOM && a.y < b.y + b.h + ROOM && b.y < a.y + a.h + ROOM;
    let placed = place();
    for (let k = 0; k < 60 && placed.some(p => others.some(o => hits(p, o))); k++) { colX += 60; placed = place(); }

    return { rows, placed };
  }

  // §spawn: last round's windows fade out; the camera glides to s60-out and
  // the memory column; then the windows arrive one by one, each gliding up
  // into place while its wire draws in.
  async function spawnChildren(entries, round) {
    const myGen = ++spawnGen;
    spawnRound = round;
    const alive = () => myGen === spawnGen && (round === undefined || round === spawnRound);

    await unfocus(children);
    if (!alive()) return;
    if (children.length) {
      children.forEach(id => cv.removeNode(id));
      children = [];
      docIds = [];
      await delay(180);
      if (!alive()) return;
    }
    if (!entries || !entries.length) return;

    const groups = await Promise.all(entries.map(buildGroup));
    if (!alive()) return;
    const { rows, placed } = layout(groups);
    const pos = new Map(placed.map(p => [p.api.id, p]));

    // frame s60-out + the memory column (+ the main windows until the
    // visitor takes over the view)
    frameBoxes(placed, rows.map(r => pos.get(r.g.doc.id)), false, outPort().y);

    const spawn = (api, from) => {
      const p = pos.get(api.id);
      cv.addNode(api, { x: p.x, y: p.y + (calm ? 0 : 24) });
      cv.moveTo(api.id, p.x, p.y);
      children.push(api.id);
      if (from) cv.connect(from, api.id + '.' + (api.isLong ? 'text' : 'file'));
    };
    let first = true;
    for (const r of rows) {
      if (!alive()) return;
      if (!first) await delay(200);
      first = false;
      if (!alive()) return;
      spawn(r.g.doc, IDS.out + '.type');
      docIds.push(r.g.doc.id);
      for (let i = 0; i < r.g.atts.length; i++) {
        await delay(140);
        if (!alive()) return;
        spawn(r.g.atts[i], r.links[i].from);
      }
    }
  }

  // Esc: windows already out stay; opened ("+") long text nodes fold back
  function collapseChildren() {
    [...children, IDS.out].forEach((id, i) => {
      const n = cv.node(id);
      if (n && n.isLong && n.el.classList.contains('is-expanded')) {
        setTimeout(() => n.expand(false), Math.min(i, 4) * 40);
      }
    });
  }

  /* ============================ memory bar ============================ */
  /* The dot opens a column of one-word pills on the right edge. Groups come
   * from the manifest, so a new week appears on its own: each "week N"
   * section is one pill (in week order), other sections one pill each, and
   * "meta" splits into its memories (about, ai disclosure, self). */
  function memoryGroups() {
    const bySection = new Map();
    for (const e of Memory.entries) {
      if (!bySection.has(e.section)) bySection.set(e.section, []);
      bySection.get(e.section).push(e);
    }
    const weekNo = s => +((s.match(/^week\s*(\d+)/i) || [])[1] || NaN);
    const sections = [...bySection.keys()].filter(s => s !== 'meta');
    const weeks = sections.filter(s => !isNaN(weekNo(s))).sort((a, b) => weekNo(a) - weekNo(b));
    const rest = sections.filter(s => isNaN(weekNo(s)));
    return [
      ...[...weeks, ...rest].map(s => ({ label: s.toLowerCase(), entries: bySection.get(s) })),
      ...(bySection.get('meta') || []).map(e => ({ label: Memory.label(e).toLowerCase(), entries: [e] }))
    ];
  }

  let barBuilt = false;
  function buildBar() {
    const bar = $('memory-bar');
    bar.innerHTML = '';
    memoryGroups().forEach((g, i) => {
      const b = NoirNode.Button({
        label: g.label,
        onClick: () => {
          const linked = g.entries.find(e => e.link);   // e.g. week 4 opens its own page
          if (linked) { location.href = new URL(linked.link, document.baseURI).href; return; }
          bar.querySelectorAll('.nn-btn').forEach(o => o.setLed('off'));
          b.setLed('on');
          Agent.showEntries(g.entries, g.label);
        }
      });
      b.style.setProperty('--i', i);
      b.tabIndex = -1;
      bar.appendChild(b);
    });
    barBuilt = true;
  }

  function toggleBar(open) {
    const bar = $('memory-bar');
    if (!barBuilt) buildBar();
    open = open === undefined ? !bar.classList.contains('is-open') : open;
    bar.classList.toggle('is-open', open);
    bar.setAttribute('aria-hidden', String(!open));
    bar.querySelectorAll('.nn-btn').forEach(b => { b.tabIndex = open ? 0 : -1; });
    $('index-dot').classList.toggle('is-open', open);
    $('index-dot').setAttribute('aria-expanded', String(open));
    // while open, camera framing keeps windows out from under the bar
    reservedRight = open ? Math.ceil(bar.getBoundingClientRect().width) + 32 : 0;
  }

  /* ============================ index sheet (/index) ============================ */
  function showIndex() {
    buildIndex();
    const o = $('index-overlay');
    o.scrollTop = 0;
    o.setAttribute('aria-hidden', 'false');
    o.classList.add('is-open');
  }

  function hideIndex() {
    const o = $('index-overlay');
    o.setAttribute('aria-hidden', 'true');
    o.classList.remove('is-open');
  }

  function buildIndex() {
    $('index-title').textContent = 'index · ' + Memory.entries.length + ' memories';
    const grid = $('index-grid');
    grid.innerHTML = '';
    Memory.entries.forEach((e, i) => {
      const viewer = document.createElement('div');
      viewer.className = 'nn-viewer';
      const frame = document.createElement('div');
      frame.className = 'nn-viewer__frame';
      const empty = document.createElement('div');
      empty.className = 'index-card__empty t-param';
      empty.textContent = e.section;
      frame.appendChild(empty);
      viewer.appendChild(frame);
      // thumbnail: the doc's first inline image, else its first image attachment
      const attImg = (e.attachments || []).find(isImage);
      Memory.firstImage(e).then(url => url || (attImg ? mediaUrl(e, attImg) : null)).then(url => {
        if (!url) return;
        const img = document.createElement('img');
        img.className = 'nn-viewer__img';
        img.src = url;
        img.alt = e.title;
        img.draggable = false;
        frame.replaceChildren(img);
      });

      const card = NoirNode.Node({
        static: true, title: LABELS.mem(e.id), body: viewer,
        params: [param('title', e.title.toLowerCase()), param('section', e.section)]
      });
      card.el.style.setProperty('--i', i);
      card.el.tabIndex = 0;
      card.el.setAttribute('role', 'button');
      const open = ev => {
        ev.preventDefault();
        if (e.link) { location.href = new URL(e.link, document.baseURI).href; return; }
        hideIndex();
        Agent.showEntry(e);
      };
      card.el.addEventListener('click', open);
      card.el.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') open(ev); });
      grid.appendChild(card.el);
    });
  }

  /* ============================ rec button ============================ */
  function recOff() {
    if (!recBtn) return;
    recBtn.setAttribute('aria-pressed', 'false');
    recBtn.setLed('off');
  }

  return {
    buildBoard, setState, setMode, buildSelfMeta,
    setAnswer, startReveal, revealAnswer, finishReveal,
    spawnChildren, cancelSpawn: () => { spawnGen++; spawnRound = null; },
    collapseChildren,
    showIndex, hideIndex, toggleBar,
    home: () => { touched = false; home(false); },
    get touched() { return touched; },
    zoomBy: f => { touched = true; cv.zoomBy(f); },
    get field() { return field; },
    get recButton() { return recBtn; },
    recOff
  };
})();

window.addEventListener('DOMContentLoaded', async () => {
  let listening = null;   // the speech recognizer while REC is on
  const send = () => {
    const input = UI.field;
    const q = input.value;
    input.value = '';
    Agent.handle(q);
  };
  const rec = on => {
    if (!on) { if (listening) listening.stop(); return; }
    Agent.setState('listening');
    listening = Voice.listen({
      onResult: text => { UI.field.value = text; },
      onEnd: () => {
        listening = null;
        UI.recOff();
        Agent.setState('idle');
        if (UI.field.value.trim()) send();
      }
    });
    if (!listening) { UI.recOff(); Agent.setState('idle'); }
  };

  const portrait = UI.buildBoard(send, rec);

  if (typeof FaceVideo !== 'undefined' && await FaceVideo.available()) {
    Face = FaceVideo; // swap point: video loops replace the procedural face
    console.info('face renderer: video loops');
  } else {
    console.info('face renderer: procedural canvas (video clips not found)');
  }
  Face.init(portrait);

  try {
    await Memory.load();
  } catch (err) {
    console.error(err);
    await UI.setAnswer({ text: 'my memory failed to load. serve this folder over http (see README)' });
    return;
  }

  if (ApiBrain.enabled) console.info('live brain mode: api (deepseek via /api/chat, recall via /api/recall)');
  UI.setMode(ApiBrain.enabled ? 'live' : 'static');
  UI.setState('idle');
  UI.buildSelfMeta();

  const input = UI.field;
  if (!Voice.sttSupported) UI.recButton.style.display = 'none';

  // small screens: the field shrinks to 2 rows
  const mqMobile = window.matchMedia('(max-width: 699px)');
  const applyRows = () => { input.rows = mqMobile.matches ? 2 : 4; };
  mqMobile.addEventListener('change', applyRows);
  applyRows();

  input.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      if (ev.isComposing || ev.keyCode === 229) return; // IME: Enter picks a candidate, don't send
      ev.preventDefault();
      send();
    }
  });

  // global keys: Esc closes overlays, stops speech, folds opened windows (the
  // board closes a window open large on its own); "/" focuses the input;
  // Cmd/Ctrl = - 0 zoom in / out / home; Ctrl/Cmd+A is kept to text fields
  window.addEventListener('keydown', ev => {
    const typing = /^(TEXTAREA|INPUT)$/.test(ev.target.tagName);
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'a' && !typing) {
      ev.preventDefault();
      return;
    }
    if (ev.ctrlKey || ev.metaKey) {
      if (ev.key === '=' || ev.key === '+') { ev.preventDefault(); UI.zoomBy(1.25); }
      else if (ev.key === '-') { ev.preventDefault(); UI.zoomBy(0.8); }
      else if (ev.key === '0') { ev.preventDefault(); UI.home(); }
      return;
    }
    if (ev.key === 'Escape') {
      UI.hideIndex();
      UI.toggleBar(false);
      Agent.cancel();
      return;
    }
    if (ev.key === '/' && !typing) {
      ev.preventDefault();
      input.focus();
    }
  });

  // the view follows the window size until the visitor takes it over
  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => { if (!UI.touched) UI.home(); }, 150);
  });

  // the dot toggles the memory bar (the full grid stays on /index)
  document.getElementById('index-dot').addEventListener('click', () => UI.toggleBar());
  document.getElementById('index-overlay').addEventListener('click', ev => {
    if (!ev.target.closest('.nn-node')) UI.hideIndex();
  });
});
