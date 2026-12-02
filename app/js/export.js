/* Skill Tree Builder — exports: SVG, PNG, editable PowerPoint and Excel. All exports cover the whole tree, not just the visible viewport. */
(function (ST) {
  'use strict';

  var X = ST.exporter = {};
  function app() { return ST.app; }
  function baseName() { return ST.safeFileName(app().project.programme.name || 'skill-tree'); }

  X.run = function (kind) {
    var p = app().project;
    if (!p.modules.length && kind !== 'json') { ST.toast('Nothing to export yet — import or add modules first.', 'warn'); return; }
    var fn = { svg: X.svg, png: X.png, pptx: X.pptx, xlsx: X.xlsx, json: function () { return app().save(true); } }[kind];
    if (!fn) return;
    Promise.resolve().then(fn).catch(function (e) { console.error(e); ST.toast('Export failed: ' + e.message, 'error', 7000); });
  };

  function done(res, what) {
    if (!res) return;
    ST.toast(res === 'download' ? what + ' downloaded (check your Downloads folder).' : what + ' saved as ' + res.name + '.', 'ok', 4500);
  }

  /* ---------- SVG ---------- */
  X.svg = async function () {
    var r = ST.buildExportSVG(app().project);
    var blob = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + r.svg], { type: 'image/svg+xml' });
    done(await ST.saveFile(blob, baseName() + '.svg', 'image/svg+xml', '.svg'), 'SVG');
  };

  /* ---------- PNG ---------- */
  X.renderPNG = function (scale) {
    var r = ST.buildExportSVG(app().project);
    // keep within browser canvas limits (~16k px per side, ~120 MP)
    var s = Math.min(scale || 3, 16000 / Math.max(r.width, r.height), Math.sqrt(120e6 / (r.width * r.height)));
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = Math.round(r.width * s); c.height = Math.round(r.height * s);
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { if (b) resolve({ blob: b, width: c.width, height: c.height }); else reject(new Error('Image too large to render.')); }, 'image/png');
      };
      img.onerror = function () { reject(new Error('The browser could not render the SVG.')); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(r.svg);
    });
  };

  X.png = async function () {
    var info = null;
    var res = await ST.saveFile(async function () { var o = await X.renderPNG(3); info = o; return o.blob; }, baseName() + '.png', 'image/png', '.png');
    if (res) ST.toast('PNG ' + (info ? info.width + '×' + info.height + ' px ' : '') + (res === 'download' ? 'downloaded.' : 'saved as ' + res.name + '.'), 'ok', 4500);
  };

  /* ---------- PowerPoint (editable shapes, text and lines) ---------- */
  function hex(c) { return String(c).replace('#', '').slice(0, 6).toUpperCase(); }
  function solid(rgba, bg) {
    // convert rgba(...) on a background to an opaque hex colour for PowerPoint
    var m = /rgba?\(([^)]+)\)/.exec(rgba);
    if (!m) return hex(rgba);
    var parts = m[1].split(',').map(function (x) { return parseFloat(x); });
    var a = parts.length > 3 ? parts[3] : 1;
    var b = ST.hexToRgb(bg);
    return hex(ST.rgbToHex(parts[0] * a + b.r * (1 - a), parts[1] * a + b.g * (1 - a), parts[2] * a + b.b * (1 - a)));
  }

  X.buildPptx = function () {
    if (typeof window.PptxGenJS !== 'function') throw new Error('PowerPoint library not loaded.');
    var p = app().project, d = p.display, th = ST.theme(p);
    var r = ST.buildExportSVG(p);
    var lay = r.layout;
    var W = r.width, H = r.height;
    var slideW = ST.clamp(W / 96 * 0.8, 13.333, 52);
    var k = slideW / W;
    if (H * k > 52) k = 52 / H;
    var SW = W * k, SH = H * k;
    var pt = function (px) { return Math.max(1, px * k * 72); };
    var ox = r.offset.x, oy = r.offset.y;
    var gx = function (x) { return (x + ox) * k; }, gy = function (y) { return (y + oy) * k; };

    var pptx = new window.PptxGenJS();
    pptx.defineLayout({ name: 'SKILLTREE', width: SW, height: SH });
    pptx.layout = 'SKILLTREE';
    pptx.title = p.programme.name || 'Skill tree';
    pptx.author = 'Skill Tree Builder';
    var slide = pptx.addSlide();
    slide.background = { color: hex(th.bg) };
    var font = 'Inter', titleFont = 'Libre Baskerville';
    var reads = lay.kind === 'horizontal' ? 'progression reads from left (Year 1) to right' : lay.kind === 'radial' ? 'progression reads from the centre (Year 1) outwards' : 'progression reads from bottom (Year 1) to top';

    slide.addText(p.programme.name || 'Skill tree', { x: r.margin * k, y: (r.margin - 6) * k, w: SW * 0.7, h: 40 * k, fontFace: titleFont, fontSize: pt(28), bold: true, color: hex(th.title), margin: 0 });
    slide.addText('Skill tree · ' + reads, { x: r.margin * k, y: (r.margin + 32) * k, w: SW * 0.7, h: 20 * k, fontFace: font, fontSize: pt(13), color: hex(th.sub), margin: 0 });

    // background guides from the layout: year stripes / half rings, separators, labels
    var stripe = solid(th.stripe, th.bg), sep = solid(th.sep, th.bg), stripe2 = solid(th.sep.replace(/[\d.]+\)$/, '0.16)'), th.bg);
    (lay.guides || []).forEach(function (g) {
      if (g.t === 'rect') slide.addShape(pptx.ShapeType.rect, { x: gx(g.x), y: gy(g.y), w: g.w * k, h: g.h * k, fill: { color: stripe }, line: { type: 'none' } });
      else if (g.t === 'sector') slide.addShape(pptx.ShapeType.blockArc, { x: gx(-g.r1), y: gy(-g.r1), w: 2 * g.r1 * k, h: 2 * g.r1 * k, angleRange: [180, 360], arcThicknessRatio: Math.min(1, (g.r1 - g.r0) / g.r1), fill: { color: stripe }, line: { type: 'none' } });
      else if (g.t === 'arc') slide.addShape(pptx.ShapeType.arc, { x: gx(-g.r), y: gy(-g.r), w: 2 * g.r * k, h: 2 * g.r * k, angleRange: [180, 360], line: { color: g.cls === 'ring' ? stripe2 : sep, width: g.cls === 'ring' ? 0.5 : 0.75, dashType: g.cls === 'ring' ? 'solid' : 'dash' } });
      else if (g.t === 'line') slide.addShape(pptx.ShapeType.line, { x: gx(Math.min(g.x1, g.x2)), y: gy(Math.min(g.y1, g.y2)), w: Math.abs(g.x2 - g.x1) * k, h: Math.abs(g.y2 - g.y1) * k, line: { color: sep, width: g.cls === 'base' ? 1 : 0.75, dashType: g.cls === 'sep' ? 'dash' : 'solid' } });
      else if (g.t === 'text') {
        var st = ST.GUIDE_TEXT[g.cls] || ST.GUIDE_TEXT.term;
        var tw = Math.max(60, ST.measure(g.text, st.weight + ' ' + st.size + 'px ' + (st.title ? ST.FONT_TITLE : ST.FONT)) + 16);
        var tx = g.anchor === 'middle' ? g.x - tw / 2 : g.anchor === 'end' ? g.x - tw : g.x;
        slide.addText(g.text, { x: gx(tx), y: gy(g.y - st.size * 0.95), w: tw * k, h: st.size * 1.3 * k, fontFace: st.title ? titleFont : font, fontSize: pt(st.size), bold: st.weight >= 600,
          color: hex(th[st.color]), align: g.anchor === 'middle' ? 'center' : g.anchor === 'end' ? 'right' : 'left', valign: 'middle', margin: 0 });
      }
    });

    // connections as editable line segments with arrowheads (curves are approximated by short segments)
    var vis = {};
    p.modules.forEach(function (m) { if (ST.isModuleVisible(p, m)) vis[m.code] = m; });
    var edges = ST.getEdges(p).filter(function (e) { return e.valid && d.edgeVisible[e.type] !== false && vis[e.from] && vis[e.to]; });
    var geo = ST.edgeGeometry(p, lay, edges);
    var dashMap = { prerequisite: 'solid', progression: 'dash', pathway: 'sysDot' };
    edges.forEach(function (e) {
      var g = geo[e.id]; if (!g) return;
      // routed edges become a chain of editable line segments; only the last carries the arrowhead
      var pts = g.pts || [g.p1, g.p2];
      for (var i = 0; i < pts.length - 1; i++) {
        var x1 = gx(pts[i].x), y1 = gy(pts[i].y), x2 = gx(pts[i + 1].x), y2 = gy(pts[i + 1].y);
        var ln = { color: hex(th.edge[e.type]), width: e.type === 'prerequisite' ? 1.75 : 1.5, dashType: dashMap[e.type] };
        if (i === pts.length - 2) ln.endArrowType = 'triangle';
        slide.addShape(pptx.ShapeType.line, {
          x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
          flipH: x2 < x1, flipV: y2 < y1, line: ln
        });
      }
    });

    // modules: one editable rounded rectangle with editable text; multi-stream modules get colour segments underneath
    p.modules.forEach(function (m) {
      if (!vis[m.code]) return;
      var n = lay.nodes[m.code];
      var x = gx(n.cx - n.w / 2), y = gy(n.cy - n.h / 2), w = n.w * k, h = n.h * k;
      var cols = ST.moduleColors(p, m);
      var st = ST.parseStatus(m.status);
      var tc = ST.textColorFor(cols.length ? cols : [th.unassigned]);
      var fill;
      if (cols.length > 1) {
        cols.forEach(function (c, i) {
          slide.addShape(pptx.ShapeType.rect, { x: x + w * i / cols.length, y: y, w: w / cols.length, h: h, fill: { color: hex(c) }, line: { type: 'none' } });
        });
        fill = { type: 'none' };
      } else fill = { color: hex(cols[0] || th.unassigned) };
      var runs = [{ text: m.code, options: { bold: true, fontSize: pt(13), breakLine: true } }, { text: m.title || '', options: { fontSize: pt(11.5) } }];
      if (d.showCredits && m.credits != null) runs.push({ text: '  ' + m.credits + ' cr', options: { fontSize: pt(10), italic: true } });
      slide.addText(runs, {
        shape: pptx.ShapeType.roundRect, rectRadius: cols.length > 1 ? 0.02 : Math.min(0.15, 10 * k),
        x: x, y: y, w: w, h: h, fill: fill,
        line: { color: hex(th.border), width: 1.75, dashType: st.kind === 'core' ? 'solid' : 'dash' },
        fontFace: font, color: hex(tc.fg), valign: 'top', align: 'left', margin: [pt(7), pt(9), pt(4), pt(9)], fit: 'shrink'
      });
      if (d.showPoolBadges && st.kind === 'pool') {
        var bw = Math.max(32, ST.measure(st.label, '700 10.5px ' + ST.FONT) + 14);
        slide.addText(st.label, { shape: pptx.ShapeType.roundRect, rectRadius: 0.5, x: x + w - (bw + 6) * k, y: y + 5 * k, w: bw * k, h: 16 * k, fill: { color: hex(th.badgeBg) }, line: { type: 'none' }, fontFace: font, fontSize: pt(10), bold: true, color: hex(th.badgeFg), align: 'center', valign: 'middle', margin: 0 });
      }
    });

    // legend (editable)
    if (d.showLegend && r.legend) {
      var lx = (r.margin + r.graphW + 30) * k, ly = (r.headerH + r.margin) * k, row = 22 * k, cy = ly + 14 * k;
      slide.addShape(pptx.ShapeType.roundRect, { x: lx, y: ly, w: r.legend.w * k, h: r.legend.h * k, rectRadius: 0.1, fill: { color: solid(th.legendBg, th.bg) }, line: { color: solid(th.legendBorder, th.bg), width: 0.75 } });
      var txt = function (t, xx, yy, opts) { slide.addText(t, Object.assign({ x: xx, y: yy - 9 * k, w: (r.legend.w - 60) * k, h: 18 * k, fontFace: font, fontSize: pt(12), color: hex(th.title), margin: 0, valign: 'middle' }, opts || {})); };
      txt('STREAMS', lx + 14 * k, cy, { bold: true, fontSize: pt(10.5), color: hex(th.label) }); cy += 18 * k;
      var used = {}; p.modules.forEach(function (m) { m.streams.forEach(function (id) { used[id] = true; }); });
      p.streams.filter(function (s) { return s.visible !== false && used[s.id]; }).forEach(function (s) {
        slide.addShape(pptx.ShapeType.roundRect, { x: lx + 14 * k, y: cy - 7 * k, w: 28 * k, h: 14 * k, rectRadius: 0.03, fill: { color: hex(s.color) }, line: { type: 'none' } });
        txt(s.name, lx + 52 * k, cy); cy += row;
      });
      cy += 6 * k; txt('MODULE STATUS', lx + 14 * k, cy, { bold: true, fontSize: pt(10.5), color: hex(th.label) }); cy += 18 * k;
      [['Core (compulsory)', 'solid'], ['Optional / option pool', 'dash']].forEach(function (it) {
        slide.addShape(pptx.ShapeType.roundRect, { x: lx + 14 * k, y: cy - 8 * k, w: 28 * k, h: 16 * k, rectRadius: 0.03, fill: { type: 'none' }, line: { color: hex(th.border), width: 1.5, dashType: it[1] } });
        txt(it[0], lx + 52 * k, cy); cy += row;
      });
      cy += 6 * k; txt('CONNECTIONS', lx + 14 * k, cy, { bold: true, fontSize: pt(10.5), color: hex(th.label) }); cy += 18 * k;
      ST.EDGE_ORDER.forEach(function (t) {
        if (d.edgeVisible[t] === false) return;
        slide.addShape(pptx.ShapeType.line, { x: lx + 14 * k, y: cy, w: 30 * k, h: 0, line: { color: hex(th.edge[t]), width: 1.75, dashType: dashMap[t], endArrowType: 'triangle' } });
        txt(ST.EDGE_TYPES[t].label, lx + 52 * k, cy); cy += row;
      });
    }
    return pptx;
  };

  X.pptx = async function () {
    var res = await ST.saveFile(async function () {
      var pptx = X.buildPptx();
      return await pptx.write({ outputType: 'blob' });
    }, baseName() + '.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.pptx');
    done(res, 'PowerPoint');
  };

  /* ---------- Excel ---------- */
  X.buildWorkbook = function () {
    var p = app().project;
    var wb = XLSX.utils.book_new();
    var mods = p.modules.slice().sort(function (a, b) { return ((a.year == null ? 99 : a.year) - (b.year == null ? 99 : b.year)) || (ST.termOrder(a.term) - ST.termOrder(b.term)) || a.code.localeCompare(b.code); });
    var rows = [['Module Code', 'Module Title', 'Year', 'Term', 'Status', 'Credits', 'FHEQ Level', 'Streams', 'Prerequisites', 'Requisite Notes', 'Notes', 'Origin', 'Source Row']];
    mods.forEach(function (m) {
      rows.push([m.code, m.title, m.year == null ? '' : m.year, m.term, m.status, m.credits == null ? '' : m.credits, m.level == null ? '' : m.level,
        m.streams.map(function (id) { var s = ST.streamById(p, id); return s ? s.name : ''; }).filter(Boolean).join('; '),
        m.prerequisites.join('; '), m.requisiteNotes || '', m.notes || '', m.origin === 'import' ? 'Imported' : 'Added in app', m.source ? m.source.row : '']);
    });
    var ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [12, 48, 6, 8, 12, 8, 10, 40, 22, 26, 30, 12, 10].map(function (w) { return { wch: w }; });
    ws['!autofilter'] = { ref: 'A1:M' + rows.length };
    XLSX.utils.book_append_sheet(wb, ws, 'Modules');

    var cr = [['From', 'To', 'Connection Type', 'Formal Prerequisite?', 'Note']];
    ST.getEdges(p).forEach(function (e) { cr.push([e.from, e.to, ST.EDGE_TYPES[e.type].label, e.type === 'prerequisite' ? 'Yes' : 'No', e.note || '']); });
    var wc = XLSX.utils.aoa_to_sheet(cr); wc['!cols'] = [12, 12, 24, 20, 40].map(function (w) { return { wch: w }; });
    XLSX.utils.book_append_sheet(wb, wc, 'Connections');

    var sr = [['Stream', 'Colour', 'Modules']];
    p.streams.forEach(function (s) { sr.push([s.name, s.color, p.modules.filter(function (m) { return m.streams.indexOf(s.id) >= 0; }).length]); });
    var wsS = XLSX.utils.aoa_to_sheet(sr); wsS['!cols'] = [{ wch: 34 }, { wch: 10 }, { wch: 9 }];
    XLSX.utils.book_append_sheet(wb, wsS, 'Streams');

    var imported = p.modules.filter(function (m) { return m.source && m.source.raw; });
    if (imported.length) {
      var headers = [];
      imported.forEach(function (m) { Object.keys(m.source.raw).forEach(function (h) { if (headers.indexOf(h) < 0) headers.push(h); }); });
      var orow = [['Source Row'].concat(headers)];
      imported.slice().sort(function (a, b) { return a.source.row - b.source.row; }).forEach(function (m) { orow.push([m.source.row].concat(headers.map(function (h) { var v = m.source.raw[h]; return v == null ? '' : v; }))); });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(orow), 'Original import');
    }
    return wb;
  };

  X.xlsx = async function () {
    var res = await ST.saveFile(function () {
      var out = XLSX.write(X.buildWorkbook(), { bookType: 'xlsx', type: 'array' });
      return Promise.resolve(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    }, baseName() + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx');
    done(res, 'Excel workbook');
  };
})(window.ST);
