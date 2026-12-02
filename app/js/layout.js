/* Skill Tree Builder — automatic layouts.

   Three arrangements share one engine:
     vertical    Year 1 at the bottom, progression upwards (default)
     horizontal  Year 1 on the left, progression to the right
     radial      a semicircle: Year 1 nearest the centre, later years on outer rings

   Each academic year has one band (or ring) per term. Year-long modules (e.g. "T1+T2") become tall
   cards spanning all their terms. Streams own "lanes" across the bands so related modules line up into
   branches; within a band modules are packed without overlap by weighted isotonic regression
   (pool-adjacent-violators), keeping every card as close as possible to its preferred position.

   Coordinates: the engine works in a frame of (c = across, p = along the progression). The vertical
   layout maps (c, p) → (x = c, y = −p); the horizontal one maps (c, p) → (x = p, y = c). */
(function (ST) {
  'use strict';

  var SUB_GAP = 12;
  ST.LAYOUTS = { vertical: 'Vertical (bottom → top)', horizontal: 'Horizontal (left → right)', radial: 'Semicircle' };

  /* "T1" → [1]; "T1+T2" → [1, 2]; anything else → null */
  function termNums(term) {
    var t = ST.str(term).toUpperCase();
    if (!/^T\d+(\+T\d+)*$/.test(t)) return null;
    return t.match(/\d+/g).map(Number);
  }
  ST.termNums = termNums;
  ST.isSpanning = function (m) { var n = termNums(m.term); return !!n && n.length > 1; };
  function yearKey(m) { return m.year == null ? 'none' : String(m.year); }

  function creditFactor(m, d) {
    if (d.creditSize === false) return 1;
    var c = Number(m.credits);
    return c > 0 && isFinite(c) ? c / 15 : 1;
  }
  function minW(d) { return Math.round(Math.max(124, d.nodeWidth * 0.7)); }
  /* Card size: width proportional to credits (15 credits = the standard width). */
  ST.cardSize = function (m, d) {
    var f = creditFactor(m, d);
    var w = f === 1 ? d.nodeWidth : ST.clamp(d.nodeWidth * f, minW(d), d.nodeWidth * 4);
    return { w: Math.round(w), h: d.nodeHeight };
  };
  /* Year-long card spanning a length L along the progression: its area stays proportional to credits. */
  function spanSize(m, d, L, horiz) {
    var f = creditFactor(m, d);
    if (horiz) return { w: Math.round(L), h: Math.round(ST.clamp(d.nodeHeight * f * d.nodeWidth / L, d.nodeHeight, d.nodeHeight * 3)) };
    var w = f === 1 && d.creditSize === false ? d.nodeWidth : ST.clamp(d.nodeWidth * f * d.nodeHeight / L, minW(d), d.nodeWidth * 4);
    return { w: Math.round(w), h: Math.round(L) };
  }

  /* ---------- bands ---------- */
  ST.computeBands = function (project, horiz) {
    var d = project.display;
    var map = {}, spans = [];
    function ensure(yk, year, term, tnum) {
      var k = yk + '|' + term;
      if (!map[k]) map[k] = { key: k, yk: yk, year: year, term: term, tnum: tnum, modules: [], spans: [] };
      return map[k];
    }
    project.modules.forEach(function (m) {
      var n = termNums(m.term), yk = yearKey(m);
      if (n && n.length > 1) {
        var lo = Math.min.apply(null, n), hi = Math.max.apply(null, n);
        ensure(yk, m.year, 'T' + lo, lo); ensure(yk, m.year, 'T' + hi, hi);
        spans.push({ m: m, yk: yk, lo: lo, hi: hi, bands: [] });
      } else if (n) ensure(yk, m.year, 'T' + n[0], n[0]).modules.push(m);
      else ensure(yk, m.year, m.term || '', null).modules.push(m);
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) {
      var ya = a.year == null ? -1 : a.year, yb = b.year == null ? -1 : b.year;
      if (ya !== yb) return ya - yb;
      var ta = a.tnum != null ? a.tnum : ST.termOrder(a.term), tb = b.tnum != null ? b.tnum : ST.termOrder(b.term);
      if (ta !== tb) return ta - tb;
      return a.term < b.term ? -1 : a.term > b.term ? 1 : 0;
    });
    spans.forEach(function (s) {
      s.bands = list.filter(function (b) { return b.yk === s.yk && b.tnum != null && b.tnum >= s.lo && b.tnum <= s.hi; });
      s.bands.forEach(function (b) { b.spans.push(s); });
    });

    var size = {};
    project.modules.forEach(function (m) { size[m.code] = ST.cardSize(m, d); });
    var perRow = d.maxPerRow > 0 ? (horiz ? d.maxPerRow * 2 : d.maxPerRow) : Infinity;
    var vgap = d.vSpacing;
    var p = 0;
    list.forEach(function (b, i) {
      if (i > 0 && b.yk !== list[i - 1].yk) p += d.yearGap;
      var n = b.modules.length;
      b.rows = Math.max(1, Math.ceil(n / perRow));
      var maxPs = horiz ? d.nodeWidth : d.nodeHeight;
      b.modules.forEach(function (m) { maxPs = Math.max(maxPs, horiz ? size[m.code].w : size[m.code].h); });
      b.rowPitch = maxPs + SUB_GAP;
      b.thick = b.rows * maxPs + (b.rows - 1) * SUB_GAP;
      b.p0 = p;
      b.half = (b.thick + vgap) / 2;
      b.center = p + b.half;
      b.p1 = p + b.thick + vgap;
      b.index = i;
      p = b.p1;
    });
    spans.forEach(function (s) {
      var f = s.bands[0], l = s.bands[s.bands.length - 1];
      s.p0 = f.center - f.thick / 2; s.p1 = l.center + l.thick / 2;
      s.center = (s.p0 + s.p1) / 2;
      size[s.m.code] = spanSize(s.m, d, s.p1 - s.p0, horiz);
    });
    var years = [];
    list.forEach(function (b) {
      var last = years[years.length - 1];
      if (last && last.yk === b.yk) { last.p1 = b.p1; last.bands.push(b); }
      else years.push({ yk: b.yk, year: b.year, p0: b.p0, p1: b.p1, bands: [b] });
    });
    var byKey = {}; list.forEach(function (b) { byKey[b.key] = b; });
    var spanOf = {}; spans.forEach(function (s) { spanOf[s.m.code] = s; });
    var bandOf = {}; list.forEach(function (b) { b.modules.forEach(function (m) { bandOf[m.code] = b; }); });
    return { list: list, years: years, byKey: byKey, spans: spans, spanOf: spanOf, bandOf: bandOf, size: size };
  };

  /* ---------- 1-D packing ----------
     items (sorted): {t: target, fixed?: bool}. sep(a, b) = minimum centre distance. Sets item.c. */
  function pack(items, sep) {
    var n = items.length;
    if (!n) return;
    var off = [0];
    for (var i = 1; i < n; i++) off[i] = off[i - 1] + sep(items[i - 1], items[i]);
    var blocks = [];
    items.forEach(function (it, i) {
      var w = it.fixed ? 1e6 : (it.weight || 1);
      blocks.push({ s: (it.t - off[i]) * w, w: w, n: 1 });
      while (blocks.length > 1) {
        var b = blocks[blocks.length - 1], a = blocks[blocks.length - 2];
        if (a.s / a.w <= b.s / b.w) break;
        a.s += b.s; a.w += b.w; a.n += b.n; blocks.pop();
      }
    });
    var idx = 0;
    blocks.forEach(function (b) {
      var v = b.s / b.w;
      for (var k = 0; k < b.n; k++) { items[idx].c = v + off[idx]; idx++; }
    });
    // fixed items stay exactly where they are; neighbours are pushed away from them
    items.forEach(function (it) { if (it.fixed) it.c = it.t; });
    for (i = 1; i < n; i++) if (!items[i].fixed) items[i].c = Math.max(items[i].c, items[i - 1].c + sep(items[i - 1], items[i]));
    for (i = n - 2; i >= 0; i--) if (!items[i].fixed) items[i].c = Math.min(items[i].c, items[i + 1].c - sep(items[i], items[i + 1]));
  }
  ST._pack = pack;

  /* ---------- across-band positions (shared by all layouts) ---------- */
  function autoCross(project, B, horiz) {
    var d = project.display;
    var baseCs = horiz ? d.nodeHeight : d.nodeWidth;
    var gap = d.hSpacing;
    var laneW = (baseCs + gap) * (d.laneFactor || 1.35);
    var S = project.streams.length;
    var laneOf = {};
    project.streams.forEach(function (s, i) { laneOf[s.id] = (i - (S - 1) / 2) * laneW; });
    function cs(code) { var z = B.size[code]; return horiz ? z.h : z.w; }

    var target = {}, hasStream = {}, firstLane = {};
    project.modules.forEach(function (m) {
      var lanes = m.streams.map(function (id) { return laneOf[id]; }).filter(function (v) { return v != null; });
      if (lanes.length) {
        target[m.code] = lanes.reduce(function (a, b) { return a + b; }, 0) / lanes.length;
        hasStream[m.code] = true;
        firstLane[m.code] = project.streams.findIndex(function (s) { return s.id === m.streams[0]; });
      } else firstLane[m.code] = S;
    });
    var nb = {};
    project.modules.forEach(function (m) { nb[m.code] = []; });
    ST.getEdges(project).forEach(function (e) {
      if (!e.valid) return;
      nb[e.from].push(e.to); nb[e.to].push(e.from);
    });
    for (var pass = 0; pass < 4; pass++) {
      project.modules.forEach(function (m) {
        if (hasStream[m.code]) return;
        var vals = nb[m.code].map(function (c) { return target[c]; }).filter(function (v) { return v != null; });
        if (vals.length) target[m.code] = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
      });
    }
    project.modules.forEach(function (m) { if (target[m.code] == null) target[m.code] = 0; });

    var x = {}, dp = {};
    project.modules.forEach(function (m) { x[m.code] = target[m.code]; dp[m.code] = 0; });
    function desired(m) {
      var ns = nb[m.code].map(function (c) { return x[c]; }).filter(function (v) { return v != null; });
      var mean = ns.length ? ns.reduce(function (a, c) { return a + c; }, 0) / ns.length : null;
      if (hasStream[m.code]) return mean == null ? target[m.code] : 0.7 * target[m.code] + 0.3 * mean;
      return mean == null ? target[m.code] : 0.4 * target[m.code] + 0.6 * mean;
    }
    function item(m, fixed) {
      return { code: m.code, t: fixed ? x[m.code] : desired(m), lane: firstLane[m.code], cs: cs(m.code), span: !!B.spanOf[m.code], fixed: !!fixed,
        core: ST.parseStatus(m.status).kind === 'core' ? 0 : 1 };
    }
    function order(a, b) { return (a.t - b.t) || (a.lane - b.lane) || (a.core - b.core) || (a.code < b.code ? -1 : 1); }
    function sepFor(rows) {
      return function (a, b) {
        var full = (a.cs + b.cs) / 2 + gap;
        return rows > 1 && !a.span && !b.span ? full / rows : full;
      };
    }

    for (var it = 0; it < 6; it++) {
      var bl = it % 2 === 0 ? B.list : B.list.slice().reverse();
      bl.forEach(function (b) {
        var items = b.modules.map(function (m) { return item(m, false); })
          .concat(b.spans.map(function (s) { return item(s.m, false); }));
        items.sort(order);
        pack(items, sepFor(b.rows));
        items.forEach(function (i) { x[i.code] = i.c; });
      });
    }
    // year-long cards: place them side by side once, then pack each band around them
    var byYear = {};
    B.spans.forEach(function (s) { (byYear[s.yk] = byYear[s.yk] || []).push(s); });
    Object.keys(byYear).forEach(function (yk) {
      var items = byYear[yk].map(function (s) { return { code: s.m.code, t: x[s.m.code], cs: cs(s.m.code), lane: 0, core: 0 }; });
      items.sort(order);
      pack(items, function (a, b) { return (a.cs + b.cs) / 2 + gap; });
      items.forEach(function (i) { x[i.code] = i.c; });
    });
    B.list.forEach(function (b) {
      var items = b.modules.map(function (m) { return item(m, false); })
        .concat(b.spans.map(function (s) { return item(s.m, true); }));
      items.sort(order);
      pack(items, sepFor(b.rows));
      var k = 0;
      items.forEach(function (i) {
        x[i.code] = i.c;
        if (i.span) return;
        var r = k++ % b.rows; // row 0 = earliest
        i.row = r;
        dp[i.code] = (r - (b.rows - 1) / 2) * b.rowPitch;
      });
      if (b.rows > 1) {
        for (var r = 0; r < b.rows; r++) {
          var row = items.filter(function (i) { return i.span || i.row === r; });
          row.forEach(function (i) { i.t = i.c; });
          pack(row, function (a, c) { return (a.cs + c.cs) / 2 + gap; });
          row.forEach(function (i) { x[i.code] = i.c; });
        }
      }
    });
    return { c: x, dp: dp };
  }

  /* ---------- vertical & horizontal ---------- */
  function linearLayout(project, kind) {
    var d = project.display, horiz = kind === 'horizontal';
    var B = ST.computeBands(project, horiz);
    var auto = autoCross(project, B, horiz);
    var manual = d.layoutMode === 'manual';
    function toReal(c, p) { return horiz ? { x: p, y: c } : { x: c, y: -p }; }
    var nodes = {};
    project.modules.forEach(function (m) {
      var s = B.spanOf[m.code], b = B.bandOf[m.code];
      var z = B.size[m.code];
      var center = s ? s.center : b.center;
      var ps = horiz ? z.w : z.h;
      var maxDp = s ? 0 : Math.max(0, b.half - ps / 2 - 2);
      var c = auto.c[m.code], dp = auto.dp[m.code];
      var pos = manual && m.pos && m.pos[kind];
      if (pos && isFinite(pos.c)) { c = pos.c; dp = ST.clamp(pos.dp || 0, -maxDp, maxDp); }
      var r = toReal(c, center + dp);
      nodes[m.code] = { cx: r.x, cy: r.y, w: z.w, h: z.h, span: !!s, band: b || s.bands[0], center: center, maxDp: maxDp };
    });

    /* guides: stripes, separators and labels */
    var guides = [];
    var minC = Infinity, maxC = -Infinity;
    Object.keys(nodes).forEach(function (k) {
      var n = nodes[k], c = horiz ? n.cy : n.cx, half = (horiz ? n.h : n.w) / 2;
      minC = Math.min(minC, c - half); maxC = Math.max(maxC, c + half);
    });
    if (!isFinite(minC)) { minC = -300; maxC = 300; }
    var lowP = B.list.length ? B.list[0].p0 : 0, highP = B.list.length ? B.list[B.list.length - 1].p1 : 200;
    var bounds;
    if (!horiz) {
      var gutter = d.showYearLabels ? 200 : d.showTermLabels ? 90 : 30;
      var left = minC - gutter, right = maxC + 40;
      B.years.forEach(function (y, i) {
        if (i % 2 === 0) guides.push({ t: 'rect', x: left, y: -y.p1, w: right - left, h: y.p1 - y.p0, cls: 'stripe' });
        if (i < B.years.length - 1) {
          var sp = (y.p1 + B.years[i + 1].p0) / 2;
          guides.push({ t: 'line', x1: left, y1: -sp, x2: right, y2: -sp, cls: 'sep' });
        }
        if (d.showYearLabels) {
          var lvl = yearLevel(project, y.year), cy = -(y.p0 + y.p1) / 2;
          guides.push({ t: 'text', x: left + 14, y: cy + (lvl ? -2 : 8), text: yearText(y.year), cls: 'year', anchor: 'start' });
          if (lvl) guides.push({ t: 'text', x: left + 15, y: cy + 18, text: 'FHEQ Level ' + lvl, cls: 'level', anchor: 'start' });
        }
        if (d.showTermLabels) y.bands.forEach(function (b) {
          guides.push({ t: 'text', x: minC - 22, y: -b.center + 4, text: b.term || '—', cls: 'term', anchor: 'end' });
        });
      });
      bounds = { minX: left, maxX: right, minY: -highP, maxY: -lowP };
    } else {
      var head = d.showYearLabels ? 78 : d.showTermLabels ? 40 : 20;
      var top = minC - head, bottom = maxC + 30;
      B.years.forEach(function (y, i) {
        if (i % 2 === 0) guides.push({ t: 'rect', x: y.p0, y: top, w: y.p1 - y.p0, h: bottom - top, cls: 'stripe' });
        if (i < B.years.length - 1) {
          var sp = (y.p1 + B.years[i + 1].p0) / 2;
          guides.push({ t: 'line', x1: sp, y1: top, x2: sp, y2: bottom, cls: 'sep' });
        }
        var mid = (y.p0 + y.p1) / 2;
        if (d.showYearLabels) {
          var lvl = yearLevel(project, y.year);
          guides.push({ t: 'text', x: mid, y: top + 30, text: yearText(y.year), cls: 'year', anchor: 'middle' });
          if (lvl) guides.push({ t: 'text', x: mid, y: top + 48, text: 'FHEQ Level ' + lvl, cls: 'level', anchor: 'middle' });
        }
        if (d.showTermLabels) y.bands.forEach(function (b) {
          guides.push({ t: 'text', x: b.center, y: minC - 12, text: b.term || '—', cls: 'term', anchor: 'middle' });
        });
      });
      bounds = { minX: lowP - 20, maxX: highP + 20, minY: top, maxY: bottom };
    }
    growBounds(bounds, nodes, 30);

    return {
      kind: kind, nodes: nodes, bands: B, guides: guides, bounds: bounds,
      constrain: function (code, x, y) {
        var n = nodes[code];
        var c = horiz ? y : x, p = horiz ? x : -y;
        var dp = ST.clamp(p - n.center, -n.maxDp, n.maxDp);
        var r = toReal(c, n.center + dp);
        return { cx: r.x, cy: r.y, pos: { c: Math.round(c), dp: Math.round(dp) } };
      },
      posOf: function (code) {
        var n = nodes[code];
        return { c: Math.round(horiz ? n.cy : n.cx), dp: Math.round((horiz ? n.cx : -n.cy) - n.center) };
      }
    };
  }

  /* ---------- semicircle ---------- */
  function radialLayout(project) {
    var d = project.display;
    var B = ST.computeBands(project, false);
    var auto = autoCross(project, B, false);
    var END = 0.12, HALF = Math.PI / 2 - END;
    var gap = Math.max(10, d.hSpacing * 0.6), margin = 8;
    var C = 1;
    project.modules.forEach(function (m) { C = Math.max(C, Math.abs(auto.c[m.code]) + B.size[m.code].w / 2); });
    var h = d.nodeHeight;
    var ringPitch = h + Math.max(14, d.vSpacing * 0.45);
    var placed = [];
    var OFFSETS = [0, 0.5, 0.25, 0.75];
    var nbr = {};
    ST.getEdges(project).forEach(function (e) {
      if (!e.valid) return;
      (nbr[e.from] = nbr[e.from] || []).push(e.to); (nbr[e.to] = nbr[e.to] || []).push(e.from);
    });
    var nodes = {};
    var r = Math.max(d.nodeWidth * 1.15, 200), prevR = null;

    function rectAt(code, cx, cy, w, hh) { return { code: code, x0: cx - w / 2, y0: cy - hh / 2, x1: cx + w / 2, y1: cy + hh / 2 }; }
    function hits(a, b) { return a.x0 < b.x1 + margin && b.x0 < a.x1 + margin && a.y0 < b.y1 + margin && b.y0 < a.y1 + margin; }
    function tangential(w, hh, th) { return Math.abs(w * Math.sin(th)) + Math.abs(hh * Math.cos(th)); }

    B.years.forEach(function (Y, yi) {
      var spans = B.spans.filter(function (s) { return s.yk === Y.yk; });
      spans.sort(function (a, b) { return auto.c[a.m.code] - auto.c[b.m.code]; });
      // year-long cards sit at the apex; ring cards keep clear of that corridor
      var estL = (spans.length ? spans[0].bands.length : 1) * ringPitch;
      var spanW = spans.map(function (s) { return spanSize(s.m, d, Math.max(estL, h * 2), false).w; });
      var X = spans.length ? (spanW.reduce(function (a, b) { return a + b; }, 0) + (spans.length - 1) * gap) / 2 + gap : 0;
      Y.bands.forEach(function (b, bi) {
        if (prevR != null) r = Math.max(r, prevR + ringPitch + (bi === 0 ? d.yearGap * 0.6 : 0));
        var mods = b.modules;
        var placedRing = null;
        for (var guard = 0; guard < 400 && !placedRing; guard++) {
          // try staggering this ring against the previous one before growing the radius
          for (var oi = 0; oi < OFFSETS.length && !placedRing; oi++) {
            var cand = placeRing(mods, r, X, false, OFFSETS[oi]);
            if (!cand) break;
            var clash = cand.some(function (q, i) {
              return placed.some(function (o) { return hits(q, o); }) || cand.slice(0, i).some(function (o) { return hits(q, o); });
            });
            if (!clash) placedRing = cand;
          }
          if (!placedRing) r += 10;
        }
        if (!placedRing) placedRing = placeRing(mods, r, X, true, 0);
        placedRing.forEach(function (q) { placed.push(q); nodes[q.code] = q.node; });
        b.r = r;
        b.rMin = r; b.rMax = r;
        prevR = r;
      });
      // place the year-long cards between the inner and outer ring of their terms
      var xs = -(spanW.reduce(function (a, b) { return a + b; }, 0) + (spans.length - 1) * gap) / 2;
      spans.forEach(function (s, i) {
        var r0 = s.bands[0].r - h / 2, r1 = s.bands[s.bands.length - 1].r + h / 2;
        var w = spanW[i], cx = xs + w / 2, cy = -(r0 + r1) / 2;
        xs += w + gap;
        var rr = Math.hypot(cx, cy), th = Math.atan2(-cy, cx);
        nodes[s.m.code] = { cx: cx, cy: cy, w: w, h: r1 - r0, span: true, r: rr, a: th, maxDr: 0, band: s.bands[0] };
        placed.push(rectAt(s.m.code, cx, cy, w, r1 - r0));
      });
      void yi;
    });

    /* Cards of one term are spread evenly along their ring, ordered by stream lane (as in the vertical
       layout). When the year has year-long cards, the apex is kept free for them. Returns null if the
       ring is too small. */
    function placeRing(mods, R, X, force, f) {
      f = f || 0;
      var items = mods.map(function (m) {
        var z = B.size[m.code];
        // order by stream lane, pulled towards the angle of connected cards on inner rings
        var t = auto.c[m.code], nbs = (nbr[m.code] || []).filter(function (c) { return nodes[c]; });
        if (nbs.length) {
          var mean = nbs.reduce(function (s0, c) { return s0 + (Math.PI / 2 - nodes[c].a) / (0.9 * HALF) * C; }, 0) / nbs.length;
          t = 0.4 * t + 0.6 * mean;
        }
        return { code: m.code, w: z.w, h: z.h, t: t };
      });
      items.sort(function (a, b) { return (a.t - b.t) || (a.code < b.code ? -1 : 1); });
      if (!items.length) return [];
      var maxW = Math.max.apply(null, items.map(function (it) { return it.w; }));
      var groups;
      if (X > 0) {
        var ratio = (X + maxW / 2) / R;
        if (ratio > 0.97 && !force) return null;
        var side = Math.acos(Math.min(0.97, ratio));
        var half = Math.ceil(items.length / 2);
        groups = [{ list: items.slice(0, half), lo: Math.PI - side, hi: Math.PI - END }, { list: items.slice(half), lo: END, hi: side }];
      } else groups = [{ list: items, lo: END, hi: Math.PI - END }];
      var out = [];
      for (var gi = 0; gi < groups.length; gi++) {
        var g = groups[gi], k = g.list.length;
        if (!k) continue;
        var step = k > 1 ? (g.hi - g.lo) / (k - 1 + (f ? 1 : 0)) : 0;
        for (var i = 0; i < k; i++) {
          var it = g.list[i];
          // a single card sits at its lane's angle (clamped to the available range)
          var th = k > 1 ? g.hi - (i + f) * step : ST.clamp(Math.PI / 2 - 0.9 * HALF * it.t / C + f * 0.3, g.lo, g.hi);
          if (k > 1 && !force) {
            var a = g.list[i], b = g.list[Math.min(i + 1, k - 1)];
            var need = (tangential(a.w, a.h, th) + tangential(b.w, b.h, th)) / 2 + gap;
            if (i < k - 1 && 2 * R * Math.sin(step / 2) < need) return null;
          }
          var cx = R * Math.cos(th), cy = -R * Math.sin(th);
          var q = rectAt(it.code, cx, cy, it.w, it.h);
          q.node = { cx: cx, cy: cy, w: it.w, h: it.h, span: false, r: R, a: th, maxDr: Math.max(0, (ringPitch - it.h) / 2), band: B.bandOf[it.code] };
          out.push(q);
        }
      }
      return out;
    }

    // manual positions: angle and radial offset within the ring
    if (d.layoutMode === 'manual') {
      project.modules.forEach(function (m) {
        var n = nodes[m.code], pos = m.pos && m.pos.radial;
        if (!n || !pos || !isFinite(pos.a)) return;
        var th = ST.clamp(pos.a, 0.02, Math.PI - 0.02), rr = n.r + ST.clamp(pos.dr || 0, -n.maxDr, n.maxDr);
        n.a = th; n.cx = rr * Math.cos(th); n.cy = -rr * Math.sin(th);
      });
    }

    /* guides: alternate year rings, separators and labels below the baseline */
    var guides = [];
    var pad = h / 2 + Math.max(8, d.vSpacing * 0.2);
    var yr = B.years.map(function (Y) { return { Y: Y, r0: Y.bands[0].r - pad, r1: Y.bands[Y.bands.length - 1].r + pad }; });
    for (var i = 0; i < yr.length - 1; i++) {
      var mid = (yr[i].r1 + yr[i + 1].r0) / 2;
      yr[i].r1 = mid; yr[i + 1].r0 = mid;
    }
    var Rmax = 0;
    Object.keys(nodes).forEach(function (k) {
      var n = nodes[k];
      Rmax = Math.max(Rmax, Math.hypot(Math.abs(n.cx) + n.w / 2, Math.abs(n.cy) + n.h / 2));
    });
    if (yr.length) yr[yr.length - 1].r1 = Math.max(yr[yr.length - 1].r1, Rmax + 12);
    Rmax = Math.max(Rmax + 12, yr.length ? yr[yr.length - 1].r1 : 300);
    yr.forEach(function (o, i) {
      if (i % 2 === 0) guides.push({ t: 'sector', r0: Math.max(0, o.r0), r1: o.r1, cls: 'stripe' });
      if (i < yr.length - 1) guides.push({ t: 'arc', r: o.r1, cls: 'sep' });
      var rm = (o.r0 + o.r1) / 2;
      if (d.showYearLabels) {
        var lvl = yearLevel(project, o.Y.year);
        guides.push({ t: 'text', x: -rm, y: 34, text: yearText(o.Y.year), cls: 'year', anchor: 'middle' });
        if (lvl) guides.push({ t: 'text', x: -rm, y: 52, text: 'FHEQ Level ' + lvl, cls: 'level', anchor: 'middle' });
      }
      o.Y.bands.forEach(function (b) { guides.push({ t: 'arc', r: b.r, cls: 'ring' }); });
      if (d.showTermLabels) o.Y.bands.forEach(function (b) {
        guides.push({ t: 'text', x: b.r, y: 26, text: b.term || '—', cls: 'term', anchor: 'middle' });
      });
    });
    guides.push({ t: 'line', x1: -Rmax, y1: 0, x2: Rmax, y2: 0, cls: 'base' });
    var bounds = { minX: -Rmax - 30, maxX: Rmax + 30, minY: -Rmax - 30, maxY: d.showYearLabels ? 70 : 44 };
    growBounds(bounds, nodes, 30);

    return {
      kind: 'radial', nodes: nodes, bands: B, guides: guides, bounds: bounds,
      constrain: function (code, x, y) {
        var n = nodes[code];
        var th = ST.clamp(Math.atan2(-y, x), 0.02, Math.PI - 0.02);
        var dr = ST.clamp(Math.hypot(x, y) - n.r, -n.maxDr, n.maxDr);
        var rr = n.r + dr;
        return { cx: rr * Math.cos(th), cy: -rr * Math.sin(th), pos: { a: Math.round(th * 10000) / 10000, dr: Math.round(dr) } };
      },
      posOf: function (code) {
        var n = nodes[code];
        return { a: Math.round(Math.atan2(-n.cy, n.cx) * 10000) / 10000, dr: Math.round(Math.hypot(n.cx, n.cy) - n.r) };
      }
    };
  }

  function growBounds(b, nodes, m) {
    Object.keys(nodes).forEach(function (k) {
      var n = nodes[k];
      b.minX = Math.min(b.minX, n.cx - n.w / 2 - m); b.maxX = Math.max(b.maxX, n.cx + n.w / 2 + m);
      b.minY = Math.min(b.minY, n.cy - n.h / 2 - m); b.maxY = Math.max(b.maxY, n.cy + n.h / 2 + m);
    });
  }
  function yearText(year) { return year == null ? 'NO YEAR' : year === 0 ? 'FOUNDATION' : 'YEAR ' + year; }
  function yearLevel(project, year) {
    var lv = null, ok = true;
    project.modules.forEach(function (m) {
      if (m.year !== year || m.level == null) return;
      if (lv == null) lv = m.level; else if (lv !== m.level) ok = false;
    });
    return ok ? lv : null;
  }

  /* Full layout for the project's current arrangement. */
  ST.computeLayout = function (project) {
    var kind = project.display.layout;
    if (kind === 'radial') return radialLayout(project);
    return linearLayout(project, kind === 'horizontal' ? 'horizontal' : 'vertical');
  };
})(window.ST);
