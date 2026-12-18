/* Noir Node engine, vendored from the Noir Node design system (components/bundle.js).
 * Kept as published, plus a few marked "site extension" hooks for the MAS S60 board:
 * canvas api box / moveTo / frame / focused / zoomBy, and opts.canRemove; and three
 * performance ones (layers while moving, transform writes, decode in view). */
/* @ds-bundle:{"format":4,"namespace":"NoirNode","components":[{"name":"Canvas"},{"name":"Node"},{"name":"Wire"},{"name":"Port"},{"name":"Button"},{"name":"Diagram"},{"name":"File"}]} */
(function () {
  'use strict';
  var NS = (window.NoirNode = window.NoirNode || {});
  var SVGNS = 'http://www.w3.org/2000/svg';

  /* ---------------- helpers ---------------- */
  function h(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function s(tag, attrs, parent) {
    var e = document.createElementNS(SVGNS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function tokenNum(name, fb) {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--' + name));
    return isNaN(v) ? fb : v;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function r1(n) { return Math.round(n * 10) / 10; }
  /* Capture a pointer on `el` and route its moves/up to callbacks. */
  function track(e, el, onMove, onUp) {
    var id = e.pointerId;
    try { el.setPointerCapture(id); } catch (_) {}
    function mv(ev) { if (ev.pointerId === id) onMove(ev); }
    function up(ev) {
      if (ev.pointerId !== id) return;
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      try { el.releasePointerCapture(id); } catch (_) {}
      if (onUp) onUp(ev);
    }
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  /* ---------------- Wire ---------------- */
  /* Cubic Bézier that leaves the out-port and enters the in-port horizontally. */
  function wirePath(x1, y1, x2, y2, tension) {
    var t = tension == null ? 0.5 : tension;
    var dx = x2 - x1, dy = y2 - y1;
    var d = Math.max(Math.abs(dx) * t, 40);
    if (dx < 0) d = Math.max(d, 60 + Math.abs(dy) * 0.25); // backward links loop out wider
    d = Math.min(d, 320);
    return 'M' + r1(x1) + ',' + r1(y1) + ' C' + r1(x1 + d) + ',' + r1(y1) + ' ' + r1(x2 - d) + ',' + r1(y2) + ' ' + r1(x2) + ',' + r1(y2);
  }
  function Wire(opts) {
    opts = opts || {};
    var g = s('g', { 'class': 'nn-wire' + (opts.state ? ' nn-wire--' + opts.state : '') });
    var hit = s('path', { 'class': 'nn-wire__hit' }, g);
    var glow = s('path', { 'class': 'nn-wire__glow' }, g);
    var line = s('path', { 'class': 'nn-wire__line' }, g);
    var api = {
      el: g, line: line, glow: glow, d: '',
      set: function (x1, y1, x2, y2) {
        var d = wirePath(x1, y1, x2, y2, opts.tension);
        if (d !== api.d) { api.d = d; hit.setAttribute('d', d); glow.setAttribute('d', d); line.setAttribute('d', d); }
        return api;
      },
      state: function (name, on) { g.classList.toggle('nn-wire--' + name, on !== false); return api; }
    };
    if (opts.from && opts.to) api.set(opts.from[0], opts.from[1], opts.to[0], opts.to[1]);
    return api;
  }
  Wire.path = wirePath;

  /* ---------------- Port ---------------- */
  function Port(opts) {
    opts = opts || {};
    var dir = opts.dir === 'out' ? 'out' : 'in';
    var p = h('span', 'nn-port nn-port--' + dir + (opts.state ? ' nn-port--' + opts.state : ''));
    p.dataset.dir = dir;
    if (opts.name) p.dataset.port = opts.name;
    p.setAttribute('aria-label', dir + ' port' + (opts.name ? ' ' + opts.name : ''));
    return p;
  }

  /* ---------------- Button ---------------- */
  function Button(opts) {
    opts = opts || {};
    var b = h('button', 'nn-btn t-label');
    b.type = 'button';
    var led = h('span', 'nn-led', b);
    h('span', 'nn-btn__label', b, opts.label || 'button');
    b.setLed = function (st) {
      led.className = 'nn-led' + (st && st !== 'off' ? ' nn-led--' + st : '');
      b.dataset.led = st || 'off';
    };
    b.setLed(opts.led);
    if (opts.toggle) b.setAttribute('aria-pressed', opts.pressed ? 'true' : 'false');
    if (opts.toggle && opts.pressed) b.setLed(opts.toggle === 'pulse' ? 'pulse' : 'on');
    b.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    b.addEventListener('click', function (e) {
      if (opts.toggle) {
        var on = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', String(on));
        b.setLed(on ? (opts.toggle === 'pulse' ? 'pulse' : 'on') : 'off');
      } else {
        b.classList.remove('is-fired'); void b.offsetWidth; b.classList.add('is-fired');
      }
      if (opts.onClick) opts.onClick(e, b);
    });
    return b;
  }

  /* ---------------- Node ---------------- */
  var seq = 0;
  /* Long text node: one continuous grey gradient, no header band, no params.
     Width = text node width. Height follows the text, capped at 3:4 (portrait 4:3);
     “expand” raises the cap to 9:16 (portrait 16:9), beyond that the text scrolls. */
  function LongTextNode(opts) {
    var id = opts.id || 'node' + (++seq);
    var W = opts.width || tokenNum('node-w-square', 300);
    var capC = Math.round(W * 4 / 3), capE = Math.round(W * 16 / 9);
    var n = h('div', 'nn-node nn-node--long' + (opts.static ? ' nn-node--static' : ''));
    n.dataset.id = id;
    n.style.width = W + 'px';
    n.style.maxHeight = capC + 'px';
    var fixedH = opts.height || 0;   /* focus view: a fixed-size window whose text scrolls */
    if (fixedH) { n.style.height = fixedH + 'px'; n.style.maxHeight = 'none'; n.classList.add('is-fixed'); }
    var head = h('div', 'nn-long__head', n);
    var title = h('span', 'nn-node__title t-title', head, opts.title || id);
    var led = h('span', 'nn-led nn-led--head', head);
    var ports = {}, values = {};
    var hasRows = opts.params && opts.params.length;
    if (!hasRows) {
      ports.text = {};
      if (opts['in'] !== false) { ports.text['in'] = Port({ dir: 'in', name: 'text', state: opts.inState }); head.appendChild(ports.text['in']); }
      if (opts.out !== false) { ports.text.out = Port({ dir: 'out', name: 'text', state: opts.outState }); head.appendChild(ports.text.out); }
    }
    var box = h('div', 'nn-long__text t-well nn-scroll', n);
    /* a long text node that stands in for a text / quote node keeps that node's param rows
       (and their ports) at the bottom, so its wires do not jump to the header */
    if (hasRows) {
      var prow = h('div', 'nn-params nn-long__params', n);
      opts.params.forEach(function (pr) {
        var row = h('div', 'nn-param t-param', prow);
        row.dataset.key = pr.key;
        h('span', 'nn-param__k', row, pr.key + ':');
        values[pr.key] = h('span', 'nn-param__v', row, pr.value == null ? '' : String(pr.value));
        ports[pr.key] = {};
        if (pr['in']) { ports[pr.key]['in'] = Port({ dir: 'in', name: pr.key }); row.appendChild(ports[pr.key]['in']); }
        if (pr.out) { ports[pr.key].out = Port({ dir: 'out', name: pr.key }); row.appendChild(ports[pr.key].out); }
      });
    }
    var foot = h('div', 'nn-long__foot', n);
    var toggle = h('button', 'nn-long__toggle', foot, '+');
    toggle.type = 'button';
    toggle.setAttribute('aria-label', 'expand');
    var expanded = false, timer = 0, current = '';
    function sync() {
      if (fixedH) return;
      var over = box.scrollHeight > box.clientHeight + 1;
      n.classList.toggle('is-clipped', over && !expanded);
      n.classList.toggle('has-toggle', over || expanded);
      toggle.textContent = expanded ? '\u2212' : '+';
      toggle.setAttribute('aria-label', expanded ? 'collapse' : 'expand');
      toggle.setAttribute('aria-expanded', String(expanded));
    }
    function setExpanded(v) {
      expanded = !!v;
      n.classList.toggle('is-expanded', expanded);
      n.style.maxHeight = (expanded ? capE : capC) + 'px';
      if (!expanded) box.scrollTop = 0;
      sync();
    }
    toggle.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    toggle.addEventListener('click', function () { setExpanded(!expanded); });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(sync).observe(box);
    n.addEventListener('transitionend', sync);
    var api = {
      id: id, el: n, head: head, body: box, ports: ports, content: null,
      setTitle: function (t) { title.textContent = t; return api; },
      setParam: function (k, v) { if (values[k]) values[k].textContent = v; return api; },
      getParam: function (k) { return values[k] ? values[k].textContent : undefined; },
      setLed: function (st) { led.className = 'nn-led nn-led--head' + (st && st !== 'off' ? ' nn-led--' + st : ''); return api; },
      expand: function (v) { setExpanded(v == null ? true : v); return api; },
      isLong: true, opts: opts,
      getTitle: function () { return title.textContent; },
      getText: function () { return current; },
      setText: function (text, typed) {
        clearInterval(timer);
        current = text;
        box.classList.remove('is-empty');
        if (!typed) { box.textContent = text; requestAnimationFrame(sync); return api; }
        var i = 0, tn = document.createTextNode(''), caret = h('span', 'nn-caret');
        box.textContent = ''; box.appendChild(tn); box.appendChild(caret);
        timer = setInterval(function () {
          i = Math.min(text.length, i + Math.max(2, Math.round(text.length / 90)));
          tn.nodeValue = text.slice(0, i); sync();
          if (i >= text.length) { clearInterval(timer); setTimeout(function () { caret.remove(); }, 900); }
        }, 18);
        return api;
      }
    };
    if (opts.text) api.setText(opts.text); else { box.textContent = opts.placeholder || 'waiting for text…'; box.classList.add('is-empty'); }
    if (opts.expanded) setExpanded(true);
    api.setLed(opts.led == null ? 'on' : opts.led);
    if (opts.selected) n.classList.add('is-selected');
    requestAnimationFrame(sync);
    n._nn = api;
    return api;
  }
  /* File artifact: one card for any linked file. A document silhouette with a folded
     corner, the extension debossed at the top, a recessed preview window, a ticket
     perforation and a debossed stamp on the stub. Ratio 3:4; default width node-w-file. */
  var FILE_KIND = { txt: 'text', md: 'text', csv: 'text', json: 'text', pdf: 'text', doc: 'text', docx: 'text', html: 'text', js: 'text', py: 'text',
    png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', svg: 'image', tif: 'image', exr: 'image',
    wav: 'wave', mp3: 'wave', aif: 'wave', mp4: 'wave', mov: 'wave', chan: 'wave' };
  function fileShape(W, H) {
    var r = 14, f = Math.round(W * 0.22), n = 7, y = Math.round(H * 0.8);
    return {
      outline: 'M' + r + ',0 L' + (W - f) + ',0 L' + W + ',' + f + ' L' + W + ',' + (y - n) +
        ' A' + n + ',' + n + ' 0 0 0 ' + W + ',' + (y + n) + ' L' + W + ',' + (H - r) +
        ' A' + r + ',' + r + ' 0 0 1 ' + (W - r) + ',' + H + ' L' + r + ',' + H +
        ' A' + r + ',' + r + ' 0 0 1 0,' + (H - r) + ' L0,' + (y + n) +
        ' A' + n + ',' + n + ' 0 0 0 0,' + (y - n) + ' L0,' + r + ' A' + r + ',' + r + ' 0 0 1 ' + r + ',0 Z',
      fold: 'M' + (W - f) + ',0 L' + (W - f) + ',' + (f - 8) + ' Q' + (W - f) + ',' + f + ' ' + (W - f + 8) + ',' + f + ' L' + W + ',' + f + ' Z',
      perf: [n + 8, y, W - n - 8, y], perfY: y, foldSize: f
    };
  }
  function FileNode(opts) {
    var id = opts.id || 'node' + (++seq);
    var W = opts.width || tokenNum('node-w-file', 240), H = Math.round(W * 4 / 3);
    var name = opts.name || opts.title || 'untitled.txt';
    var ext = (opts.ext || (name.indexOf('.') > 0 ? name.split('.').pop() : 'file')).toLowerCase();
    var kind = opts.preview || FILE_KIND[ext] || 'text';
    var n = h('div', 'nn-node nn-node--file' + (opts.static ? ' nn-node--static' : ''));
    n.dataset.id = id; n.dataset.kind = kind;
    n.style.width = W + 'px'; n.style.height = H + 'px'; n.style.setProperty('--fw', W);
    var g = s('svg', { 'class': 'nn-file__svg', width: W, height: H, viewBox: '0 0 ' + W + ' ' + H }, n);
    var gid = 'nnf' + seq, sh = fileShape(W, H);
    var defs = s('defs', {}, g);
    var lg = s('linearGradient', { id: gid + 'b', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    s('stop', { offset: 0, style: 'stop-color:var(--file-top)' }, lg); s('stop', { offset: 1, style: 'stop-color:var(--file-bottom)' }, lg);
    var lf = s('linearGradient', { id: gid + 'f', x1: 0, y1: 1, x2: 1, y2: 0 }, defs);
    s('stop', { offset: 0, style: 'stop-color:var(--file-fold-hi)' }, lf); s('stop', { offset: 1, style: 'stop-color:var(--file-fold-lo)' }, lf);
    var shapeP = s('path', { 'class': 'nn-file__shape', d: sh.outline, fill: 'url(#' + gid + 'b)' }, g);
    var foldP = s('path', { 'class': 'nn-file__fold', d: sh.fold, fill: 'url(#' + gid + 'f)' }, g);
    var perfL = s('line', { 'class': 'nn-file__perf', x1: sh.perf[0], y1: sh.perf[1], x2: sh.perf[2], y2: sh.perf[3] }, g);

    var extEl = h('div', 'nn-file__ext', n, opts.label || ext.toUpperCase());
    extEl.style.maxWidth = (W - sh.foldSize - 32) + 'px';
    var win = h('div', 'nn-file__window', n);
    var led = h('span', 'nn-led nn-file__led', win);
    var content = h('div', 'nn-file__preview', win);
    var winAspect = (W - 48) / (H * 0.4);
    var v = null, baseRes = 0;
    if (kind === 'image') {
      v = Body.viewer({ aspect: winAspect, src: opts.src, seed: opts.seed == null ? 2.1 : opts.seed });
      content.appendChild(v.el);
      baseRes = v.canvas ? v.canvas.width : 0;
    } else if (kind === 'wave') {
      content.appendChild(Diagram({ kind: 'wave', aspect: winAspect, seed: opts.seed == null ? 3.3 : opts.seed, live: opts.live }).el);
    } else {
      h('div', 'nn-file__excerpt', content, opts.excerpt || 'no preview');
    }
    var row = h('div', 'nn-file__row t-param', n);
    h('span', 'nn-file__name', row, name);
    if (opts.size) h('span', 'nn-file__size', row, opts.size);
    var ports = { file: {} };
    if (opts['in']) { ports.file['in'] = Port({ dir: 'in', name: 'file', state: opts.inState }); row.appendChild(ports.file['in']); }
    if (opts.out !== false) { ports.file.out = Port({ dir: 'out', name: 'file', state: opts.outState }); row.appendChild(ports.file.out); }
    var stamp = h('div', 'nn-file__stamp', n, opts.stamp || 'linked');
    stamp.style.top = (sh.perfY + 4) + 'px'; stamp.style.height = (H - sh.perfY - 8) + 'px';
    var api = {
      id: id, el: n, ports: ports, kind: kind, body: content, content: null,
      setTitle: function () { return api; }, setParam: function () { return api; }, getParam: function () { return undefined; },
      setLed: function (st) { led.className = 'nn-led nn-file__led' + (st && st !== 'off' ? ' nn-led--' + st : ''); return api; },
      setStamp: function (t) { stamp.textContent = t; return api; },
      /* live resize, used by focus: the silhouette is redrawn, type stays the same size */
      resize: function (W2) {
        W2 = Math.round(W2); var H2 = Math.round(W2 * 4 / 3), s2 = fileShape(W2, H2);
        n.style.width = W2 + 'px'; n.style.height = H2 + 'px'; n.style.setProperty('--fw', W2);
        g.setAttribute('width', W2); g.setAttribute('height', H2); g.setAttribute('viewBox', '0 0 ' + W2 + ' ' + H2);
        shapeP.setAttribute('d', s2.outline); foldP.setAttribute('d', s2.fold);
        perfL.setAttribute('x1', s2.perf[0]); perfL.setAttribute('y1', s2.perf[1]); perfL.setAttribute('x2', s2.perf[2]); perfL.setAttribute('y2', s2.perf[3]);
        extEl.style.maxWidth = (W2 - s2.foldSize - 32) + 'px';
        stamp.style.top = (s2.perfY + 4) + 'px'; stamp.style.height = (H2 - s2.perfY - 8) + 'px';
        return api;
      },
      /* sharper preview once enlarged */
      upres: function (k) { if (v && v.setRes) v.setRes(Math.round(baseRes * Math.max(1, k))); return api; },
      width: function () { return n.offsetWidth; }
    };
    api.setLed(opts.led == null ? 'on' : opts.led);
    if (opts.selected) n.classList.add('is-selected');
    api.opts = opts; api.isFile = true;
    n._nn = api;
    return api;
  }
  /* Term node: the smallest window — one word or short phrase ("Harvard University").
     One line, width hugs the text (96–320px), height = head-height, no LED, an in-port and an out-port at mid-height (key "term"). Clicking it opens a
     long text node with the term as title and its detail (definition / notes) as body. */
  function TermNode(opts) {
    var id = opts.id || 'node' + (++seq);
    var n = h('div', 'nn-node nn-node--term' + (opts['static'] ? ' nn-node--static' : ''));
    n.dataset.id = id;
    var row = h('div', 'nn-term', n);
    var txt = h('span', 'nn-term__text t-term', row, opts.text || opts.title || 'term');
    var ports = { term: {} };
    if (opts['in'] !== false) { ports.term['in'] = Port({ dir: 'in', name: 'term', state: opts.inState }); n.appendChild(ports.term['in']); }
    if (opts.out !== false) { ports.term.out = Port({ dir: 'out', name: 'term', state: opts.outState }); n.appendChild(ports.term.out); }
    var detail = opts.detail || '';
    var api = {
      id: id, el: n, ports: ports, content: null, isTerm: true, opts: opts,
      setText: function (t) { txt.textContent = t; return api; },
      getText: function () { return txt.textContent; },
      getTitle: function () { return txt.textContent; },
      setTitle: function (t) { txt.textContent = t; return api; },
      setDetail: function (d) { detail = d || ''; return api; },
      getDetail: function () { return detail; },
      setParam: function () { return api; }, getParam: function () { return txt.textContent; },
      /* no LED: next to the two ports a third dot would read as another port */
      setLed: function () { return api; }
    };
    if (opts.selected) n.classList.add('is-selected');
    n._nn = api;
    return api;
  }
  function Node(opts) {
    opts = opts || {};
    if (opts.variant === 'term') return TermNode(opts);
    if (opts.variant === 'file') return FileNode(opts);
    if (opts.variant === 'long') return LongTextNode(opts);
    var id = opts.id || 'node' + (++seq);
    var n = h('div', 'nn-node' + (opts.compact ? ' nn-node--compact' : '') + (opts.static ? ' nn-node--static' : ''));
    n.dataset.id = id;
    /* shape fixes the whole window's proportion: square 1:1, portrait 9:16, landscape 16:9 */
    var SHAPES = { square: [1, 1, 300], portrait: [9, 16, 240], landscape: [16, 9, 480] };
    var shape = SHAPES[opts.shape];
    if (shape) {
      n.classList.add('nn-node--shaped', 'nn-node--' + opts.shape);
      n.dataset.shape = opts.shape;
      n.style.aspectRatio = shape[0] + ' / ' + shape[1];
      if (!opts.width) n.style.width = shape[2] + 'px';
    }
    if (opts.width) n.style.width = opts.width + 'px';
    var head = h('div', 'nn-node__head', n);
    var title = h('span', 'nn-node__title t-title', head, opts.title || id);
    var led = h('span', 'nn-led nn-led--head', head);
    var body = h('div', 'nn-node__body', n);
    if (opts.body) {
      var b = opts.body.el || opts.body;
      if (typeof b === 'string') body.textContent = b; else body.appendChild(b);
    }
    var params = h('div', 'nn-params', n);
    var ports = {}, values = {};
    (opts.params || []).forEach(function (pr) {
      var row = h('div', 'nn-param t-param', params);
      row.dataset.key = pr.key;
      h('span', 'nn-param__k', row, pr.key + ':');
      values[pr.key] = h('span', 'nn-param__v', row, pr.value == null ? '' : String(pr.value));
      ports[pr.key] = {};
      if (pr['in']) { ports[pr.key]['in'] = Port({ dir: 'in', name: pr.key, state: pr.inState }); row.appendChild(ports[pr.key]['in']); }
      if (pr.out) { ports[pr.key].out = Port({ dir: 'out', name: pr.key, state: pr.outState }); row.appendChild(ports[pr.key].out); }
    });
    var api = {
      id: id, el: n, head: head, body: body, ports: ports, content: opts.body || null,
      setTitle: function (t) { title.textContent = t; return api; },
      getTitle: function () { return title.textContent; },
      /* add a port to an existing param row (used for overflow hand-off) */
      addPort: function (k, dir) {
        if (!ports[k] || ports[k][dir]) return ports[k] ? ports[k][dir] : null;
        var row = params.querySelector('[data-key="' + k + '"]');
        ports[k][dir] = Port({ dir: dir, name: k }); row.appendChild(ports[k][dir]);
        return ports[k][dir];
      },
      setParam: function (k, v) { if (values[k]) values[k].textContent = v; return api; },
      getParam: function (k) { return values[k] ? values[k].textContent : undefined; },
      setLed: function (st) { led.className = 'nn-led nn-led--head' + (st && st !== 'off' ? ' nn-led--' + st : ''); return api; }
    };
    api.setLed(opts.led == null ? 'on' : opts.led);
    if (opts.selected) n.classList.add('is-selected');
    api.opts = opts;
    n._nn = api;
    return api;
  }

  /* ---------------- Bodies (node content presets) ---------------- */
  var Body = {
    /* Text input with REC / SEND, as in the reference “s60-in”. */
    input: function (o) {
      o = o || {};
      var el = h('div', 'nn-input');
      var field = h('textarea', 'nn-field t-field', el);
      field.placeholder = o.placeholder || 'enter input';
      field.spellcheck = false;
      if (o.value) field.value = o.value;
      var row = h('div', 'nn-actions', el);
      var rec = Button({ label: o.recLabel || 'rec', toggle: 'pulse', onClick: function (e, b) { if (o.onRec) o.onRec(b.getAttribute('aria-pressed') === 'true'); } });
      var send = Button({ label: o.sendLabel || 'send', onClick: function () { if (o.onSend) o.onSend(field.value); } });
      row.appendChild(rec); row.appendChild(send);
      var api = { el: el, field: field, rec: rec, send: send };
      /* focus view: a bigger copy whose text flows back on close */
      api.detail = function () {
        var d = Body.input({ placeholder: field.placeholder, value: field.value, onRec: o.onRec, onSend: o.onSend });
        d.onClose = function () { field.value = d.field.value; };
        return d;
      };
      return api;
    },
    /* Image viewer; draws a procedural liquid-chrome field as placeholder art. */
    viewer: function (o) {
      o = o || {};
      var el = h('div', 'nn-viewer');
      var frame = h('div', 'nn-viewer__frame', el);
      if (o.src) {
        var img = h('img', 'nn-viewer__img', frame);
        img.src = o.src; img.alt = o.alt || ''; img.draggable = false;
        return { el: el, img: img, kind: 'image', render: function () {}, rerender: function (src) { if (typeof src === 'string') img.src = src; },
          detail: function () { return Body.viewer({ aspect: o.aspect, src: img.src, alt: img.alt }); } };
      }
      var cv = h('canvas', null, frame);
      var aspect = o.aspect || 0.8;
      var W = o.resW || (aspect >= 1 ? 320 : 200), H = Math.round(W / aspect);
      cv.width = W; cv.height = H;
      var ctx = cv.getContext('2d');
      var curSeed = o.seed == null ? 1.3 : o.seed;
      function render(seed) {
        seed = seed == null ? curSeed : seed;
        curSeed = seed;
        var img = ctx.createImageData(W, H), d = img.data, i = 0;
        for (var y = 0; y < H; y++) {
          for (var x = 0; x < W; x++) {
            var nx = x / Math.min(W, H) * 3.2, ny = y / Math.min(W, H) * 3.2;
            var a = nx + 0.7 * Math.sin(ny * 1.6 + seed) + 0.35 * Math.sin(nx * 2.4 + ny * 1.2 + seed * 1.7);
            var b = ny + 0.55 * Math.sin(nx * 1.8 - seed * 0.8);
            var v = Math.sin(a * 2.2 + Math.sin(b * 2.3 + seed * 0.5) * 1.9);
            var c = 0.5 + 0.5 * Math.sin(5.2 * v + 1.8 * Math.sin(b * 2.7));
            var g = Math.round(255 * (0.05 + 0.93 * Math.pow(c, 1.7)));
            d[i++] = g; d[i++] = g; d[i++] = g; d[i++] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
      }
      render(o.seed);
      return {
        el: el, canvas: cv, render: render, kind: 'image',
        setRes: function (w2) { if (w2 === W) return; W = w2; H = Math.round(W / aspect); cv.width = W; cv.height = H; render(); },
        detail: function () { return Body.viewer({ aspect: aspect, seed: curSeed, resW: W * 2 }); },
        meta: function () { return [{ key: 'seed', value: curSeed.toFixed(2) }, { key: 'frame', value: (aspect < 1 ? '9:16' : aspect > 1 ? '16:9' : '1:1') }]; },
        rerender: function (seed) {
          frame.classList.add('is-rendering');
          setTimeout(function () { render(seed); frame.classList.remove('is-rendering'); }, 220);
        }
      };
    },
    /* Result text. variant 'text' (default) = recessed well, the “text node”;
       variant 'quote' = no well, set like the input field, the “quote node”. */
    output: function (o) {
      o = o || {};
      var quote = o.variant === 'quote';
      var el = h('div', 'nn-output' + (quote ? ' nn-output--quote' : ''));
      /* text node: t-text (Helvetica Light, long-text size); quote node: t-quote (Helvetica Light, input size) */
      var well = h('div', (quote ? 'nn-quote t-quote' : 'nn-well t-text') + ' is-empty', el, o.placeholder || 'waiting for input…');
      var timer = 0, spillFn = null, unspillFn = null, isSwapped = false, size = null;
      /* The frame never scrolls and never overflows. */
      function overflows(text) {
        if (well.isConnected && well.clientHeight) {
          size = { w: well.offsetWidth, h: well.offsetHeight };
          var keep = Array.prototype.slice.call(well.childNodes);
          well.textContent = text;
          var over = well.scrollHeight > well.clientHeight + 1;
          well.textContent = ''; keep.forEach(function (c) { well.appendChild(c); });
          return over;
        }
        if (!size) return false;
        var m = h('div', well.className.replace('is-empty', ''), document.body, text);
        m.style.cssText = 'position:fixed;left:-10000px;top:0;visibility:hidden;box-sizing:border-box;width:' + size.w + 'px;height:' + size.h + 'px;';
        var o2 = m.scrollHeight > m.clientHeight + 1;
        m.remove();
        return o2;
      }
      /* off canvas there is nowhere to hand off to: cut at a word and end with … */
      function truncate(text) {
        var fits = function (t) { well.textContent = t; return well.scrollHeight <= well.clientHeight + 1; };
        if (!well.clientHeight || fits(text)) return text;
        var lo = 0, hi = text.length;
        while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (fits(text.slice(0, mid).replace(/\s+$/, '') + '…')) lo = mid; else hi = mid - 1; }
        var n = lo, ws = text.slice(0, n).search(/\s\S*$/);
        if (ws > 0 && n - ws < 24) n = ws;
        return text.slice(0, n).replace(/\s+$/, '') + '…';
      }
      var shownText = '', detailText = o.detail || '';
      var api = {
        el: el, well: well, kind: 'output', variant: quote ? 'quote' : 'text',
        bindSpill: function (fn, unfn) { if (o.spill !== false) { spillFn = fn; unspillFn = unfn; } },
        /* a text / quote node may be the summary of a longer text: the focus view shows that */
        setDetail: function (full) { detailText = full || ''; return api; },
        getText: function () { return shownText; },
        getDetail: function () { return detailText || shownText; },
        setText: function (text, typed, detail) {
          clearInterval(timer);
          shownText = text;
          if (detail != null) detailText = detail;
          if (spillFn) {
            if (overflows(text)) { isSwapped = true; spillFn(text, typed); return; }
            if (isSwapped) { isSwapped = false; unspillFn(); }
          }
          well.classList.remove('is-empty');
          var full = spillFn ? text : truncate(text);
          if (!typed) { well.textContent = full; return; }
          var i = 0; well.textContent = '';
          var caret = h('span', 'nn-caret');
          var tn = document.createTextNode('');
          well.appendChild(tn); well.appendChild(caret);
          timer = setInterval(function () {
            i = Math.min(full.length, i + Math.max(1, Math.round(full.length / 60)));
            tn.nodeValue = full.slice(0, i);
            if (i >= full.length) { clearInterval(timer); setTimeout(function () { caret.remove(); }, 900); }
          }, 18);
        }
      };
      return api;
    },
    /* Shortcut for output({ variant: 'quote' }). */
    quote: function (o) { o = o || {}; o.variant = 'quote'; return Body.output(o); },
    /* Image node content; same as viewer. Pass src for a real picture. */
    image: function (o) { return Body.viewer(o); },
    /* In-node diagram (see Diagram). */
    diagram: function (o) { return Diagram(o); },
    /* Big numeric readout, like a CHOP null. */
    value: function (o) {
      o = o || {};
      var el = h('div', 'nn-value t-readout');
      var num = h('span', null, el, o.value == null ? '0' : String(o.value));
      if (o.unit) h('span', 'nn-value__unit t-label', el, o.unit);
      return { el: el, set: function (v) { num.textContent = String(v); },
        detail: function () { return Body.value({ value: num.textContent, unit: o.unit }); } };
    }
  };

  /* ---------------- Diagram ----------------
     The in-node picture, after TouchDesigner's operator viewers:
     'wave'  — a CHOP channel drawn as a grey filled band with a light top edge,
               a channel letter, end markers and a dashed baseline;
     'noise' — a TOP texture: soft grayscale blobs.
     Always grayscale; lives in a recessed frame like the image viewer. */
  var liveSet = [], liveRaf = 0, liveLast = 0;
  function liveTick(now) {
    liveRaf = 0;
    if (now - liveLast > 33) {
      liveLast = now;
      for (var i = liveSet.length - 1; i >= 0; i--) {
        var d = liveSet[i];
        if (!d.el.isConnected) { if (d.seen) liveSet.splice(i, 1); continue; }
        d.seen = true; d.tick(now / 1000);
      }
    }
    if (liveSet.length) liveRaf = requestAnimationFrame(liveTick);
  }
  function waveBand(W, H, seed, ph, amp) {
    var n = 120, padX = 14, top = [], bot = [], mid = H * 0.5;
    for (var i = 0; i <= n; i++) {
      var t = i / n, x = padX + t * (W - padX * 2);
      var c = mid + H * 0.2 * amp * (0.62 * Math.sin(t * 6.3 + seed + ph) + 0.38 * Math.sin(t * 13.7 + seed * 2.3 - ph * 1.4));
      var w = H * (0.035 + 0.17 * amp * Math.pow(Math.abs(Math.sin(t * 9.4 + seed * 1.7 + ph * 0.6)), 1.6) * (0.55 + 0.45 * Math.sin(t * 3.1 + seed)));
      top.push([x, c - w]); bot.push([x, c + w]);
    }
    var f = function (p) { return r1(p[0]) + ',' + r1(p[1]); };
    var edge = 'M' + top.map(f).join(' L');
    var band = edge + ' L' + bot.reverse().map(f).join(' L') + ' Z';
    return { band: band, edge: edge, start: top[0], end: top[top.length - 1], c0: (top[0][1] + bot[bot.length - 1][1]) / 2 };
  }
  function Diagram(o) {
    o = o || {};
    var kind = o.kind === 'noise' ? 'noise' : 'wave';
    var aspect = o.aspect || (kind === 'noise' ? 1 : 1.6);
    var el = h('div', 'nn-diagram nn-diagram--' + kind);
    var frame = h('div', 'nn-diagram__frame', el);
    frame.style.aspectRatio = String(aspect);
    var api = { el: el, kind: kind, seed: o.seed == null ? 1 : o.seed };
    api.detail = function () { var c = {}; for (var k in o) c[k] = o[k]; c.seed = api.seed; return Diagram(c); };
    if (kind === 'wave') {
      var W = 240, H = Math.round(W / aspect);
      var svgEl = s('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', 'class': 'nn-diagram__svg' }, frame);
      s('line', { 'class': 'nn-diagram__grid', x1: 8, x2: W - 8, y1: H - 10, y2: H - 10 }, svgEl);
      var band = s('path', { 'class': 'nn-diagram__band' }, svgEl);
      var edge = s('path', { 'class': 'nn-diagram__edge' }, svgEl);
      var m0 = s('circle', { 'class': 'nn-diagram__mark', r: 2 }, svgEl);
      var m1 = s('circle', { 'class': 'nn-diagram__mark', r: 2 }, svgEl);
      if (o.label) h('span', 'nn-diagram__label t-param', frame, o.label);
      var amp = o.amp == null ? 1 : o.amp, ph = 0;
      var draw = function (phase) {
        ph = phase == null ? ph : phase;
        var g = waveBand(W, H, api.seed, ph, amp);
        band.setAttribute('d', g.band); edge.setAttribute('d', g.edge);
        m0.setAttribute('cx', r1(g.start[0])); m0.setAttribute('cy', r1(g.start[1]));
        m1.setAttribute('cx', r1(g.end[0])); m1.setAttribute('cy', r1(g.end[1]));
      };
      draw(0);
      api.set = function (seed) { api.seed = seed; draw(); };
      if (o.live !== false) {
        var speed = o.speed || 0.35;
        liveSet.push({ el: el, tick: function (t) { draw(t * speed); } });
        if (!liveRaf) liveRaf = requestAnimationFrame(liveTick);
      }
    } else {
      /* small random grid scaled up with smoothing = soft blobs */
      var small = document.createElement('canvas'), N = 7;
      small.width = N; small.height = N;
      var big = h('canvas', 'nn-diagram__tex', frame);
      big.width = 120; big.height = Math.round(120 / aspect);
      var sctx = small.getContext('2d'), bctx = big.getContext('2d');
      var rnd = function (sd) { var x = Math.sin(sd * 9301 + 49297) * 233280; return x - Math.floor(x); };
      var paint = function (t) {
        var img = sctx.createImageData(N, N);
        for (var i = 0; i < N * N; i++) {
          var a = rnd(api.seed * 31 + i), b = rnd(api.seed * 17 + i * 3);
          var v = 0.5 + 0.5 * Math.sin(a * 6.283 + t * (0.6 + b));
          var g = Math.round(30 + 200 * Math.pow(v, 1.3));
          img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = g; img.data[i * 4 + 3] = 255;
        }
        sctx.putImageData(img, 0, 0);
        bctx.imageSmoothingEnabled = true; bctx.imageSmoothingQuality = 'high';
        bctx.drawImage(small, 0, 0, big.width, big.height);
      };
      paint(0);
      api.set = function (seed) { api.seed = seed; paint(0); };
      if (o.live !== false) {
        liveSet.push({ el: el, tick: function (t) { paint(t * (o.speed || 0.5)); } });
        if (!liveRaf) liveRaf = requestAnimationFrame(liveTick);
      }
    }
    return api;
  }

  /* ---------------- Decode ----------------
     Text resolves out of noise: every visible character starts as a random glyph (dimmed),
     keeps flickering, and locks into the real character as a soft front sweeps from the
     first character to the last. Whitespace is kept, so lines barely re-wrap. */
  var DECODE_GLYPHS = 'abcdefghijklmnopqrstuvwxyz0123456789#%&*+=/<>-_:';
  function esc(t) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function decode(el, o) {
    o = o || {};
    if (!el) return;
    var target = o.text != null ? o.text : el.textContent;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = target; return; }
    var n = target.length; if (!n) return;
    var dur = o.duration || clamp(n * 3.2, 420, 1300), delay = o.delay || 0, band = o.band || Math.max(6, Math.round(n * 0.04));
    var token = {}; el._nnDecode = token;
    var noise = target.split('').map(function (c) { return /\s/.test(c) ? c : DECODE_GLYPHS[(Math.random() * DECODE_GLYPHS.length) | 0]; });
    var t0 = performance.now() + delay;
    /* site extension (performance): in a scrolling box only the part in view can be seen;
       past it the real text is laid out as is, and the animation ends once the front has
       swept the visible part. The timing of what can be seen is unchanged. */
    var sh = el.scrollHeight, ch = el.clientHeight, vis = n;
    if (ch && sh > ch * 1.2) vis = Math.min(n, Math.ceil(n * (el.scrollTop + ch * 1.25) / sh) + band);
    function paint(head) {
      var done = target.slice(0, head), rest = '';
      for (var i = head; i < vis; i++) {
        var c = target[i];
        if (/\s/.test(c)) { rest += c; continue; }
        /* the front flickers every frame, the far noise only now and then */
        if (i < head + band || Math.random() < 0.18) noise[i] = DECODE_GLYPHS[(Math.random() * DECODE_GLYPHS.length) | 0];
        rest += noise[i];
      }
      el.innerHTML = esc(done) + (rest ? '<span class="nn-decode">' + esc(rest) + '</span>' : '') + (vis < n && head < vis ? esc(target.slice(vis)) : '');
    }
    paint(0);
    (function step(now) {
      if (el._nnDecode !== token) return;
      var p = clamp((now - t0) / dur, 0, 1);
      var e = 1 - Math.pow(1 - p, 2);
      var head = Math.floor(e * n);
      if (p >= 1 || head >= vis) { el.textContent = target; el._nnDecode = null; if (o.done) o.done(); return; }
      paint(head);
      requestAnimationFrame(step);
    })(performance.now());
  }
  /* decode every readable line of a window: body text first, then titles and values */
  function decodeAll(root, delay) {
    var body = root.querySelectorAll('.nn-long__text, .nn-well, .nn-quote, .nn-file__excerpt');
    for (var i = 0; i < body.length; i++) decode(body[i], { delay: delay });
    var small = root.querySelectorAll('.nn-node__title, .nn-param__v');
    for (var j = 0; j < small.length; j++) decode(small[j], { delay: delay, duration: 360 + j * 40 });
  }

  /* ---------------- Canvas ---------------- */
  function Canvas(container, opts) {
    opts = opts || {};
    var MINZ = opts.minZoom || 0.25, MAXZ = opts.maxZoom || 2.5;
    /* viscous drag: an over-damped spring (no bounce, honey-like lag), a sticky pickup
       threshold, and a velocity-driven shear that settles with one soft wobble */
    var VISC = { k: 0.08, damp: 0.58, skewK: 0.2, skewDamp: 0.6, skewPerV: 0.35, skewMax: 7, stretchPerV: 0.004, stretchMax: 0.05 };
    var STICK = 10, lastT = 0;
    /* site extension (performance): frames a settled window / board keeps its layer */
    var LAYER_HOLD = 8, lastV = { x: 0, y: 0, z: 1 }, vStill = 0, worldWC = false;
    var DWELL_MS = 650; /* hover this long before the halo starts to glow */
    var root = h('div', 'nn-canvas', container);
    root.tabIndex = 0;
    var world = h('div', 'nn-world', root);
    var svg = s('svg', { 'class': 'nn-wires', width: '1', height: '1' }, world);
    var refLayer = s('g', {}, svg);
    var wireLayer = s('g', {}, svg);
    var fxLayer = s('g', {}, svg);
    if (opts.path) h('div', 'nn-crumb t-hud', root, opts.path);
    var hud = opts.hud === false ? null : h('div', 'nn-hud t-hud', root);
    if (opts.hint !== false) h('div', 'nn-hint t-hud', root, opts.hint || 'port → port: wire · dbl-click wire: cut · drag: pan · wheel: zoom · F: fit');

    var view = { x: 0, y: 0, z: 1 }, target = { x: 0, y: 0, z: 1 }, anchor = null;
    var nodes = {}, wires = [], pulses = [], listeners = {}, topZ = 1, spawnN = 0;
    var pitch = tokenNum('grid-pitch', 24), tension = tokenNum('wire-tension', 0.5);
    var rect = root.getBoundingClientRect();
    var refs = [];
    var pending = null, selected = null, armed = opts.wheel !== 'armed', raf = 0, hudText = '';

    function emit(name, data) { (listeners[name] || []).forEach(function (fn) { fn(data); }); }
    function refreshRect() { rect = root.getBoundingClientRect(); }
    function toWorld(cx, cy) { return [(cx - rect.left - view.x) / view.z, (cy - rect.top - view.y) / view.z]; }
    function kick() { if (!raf) raf = requestAnimationFrame(frame); }
    function ref(e) { return e.rec.api.id + '.' + e.key; }
    function parse(r) {
      var i = r.lastIndexOf('.');
      return { rec: nodes[r.slice(0, i)], key: r.slice(i + 1) };
    }

    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.target === root) refreshRect();
        else if (en.target._rec) en.target._rec.measured = false;
      });
      kick();
    }) : null;
    if (ro) ro.observe(root);

    /* ---- geometry ---- */
    function measure(rec) {
      var tf = rec.el.style.transform;
      rec.el.style.transform = 'translate(' + rec.x + 'px,' + rec.y + 'px)';
      var nr = rec.el.getBoundingClientRect();
      rec.offs = {};
      for (var k in rec.api.ports) {
        ['in', 'out'].forEach(function (dir) {
          var p = rec.api.ports[k][dir];
          if (!p) return;
          var pr = p.getBoundingClientRect();
          rec.offs[k + ':' + dir] = [(pr.left + pr.width / 2 - nr.left) / view.z, (pr.top + pr.height / 2 - nr.top) / view.z];
        });
      }
      rec.w = rec.el.offsetWidth; rec.h = rec.el.offsetHeight;
      rec.el.style.transform = tf;
      rec.measured = true;
    }
    function portPos(rec, key, dir) {
      var o = rec.offs && rec.offs[key + ':' + dir];
      if (!o) return [rec.x, rec.y];
      var lx = o[0], ly = o[1];
      if (rec.gsx && (rec.gsx !== 1 || rec.gsy !== 1)) { lx *= rec.gsx; ly *= rec.gsy; }
      else if (rec.sk || (rec.sy && rec.sy !== 1)) { /* follow the viscous deformation */
        var gy = rec.gy || 0, y1 = gy + (ly - gy) * (rec.sy || 1);
        lx = lx + (y1 - gy) * Math.tan((rec.sk || 0) * Math.PI / 180); ly = y1;
      }
      return [rec.x + lx, rec.y + ly];
    }
    function markPorts() {
      root.querySelectorAll('.nn-port--linked').forEach(function (p) { p.classList.remove('nn-port--linked'); });
      wires.forEach(function (w) {
        var a = w.from.rec.api.ports[w.from.key], b = w.to.rec.api.ports[w.to.key];
        if (a && a.out) a.out.classList.add('nn-port--linked');
        if (b && b['in']) b['in'].classList.add('nn-port--linked');
      });
    }

    /* ---- selection ---- */
    function select(item) {
      if (selected) {
        if (selected.rec) selected.rec.el.classList.remove('is-selected');
        if (selected.wire) selected.wire.w.state('selected', false);
      }
      selected = item;
      if (item && item.rec) item.rec.el.classList.add('is-selected');
      if (item && item.wire) item.wire.w.state('selected', true);
      emit('select', item);
    }

    /* ---- nodes ---- */
    function addNode(o, pos) {
      var api = o && o.el && o.ports ? o : Node(o);
      pos = pos || o || {};
      var rec = { api: api, el: api.el, x: pos.x || 0, y: pos.y || 0, measured: false };
      rec.tx = rec.x; rec.ty = rec.y;
      api.el._rec = rec;
      api.el.style.zIndex = ++topZ;
      api.el.style.transform = 'translate(' + rec.x + 'px,' + rec.y + 'px)';
      api.el.classList.add('is-entering');
      api.el.addEventListener('animationend', function f(ev) { if (ev.animationName === 'nn-enter') { api.el.classList.remove('is-entering'); api.el.removeEventListener('animationend', f); } });
      world.appendChild(api.el);
      nodes[api.id] = rec;
      if (ro) ro.observe(api.el);
      bindNode(rec);
      if (api.content && api.content.bindSpill) api.content.bindSpill(
        function (text, typed) { spill(api.id, text, typed); },
        function () { unspill(api.id); });
      kick();
      return api;
    }
    /* Overflow hand-off: when a text / quote node's text does not fit, the node is
       swapped IN PLACE for a long text node with the same id, position and width; its
       wires move over (in → text in, out → text out). unspill() swaps it back. */
    var swapped = {};
    function detach(rec) {
      wires.slice().forEach(function (w) { if (w.from.rec === rec || w.to.rec === rec) removeWire(w, true); });
      if (ro) ro.unobserve(rec.el);
      rec.el.remove();
      delete nodes[rec.api.id];
      if (selected && selected.rec === rec) selected = null;
    }
    function swapNodes(oldRec, newApi, inKey, outKey) {
      var ins = [], outs = [];
      wires.forEach(function (w) {
        if (w.to.rec === oldRec) ins.push(w.from);
        if (w.from.rec === oldRec) outs.push(w.to);
      });
      var pos = { x: oldRec.tx, y: oldRec.ty }, z = oldRec.el.style.zIndex, wasSel = selected && selected.rec === oldRec;
      detach(oldRec);
      addNode(newApi, pos);
      var nrec = nodes[newApi.id];
      nrec.el.style.zIndex = z;
      if (wasSel) select({ rec: nrec });
      if (inKey) ins.forEach(function (f) { connect(f, { rec: nrec, key: inKey }, { draw: false }); });
      if (outKey) outs.forEach(function (t) { connect({ rec: nrec, key: outKey }, t, { draw: false }); });
      return nrec;
    }
    function spill(id, text, typed) {
      var rec = nodes[id]; if (!rec || (focusState && focusState.id === id)) return;
      var sw = swapped[id];
      if (!sw) {
        var longApi = Node({ variant: 'long', id: id, title: rec.api.getTitle ? rec.api.getTitle() : id, placeholder: '', params: rowsOf(rec.api) });
        var keys = Object.keys(rec.api.ports);
        var inKey = null, outKey = null;
        keys.forEach(function (k) { if (!inKey && rec.api.ports[k]['in']) inKey = k; if (!outKey && rec.api.ports[k].out) outKey = k; });
        sw = swapped[id] = { orig: rec.api, inKey: inKey, outKey: outKey, long: longApi };
        replaceNode(rec, longApi, { x: rec.tx, y: rec.ty }, function (dir, key) { return longApi.ports[key] && longApi.ports[key][dir] ? key : firstKey(longApi, dir); });
      }
      sw.long.setText(text, typed);
      emit('spill', { id: id, to: 'long' });
    }
    function unspill(id) {
      var sw = swapped[id], rec = nodes[id];
      if (!sw || !rec || (focusState && focusState.id === id)) return;
      delete swapped[id];
      replaceNode(rec, sw.orig, { x: rec.tx, y: rec.ty }, function (dir, key) { return sw.orig.ports[key] && sw.orig.ports[key][dir] ? key : (dir === 'in' ? sw.inKey : sw.outKey); });
      emit('spill', { id: id, to: 'node' });
    }
    function removeNode(rec) {
      wires.slice().forEach(function (w) { if (w.from.rec === rec || w.to.rec === rec) removeWire(w); });
      refs.slice().forEach(function (r) { if (r.a === rec || r.b === rec) { r.g.remove(); refs.splice(refs.indexOf(r), 1); } });
      if (ro) ro.unobserve(rec.el);
      rec.el.remove();
      delete nodes[rec.api.id];
      if (selected && selected.rec === rec) selected = null;
      emit('remove', rec.api);
      kick();
    }
    function bindNode(rec0) {
      var el0 = rec0.el;
      if (el0._nnBound) return;
      el0._nnBound = true;
      /* hover dwell: rest the pointer on a window and a halo slowly lights up and breathes */
      var dwellT = 0;
      function dwellOff() { clearTimeout(dwellT); el0.classList.remove('is-dwell'); }
      el0.addEventListener('pointerenter', function (e) {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        clearTimeout(dwellT);
        dwellT = setTimeout(function () {
          if (el0.isConnected && !pending && !(el0._rec && el0._rec.dragging)) el0.classList.add('is-dwell');
        }, DWELL_MS);
      });
      el0.addEventListener('pointerleave', dwellOff);
      el0.addEventListener('pointerdown', dwellOff);
      el0.addEventListener('click', function (e) {
        var rec = el0._rec;
        if (!rec || el0._moved || opts.focus === false) return;
        if (e.target.closest('textarea,input,button,select,a,[contenteditable],.nn-port,.nn-nofocus')) return;
        var sel = window.getSelection && window.getSelection();
        if (sel && String(sel).length) return;
        focusNode(rec);
      });
      el0.addEventListener('pointerdown', function (e) {
        var rec = el0._rec;
        el0._moved = false;
        if (!rec || e.button !== 0) return;
        e.stopPropagation();
        armed = true; root.classList.add('is-armed');
        refreshRect();
        var port = e.target.closest('.nn-port');
        if (port) return startWire(e, rec, port);
        rec.el.style.zIndex = ++topZ;
        select({ rec: rec });
        if (e.target.closest('textarea,input,button,select,[contenteditable],.nn-well,.nn-scroll,.nn-nodrag')) return;
        e.preventDefault();
        root.focus({ preventScroll: true });
        var p0 = toWorld(e.clientX, e.clientY), ox = p0[0] - rec.tx, oy = p0[1] - rec.ty;
        var bx = rec.tx, by = rec.ty, sx = e.clientX, sy = e.clientY, stuck = true;
        /* deform around the grab point */
        rec.gx = ox; rec.gy = oy;
        rec.el.style.transformOrigin = ox + 'px ' + oy + 'px';
        rec.el.classList.add('is-dragging', 'is-stuck');
        rec.dragging = true;
        track(e, rec.el, function (ev) {
          var p = toWorld(ev.clientX, ev.clientY);
          var tx = p[0] - ox, ty = p[1] - oy;
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 4) el0._moved = true;
          if (stuck) {
            /* viscous pickup: the node clings to the canvas, stretching a little, until it tears free */
            if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < STICK) { tx = bx + (tx - bx) * 0.22; ty = by + (ty - by) * 0.22; }
            else { stuck = false; rec.el.classList.remove('is-stuck'); }
          }
          rec.tx = tx; rec.ty = ty;
          if (opts.snap) { rec.tx = Math.round(rec.tx / pitch) * pitch; rec.ty = Math.round(rec.ty / pitch) * pitch; }
          if (focusState && focusState.id === rec.api.id && el0._moved) roomAfterDrag(rec);
          kick();
        }, function () { rec.dragging = false; rec.el.classList.remove('is-dragging', 'is-stuck'); if (el0._moved) roomAfterDrag(rec); emit('move', rec.api); kick(); });
      });
    }

    /* ---- wires ---- */
    function makeWire(from, to) {
      var w = { from: from, to: to, w: Wire({ tension: tension }) };
      w.w.el._wire = w;
      wireLayer.appendChild(w.w.el);
      w.w.el.addEventListener('pointerdown', function (e) { e.stopPropagation(); armed = true; root.focus({ preventScroll: true }); });
      w.w.el.addEventListener('click', function (e) { e.stopPropagation(); select({ wire: w }); });
      w.w.el.addEventListener('dblclick', function (e) { e.stopPropagation(); removeWire(w); });
      return w;
    }
    function connect(a, b, o) {
      var f = typeof a === 'string' ? parse(a) : a, t = typeof b === 'string' ? parse(b) : b;
      if (!f.rec || !t.rec) return null;
      wires.slice().forEach(function (x) { if (x.to.rec === t.rec && x.to.key === t.key) removeWire(x, true); });
      var w = makeWire(f, t);
      wires.push(w);
      if (!o || o.draw !== false) w.drawStart = performance.now();
      markPorts();
      emit('connect', { from: ref(f), to: ref(t), wire: w });
      kick();
      return w;
    }
    function removeWire(w, instant) {
      var i = wires.indexOf(w);
      if (i < 0) return;
      wires.splice(i, 1);
      if (selected && selected.wire === w) selected = null;
      if (instant) w.w.el.remove();
      else { w.w.state('dying'); setTimeout(function () { w.w.el.remove(); }, 280); }
      markPorts();
      emit('disconnect', { from: ref(w.from), to: ref(w.to) });
      kick();
    }

    /* Drag a new wire out of a port (or pick up an existing one by its input end). */
    function startWire(e, rec, portEl) {
      e.preventDefault();
      var key = portEl.dataset.port, dir = portEl.dataset.dir, fixed, start;
      if (dir === 'in') {
        var ex = null;
        wires.forEach(function (w) { if (w.to.rec === rec && w.to.key === key) ex = w; });
        if (ex) { fixed = { rec: ex.from.rec, key: ex.from.key, dir: 'out' }; start = portPos(rec, key, 'in'); removeWire(ex, true); }
        else { fixed = { rec: rec, key: key, dir: 'in' }; start = portPos(rec, key, 'in'); }
      } else {
        fixed = { rec: rec, key: key, dir: 'out' }; start = portPos(rec, key, 'out');
      }
      var pw = Wire({ tension: tension, state: 'pending' });
      wireLayer.appendChild(pw.el);
      pending = { fixed: fixed, want: fixed.dir === 'out' ? 'in' : 'out', end: start.slice(), pointer: toWorld(e.clientX, e.clientY), snap: null, w: pw };
      root.classList.add('is-wiring');
      track(e, root, function (ev) {
        pending.pointer = toWorld(ev.clientX, ev.clientY);
        findSnap();
        kick();
      }, function () {
        var p = pending; pending = null;
        root.classList.remove('is-wiring');
        if (p.snapEl) p.snapEl.classList.remove('nn-port--snap');
        if (p.snap) {
          p.w.el.remove();
          var a = p.fixed.dir === 'out' ? p.fixed : p.snap, b = p.fixed.dir === 'out' ? p.snap : p.fixed;
          connect({ rec: a.rec, key: a.key }, { rec: b.rec, key: b.key }, { draw: false });
        } else {
          p.w.state('dying');
          setTimeout(function () { p.w.el.remove(); }, 280);
        }
        kick();
      });
      kick();
    }
    function findSnap() {
      var best = null, bestD = 30 / view.z, p = pending;
      for (var id in nodes) {
        var rec = nodes[id];
        if (rec === p.fixed.rec) continue;
        for (var k in rec.api.ports) {
          if (!rec.api.ports[k][p.want]) continue;
          var q = portPos(rec, k, p.want), d = Math.hypot(q[0] - p.pointer[0], q[1] - p.pointer[1]);
          if (d < bestD) { bestD = d; best = { rec: rec, key: k, dir: p.want }; }
        }
      }
      var el = best ? best.rec.api.ports[best.key][best.dir] : null;
      if (p.snapEl && p.snapEl !== el) p.snapEl.classList.remove('nn-port--snap');
      if (el) el.classList.add('nn-port--snap');
      p.snap = best; p.snapEl = el;
      p.w.state('snap', !!best);
    }

    /* Reference link: a dotted straight line with an arrowhead, node edge to node edge.
       It shows a dependency (one node reads another's parameter), not data flow. */
    function reference(aId, bId) {
      var a = nodes[aId], b = nodes[bId];
      if (!a || !b) return null;
      var g = s('g', { 'class': 'nn-ref' }, refLayer);
      var line = s('path', { 'class': 'nn-ref__line' }, g);
      var head = s('path', { 'class': 'nn-ref__head', d: 'M0,0 L-7,-3.6 L-7,3.6 Z' }, g);
      var r = { a: a, b: b, g: g, line: line, head: head };
      refs.push(r);
      kick();
      return r;
    }
    function edgePoint(rec, dx, dy, gap) {
      var hw = (rec.w || rec.el.offsetWidth) / 2, hh = (rec.h || rec.el.offsetHeight) / 2;
      var t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
      var len = Math.hypot(dx, dy) || 1;
      return [rec.x + hw + dx * t + dx / len * gap, rec.y + hh + dy * t + dy / len * gap];
    }
    function updateRef(r) {
      var ca = [r.a.x + (r.a.w || 0) / 2, r.a.y + (r.a.h || 0) / 2], cb = [r.b.x + (r.b.w || 0) / 2, r.b.y + (r.b.h || 0) / 2];
      var dx = cb[0] - ca[0], dy = cb[1] - ca[1];
      var p = edgePoint(r.a, dx, dy, 6), q = edgePoint(r.b, -dx, -dy, 6);
      r.line.setAttribute('d', 'M' + r1(p[0]) + ',' + r1(p[1]) + ' L' + r1(q[0]) + ',' + r1(q[1]));
      r.head.setAttribute('transform', 'translate(' + r1(q[0]) + ',' + r1(q[1]) + ') rotate(' + r1(Math.atan2(dy, dx) * 180 / Math.PI) + ')');
    }

    /* Send a travelling signal along every wire leaving `fromRef` ("node.key"). */
    function pulse(fromRef, o) {
      o = o || {};
      var f = parse(fromRef), n = 0;
      wires.forEach(function (w) {
        if (w.from.rec !== f.rec || w.from.key !== f.key) return;
        var g = s('g', { 'class': 'nn-signal' }, fxLayer);
        var halo = s('circle', { 'class': 'nn-signal__halo', r: 9 }, g);
        var core = s('circle', { 'class': 'nn-signal__core', r: 3 }, g);
        w.w.state('live');
        pulses.push({ w: w, g: g, t0: performance.now(), dur: o.duration || 720, done: o.onArrive });
        n++;
      });
      kick();
      return n;
    }

    /* ---- view ---- */
    function applyView() {
      world.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.z + ')';
    }
    function bounds() {
      var b = null;
      for (var id in nodes) {
        var r = nodes[id], w = r.w || r.el.offsetWidth, hh = r.h || r.el.offsetHeight;
        if (!b) b = [r.tx, r.ty, r.tx + w, r.ty + hh];
        else { b[0] = Math.min(b[0], r.tx); b[1] = Math.min(b[1], r.ty); b[2] = Math.max(b[2], r.tx + w); b[3] = Math.max(b[3], r.ty + hh); }
      }
      return b;
    }
    function fit(pad, instant) {
      refreshRect();
      var b = bounds();
      if (!b) return;
      pad = pad == null ? 56 : pad;
      var bw = b[2] - b[0], bh = b[3] - b[1];
      var z = clamp(Math.min((rect.width - pad * 2) / bw, (rect.height - pad * 2 - 24) / bh), MINZ, opts.maxFit || 1);
      anchor = null;
      target.z = z;
      target.x = (rect.width - bw * z) / 2 - b[0] * z;
      target.y = (rect.height - 24 - bh * z) / 2 - b[1] * z;
      if (instant) { view.x = target.x; view.y = target.y; view.z = target.z; }
      kick();
    }
    function zoomAt(sx, sy, nz) {
      anchor = { sx: sx, sy: sy, wx: (sx - view.x) / view.z, wy: (sy - view.y) / view.z };
      target.z = clamp(nz, MINZ, MAXZ);
      kick();
    }

    /* ---- focus: click a window to enlarge it ON THE CANVAS ----
       The node itself grows in place (from its centre), proportionally: the window gets
       bigger, the type does not, so the extra room shows more of the content. Nothing is
       dimmed or blurred; the rest of the canvas stays as it is, wires stay attached, and the
       view pans just enough to keep the enlarged window in sight. What it grows into:
         text / quote node → a large long text node with the full (detail) text
         long text node    → a large long text node, scrollable
         image node        → the same node larger, re-rendered sharper, with extra detail rows
         file artifact     → the same card larger, with more of its preview
         any other node    → the same node larger (its body supplies a detail() copy)
       Esc, a click on empty canvas, or a click on another node returns it. */
    var focusState = null;
    function tween(dur, ease, fn, done) {
      var t0 = performance.now();
      (function step(now) {
        var p = Math.min(1, (now - t0) / dur);
        fn(ease(p));
        if (p < 1) requestAnimationFrame(step); else if (done) done();
      })(t0);
    }
    var easeOpen = function (p) { return 1 - Math.pow(1 - p, 4); };
    var easeClose = function (p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
    function band(p, a, b) { return clamp((p - a) / (b - a), 0, 1); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function rowsOf(api) {
      var o = api.opts || {};
      return (o.params || []).map(function (p) { return { key: p.key, value: api.getParam ? api.getParam(p.key) : p.value, 'in': p['in'], out: p.out }; });
    }
    function buildDetail(rec, W, H) {
      var api = rec.api, o = api.opts || {}, c = api.content, id = api.id;
      var title = api.getTitle ? api.getTitle() : id;
      if (api.isTerm) {
        var tw = Math.max(W, 360), th = Math.round(tw * 0.75);
        return { api: LongTextNode({ id: id, title: api.getText(), text: api.getDetail() || api.getText(), width: tw, height: th,
          params: [{ key: 'term', value: api.getText(), 'in': !!api.ports.term['in'], out: !!api.ports.term.out }] }) };
      }
      if (api.isLong) return { api: LongTextNode({ id: id, title: title, text: api.getText() || ' ', width: W, height: H, params: rowsOf(api) }) };
      if (c && c.kind === 'output') return { api: LongTextNode({ id: id, title: title, text: c.getDetail() || 'nothing here yet.', width: W, height: H, params: rowsOf(api) }) };
      if (api.isFile) {
        var fo = {}; for (var k in o) fo[k] = o[k];
        fo.width = W; fo.selected = false; fo.id = id;
        return { api: FileNode(fo) };
      }
      var dc = c && c.detail ? c.detail() : null;
      var params = (o.params || []).map(function (p) {
        return { key: p.key, value: api.getParam ? api.getParam(p.key) : p.value, 'in': p['in'], out: p.out };
      });
      if (c && c.meta) params = params.concat(c.meta());
      var no = { id: id, title: title, width: W, params: params, compact: o.compact, body: dc };
      if (o.shape) no.shape = o.shape;
      return { api: Node(no), content: dc };
    }
    function wiresOf(rec) {
      var ins = [], outs = [];
      wires.forEach(function (w) {
        if (w.to.rec === rec) ins.push({ from: w.from, key: w.to.key });
        if (w.from.rec === rec) outs.push({ to: w.to, key: w.from.key });
      });
      return { ins: ins, outs: outs };
    }
    function firstKey(api, dir) { for (var k in api.ports) if (api.ports[k][dir]) return k; return null; }
    /* put newApi where rec is, carrying its wires over; keyFor(dir, key, wire) picks the new port */
    function replaceNode(rec, newApi, pos, keyFor) {
      var ws = wiresOf(rec), wasSel = selected && selected.rec === rec;
      detach(rec);
      addNode(newApi, pos);
      var nrec = nodes[newApi.id];
      nrec.el.classList.remove('is-entering');
      nrec.el.style.zIndex = ++topZ;
      if (wasSel) select({ rec: nrec });
      ws.ins.forEach(function (w) { var k = keyFor('in', w.key, w); if (k && nodes[w.from.rec.api.id] === w.from.rec) connect(w.from, { rec: nrec, key: k }, { draw: false }); });
      ws.outs.forEach(function (w) { var k = keyFor('out', w.key, w); if (k && nodes[w.to.rec.api.id] === w.to.rec) connect({ rec: nrec, key: k }, w.to, { draw: false }); });
      return nrec;
    }
    function makeGhost(rec) {
      var g = rec.el.cloneNode(true);
      g.classList.remove('is-selected', 'is-dragging', 'is-stuck', 'is-entering', 'is-dwell');
      g.classList.add('nn-ghost'); g.removeAttribute('data-id');
      g.style.width = rec.w + 'px'; g.style.height = rec.h + 'px';
      g.style.transformOrigin = '0 0'; g.style.visibility = '';
      var a = rec.el.querySelectorAll('canvas'), b = g.querySelectorAll('canvas');
      for (var i = 0; i < a.length; i++) { try { b[i].getContext('2d').drawImage(a[i], 0, 0); } catch (_) {} }
      return g;
    }
    /* pan (smoothly) so a world rect is fully on screen */
    function reveal(x, y, w, hh) {
      refreshRect();
      var pad = 32, z = target.z;
      var sx = target.x + x * z, sy = target.y + y * z, sw = w * z, sh = hh * z;
      var dx = 0, dy = 0;
      if (sw > rect.width - pad * 2) dx = (rect.width - sw) / 2 - sx;
      else if (sx < pad) dx = pad - sx; else if (sx + sw > rect.width - pad) dx = rect.width - pad - sx - sw;
      if (sh > rect.height - pad * 2 - 24) dy = (rect.height - 24 - sh) / 2 - sy;
      else if (sy < pad) dy = pad - sy; else if (sy + sh > rect.height - pad - 24) dy = rect.height - pad - 24 - sy - sh;
      if (dx || dy) { anchor = null; target.x += dx; target.y += dy; kick(); }
    }
    /* ---- making room: nodes that would sit under the enlarged window are pushed out ----
       Each overlapping node moves the shortest way out (horizontal or vertical, away from
       the window's centre) and keeps a 28px gap; a pushed node becomes an obstacle in turn,
       so chains of neighbours move aside too. Nodes glide on the viscous spring and their
       wires follow. Everything goes back when the window closes, except nodes the user has
       dragged meanwhile. Moving the enlarged window re-runs the layout from the original
       positions, so nodes return when the space frees up. */
    var ROOM = 28;
    /* wire comfort: a data wire stays a calm, single sweep only when its input port sits
       clearly to the right of its output port. Required horizontal run:
       run ≥ max(WIRE_RUN, |dy| × WIRE_SLOPE). Shorter (or negative) runs make the Bézier fold
       into an S or overlap its own ports. */
    var WIRE_RUN = 96, WIRE_SLOPE = 0.4;
    function makeRoom(box, skipId) {
      var st = focusState; if (!st) return;
      var big = nodes[skipId], bigK = big && big.w ? box.w / big.w : 1;
      var items = [], byRec = new Map();
      for (var id in nodes) {
        if (id === skipId) continue;
        var r = nodes[id], base = st.pushed[id];
        var it0 = { id: id, rec: r, x: base ? base.x : r.tx, y: base ? base.y : r.ty, w: r.w || r.el.offsetWidth, h: r.h || r.el.offsetHeight, moved: false, pref: 0 };
        items.push(it0); byRec.set(r, it0);
      }
      /* where a port will be, for the enlarged window (box) or a laid-out item */
      function port(rec, key, dir) {
        var o = rec.offs && rec.offs[key + ':' + dir];
        if (rec === big) return o ? [box.x + o[0] * bigK, box.y + o[1] * bigK] : [box.x + (dir === 'out' ? box.w : 0), box.y + 22];
        var it = byRec.get(rec);
        return o ? [it.x + o[0], it.y + o[1]] : [it.x + (dir === 'out' ? it.w : 0), it.y + 22];
      }
      /* nodes wired to the enlarged window prefer to step aside along the wire: upstream left, downstream right */
      wires.forEach(function (w) {
        if (w.from.rec === big && byRec.has(w.to.rec)) byRec.get(w.to.rec).pref = 1;
        if (w.to.rec === big && byRec.has(w.from.rec)) byRec.get(w.from.rec).pref = -1;
      });
      function hit(a, o) { return a.x < o.x + o.w + ROOM && a.x + a.w + ROOM > o.x && a.y < o.y + o.h + ROOM && a.y + a.h + ROOM > o.y; }
      function collide() {
        var any = false;
        for (var it = 0; it < 80; it++) {
          var changed = false;
          for (var i = 0; i < items.length; i++) {
            var a = items[i];
            var obs = [box];
            for (var j = 0; j < items.length; j++) if (items[j].moved && items[j] !== a) obs.push(items[j]);
            for (var k = 0; k < obs.length; k++) {
              var o = obs[k];
              if (!hit(a, o)) continue;
              var acx = a.x + a.w / 2, acy = a.y + a.h / 2, ocx = o.x + o.w / 2, ocy = o.y + o.h / 2;
              var dx = acx >= ocx ? (o.x + o.w + ROOM) - a.x : (o.x - ROOM) - (a.x + a.w);
              var dy = acy >= ocy ? (o.y + o.h + ROOM) - a.y : (o.y - ROOM) - (a.y + a.h);
              if (o === box && a.pref) { var px = a.pref > 0 ? (o.x + o.w + ROOM) - a.x : (o.x - ROOM) - (a.x + a.w); a.x += px; a.dirX = px > 0 ? 1 : -1; }
              else if (Math.abs(dx) <= Math.abs(dy)) { a.x += dx; a.dirX = dx > 0 ? 1 : -1; }
              else a.y += dy;
              a.moved = true; changed = true; any = true;
            }
          }
          if (!changed) break;
        }
        return any;
      }
      /* stretch wires that became too short or folded back */
      function comfort() {
        var any = false;
        wires.forEach(function (w) {
          var A = w.from.rec, B = w.to.rec;
          var ia = byRec.get(A), ib = byRec.get(B);
          if (!ia && A !== big) return; if (!ib && B !== big) return;
          var p = port(A, w.from.key, 'out'), q = port(B, w.to.key, 'in');
          var need = Math.max(WIRE_RUN, Math.abs(q[1] - p[1]) * WIRE_SLOPE), run = q[0] - p[0];
          if (run >= need - 0.5) return;
          var def = need - run;
          /* move the side that is free to move, continuing the direction the push already took:
             never the enlarged window, never a pair the push did not touch */
          if (B === big) { ia.x -= def; ia.moved = true; ia.dirX = -1; }
          else if (A === big) { ib.x += def; ib.moved = true; ib.dirX = 1; }
          else if (ib.moved && ib.dirX < 0) { ia.x -= def; ia.moved = true; ia.dirX = -1; }
          else if (ia.moved && ia.dirX > 0) { ib.x += def; ib.moved = true; ib.dirX = 1; }
          else if (ib.moved) { ib.x += def; ib.dirX = 1; }
          else if (ia.moved) { ia.x -= def; ia.dirX = -1; }
          else return;
          any = true;
        });
        return any;
      }
      for (var round = 0; round < 8; round++) {
        var c1 = collide(), c2 = comfort();
        if (!c1 && !c2) break;
      }
      collide();
      items.forEach(function (a) {
        var base = st.pushed[a.id];
        if (a.moved) {
          if (!base) st.pushed[a.id] = { x: a.rec.tx, y: a.rec.ty };
          a.rec.tx = a.x; a.rec.ty = a.y;
        } else if (base) {
          a.rec.tx = base.x; a.rec.ty = base.y; delete st.pushed[a.id];
        }
      });
      kick();
    }
    function restoreRoom() {
      var st = focusState; if (!st) return;
      for (var id in st.pushed) { var r = nodes[id]; if (r) { r.tx = st.pushed[id].x; r.ty = st.pushed[id].y; } }
      st.pushed = {};
      kick();
    }
    /* called while / after the user drags: keep the room right */
    function roomAfterDrag(rec) {
      var st = focusState; if (!st || st.busy) return;
      if (rec.api.id === st.id) makeRoom({ x: rec.tx, y: rec.ty, w: rec.w, h: rec.h }, st.id);
      else if (st.pushed[rec.api.id]) delete st.pushed[rec.api.id];
    }
    function focusNode(rec) {
      if (!rec) return;
      if (focusState) {
        if (focusState.id === rec.api.id || focusState.busy) return;
        return closeFocus(function () { var r = nodes[rec.api.id]; if (r) focusNode(r); });
      }
      refreshRect();
      if (!rec.measured) measure(rec);
      var w = rec.w, hh = rec.h, z = view.z;
      var sc = clamp(Math.min(rect.width * 0.62 / (w * z), (rect.height - 96) / (hh * z)), 1.4, 2.6);
      var origPos = { x: rec.tx, y: rec.ty }, cx = origPos.x + w / 2, cy = origPos.y + hh / 2;
      var st = focusState = { id: rec.api.id, origW: w, origH: hh, busy: true, pushed: {} };

      if (rec.api.isFile && rec.api.resize) {
        /* the file card resizes for real: silhouette redrawn, type unchanged, no cross-fade */
        var W = Math.round(w * sc), H = Math.round(W * 4 / 3);
        st.mode = 'resize'; st.api = rec.api;
        var tx = cx - W / 2, ty = cy - H / 2;
        rec.el.style.zIndex = ++topZ;
        rec.el.classList.add('is-focused');
        if (opts.decode !== false) decodeAll(rec.el, 90);
        makeRoom({ x: tx, y: ty, w: W, h: H }, st.id);
        reveal(tx, ty, W, H);
        tween(560, easeOpen, function (e) {
          var r = nodes[st.id]; if (!r) return;
          var cw = lerp(w, W, e);
          r.api.resize(cw); r.w = r.el.offsetWidth; r.h = r.el.offsetHeight;
          r.x = r.tx = cx - r.w / 2; r.y = r.ty = cy - r.h / 2;
          measure(r); kick();
        }, function () { var r = nodes[st.id]; if (r) r.api.upres(sc); st.busy = false; kick(); });
        emit('focus', rec.api);
        return;
      }

      st.mode = 'swap';
      var W2 = Math.round(w * sc), H2 = Math.round(hh * sc);
      var d = buildDetail(rec, W2, H2);
      var ghost = makeGhost(rec);
      st.orig = rec.api; st.origIns = wiresOf(rec).ins; st.ghost = ghost; st.content = d.content;
      ghost.style.zIndex = topZ + 2;
      world.appendChild(ghost);
      var inK = firstKey(d.api, 'in'), outK = firstKey(d.api, 'out');
      var nrec = replaceNode(rec, d.api, origPos, function (dir, key) { return d.api.ports[key] && d.api.ports[key][dir] ? key : (dir === 'in' ? inK : outK); });
      if (opts.decode !== false) decodeAll(nrec.el, 90);
      nrec.el.style.zIndex = topZ + 1;
      nrec.el.style.transformOrigin = '0 0';
      measure(nrec);
      var BW = nrec.w, BH = nrec.h, tx2 = cx - BW / 2, ty2 = cy - BH / 2;
      nrec.el.classList.add('is-focused');
      makeRoom({ x: tx2, y: ty2, w: BW, h: BH }, st.id);
      reveal(tx2, ty2, BW, BH);
      tween(560, easeOpen, function (e) {
        var r = nodes[st.id]; if (!r) return;
        r.x = r.tx = lerp(origPos.x, tx2, e); r.y = r.ty = lerp(origPos.y, ty2, e);
        r.gsx = lerp(w / BW, 1, e); r.gsy = lerp(hh / BH, 1, e);
        r.el.style.opacity = band(e, 0.04, 0.5);
        ghost.style.transform = 'translate(' + r.x + 'px,' + r.y + 'px) scale(' + (BW * r.gsx / w) + ',' + (BH * r.gsy / hh) + ')';
        ghost.style.opacity = 1 - band(e, 0, 0.45);
        kick();
      }, function () {
        var r = nodes[st.id]; if (r) { r.gsx = r.gsy = 1; r.el.style.opacity = ''; }
        ghost.style.display = 'none';
        st.busy = false; kick();
      });
      emit('focus', d.api);
    }
    function closeFocus(then) {
      var st = focusState;
      if (!st || st.busy) return;
      var big = nodes[st.id];
      if (!big) { restoreRoom(); focusState = null; if (st.ghost) st.ghost.remove(); return; }
      st.busy = true;
      restoreRoom();
      var w = st.origW, hh = st.origH;

      if (st.mode === 'resize') {
        var W0 = big.w, cx = big.tx + big.w / 2, cy = big.ty + big.h / 2;
        big.el.classList.remove('is-focused');
        tween(420, easeClose, function (e) {
          var r = nodes[st.id]; if (!r) return;
          r.api.resize(lerp(W0, w, e)); r.w = r.el.offsetWidth; r.h = r.el.offsetHeight;
          r.x = r.tx = cx - r.w / 2; r.y = r.ty = cy - r.h / 2;
          measure(r); kick();
        }, function () {
          var r = nodes[st.id]; if (r) { r.api.resize(w); r.api.upres(1); measure(r); }
          focusState = null; kick(); emit('blur', st.api); if (then) then();
        });
        return;
      }

      if (st.content && st.content.onClose) st.content.onClose();
      var bw = big.w, bh = big.h;
      var bx = big.tx, by = big.ty, ox = bx + bw / 2 - w / 2, oy = by + bh / 2 - hh / 2;
      var ghost = st.ghost; ghost.style.display = ''; ghost.style.zIndex = ++topZ + 1;
      big.el.style.zIndex = topZ;
      big.el.style.transformOrigin = '0 0';
      big.el.classList.remove('is-focused');
      tween(420, easeClose, function (e) {
        var r = nodes[st.id]; if (!r) return;
        r.x = r.tx = lerp(bx, ox, e); r.y = r.ty = lerp(by, oy, e);
        r.gsx = lerp(1, w / bw, e); r.gsy = lerp(1, hh / bh, e);
        r.el.style.opacity = 1 - band(e, 0.5, 0.95);
        ghost.style.transform = 'translate(' + r.x + 'px,' + r.y + 'px) scale(' + (bw * r.gsx / w) + ',' + (bh * r.gsy / hh) + ')';
        ghost.style.opacity = band(e, 0.35, 0.9);
        kick();
      }, function () {
        var r = nodes[st.id];
        var inK = firstKey(st.orig, 'in'), outK = firstKey(st.orig, 'out');
        if (r) {
          r.gsx = r.gsy = 1;
          replaceNode(r, st.orig, { x: ox, y: oy }, function (dir, key, wr) {
            if (dir === 'in') {
              for (var i = 0; i < st.origIns.length; i++) { var o = st.origIns[i]; if (o.from.rec === wr.from.rec && o.from.key === wr.from.key) return o.key; }
              return st.orig.ports[key] && st.orig.ports[key]['in'] ? key : inK;
            }
            return st.orig.ports[key] && st.orig.ports[key].out ? key : outK;
          });
          var rr = nodes[st.id]; if (rr) { rr.el.style.opacity = ''; rr.gsx = rr.gsy = 1; rr.el.style.transformOrigin = ''; }
        }
        ghost.remove();
        focusState = null;
        kick();
        emit('blur', st.orig);
        if (then) then();
      });
    }
    function onFocusKey(e) { if (focusState && e.key === 'Escape') { e.preventDefault(); closeFocus(); } }
    document.addEventListener('keydown', onFocusKey);

    /* ---- the frame loop: everything eases toward its target ---- */
    function frame(now) {
      raf = 0;
      var busy = false;

      if (anchor) {
        var dz = target.z - view.z;
        if (Math.abs(dz) > 0.0005) { view.z += dz * 0.25; busy = true; } else { view.z = target.z; }
        view.x = target.x = anchor.sx - anchor.wx * view.z;
        view.y = target.y = anchor.sy - anchor.wy * view.z;
        if (!busy) anchor = null;
      } else {
        ['x', 'y', 'z'].forEach(function (k) {
          var d = target[k] - view[k];
          if (Math.abs(d) > (k === 'z' ? 0.0005 : 0.05)) { view[k] += d * 0.2; busy = true; } else view[k] = target[k];
        });
      }
      applyView();

      var f = (!lastT || now - lastT > 100) ? 1 : clamp((now - lastT) / 16.67, 0.5, 2);
      lastT = now;
      for (var id in nodes) {
        var r = nodes[id], dx = r.tx - r.x, dy = r.ty - r.y;
        r.vx = r.vx || 0; r.vy = r.vy || 0; r.sk = r.sk || 0; r.skv = r.skv || 0; r.sy = r.sy || 1;
        if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05 || Math.abs(r.vx) > 0.02 || Math.abs(r.vy) > 0.02) {
          var dmp = Math.pow(VISC.damp, f);
          r.vx = (r.vx + dx * VISC.k * f) * dmp; r.vy = (r.vy + dy * VISC.k * f) * dmp;
          r.x += r.vx * f; r.y += r.vy * f; busy = true;
        } else { r.x = r.tx; r.y = r.ty; r.vx = r.vy = 0; }
        /* shear follows horizontal speed, stretch follows vertical speed */
        var skT = r.dragging ? clamp(-r.vx * VISC.skewPerV, -VISC.skewMax, VISC.skewMax) : 0;
        r.skv = (r.skv + (skT - r.sk) * VISC.skewK * f) * Math.pow(VISC.skewDamp, f);
        r.sk += r.skv * f;
        var syT = r.dragging ? 1 + clamp(Math.abs(r.vy) * VISC.stretchPerV, 0, VISC.stretchMax) : 1;
        r.sy += (syT - r.sy) * 0.25 * f;
        if (Math.abs(r.sk) < 0.01 && Math.abs(r.skv) < 0.01 && skT === 0) { r.sk = 0; r.skv = 0; } else busy = true;
        if (Math.abs(r.sy - 1) < 0.0005 && syT === 1) r.sy = 1; else busy = true;
        var tf = 'translate(' + r.x + 'px,' + r.y + 'px)' + (r.gsx && (r.gsx !== 1 || r.gsy !== 1) ? ' scale(' + r.gsx + ',' + r.gsy + ')' : '') + (r.sk || r.sy !== 1 ? ' skewX(' + r1(r.sk * 100) / 100 + 'deg) scaleY(' + Math.round(r.sy * 10000) / 10000 + ')' : '');
        /* site extension (performance): write the transform only when it changes, and give a
           moving window its own compositing layer so the board is not repainted every frame;
           the layer is dropped a few frames after it settles, so text is re-rastered crisp */
        if (tf !== r._tf) { r.el.style.transform = tf; r._tf = tf; }
        var moving = r.x !== r._px || r.y !== r._py || r.sk || r.sy !== 1 || (r.gsx && (r.gsx !== 1 || r.gsy !== 1));
        r._px = r.x; r._py = r.y;
        if (moving) { r._still = 0; busy = true; if (!r._wc) { r.el.style.willChange = 'transform'; r._wc = true; } }
        else if (r._wc) { if (++r._still > LAYER_HOLD) { r.el.style.willChange = ''; r._wc = false; } else busy = true; }
      }
      /* site extension (performance): the same for the whole board while it pans or zooms
         out; zooming in keeps painting normally, since a cached layer would blur as it grows */
      var vMoving = view.x !== lastV.x || view.y !== lastV.y || view.z !== lastV.z, zoomIn = view.z > lastV.z + 1e-6;
      lastV.x = view.x; lastV.y = view.y; lastV.z = view.z;
      if (vMoving && !zoomIn) { vStill = 0; busy = true; if (!worldWC) { world.style.willChange = 'transform'; worldWC = true; } }
      else if (worldWC) { if (zoomIn || ++vStill > LAYER_HOLD) { world.style.willChange = ''; worldWC = false; } else busy = true; }
      for (id in nodes) if (!nodes[id].measured) measure(nodes[id]);

      wires.forEach(function (w) {
        var a = portPos(w.from.rec, w.from.key, 'out'), b = portPos(w.to.rec, w.to.key, 'in');
        w.w.set(a[0], a[1], b[0], b[1]);
        if (w.drawStart) {
          var t = Math.min(1, (now - w.drawStart) / 420);
          var len = w.w.line.getTotalLength();
          [w.w.line, w.w.glow].forEach(function (p) {
            p.style.strokeDasharray = len;
            p.style.strokeDashoffset = len * (1 - easeOut(t));
          });
          if (t >= 1) { w.drawStart = 0; [w.w.line, w.w.glow].forEach(function (p) { p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; }); }
          else busy = true;
        }
      });

      if (pending) {
        var p = pending, tgt = p.snap ? portPos(p.snap.rec, p.snap.key, p.snap.dir) : p.pointer;
        p.end[0] += (tgt[0] - p.end[0]) * 0.45;
        p.end[1] += (tgt[1] - p.end[1]) * 0.45;
        var fp = portPos(p.fixed.rec, p.fixed.key, p.fixed.dir);
        if (p.fixed.dir === 'out') p.w.set(fp[0], fp[1], p.end[0], p.end[1]);
        else p.w.set(p.end[0], p.end[1], fp[0], fp[1]);
        if (Math.hypot(tgt[0] - p.end[0], tgt[1] - p.end[1]) > 0.1) busy = true;
      }

      for (var i = pulses.length - 1; i >= 0; i--) {
        var q = pulses[i];
        if (wires.indexOf(q.w) < 0) { q.g.remove(); pulses.splice(i, 1); continue; }
        var t = (now - q.t0) / q.dur;
        if (t >= 1) {
          q.g.remove(); pulses.splice(i, 1);
          if (!pulses.some(function (o) { return o.w === q.w; })) q.w.w.state('live', false);
          var tp = q.w.to.rec.api.ports[q.w.to.key];
          if (tp && tp['in']) { tp['in'].classList.remove('nn-port--flash'); void tp['in'].offsetWidth; tp['in'].classList.add('nn-port--flash'); }
          var info = { from: ref(q.w.from), to: ref(q.w.to), node: q.w.to.rec.api, key: q.w.to.key };
          emit('arrive', info);
          if (q.done) q.done(info);
          continue;
        }
        var L = q.w.w.line.getTotalLength(), pt = q.w.w.line.getPointAtLength(L * easeInOut(t));
        q.g.setAttribute('transform', 'translate(' + r1(pt.x) + ',' + r1(pt.y) + ')');
        busy = true;
      }

      refs.forEach(updateRef);

      if (hud) {
        var txt = Math.round(view.z * 100) + '%  ·  ' + Object.keys(nodes).length + ' nodes  ·  ' + wires.length + ' wires';
        if (txt !== hudText) { hud.textContent = txt; hudText = txt; }
      }
      if (busy || pending) kick();
    }

    /* ---- canvas input ---- */
    root.addEventListener('pointerdown', function (e) {
      armed = true; root.classList.add('is-armed');
      refreshRect();
      if (e.button !== 0 && e.button !== 1) return;
      e.preventDefault();
      root.focus({ preventScroll: true });
      select(null);
      var sx = e.clientX, sy = e.clientY, bx = view.x, by = view.y;
      anchor = null; target.z = view.z;
      root.classList.add('is-panning');
      root._panned = false;
      track(e, root, function (ev) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 4) root._panned = true;
        view.x = target.x = bx + ev.clientX - sx;
        view.y = target.y = by + ev.clientY - sy;
        kick();
      }, function () { root.classList.remove('is-panning'); });
    });
    root.addEventListener('click', function (e) {
      if (focusState && !root._panned && (e.target === root || e.target === world || e.target === svg)) closeFocus();
    });
    root.addEventListener('pointerleave', function () {
      if (opts.wheel === 'armed' && !pending) { armed = false; root.classList.remove('is-armed'); }
    });
    root.addEventListener('wheel', function (e) {
      if (!armed && !e.ctrlKey) return;
      var sc = !e.ctrlKey && e.target.closest && e.target.closest('.nn-scroll');
      if (sc && sc.scrollHeight > sc.clientHeight + 1) return; // let long text scroll
      e.preventDefault();
      refreshRect();
      var dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, target.z * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016)));
    }, { passive: false });
    root.addEventListener('dblclick', function (e) {
      if (e.target !== root && e.target !== world && e.target !== svg) return;
      refreshRect();
      var p = toWorld(e.clientX, e.clientY);
      if (opts.onSpawn) return opts.onSpawn(p);
      var api = addNode({ title: 'null' + (++spawnN), compact: true, width: 200, params: [{ key: 'in', value: '—', 'in': true }, { key: 'out', value: '—', out: true }] }, { x: p[0] - 100, y: p[1] - 30 });
      select({ rec: nodes[api.id] });
    });
    root.addEventListener('keydown', function (e) {
      if (e.target.closest && e.target.closest('textarea,input,[contenteditable]')) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        e.preventDefault();
        /* site extension: some windows are not removable (opts.canRemove) */
        if (selected.rec && opts.canRemove && !opts.canRemove(selected.rec.api)) return;
        if (selected.wire) removeWire(selected.wire); else if (selected.rec) removeNode(selected.rec);
      } else if (e.key === 'f' || e.key === 'F') { fit(); }
    });

    applyView();
    var api = {
      root: root, world: world,
      addNode: addNode,
      removeNode: function (id) { if (nodes[id]) removeNode(nodes[id]); },
      node: function (id) { return nodes[id] ? nodes[id].api : null; },
      connect: function (a, b, o) { return connect(a, b, o); },
      disconnect: function (a, b) { wires.slice().forEach(function (w) { if (ref(w.from) === a && (!b || ref(w.to) === b)) removeWire(w); }); },
      wires: function () { return wires.map(function (w) { return { from: ref(w.from), to: ref(w.to) }; }); },
      pulse: pulse,
      reference: reference,
      fit: fit,
      spill: function (id, text, typed) { spill(id, text, typed); },
      focus: function (id) { if (nodes[id]) focusNode(nodes[id]); },
      blur: function () { closeFocus(); },
      unspill: function (id) { unspill(id); },
      zoomTo: function (z) { refreshRect(); zoomAt(rect.width / 2, rect.height / 2, z); },
      view: function () { return { x: view.x, y: view.y, z: view.z }; },
      on: function (name, fn) { (listeners[name] = listeners[name] || []).push(fn); return api; },

      /* ---- site extensions (MAS S60 board) ---- */
      /* a node's live target box in world px */
      box: function (id) {
        var r = nodes[id]; if (!r) return null;
        return { x: r.tx, y: r.ty, w: r.w || r.el.offsetWidth, h: r.h || r.el.offsetHeight };
      },
      /* glide a node to a new place on the viscous spring (no shear: it is not being dragged) */
      moveTo: function (id, x, y, instant) { var r = nodes[id]; if (!r) return; r.tx = x; r.ty = y; if (instant) { r.x = x; r.y = y; r.vx = r.vy = 0; } kick(); },
      /* frame a world rect: zoom within [minZ, maxZ]; when it cannot fit at minZ, keep its
         top-left corner in view instead of centring; padR keeps room for an overlay */
      frame: function (b, o) {
        o = o || {}; refreshRect();
        var pad = o.pad == null ? 56 : o.pad, padR = o.padR || 0, foot = 24;
        var vw = rect.width - pad * 2 - padR, vh = rect.height - pad * 2 - foot;
        var z = clamp(Math.min(vw / b.w, vh / b.h), Math.max(MINZ, o.minZ || MINZ), o.maxZ || opts.maxFit || 1);
        anchor = null; target.z = z;
        target.x = b.w * z <= vw ? pad + (vw - b.w * z) / 2 - b.x * z : pad - b.x * z;
        target.y = b.h * z <= vh ? pad + (vh - b.h * z) / 2 - b.y * z
          : o.centreY != null ? pad + vh / 2 - o.centreY * z : pad - b.y * z;
        if (o.instant) { view.x = target.x; view.y = target.y; view.z = target.z; }
        kick();
      },
      focused: function () { return focusState ? focusState.id : null; },
      zoomBy: function (f) { refreshRect(); zoomAt(rect.width / 2, rect.height / 2, target.z * f); }
    };
    return api;
  }

  NS.Canvas = Canvas;
  NS.Node = Node;
  NS.Wire = Wire;
  NS.Port = Port;
  NS.Button = Button;
  NS.Body = Body;
  NS.Diagram = Diagram;
  NS.decode = decode;
  NS.TermNode = function (o) { o = o || {}; o.variant = 'term'; return Node(o); };
  NS.LongTextNode = function (o) { o = o || {}; o.variant = 'long'; return Node(o); };
  NS.File = function (o) { o = o || {}; o.variant = 'file'; return Node(o); };
})();
