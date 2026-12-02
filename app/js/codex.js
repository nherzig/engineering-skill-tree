/* Skill Tree Builder — read and write the "Codex" project JSON format
   ({version:1, name, modules, streams, edges, positions, radialPositions, settings, sources, deletedCodes}).

   Project files are saved in this format so they stay compatible with the earlier engineering-skill-tree app.
   Everything that format cannot express (FHEQ level, notes, stream ids and keywords, display options,
   horizontal layout, manual positions of this app, unresolved prerequisites…) is stored in one extra
   top-level key, "skillTreeBuilder". Data from the other app that this one does not use (its own card
   positions, unknown keys) is kept and written back unchanged. */
(function (ST) {
  'use strict';

  var EXT = 'skillTreeBuilder';
  var CODEX_TYPE = { prerequisite: 'formal', progression: 'progression', pathway: 'pathway' };
  var FROM_CODEX_TYPE = { formal: 'prerequisite', progression: 'progression', pathway: 'pathway' };
  var MODULE_KEYS = ['code', 'title', 'year', 'term', 'status', 'credits', 'streams', 'requisiteNotes', 'source', 'imported'];
  var TOP_KEYS = ['version', 'name', 'modules', 'streams', 'edges', 'positions', 'radialPositions', 'settings', 'sources', 'deletedCodes', EXT];

  ST.isCodexProject = function (obj) {
    return !!obj && typeof obj === 'object' && !obj.format && Array.isArray(obj.modules) && Array.isArray(obj.edges) && Array.isArray(obj.streams);
  };

  function hex6(c) {
    var s = String(c || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
    return null;
  }
  function creditsText(v) { return v == null || v === '' ? '' : String(v); }
  function clampSetting(v) { return Math.round(ST.clamp(Number(v) || 0, 10, 500)); }
  function isEmptyObj(o) { return !o || !Object.keys(o).length; }

  /* ---------- Codex file → internal project ---------- */
  ST.fromCodex = function (raw) {
    if (!ST.isCodexProject(raw)) throw new Error('The file is not a Skill Tree project.');
    var ext = raw[EXT] && typeof raw[EXT] === 'object' ? raw[EXT] : {};
    var extMods = ext.modules || {};
    var p = ST.newProject(ST.str(raw.name) || 'Degree programme', false);
    if (ext.programme) p.programme = Object.assign(p.programme, ext.programme);
    p.programme.name = ST.str(raw.name) || p.programme.name;

    /* streams: Codex identifies streams by name */
    var extStreams = {};
    (ext.streams || []).forEach(function (s) { if (s && s.name) extStreams[s.name] = s; });
    var idByName = {};
    raw.streams.forEach(function (s, i) {
      if (!s || !ST.str(s.name) || idByName[ST.str(s.name)]) return;
      var e = extStreams[s.name] || {};
      var st = { id: e.id || ST.uid('s'), name: ST.str(s.name), color: hex6(s.color) || ST.PALETTE[i % ST.PALETTE.length], visible: true, keywords: e.keywords || '' };
      idByName[st.name] = st.id;
      p.streams.push(st);
    });
    function streamId(name) {
      var n = ST.str(name);
      if (!n) return null;
      if (!idByName[n]) idByName[n] = ST.ensureStream(p, n);
      return idByName[n];
    }

    /* original spreadsheet rows, so the Inspector can show them and re-import can compare */
    var sourceRows = {};
    (raw.sources || []).forEach(function (src) {
      if (!src || !Array.isArray(src.header) || !Array.isArray(src.rows)) return;
      src.rows.forEach(function (r) {
        if (!r || !Array.isArray(r.values)) return;
        var obj = {};
        src.header.forEach(function (h, i) { if (h != null && String(h) !== '') obj[String(h)] = r.values[i] == null ? '' : r.values[i]; });
        sourceRows[src.file + '|' + src.sheet + '|' + r.row] = obj;
      });
    });

    var codes = {};
    p.modules = raw.modules.filter(function (m) { return m && ST.str(m.code); }).map(function (cm) {
      var e = extMods[cm.code] || {};
      var m = ST.blankModule(ST.str(cm.code));
      m.title = e.title !== undefined ? ST.str(e.title) : ST.str(cm.title);
      m.year = e.year !== undefined ? e.year : (cm.year == null || cm.year === '' ? null : ST.parseYear(cm.year));
      m.term = ST.normaliseTerm(cm.term);
      m.status = ST.normaliseStatus(cm.status) || 'Core';
      m.credits = ST.parseNumber(cm.credits);
      m.streams = (cm.streams || []).map(streamId).filter(Boolean);
      m.requisiteNotes = cm.requisiteNotes == null ? '' : String(cm.requisiteNotes);
      m.level = e.level != null ? e.level : null;
      m.notes = e.notes || '';
      m.pos = ST.upgradePos(e.pos);
      if (cm.source && cm.source.file) {
        m.origin = e.origin || 'import';
        var imp = cm.imported || {};
        m.source = {
          file: cm.source.file, sheet: cm.source.sheet, row: cm.source.row,
          raw: sourceRows[cm.source.file + '|' + cm.source.sheet + '|' + cm.source.row] || null,
          values: cm.imported ? {
            title: ST.str(imp.title), year: imp.year == null ? null : imp.year, term: ST.normaliseTerm(imp.term),
            status: ST.normaliseStatus(imp.status), credits: ST.parseNumber(imp.credits),
            level: imp.level != null ? imp.level : m.level,
            prerequisites: Array.isArray(imp.prerequisites) ? imp.prerequisites.slice() : null,
            streams: (imp.streams || []).map(streamId).filter(Boolean),
            requisiteNotes: imp.requisiteNotes == null ? '' : String(imp.requisiteNotes)
          } : null
        };
      } else {
        m.origin = e.origin || 'app';
      }
      // keep keys this app does not know about
      var extra = {};
      Object.keys(cm).forEach(function (k) { if (MODULE_KEYS.indexOf(k) < 0) extra[k] = cm[k]; });
      if (!isEmptyObj(extra)) m.codexExtra = extra;
      if (codes[m.code]) m.code = m.code + '-DUP';
      codes[m.code] = true;
      return m;
    });

    /* edges: formal → module prerequisites; the rest → connections */
    var map = ST.moduleMap(p);
    var notes = ext.connectionNotes || {};
    raw.edges.forEach(function (e) {
      if (!e || !e.from || !e.to) return;
      var type = FROM_CODEX_TYPE[e.type];
      if (!type) return;
      if (type === 'prerequisite') {
        var t = map[e.to];
        if (t && t.prerequisites.indexOf(e.from) < 0) t.prerequisites.push(e.from);
        return;
      }
      if (p.connections.some(function (c) { return c.from === e.from && c.to === e.to && c.type === type; })) return;
      p.connections.push({ id: ST.uid('c'), from: e.from, to: e.to, type: type, note: notes[e.from + '|' + e.to + '|' + type] || '' });
    });
    (ext.unresolvedPrerequisites || []).forEach(function (u) {
      var t = map[u.to];
      if (t && u.from && t.prerequisites.indexOf(u.from) < 0) t.prerequisites.push(u.from);
    });
    (ext.otherConnections || []).forEach(function (c) {
      if (c && c.from && c.to && FROM_CODEX_TYPE[c.type] && c.type !== 'formal')
        p.connections.push({ id: ST.uid('c'), from: c.from, to: c.to, type: FROM_CODEX_TYPE[c.type], note: c.note || '' });
    });
    // after the edges, so the module's base prerequisites default to its current ones
    p.modules.forEach(function (m) {
      if (m.source && m.source.values && m.source.values.prerequisites == null) m.source.values.prerequisites = m.prerequisites.slice();
    });

    /* display settings */
    var s = raw.settings || {};
    var d = Object.assign(ST.clone(ST.DEFAULT_DISPLAY), ext.display || {});
    d.edgeVisible = Object.assign(ST.clone(ST.DEFAULT_DISPLAY.edgeVisible), (ext.display || {}).edgeVisible || {});
    if (typeof s.optional === 'boolean') d.showOptional = s.optional;
    if (s.labels === false) { d.showYearLabels = false; d.showTermLabels = false; }
    else if (s.labels === true && !d.showYearLabels && !d.showTermLabels) { d.showYearLabels = true; d.showTermLabels = true; }
    if (!ext.display) {
      if (isFinite(s.nodeSize)) d.nodeWidth = ST.clamp(+s.nodeSize, 100, 400);
      if (isFinite(s.gapX)) d.hSpacing = ST.clamp(+s.gapX, 4, 120);
      if (isFinite(s.gapY)) d.vSpacing = ST.clamp(+s.gapY, 10, 160);
    }
    if (s.mode === 'manual' || s.mode === 'automatic') d.layoutMode = s.mode === 'manual' ? 'manual' : 'auto';
    if (s.layout === 'radial') d.layout = 'radial';
    else if (s.layout === 'vertical' && d.layout !== 'horizontal') d.layout = 'vertical';
    if (typeof s.creditSize === 'boolean') d.creditSize = s.creditSize;
    if (Array.isArray(s.hiddenStreams)) p.streams.forEach(function (st) { st.visible = s.hiddenStreams.indexOf(st.name) < 0; });
    if (typeof s.highlight === 'string') d.highlightStream = s.highlight ? (idByName[s.highlight] || null) : (d.highlightStream === '__none' ? '__none' : null);
    if (Array.isArray(s.hiddenEdges)) ST.EDGE_ORDER.forEach(function (t) { d.edgeVisible[t] = s.hiddenEdges.indexOf(CODEX_TYPE[t]) < 0; });
    p.display = d;

    p.importInfo = ext.importInfo || null;
    p.deletedCodes = Array.isArray(raw.deletedCodes) ? raw.deletedCodes.map(ST.str).filter(Boolean) : [];
    p.created = ext.created || p.created;
    p.modified = ext.modified || p.modified;

    var unknownTop = {};
    Object.keys(raw).forEach(function (k) { if (TOP_KEYS.indexOf(k) < 0) unknownTop[k] = raw[k]; });
    var unknownSettings = {};
    Object.keys(s).forEach(function (k) { if (!(k in { optional: 1, labels: 1, nodeSize: 1, gapX: 1, gapY: 1, mode: 1, layout: 1, creditSize: 1, hiddenStreams: 1, highlight: 1, hiddenEdges: 1 })) unknownSettings[k] = s[k]; });
    p.codex = {
      positions: raw.positions && typeof raw.positions === 'object' ? raw.positions : {},
      radialPositions: raw.radialPositions && typeof raw.radialPositions === 'object' ? raw.radialPositions : {},
      sources: Array.isArray(raw.sources) ? raw.sources : [],
      unknownTop: unknownTop,
      unknownSettings: unknownSettings,
      settings: { nodeSize: s.nodeSize, gapX: s.gapX, gapY: s.gapY }
    };
    return p;
  };

  /* ---------- internal project → Codex file ---------- */
  ST.toCodex = function (project) {
    var p = project, d = p.display;
    var map = ST.moduleMap(p);
    var cx = p.codex || {};

    // stream names must be unique and non-empty
    var nameOf = {}, used = {};
    p.streams.forEach(function (s, i) {
      var n = ST.str(s.name) || ('Stream ' + (i + 1)), base = n, k = 2;
      while (used[n.toLowerCase()]) n = base + ' (' + (k++) + ')';
      used[n.toLowerCase()] = true;
      nameOf[s.id] = n;
    });

    var ext = {
      app: 'Skill Tree Builder', formatVersion: 2,
      programme: { code: p.programme.code || '', institution: p.programme.institution || '', notes: p.programme.notes || '' },
      display: ST.clone(d),
      streams: p.streams.map(function (s) { return { name: nameOf[s.id], id: s.id, keywords: s.keywords || '' }; }),
      modules: {},
      unresolvedPrerequisites: [],
      otherConnections: [],
      connectionNotes: {},
      importInfo: p.importInfo || null,
      created: p.created, modified: p.modified
    };

    var edges = [], seen = {};
    function pushEdge(e) {
      var k = e.from + '|' + e.to + '|' + e.type;
      if (seen[k]) return;
      seen[k] = true;
      edges.push(e);
    }

    var sources = (cx.sources || []).map(function (s) { return ST.clone(s); });
    function sourceFor(file, sheet, header) {
      for (var i = 0; i < sources.length; i++) if (sources[i].file === file && sources[i].sheet === sheet) return sources[i];
      var s = { file: file, sheet: sheet, header: header.slice(), rows: [] };
      sources.push(s);
      return s;
    }

    var modules = p.modules.map(function (m) {
      var e = {};
      var year = m.year == null ? null : (Number.isInteger(m.year) && m.year >= 1 && m.year <= 20 ? m.year : null);
      if (year !== m.year) e.year = m.year;
      if (!m.title) e.title = '';
      if (m.level != null) e.level = m.level;
      if (m.notes) e.notes = m.notes;
      if (m.pos) e.pos = m.pos;
      e.origin = m.origin;
      var out = {
        code: m.code, title: m.title || m.code, year: year, term: m.term || '', status: m.status || '',
        credits: creditsText(m.credits), streams: m.streams.map(function (id) { return nameOf[id]; }).filter(Boolean),
        requisiteNotes: m.requisiteNotes || ''
      };
      if (m.source && m.source.file) {
        out.source = { file: m.source.file, sheet: m.source.sheet || '', row: m.source.row };
        var v = m.source.values;
        if (v) out.imported = {
          title: v.title || '', year: v.year == null ? null : v.year, term: v.term || '', status: v.status || '',
          credits: creditsText(v.credits), streams: (v.streams || []).map(function (id) { return nameOf[id]; }).filter(Boolean),
          requisiteNotes: v.requisiteNotes || '', level: v.level == null ? null : v.level, prerequisites: (v.prerequisites || []).slice()
        };
        if (m.source.raw) {
          var header = Object.keys(m.source.raw);
          var src = sourceFor(m.source.file, m.source.sheet || '', header);
          if (header.some(function (h) { return src.header.indexOf(h) < 0; })) header.forEach(function (h) { if (src.header.indexOf(h) < 0) src.header.push(h); });
          var values = src.header.map(function (h) { var x = m.source.raw[h]; return x === '' || x === undefined ? null : x; });
          src.rows = src.rows.filter(function (r) { return r.row !== m.source.row; });
          src.rows.push({ row: m.source.row, values: values });
        }
      }
      if (m.codexExtra) Object.keys(m.codexExtra).forEach(function (k) { if (!(k in out)) out[k] = m.codexExtra[k]; });
      m.prerequisites.forEach(function (pc) {
        if (map[pc] && pc !== m.code) pushEdge({ from: pc, to: m.code, type: 'formal' });
        else ext.unresolvedPrerequisites.push({ from: pc, to: m.code });
      });
      if (!isEmptyObj(e)) ext.modules[m.code] = e;
      return out;
    });
    sources.forEach(function (s) { s.rows.sort(function (a, b) { return a.row - b.row; }); });

    p.connections.forEach(function (c) {
      var type = CODEX_TYPE[c.type];
      if (map[c.from] && map[c.to] && c.from !== c.to) {
        pushEdge({ from: c.from, to: c.to, type: type });
        if (c.note) ext.connectionNotes[c.from + '|' + c.to + '|' + type] = c.note;
      } else ext.otherConnections.push({ from: c.from, to: c.to, type: type, note: c.note || '' });
    });

    var hiddenEdges = ST.EDGE_ORDER.filter(function (t) { return d.edgeVisible[t] === false; }).map(function (t) { return CODEX_TYPE[t]; });
    var hl = d.highlightStream && d.highlightStream !== '__none' ? nameOf[d.highlightStream] || '' : '';
    var settings = Object.assign({}, cx.unknownSettings || {}, {
      optional: d.showOptional !== false,
      labels: !!(d.showYearLabels || d.showTermLabels),
      nodeSize: clampSetting(d.nodeWidth),
      gapX: clampSetting(d.hSpacing),
      gapY: clampSetting(d.vSpacing),
      mode: d.layoutMode === 'manual' ? 'manual' : 'automatic',
      layout: d.layout === 'radial' ? 'radial' : 'vertical',
      creditSize: d.creditSize !== false,
      hiddenStreams: p.streams.filter(function (s) { return s.visible === false; }).map(function (s) { return nameOf[s.id]; }),
      highlight: hl,
      hiddenEdges: hiddenEdges
    });

    var codes = {}; p.modules.forEach(function (m) { codes[m.code] = true; });
    function keepPositions(obj) {
      var out = {};
      Object.keys(obj || {}).forEach(function (k) {
        var v = obj[k];
        if (codes[k] && v && isFinite(v.x) && isFinite(v.y) && Math.abs(v.x) <= 100000 && Math.abs(v.y) <= 100000) out[k] = v;
      });
      return out;
    }
    if (isEmptyObj(ext.modules)) delete ext.modules;
    ['unresolvedPrerequisites', 'otherConnections'].forEach(function (k) { if (!ext[k].length) delete ext[k]; });
    if (isEmptyObj(ext.connectionNotes)) delete ext.connectionNotes;

    var out = {
      version: 1,
      name: p.programme.name || 'Degree programme',
      modules: modules,
      streams: p.streams.map(function (s) { return { name: nameOf[s.id], color: hex6(s.color) || '#6f7587' }; }),
      edges: edges,
      positions: keepPositions(cx.positions),
      radialPositions: keepPositions(cx.radialPositions),
      settings: settings,
      sources: sources,
      deletedCodes: (p.deletedCodes || []).filter(function (c) { return !codes[c]; })
    };
    Object.keys(cx.unknownTop || {}).forEach(function (k) { if (!(k in out)) out[k] = cx.unknownTop[k]; });
    out[EXT] = ext;
    return out;
  };

  /* Open any supported project JSON (this format, or the earlier "skilltree-project" format). */
  ST.readProjectFile = function (obj) {
    if (ST.isCodexProject(obj)) return ST.fromCodex(obj);
    return ST.upgradeProject(obj);
  };
})(window.ST);
