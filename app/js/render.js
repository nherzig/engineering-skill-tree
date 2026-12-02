/* Skill Tree Builder — SVG rendering. The same markup is used for the live editor and for SVG/PNG export. */
(function (ST) {
  'use strict';

  ST.FONT = "Inter, 'Segoe UI', 'Segoe UI Variable', system-ui, Arial, sans-serif";
  ST.FONT_TITLE = "'Libre Baskerville', Georgia, 'Times New Roman', serif";

  /* Colours follow the University of Sussex brand: South Downs Green, Seven Sisters Chalk and
     English Channel Turquoise, with Brighton/South Downs secondary colours for the connections. */
  ST.THEMES = {
    dark: {
      bg: '#011f01', bg2: '#033803', stripe: 'rgba(234,229,221,0.05)', sep: 'rgba(234,229,221,0.32)',
      label: '#9AAF9A', yearLabel: '#EAE5DD', border: '#FBFAF8', unassigned: '#688868', shadow: 'rgba(0,0,0,0.42)',
      edge: { prerequisite: '#EAE5DD', progression: '#32D8C5', pathway: '#F5C48A' },
      select: '#FEFE00', badgeBg: '#033803', badgeFg: '#FBFAF8', title: '#FBFAF8', sub: '#9AAF9A', legendBg: 'rgba(3,56,3,0.94)', legendBorder: 'rgba(234,229,221,0.3)'
    },
    light: {
      bg: '#F2EFEC', bg2: '#FBFAF8', stripe: 'rgba(3,56,3,0.045)', sep: 'rgba(3,56,3,0.28)',
      label: '#356035', yearLabel: '#033803', border: '#033803', unassigned: '#CDD7CD', shadow: 'rgba(3,56,3,0.16)',
      edge: { prerequisite: '#033803', progression: '#3F77CA', pathway: '#E07F00' },
      select: '#FF00C5', badgeBg: '#033803', badgeFg: '#FFFFFF', title: '#033803', sub: '#356035', legendBg: 'rgba(251,250,248,0.96)', legendBorder: 'rgba(3,56,3,0.22)'
    }
  };

  ST.theme = function (project) { return ST.THEMES[project.display.theme] || ST.THEMES.dark; };

  ST.isModuleVisible = function (project, m) {
    var d = project.display;
    if (!d.showOptional && ST.parseStatus(m.status).kind !== 'core') return false;
    if (!m.streams.length) return d.showUnassigned !== false;
    for (var i = 0; i < m.streams.length; i++) {
      var s = ST.streamById(project, m.streams[i]);
      if (s && s.visible !== false) return true;
    }
    return false;
  };

  ST.isHighlighted = function (project, m) {
    var h = project.display.highlightStream;
    if (!h) return true;
    if (h === '__none') return !m.streams.length;
    return m.streams.indexOf(h) >= 0;
  };

  ST.moduleColors = function (project, m) {
    var cols = [];
    m.streams.forEach(function (id) { var s = ST.streamById(project, id); if (s) cols.push(s.color); });
    return cols;
  };

  function fillFor(project, m, gid, defs, th) {
    var cols = ST.moduleColors(project, m);
    if (!cols.length) return th.unassigned;
    if (cols.length === 1) return cols[0];
    var stops = '';
    var n = cols.length;
    cols.forEach(function (c, i) {
      var a = (i / n * 100).toFixed(2), b = ((i + 1) / n * 100).toFixed(2);
      stops += '<stop offset="' + a + '%" stop-color="' + c + '"/><stop offset="' + b + '%" stop-color="' + c + '"/>';
    });
    defs.push('<linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="0">' + stops + '</linearGradient>');
    return 'url(#' + gid + ')';
  }

  function markerDefs(th, prefix) {
    var s = '';
    ST.EDGE_ORDER.forEach(function (t) {
      s += '<marker id="' + prefix + 'arrow-' + t + '" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">' +
        '<path d="M0,0 L10,5 L0,10 z" fill="' + th.edge[t] + '"/></marker>';
    });
    s += '<marker id="' + prefix + 'arrow-sel" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="' + th.select + '"/></marker>';
    s += '<linearGradient id="' + prefix + 'shine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0.06"/><stop offset="1" stop-color="#000000" stop-opacity="0.10"/></linearGradient>';
    return s;
  }

  /* Edge geometry. Linear layouts are routed in a "frame" where progression points up (the horizontal
     layout is rotated into that frame and back), so one router serves both. Each geometry has
     g.d (SVG path), g.pts (polyline used by the PowerPoint export), g.p1 and g.p2. */
  ST.edgeGeometry = function (project, layout, edges) {
    if (layout.kind === 'radial') return radialEdges(layout, edges);
    var horiz = layout.kind === 'horizontal';
    var F = layout.nodes, back = function (p) { return p; };
    if (horiz) {
      F = {};
      Object.keys(layout.nodes).forEach(function (k) {
        var n = layout.nodes[k];
        F[k] = { cx: n.cy, cy: -n.cx, w: n.h, h: n.w };
      });
      back = function (p) { return { x: r1(-p.y), y: r1(p.x) }; };
    }
    var ports = {}; // key node|side -> [{edge, other}]
    var geo = {};
    edges.forEach(function (e) {
      var a = F[e.from], b = F[e.to];
      if (!a || !b) return;
      var mode;
      if (b.cy + b.h / 2 < a.cy - a.h / 2 + 1) mode = 'up';
      else if (b.cy - b.h / 2 > a.cy + a.h / 2 - 1) mode = 'down';
      else mode = 'side';
      var sa = mode === 'up' ? 'top' : mode === 'down' ? 'bottom' : (b.cx >= a.cx ? 'right' : 'left');
      var sb = mode === 'up' ? 'bottom' : mode === 'down' ? 'top' : (b.cx >= a.cx ? 'left' : 'right');
      geo[e.id] = { e: e, a: a, b: b, mode: mode, sa: sa, sb: sb, oa: 0, ob: 0 };
      (ports[e.from + '|' + sa] = ports[e.from + '|' + sa] || []).push({ id: e.id, other: b, end: 'a' });
      (ports[e.to + '|' + sb] = ports[e.to + '|' + sb] || []).push({ id: e.id, other: a, end: 'b' });
    });
    Object.keys(ports).forEach(function (k) {
      var list = ports[k];
      var side = k.split('|').pop();
      var flat = side === 'top' || side === 'bottom';
      list.sort(function (p, q) { return flat ? p.other.cx - q.other.cx : p.other.cy - q.other.cy; });
      var n = list.length;
      list.forEach(function (p, i) {
        var node = geo[p.id][p.end === 'a' ? 'a' : 'b'];
        var span = flat ? node.w * 0.56 : node.h * 0.5;
        var off = n === 1 ? 0 : (i / (n - 1) - 0.5) * Math.min(span, (n - 1) * 16);
        geo[p.id][p.end === 'a' ? 'oa' : 'ob'] = off;
      });
    });
    // obstacles = visible nodes, used to steer long edges through the gaps between modules
    var obstacles = [];
    project.modules.forEach(function (m) {
      var n = F[m.code];
      if (n && ST.isModuleVisible(project, m)) obstacles.push({ code: m.code, n: n });
    });
    Object.keys(geo).forEach(function (id) {
      var g = geo[id];
      var p1 = portPoint(g.a, g.sa, g.oa), p2 = portPoint(g.b, g.sb, g.ob);
      var cmds;
      if (g.mode === 'side') {
        var dx = Math.max(30, Math.abs(p2.x - p1.x) * 0.45) * (g.sa === 'right' ? 1 : -1);
        var c1 = { x: p1.x + dx, y: p1.y }, c2 = { x: p2.x - dx, y: p2.y };
        cmds = [{ c: 'M', p: [p1] }, { c: 'C', p: [c1, c2, p2] }];
        g.pts = bezierPts(p1, c1, c2, p2);
      } else {
        var pts = [p1].concat(waypoints(g, p1, p2, obstacles), [p2]);
        g.pts = pts;
        cmds = [{ c: 'M', p: [p1] }];
        for (var i = 0; i < pts.length - 1; i++) {
          var s = pts[i], t = pts[i + 1];
          var dy = (t.y - s.y) / 2;
          if (i === 0 || i === pts.length - 2) dy = Math.sign(t.y - s.y) * Math.max(Math.abs(dy), 24);
          cmds.push({ c: 'C', p: [{ x: s.x, y: r1(s.y + dy) }, { x: t.x, y: r1(t.y - dy) }, t] });
        }
      }
      g.d = cmdsToD(cmds, back);
      g.pts = g.pts.map(back);
      g.p1 = back(p1); g.p2 = back(p2);
    });
    return geo;
  };

  function cmdsToD(cmds, map) {
    return cmds.map(function (k) {
      return k.c + k.p.map(function (p) { var q = map(p); return r1(q.x) + ',' + r1(q.y); }).join(' ');
    }).join(' ');
  }
  function bezierPts(p0, c1, c2, p3) {
    var out = [];
    for (var i = 0; i <= 10; i++) {
      var t = i / 10, u = 1 - t;
      out.push({
        x: r1(u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p3.x),
        y: r1(u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p3.y)
      });
    }
    return out;
  }

  /* Semicircle: edges leave and enter cards along the radius, curving outwards ring by ring. */
  function radialEdges(layout, edges) {
    var geo = {};
    function unit(x, y) { var l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; }
    function border(n, v) {
      var tx = v.x ? (n.w / 2) / Math.abs(v.x) : Infinity, ty = v.y ? (n.h / 2) / Math.abs(v.y) : Infinity;
      var t = Math.min(tx, ty);
      return { x: r1(n.cx + v.x * t), y: r1(n.cy + v.y * t) };
    }
    function same(p) { return p; }
    edges.forEach(function (e) {
      var a = layout.nodes[e.from], b = layout.nodes[e.to];
      if (!a || !b) return;
      var ra = Math.hypot(a.cx, a.cy), rb = Math.hypot(b.cx, b.cy);
      var ua = unit(a.cx, a.cy), ub = unit(b.cx, b.cy), da, db;
      var neighbours = Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2 + 4;
      if (rb > ra + 24 && !neighbours) { da = ua; db = { x: -ub.x, y: -ub.y }; }
      else if (rb < ra - 24 && !neighbours) { da = { x: -ua.x, y: -ua.y }; db = ub; }
      else { var v = unit(b.cx - a.cx, b.cy - a.cy); da = v; db = { x: -v.x, y: -v.y }; }
      var p1 = border(a, da), p2 = border(b, db);
      var k = Math.max(30, 0.4 * Math.hypot(p2.x - p1.x, p2.y - p1.y));
      var c1 = { x: p1.x + da.x * k, y: p1.y + da.y * k }, c2 = { x: p2.x + db.x * k, y: p2.y + db.y * k };
      geo[e.id] = { e: e, a: a, b: b, p1: p1, p2: p2, d: cmdsToD([{ c: 'M', p: [p1] }, { c: 'C', p: [c1, c2, p2] }], same), pts: bezierPts(p1, c1, c2, p2) };
    });
    return geo;
  }

  /* For edges spanning several rows: wherever the straight line would cross a module,
     add a waypoint beside that module (on the side nearer the line). */
  function waypoints(g, p1, p2, obstacles) {
    var y0 = Math.min(p1.y, p2.y), y1 = Math.max(p1.y, p2.y);
    var margin = 14;
    var hits = obstacles.filter(function (o) {
      return o.n !== g.a && o.n !== g.b && o.n.cy > y0 + 4 && o.n.cy < y1 - 4;
    });
    if (!hits.length) return [];
    // group obstacles by row (same cy) and walk from source to target
    var rows = {};
    hits.forEach(function (o) { var k = Math.round(o.n.cy); (rows[k] = rows[k] || []).push(o.n); });
    var ys = Object.keys(rows).map(Number).sort(function (a, b) { return p2.y < p1.y ? b - a : a - b; });
    var pts = [], prev = p1;
    ys.forEach(function (y) {
      var t = (y - prev.y) / ((p2.y - prev.y) || 1);
      var x = prev.x + (p2.x - prev.x) * t;
      var row = rows[y].slice().sort(function (a, b) { return a.cx - b.cx; });
      var blocked = row.filter(function (n) { return x > n.cx - n.w / 2 - margin && x < n.cx + n.w / 2 + margin; });
      if (!blocked.length) return;
      // candidate gaps to the left and right of the blocking node(s), skipping over neighbours
      var n0 = blocked[0], nL = blocked[blocked.length - 1];
      var left = n0.cx - n0.w / 2 - margin, right = nL.cx + nL.w / 2 + margin;
      var guard = 0;
      while (guard++ < 50 && row.some(function (n) { return left > n.cx - n.w / 2 - margin && left < n.cx + n.w / 2 + margin; })) {
        var hitL = row.filter(function (n) { return left > n.cx - n.w / 2 - margin && left < n.cx + n.w / 2 + margin; })[0];
        left = hitL.cx - hitL.w / 2 - margin;
      }
      guard = 0;
      while (guard++ < 50 && row.some(function (n) { return right > n.cx - n.w / 2 - margin && right < n.cx + n.w / 2 + margin; })) {
        var hitR = row.filter(function (n) { return right > n.cx - n.w / 2 - margin && right < n.cx + n.w / 2 + margin; })[0];
        right = hitR.cx + hitR.w / 2 + margin;
      }
      var nx = Math.abs(x - left) <= Math.abs(right - x) ? left : right;
      // run alongside the whole height of the blocking module(s)
      var half = Math.max.apply(null, blocked.map(function (n) { return n.h / 2; })) + 6;
      var dir = p2.y < p1.y ? -1 : 1;
      var a = { x: r1(nx), y: r1(y - dir * half) }, b = { x: r1(nx), y: r1(y + dir * half) };
      pts.push(a, b); prev = b;
    });
    return pts;
  }

  function portPoint(n, side, off) {
    if (side === 'top') return { x: r1(n.cx + off), y: r1(n.cy - n.h / 2) };
    if (side === 'bottom') return { x: r1(n.cx + off), y: r1(n.cy + n.h / 2) };
    if (side === 'left') return { x: r1(n.cx - n.w / 2), y: r1(n.cy + off) };
    return { x: r1(n.cx + n.w / 2), y: r1(n.cy + off) };
  }
  function r1(v) { return Math.round(v * 10) / 10; }

  /* Where the connect handle sits on a card: on the side facing the next year. */
  function handlePoint(layout, n) {
    if (layout.kind === 'horizontal') return { x: n.w / 2, y: 0 };
    if (layout.kind === 'radial') {
      var l = Math.hypot(n.cx, n.cy) || 1, ux = n.cx / l, uy = n.cy / l;
      var t = Math.min(ux ? (n.w / 2) / Math.abs(ux) : Infinity, uy ? (n.h / 2) / Math.abs(uy) : Infinity);
      return { x: ux * t, y: uy * t };
    }
    return { x: 0, y: -n.h / 2 };
  }
  ST.handlePoint = handlePoint;

  /* Build the graph markup. opts: {selection:{nodes:{code:true}, edge:id}, live:bool, prefix:string} */
  ST.renderGraph = function (project, layout, opts) {
    opts = opts || {};
    var d = project.display, th = ST.theme(project);
    var prefix = opts.prefix || 'g';
    var sel = opts.selection || { nodes: {}, edge: null };
    var defs = [markerDefs(th, prefix)];
    var out = [];
    var b = layout.bounds;
    out.push('<g class="layer-bands">' + ST.renderGuides(layout.guides, th) + '</g>');

    /* --- edges --- */
    var visibleMods = {};
    project.modules.forEach(function (m) { if (ST.isModuleVisible(project, m)) visibleMods[m.code] = m; });
    var edges = ST.getEdges(project).filter(function (e) {
      return e.valid && d.edgeVisible[e.type] !== false && visibleMods[e.from] && visibleMods[e.to];
    });
    var geo = ST.edgeGeometry(project, layout, edges);
    var edgeSvg = [];
    // draw order: pathway, progression, prerequisite (formal on top)
    edges.slice().sort(function (a, b2) { return ST.EDGE_ORDER.indexOf(b2.type) - ST.EDGE_ORDER.indexOf(a.type); }).forEach(function (e) {
      var g = geo[e.id];
      if (!g) return;
      var t = ST.EDGE_TYPES[e.type];
      var dim = !(ST.isHighlighted(project, visibleMods[e.from]) && ST.isHighlighted(project, visibleMods[e.to]));
      var isSel = sel.edge === e.id;
      var col = isSel ? th.select : th.edge[e.type];
      var width = e.type === 'prerequisite' ? 2.4 : 2.1;
      var dash = t.dash ? ' stroke-dasharray="' + t.dash + '"' : '';
      var cap = e.type === 'pathway' ? ' stroke-linecap="round"' : '';
      var s = '<g class="edge' + (isSel ? ' selected' : '') + '" data-edge="' + ST.esc(e.id) + '"' + (dim ? ' opacity="0.12"' : '') + '>';
      if (opts.live) s += '<path class="edge-hit" d="' + g.d + '" fill="none" stroke="transparent" stroke-width="14"/>';
      if (isSel) s += '<path d="' + g.d + '" fill="none" stroke="' + th.select + '" stroke-opacity="0.25" stroke-width="9"/>';
      s += '<path class="edge-line" d="' + g.d + '" fill="none" stroke="' + col + '" stroke-width="' + (isSel ? width + 1 : width) + '"' + dash + cap +
        ' marker-end="url(#' + prefix + (isSel ? 'arrow-sel' : 'arrow-' + e.type) + ')"/>';
      s += '</g>';
      edgeSvg.push(s);
    });
    out.push('<g class="layer-edges">' + edgeSvg.join('') + '</g>');

    /* --- nodes --- */
    var nodeSvg = [];
    var codeFont = '700 13px ' + ST.FONT, titleFont = '400 11.5px ' + ST.FONT;
    project.modules.forEach(function (m, idx) {
      if (!visibleMods[m.code]) return;
      var n = layout.nodes[m.code];
      var w = n.w, h = n.h, x = r1(n.cx - w / 2), y = r1(n.cy - h / 2);
      var st = ST.parseStatus(m.status);
      var fill = fillFor(project, m, prefix + 'f' + idx, defs, th);
      var cols = ST.moduleColors(project, m);
      var tc = ST.textColorFor(cols.length ? cols : [th.unassigned]);
      var dashed = st.kind !== 'core';
      var dim = !ST.isHighlighted(project, m);
      var isSel = !!sel.nodes[m.code];
      var s = '<g class="node' + (isSel ? ' selected' : '') + '" data-code="' + ST.esc(m.code) + '" transform="translate(' + x + ',' + y + ')"' + (dim ? ' opacity="0.16"' : '') + '>';
      s += '<title>' + ST.esc(m.code + ' — ' + m.title + ' (' + (m.status || 'no status') + ')') + '</title>';
      s += '<rect x="1" y="4" width="' + w + '" height="' + h + '" rx="11" fill="' + th.shadow + '"/>';
      if (isSel) s += '<rect x="-5" y="-5" width="' + (w + 10) + '" height="' + (h + 10) + '" rx="15" fill="none" stroke="' + th.select + '" stroke-width="3"/>';
      s += '<rect class="node-body" width="' + w + '" height="' + h + '" rx="10" fill="' + fill + '"/>';
      s += '<rect width="' + w + '" height="' + h + '" rx="10" fill="url(#' + prefix + 'shine)"/>';
      s += '<rect class="node-border" x="1.25" y="1.25" width="' + (w - 2.5) + '" height="' + (h - 2.5) + '" rx="9" fill="none" stroke="' + th.border + '" stroke-width="2.5"' +
        (dashed ? ' stroke-dasharray="7 4.5"' : '') + '/>';
      var pad = 10, rightReserve = 0;
      var badge = '';
      if (d.showPoolBadges && st.kind === 'pool') {
        var bw = Math.max(26, ST.measure(st.label, '700 10.5px ' + ST.FONT) + 12);
        badge = '<g transform="translate(' + (w - bw - 6) + ',6)"><rect width="' + bw + '" height="17" rx="8.5" fill="' + th.badgeBg + '" fill-opacity="0.85"/>' +
          '<text x="' + bw / 2 + '" y="12.4" text-anchor="middle" font-family="' + ST.FONT + '" font-size="10.5" font-weight="700" fill="' + th.badgeFg + '">' + ST.esc(st.label) + '</text></g>';
        rightReserve = bw + 6;
      }
      var cred = '';
      if (d.showCredits && m.credits != null) {
        var ctext = m.credits + ' cr';
        cred = '<text x="' + (w - pad - rightReserve) + '" y="19" text-anchor="end" font-family="' + ST.FONT + '" font-size="10.5" font-weight="600" fill="' + tc.fg + '" stroke="' + tc.halo + '" stroke-width="2.5" paint-order="stroke" opacity="0.9">' + ctext + '</text>';
        rightReserve += ST.measure(ctext, '600 10.5px ' + ST.FONT) + 6;
      }
      var codeLines = ST.wrapText(m.code, codeFont, w - 2 * pad - rightReserve, 1);
      var txtAttr = ' font-family="' + ST.FONT + '" fill="' + tc.fg + '" stroke="' + tc.halo + '" stroke-width="3" paint-order="stroke" stroke-linejoin="round"';
      s += '<text x="' + pad + '" y="20" font-size="13" font-weight="700"' + txtAttr + '>' + ST.esc(codeLines[0] || '') + '</text>';
      var maxLines = Math.max(1, Math.floor((h - 32) / 14));
      var lines = ST.wrapText(m.title || '(untitled)', titleFont, w - 2 * pad, maxLines);
      lines.forEach(function (l, i) {
        s += '<text x="' + pad + '" y="' + (37 + i * 14) + '" font-size="11.5" font-weight="400"' + txtAttr + '>' + ST.esc(l) + '</text>';
      });
      if (n.span && h > 92) {
        s += '<text x="' + pad + '" y="' + (h - 11) + '" font-size="10.5" font-weight="600"' + txtAttr + ' opacity="0.9">' + ST.esc(m.term + ' · year-long') + '</text>';
      }
      s += badge + cred;
      var hp = handlePoint(layout, n);
      if (opts.live) s += '<g class="handle" data-handle="' + ST.esc(m.code) + '" transform="translate(' + r1(w / 2 + hp.x) + ',' + r1(h / 2 + hp.y) + ')"><circle r="8"/><path d="M-4,0 H4 M0,-4 V4"/></g>';
      s += '</g>';
      nodeSvg.push(s);
    });
    out.push('<g class="layer-nodes">' + nodeSvg.join('') + '</g>');
    return { defs: defs.join(''), body: out.join(''), extent: { minX: b.minX, maxX: b.maxX, minY: b.minY, maxY: b.maxY } };
  };

  /* Background guides produced by the layout: year stripes/rings, separators and labels. */
  var GUIDE_TEXT = {
    year: { size: 21, weight: 700, title: true, spacing: 1, color: 'yearLabel' },
    level: { size: 12, weight: 400, color: 'label' },
    term: { size: 12, weight: 600, color: 'label' }
  };
  ST.GUIDE_TEXT = GUIDE_TEXT;
  ST.renderGuides = function (guides, th) {
    return (guides || []).map(function (g) {
      if (g.t === 'rect') return '<rect x="' + r1(g.x) + '" y="' + r1(g.y) + '" width="' + r1(g.w) + '" height="' + r1(g.h) + '" fill="' + th.stripe + '"/>';
      if (g.t === 'sector') return '<path d="M' + r1(-g.r1) + ',0 A' + r1(g.r1) + ',' + r1(g.r1) + ' 0 0 1 ' + r1(g.r1) + ',0 L' + r1(g.r0) + ',0 A' + r1(g.r0) + ',' + r1(g.r0) + ' 0 0 0 ' + r1(-g.r0) + ',0 Z" fill="' + th.stripe + '"/>';
      if (g.t === 'arc') return '<path d="M' + r1(-g.r) + ',0 A' + r1(g.r) + ',' + r1(g.r) + ' 0 0 1 ' + r1(g.r) + ',0" fill="none" stroke="' + th.sep + '"' + (g.cls === 'ring' ? ' stroke-width="1" stroke-opacity="0.45"' : ' stroke-width="1.2" stroke-dasharray="6 6"') + '/>';
      if (g.t === 'line') return '<line x1="' + r1(g.x1) + '" y1="' + r1(g.y1) + '" x2="' + r1(g.x2) + '" y2="' + r1(g.y2) + '" stroke="' + th.sep + '" stroke-width="' + (g.cls === 'base' ? 1.5 : 1.2) + '"' + (g.cls === 'sep' ? ' stroke-dasharray="6 6"' : '') + '/>';
      if (g.t === 'text') {
        var st = GUIDE_TEXT[g.cls] || GUIDE_TEXT.term;
        return '<text x="' + r1(g.x) + '" y="' + r1(g.y) + '" text-anchor="' + (g.anchor || 'start') + '" font-family="' + ST.esc(st.title ? ST.FONT_TITLE : ST.FONT) + '" font-size="' + st.size + '" font-weight="' + st.weight + '"' +
          (st.spacing ? ' letter-spacing="' + st.spacing + '"' : '') + ' fill="' + th[st.color] + '">' + ST.esc(g.text) + '</text>';
      }
      return '';
    }).join('');
  };

  /* Legend as SVG. Returns {svg, w, h}. */
  ST.renderLegend = function (project, x, y, opts) {
    opts = opts || {};
    var th = ST.theme(project), d = project.display;
    var prefix = opts.prefix || 'lg';
    var rowH = 22, pad = 14;
    var W = 250;
    project.streams.forEach(function (st) { W = Math.max(W, ST.measure(st.name, '400 12.5px ' + ST.FONT) + 52 + 18); });
    W = Math.min(W, 420);
    var rows = [];
    var cy = pad + 6;
    var s = '';
    var defs = markerDefs(th, prefix);
    function heading(t) { s += '<text x="' + pad + '" y="' + (cy + 4) + '" font-family="' + ST.FONT + '" font-size="11" font-weight="800" letter-spacing="1.2" fill="' + th.label + '">' + t + '</text>'; cy += 18; }
    function label(t, xx) { s += '<text x="' + (xx || 52) + '" y="' + (cy + 4) + '" font-family="' + ST.FONT + '" font-size="12.5" fill="' + th.title + '">' + ST.esc(t) + '</text>'; }
    heading('STREAMS');
    var streams = project.streams.filter(function (st) { return st.visible !== false; });
    var used = {};
    project.modules.forEach(function (m) { m.streams.forEach(function (id) { used[id] = true; }); });
    if (opts.onlyUsed) streams = streams.filter(function (st) { return used[st.id]; });
    streams.forEach(function (st) {
      s += '<rect x="' + pad + '" y="' + (cy - 7) + '" width="28" height="14" rx="4" fill="' + st.color + '"/>';
      label(st.name); cy += rowH;
    });
    if (project.modules.some(function (m) { return !m.streams.length; }) && d.showUnassigned !== false) {
      s += '<rect x="' + pad + '" y="' + (cy - 7) + '" width="28" height="14" rx="4" fill="' + th.unassigned + '"/>';
      label('No stream assigned'); cy += rowH;
    }
    var multi = streams.slice(0, 2);
    if (multi.length === 2) {
      s += '<rect x="' + pad + '" y="' + (cy - 7) + '" width="14" height="14" fill="' + multi[0].color + '"/><rect x="' + (pad + 14) + '" y="' + (cy - 7) + '" width="14" height="14" fill="' + multi[1].color + '"/>';
      label('Module in several streams'); cy += rowH;
    }
    cy += 6; heading('MODULE STATUS');
    s += '<rect x="' + pad + '" y="' + (cy - 8) + '" width="28" height="16" rx="4" fill="none" stroke="' + th.border + '" stroke-width="2.2"/>';
    label('Core (compulsory)'); cy += rowH;
    s += '<rect x="' + pad + '" y="' + (cy - 8) + '" width="28" height="16" rx="4" fill="none" stroke="' + th.border + '" stroke-width="2.2" stroke-dasharray="5 3"/>';
    label('Optional'); cy += rowH;
    var ex = null;
    project.modules.some(function (m) { var p = ST.parseStatus(m.status); if (p.kind === 'pool') { ex = p; return true; } return false; });
    if (!ex) ex = ST.parseStatus('1A');
    var bw = Math.max(22, ST.measure(ex.label, '700 9.5px ' + ST.FONT) + 10);
    s += '<rect x="' + pad + '" y="' + (cy - 8) + '" width="28" height="16" rx="4" fill="none" stroke="' + th.border + '" stroke-width="2.2" stroke-dasharray="5 3"/>' +
      '<rect x="' + (pad + 34) + '" y="' + (cy - 8) + '" width="' + bw + '" height="15" rx="7.5" fill="' + th.badgeBg + '" stroke="' + th.border + '" stroke-width="0.6"/><text x="' + (pad + 34 + bw / 2) + '" y="' + (cy + 3) + '" text-anchor="middle" font-family="' + ST.FONT + '" font-size="9.5" font-weight="700" fill="' + th.badgeFg + '">' + ST.esc(ex.label) + '</text>';
    label(ex.pick == null ? 'Option set ' + ex.pool + ' (choose from set)' : 'Option pool (choose ' + ex.pick + ' from ' + ex.pool + ')', pad + 42 + bw); cy += rowH;
    cy += 6; heading('CONNECTIONS');
    ST.EDGE_ORDER.forEach(function (t) {
      if (d.edgeVisible[t] === false) return;
      var dash = ST.EDGE_TYPES[t].dash ? ' stroke-dasharray="' + ST.EDGE_TYPES[t].dash + '"' : '';
      s += '<path d="M' + pad + ',' + cy + ' H' + (pad + 30) + '" stroke="' + th.edge[t] + '" stroke-width="2.4"' + dash + (t === 'pathway' ? ' stroke-linecap="round"' : '') + ' marker-end="url(#' + prefix + 'arrow-' + t + ')"/>';
      label(ST.EDGE_TYPES[t].label); cy += rowH;
    });
    var H = cy + pad - 10;
    void rows;
    var svg = '<g transform="translate(' + x + ',' + y + ')"><defs>' + defs + '</defs><rect width="' + W + '" height="' + H + '" rx="12" fill="' + th.legendBg + '" stroke="' + th.legendBorder + '"/>' + s + '</g>';
    return { svg: svg, w: W, h: H };
  };

  /* @font-face rules with the embedded brand fonts (fonts.js), so exported SVG/PNG keep the typefaces. */
  ST.fontFaceCSS = function () {
    return (window.ST_FONTS || []).map(function (f) {
      return '@font-face{font-family:"' + f.family + '";font-weight:' + f.weight + ';font-style:normal;src:url(data:font/woff2;base64,' + f.data + ') format("woff2");}';
    }).join('');
  };

  /* Complete standalone SVG document of the whole tree (for export). */
  ST.buildExportSVG = function (project, opts) {
    opts = opts || {};
    var th = ST.theme(project);
    var layout = ST.computeLayout(project);
    var g = ST.renderGraph(project, layout, { prefix: 'x', live: false });
    var ex = g.extent;
    var margin = 40, headerH = 86;
    var legend = project.display.showLegend ? ST.renderLegend(project, 0, 0, { prefix: 'xl', onlyUsed: true }) : null;
    var graphW = ex.maxX - ex.minX, graphH = ex.maxY - ex.minY;
    var W = graphW + 2 * margin + (legend ? legend.w + 30 : 0);
    var H = Math.max(graphH, legend ? legend.h : 0) + headerH + 2 * margin;
    var tx = margin - ex.minX, ty = headerH + margin - ex.minY;
    var title = ST.esc(project.programme.name || 'Skill tree');
    var stamp = 'Skill tree · ' + project.modules.length + ' modules · ' + new Date().toLocaleDateString();
    var reads = layout.kind === 'horizontal' ? 'progression reads from left (Year 1) to right' : layout.kind === 'radial' ? 'progression reads from the centre (Year 1) outwards' : 'progression reads from bottom (Year 1) to top';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.ceil(W) + '" height="' + Math.ceil(H) + '" viewBox="0 0 ' + Math.ceil(W) + ' ' + Math.ceil(H) + '">' +
      (opts.embedFonts === false ? '' : '<style>' + ST.fontFaceCSS() + '</style>') + '<defs>' + g.defs + '<linearGradient id="xbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + th.bg2 + '"/><stop offset="1" stop-color="' + th.bg + '"/></linearGradient></defs>' +
      '<rect width="100%" height="100%" fill="url(#xbg)"/>' +
      '<text x="' + margin + '" y="' + (margin + 22) + '" font-family="' + ST.esc(ST.FONT_TITLE) + '" font-size="28" font-weight="700" fill="' + th.title + '">' + title + '</text>' +
      '<text x="' + margin + '" y="' + (margin + 46) + '" font-family="' + ST.FONT + '" font-size="13" fill="' + th.sub + '">' + ST.esc(stamp + ' · ' + reads) + '</text>' +
      '<g transform="translate(' + tx + ',' + ty + ')">' + g.body + '</g>' +
      (legend ? '<g transform="translate(' + (margin + graphW + 30) + ',' + (headerH + margin) + ')">' + legend.svg + '</g>' : '') +
      '</svg>';
    return { svg: svg, width: Math.ceil(W), height: Math.ceil(H), layout: layout, offset: { x: tx, y: ty }, headerH: headerH, margin: margin, legend: legend, graphW: graphW };
  };
})(window.ST);
