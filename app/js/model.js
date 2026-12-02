/* Skill Tree Builder — project data model, normalisation, validation and synchronisation rules. */
(function (ST) {
  'use strict';

  ST.FORMAT = 'skilltree-project';
  ST.FORMAT_VERSION = 1;

  ST.EDGE_TYPES = {
    prerequisite: { label: 'Formal prerequisite', short: 'Prerequisite', dash: '', desc: 'Official academic prerequisite (stored in the module\'s Prerequisites field)' },
    progression: { label: 'Learning progression', short: 'Progression', dash: '9 6', desc: 'Conceptual / educational relationship — not a formal prerequisite' },
    pathway: { label: 'Suggested pathway', short: 'Pathway', dash: '1.5 6', desc: 'Possible route through optional modules' }
  };
  ST.EDGE_ORDER = ['prerequisite', 'progression', 'pathway'];

  ST.DEFAULT_DISPLAY = {
    theme: 'dark',             // dark (game, South Downs green) | light (print, Seven Sisters chalk)
    layout: 'vertical',        // vertical (bottom → top) | horizontal (left → right) | radial (semicircle)
    layoutMode: 'auto',        // auto | manual
    creditSize: true,          // card width (area for year-long modules) proportional to credits
    nodeWidth: 176,
    nodeHeight: 70,
    hSpacing: 26,
    vSpacing: 46,
    yearGap: 34,
    laneFactor: 1.35,          // how strongly streams pull modules into branches
    maxPerRow: 7,              // bands with more modules are split into staggered sub-rows
    showYearLabels: true,
    showTermLabels: true,
    showPoolBadges: true,
    showCredits: false,
    showOptional: true,
    showUnassigned: true,
    showLegend: true,
    edgeVisible: { prerequisite: true, progression: true, pathway: true },
    highlightStream: null,
    newEdgeType: 'progression'
  };

  /* Default streams offered for new projects. `keywords` drive the optional "suggest streams" helper. */
  ST.DEFAULT_STREAMS = [
    { name: 'Programming & AI', color: '#0713CB', keywords: 'programming|python|c\\+\\+|software|\\bai\\b|artificial|intelligen|machine learning|neural|computer vision|image processing|adaptive systems|human-computer|algorithm|data science' },
    { name: 'Electrical & Electronic Eng.', color: '#FF9200', keywords: 'electric|electronic|circuit|digital|microprocessor|embedded|signal|sensor|sensing|instrumentation|communication|internet of things|future networks|wearable|electromechanic|power systems' },
    { name: 'Mechanical Engineering', color: '#FF3323', keywords: 'mechanic|thermodynamic|energy|material|dynamics|fluid|structur|stress|solid|heat' },
    { name: 'Control Engineering', color: '#CA21E8', keywords: 'control|systems analysis|automation|autonomous' },
    { name: 'Robotics & Mechatronics', color: '#0FED8D', keywords: 'robot|mechatronic|autonomous|electromechanic|wearable|sensing systems' },
    { name: 'Design & Manufacturing', color: '#FEFE00', keywords: 'design|manufactur|making|practice project|challenge|prototyp|cad\\b' },
    { name: 'Mathematics & Science', color: '#FF00C5', keywords: 'mathemat|thermodynamic|physics|matter|statistic|calculus' },
    { name: 'Professional Practice', color: '#00FFFF', keywords: 'management|business|financial|strategic|industry|placement|sustainab|ethic|professional|individual project|group project' }
  ];

  ST.newProject = function (name, withDefaultStreams) {
    var p = {
      format: ST.FORMAT,
      version: ST.FORMAT_VERSION,
      programme: { name: name || 'New degree programme', code: '', institution: '', notes: '' },
      streams: [],
      modules: [],
      connections: [],
      display: ST.clone(ST.DEFAULT_DISPLAY),
      importInfo: null,
      deletedCodes: [],   // codes deleted or renamed in the app; re-imports do not bring them back (as in the Codex format)
      codex: null,        // pass-through data from a Codex-format file (positions, sources, unknown keys)
      created: new Date().toISOString(),
      modified: new Date().toISOString()
    };
    if (withDefaultStreams !== false) {
      ST.DEFAULT_STREAMS.forEach(function (s) { p.streams.push({ id: ST.uid('s'), name: s.name, color: s.color, visible: true, keywords: s.keywords }); });
    }
    return p;
  };

  /* Fill in defaults and repair structure for projects loaded from disk. Throws on non-project files. */
  ST.upgradeProject = function (obj) {
    if (!obj || typeof obj !== 'object') throw new Error('The file is not a valid project (not a JSON object).');
    if (obj.format && obj.format !== ST.FORMAT) throw new Error('Unrecognised project format "' + obj.format + '".');
    if (!Array.isArray(obj.modules)) throw new Error('The file does not contain a "modules" list — is it a Skill Tree project?');
    var p = ST.newProject('', false);
    p.programme = Object.assign(p.programme, obj.programme || {});
    p.streams = (obj.streams || []).map(function (s, i) {
      return { id: s.id || ST.uid('s'), name: ST.str(s.name) || ('Stream ' + (i + 1)), color: s.color || ST.PALETTE[i % ST.PALETTE.length], visible: s.visible !== false, keywords: s.keywords || '' };
    });
    var streamIds = {}; p.streams.forEach(function (s) { streamIds[s.id] = true; });
    p.modules = obj.modules.map(function (m) {
      var mm = ST.blankModule(m.code);
      Object.assign(mm, m);
      mm.code = ST.str(mm.code);
      mm.title = ST.str(mm.title);
      mm.streams = (mm.streams || []).filter(function (id) { return streamIds[id]; });
      mm.prerequisites = (mm.prerequisites || []).map(ST.str).filter(Boolean);
      mm.requisiteNotes = mm.requisiteNotes == null ? '' : String(mm.requisiteNotes);
      mm.pos = ST.upgradePos(mm.pos);
      return mm;
    });
    p.connections = (obj.connections || []).filter(function (c) { return c && c.from && c.to && ST.EDGE_TYPES[c.type] && c.type !== 'prerequisite'; })
      .map(function (c) { return { id: c.id || ST.uid('c'), from: c.from, to: c.to, type: c.type, note: c.note || '' }; });
    p.display = Object.assign(ST.clone(ST.DEFAULT_DISPLAY), obj.display || {});
    p.display.edgeVisible = Object.assign(ST.clone(ST.DEFAULT_DISPLAY.edgeVisible), (obj.display || {}).edgeVisible || {});
    if (['vertical', 'horizontal', 'radial'].indexOf(p.display.layout) < 0) p.display.layout = 'vertical';
    p.importInfo = obj.importInfo || null;
    p.deletedCodes = Array.isArray(obj.deletedCodes) ? obj.deletedCodes.map(ST.str).filter(Boolean) : [];
    p.codex = obj.codex || null;
    p.created = obj.created || p.created;
    p.modified = obj.modified || p.modified;
    return p;
  };

  ST.blankModule = function (code) {
    return {
      code: code || '', title: '', year: null, term: '', status: 'Core', credits: null, level: null,
      streams: [], prerequisites: [], requisiteNotes: '', notes: '',
      origin: 'app',      // 'import' = came from a spreadsheet, 'app' = created in the application
      source: null,       // {file, sheet, row, raw:{header:value}, values:{...normalised imported values}}
      pos: null           // manual positions per layout: {vertical:{c,dp}, horizontal:{c,dp}, radial:{a,dr}}
    };
  };

  /* Older projects stored one position {x, dy} (screen offset from the band centre). */
  ST.upgradePos = function (pos) {
    if (!pos || typeof pos !== 'object') return null;
    if (typeof pos.x === 'number') return { vertical: { c: pos.x, dp: -(pos.dy || 0) } };
    var out = {};
    ['vertical', 'horizontal', 'radial'].forEach(function (k) { if (pos[k] && typeof pos[k] === 'object') out[k] = pos[k]; });
    return Object.keys(out).length ? out : null;
  };

  /* ---------- normalisation of spreadsheet values ---------- */

  ST.parseStatus = function (status) {
    var s = ST.str(status);
    var m = /^(\d+)\s*([A-Za-z]+)$/.exec(s);
    if (m) return { kind: 'pool', pick: +m[1], pool: m[2].toUpperCase(), label: s };
    // "Option set A", "Option group B", "Pool C": a named option set without a stated selection count
    m = /^(?:options?\s*(?:set|group|pool|list|block)|pool|group|set)\s*([A-Za-z0-9]{1,3})$/i.exec(s);
    if (m) return { kind: 'pool', pick: null, pool: m[1].toUpperCase(), label: 'Set ' + m[1].toUpperCase() };
    var low = s.toLowerCase();
    if (/^(core|compulsory|mandatory|required|c)$/.test(low)) return { kind: 'core', label: 'Core' };
    if (/^(option|optional|options|elective|opt|o)$/.test(low)) return { kind: 'optional', label: 'Optional' };
    if (!s) return { kind: 'core', label: '', missing: true };
    return { kind: 'optional', label: s, unknown: true };
  };

  /* Core/Optional synonyms are normalised; option-pool codes and anything unrecognised are preserved verbatim. */
  ST.normaliseStatus = function (raw) {
    var s = ST.str(raw);
    var p = ST.parseStatus(s);
    if (p.kind === 'core' && !p.missing) return 'Core';
    if (p.kind === 'optional' && !p.unknown) return 'Optional';
    return s;
  };

  ST.normaliseTerm = function (raw) {
    var s = ST.str(raw);
    if (!s) return '';
    var low = s.toLowerCase().replace(/\s+/g, ' ');
    if (/^(full[ -]?year|year[ -]?long|all year|whole year|both|t1\s*[+&,\/-]\s*t2|t1 and t2|autumn\s*[+&\/]\s*spring)$/.test(low)) return 'T1+T2';
    if (/^(autumn|fall|michaelmas)( term)?$/.test(low)) return 'T1';
    if (/^(spring|lent)( term)?$/.test(low)) return 'T2';
    if (/^(summer|trinity|easter)( term)?$/.test(low)) return 'T3';
    var m = /^(?:t|term|s|sem|semester|tb|teaching block|block)?\s*(\d)$/.exec(low);
    if (m) return 'T' + m[1];
    var multi = low.match(/\d/g);
    if (multi && /^[\st\d+&,\/-]+$/.test(low) && multi.length > 1) return multi.map(function (d) { return 'T' + d; }).join('+');
    return s;
  };

  /* Sort key for terms: T1=1, T1+T2=1.5, T2=2 … ; unknown terms go last. */
  ST.termOrder = function (term) {
    var nums = (String(term || '').match(/\d+/g) || []).map(Number);
    if (!nums.length) return term ? 8 : 9;
    return nums.reduce(function (a, b) { return a + b; }, 0) / nums.length;
  };

  ST.termLabel = function (term) {
    if (!term) return 'Term not set';
    if (/^T\d(\+T\d)+$/.test(term)) return term + ' (year-long)';
    return term;
  };

  ST.parseYear = function (raw) {
    if (raw == null || raw === '') return null;
    if (typeof raw === 'number') return isFinite(raw) ? Math.round(raw) : null;
    var s = ST.str(raw).toLowerCase();
    if (/foundation/.test(s)) return 0;
    var m = /(\d+)/.exec(s);
    return m ? parseInt(m[1], 10) : null;
  };

  /* FHEQ levels: 3 = foundation year, 4 = Year 1, 5 = Year 2, 6 = Year 3, 7 = Year 4 (integrated Master's). */
  ST.yearFromLevel = function (level) {
    var l = ST.parseYear(level);
    if (l == null) return null;
    if (l >= 3 && l <= 8) return l - 3;
    return null;
  };

  ST.parseNumber = function (raw) {
    if (raw == null) return null;
    if (typeof raw === 'number') return raw;
    var s = ST.str(raw);
    if (!s) return null;
    var n = parseFloat(s.replace(/[^\d.\-]/g, ''));
    return isNaN(n) ? null : n;
  };

  /* Extract module codes from free text such as " DEMO101, DEMO102 and DEMO103" or "DEMO201; DEMO211". */
  ST.parseCodeList = function (text) {
    var s = ST.str(text);
    if (!s || /^(none|n\/?a|nil|no|-+|—|–|\.)$/i.test(s)) return { codes: [], leftovers: [] };
    var parts = s.split(/[,;\/&+\n|]|\band\b|\bor\b/i).map(ST.str).filter(Boolean);
    var codes = [], leftovers = [];
    parts.forEach(function (p) {
      var toks = p.match(/\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{3,12}\b|\b\d{4,8}\b/g);
      if (toks && toks.length) toks.forEach(function (t) { if (codes.indexOf(t) < 0) codes.push(t); });
      else leftovers.push(p);
    });
    return { codes: codes, leftovers: leftovers };
  };

  ST.splitList = function (text) {
    return ST.str(text).split(/[;,\n|]/).map(ST.str).filter(Boolean);
  };

  /* ---------- lookups ---------- */

  ST.moduleMap = function (project) {
    var map = {};
    project.modules.forEach(function (m) { map[m.code] = m; });
    return map;
  };
  ST.findModuleCI = function (project, code) {
    var c = ST.str(code).toUpperCase();
    for (var i = 0; i < project.modules.length; i++) if (project.modules[i].code.toUpperCase() === c) return project.modules[i];
    return null;
  };
  ST.streamById = function (project, id) {
    for (var i = 0; i < project.streams.length; i++) if (project.streams[i].id === id) return project.streams[i];
    return null;
  };
  ST.streamByName = function (project, name) {
    var n = ST.str(name).toLowerCase();
    for (var i = 0; i < project.streams.length; i++) if (project.streams[i].name.toLowerCase() === n) return project.streams[i];
    return null;
  };
  ST.ensureStream = function (project, name) {
    var s = ST.streamByName(project, name);
    if (s) return s.id;
    s = { id: ST.uid('s'), name: ST.str(name), color: ST.PALETTE[project.streams.length % ST.PALETTE.length], visible: true, keywords: '' };
    project.streams.push(s);
    return s.id;
  };

  /* All drawable edges. Formal prerequisites are derived from module.prerequisites (single source of truth). */
  ST.getEdges = function (project) {
    var map = ST.moduleMap(project);
    var edges = [];
    project.modules.forEach(function (m) {
      m.prerequisites.forEach(function (pc) {
        edges.push({ id: 'pre|' + pc + '|' + m.code, from: pc, to: m.code, type: 'prerequisite', valid: !!map[pc] && pc !== m.code });
      });
    });
    project.connections.forEach(function (c) {
      edges.push({ id: c.id, from: c.from, to: c.to, type: c.type, note: c.note, valid: !!map[c.from] && !!map[c.to] && c.from !== c.to, conn: true });
    });
    return edges;
  };

  ST.findEdge = function (project, id) {
    var all = ST.getEdges(project);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  };

  /* ---------- edits that keep graph and data synchronised ---------- */

  ST.addConnection = function (project, from, to, type) {
    if (from === to) return { ok: false, msg: 'A module cannot be connected to itself.' };
    var target = ST.moduleMap(project)[to];
    if (!target) return { ok: false, msg: 'Target module not found.' };
    if (type === 'prerequisite') {
      if (target.prerequisites.indexOf(from) >= 0) return { ok: false, msg: from + ' is already a formal prerequisite of ' + to + '.' };
      target.prerequisites.push(from);
      return { ok: true, id: 'pre|' + from + '|' + to };
    }
    var dup = project.connections.some(function (c) { return c.from === from && c.to === to && c.type === type; });
    if (dup) return { ok: false, msg: 'That connection already exists.' };
    var c = { id: ST.uid('c'), from: from, to: to, type: type, note: '' };
    project.connections.push(c);
    return { ok: true, id: c.id };
  };

  ST.removeEdge = function (project, edge) {
    if (edge.type === 'prerequisite') {
      var t = ST.moduleMap(project)[edge.to];
      if (t) t.prerequisites = t.prerequisites.filter(function (c) { return c !== edge.from; });
    } else {
      project.connections = project.connections.filter(function (c) { return c.id !== edge.id; });
    }
  };

  ST.changeEdgeType = function (project, edge, newType) {
    if (edge.type === newType) return { ok: true, id: edge.id };
    ST.removeEdge(project, edge);
    var r = ST.addConnection(project, edge.from, edge.to, newType);
    if (!r.ok) { // restore if the new edge already existed
      if (edge.type === 'prerequisite') ST.addConnection(project, edge.from, edge.to, 'prerequisite');
      else project.connections.push({ id: edge.id, from: edge.from, to: edge.to, type: edge.type, note: edge.note || '' });
    }
    return r;
  };

  ST.reverseEdge = function (project, edge) {
    ST.removeEdge(project, edge);
    return ST.addConnection(project, edge.to, edge.from, edge.type);
  };

  ST.renameModule = function (project, oldCode, newCode) {
    newCode = ST.str(newCode);
    if (!newCode) return { ok: false, msg: 'Module code cannot be empty.' };
    if (newCode === oldCode) return { ok: true };
    if (ST.moduleMap(project)[newCode]) return { ok: false, msg: 'Another module already uses the code ' + newCode + '.' };
    project.deletedCodes = (project.deletedCodes || []).filter(function (c) { return c !== newCode; });
    if (project.deletedCodes.indexOf(oldCode) < 0) project.deletedCodes.push(oldCode);
    project.modules.forEach(function (m) {
      if (m.code === oldCode) m.code = newCode;
      m.prerequisites = m.prerequisites.map(function (c) { return c === oldCode ? newCode : c; });
    });
    project.connections.forEach(function (c) {
      if (c.from === oldCode) c.from = newCode;
      if (c.to === oldCode) c.to = newCode;
    });
    return { ok: true };
  };

  ST.deleteModule = function (project, code) {
    project.modules = project.modules.filter(function (m) { return m.code !== code; });
    project.modules.forEach(function (m) { m.prerequisites = m.prerequisites.filter(function (c) { return c !== code; }); });
    project.connections = project.connections.filter(function (c) { return c.from !== code && c.to !== code; });
    project.deletedCodes = project.deletedCodes || [];
    if (project.deletedCodes.indexOf(code) < 0) project.deletedCodes.push(code);
  };

  ST.nextFreeCode = function (project, base) {
    var map = ST.moduleMap(project), i = 1;
    while (map[(base || 'NEW') + i]) i++;
    return (base || 'NEW') + i;
  };

  /* ---------- stream suggestions from module titles ---------- */
  ST.suggestStreams = function (project, onlyUnassigned) {
    var n = 0;
    project.modules.forEach(function (m) {
      if (onlyUnassigned && m.streams.length) return;
      var hits = [];
      project.streams.forEach(function (s) {
        if (!s.keywords) return;
        var re;
        try { re = new RegExp(s.keywords, 'i'); } catch (e) { return; }
        if (re.test(m.title)) hits.push(s.id);
      });
      if (hits.length) { m.streams = hits.slice(0, 3); n++; }
    });
    return n;
  };

  /* ---------- validation ---------- */
  ST.validate = function (project) {
    var issues = [];
    var seen = {}, map = ST.moduleMap(project);
    function add(level, code, msg) { issues.push({ level: level, code: code, msg: msg }); }
    project.modules.forEach(function (m) {
      if (!m.code) add('error', '', 'A module has no code (title "' + m.title + '").');
      if (seen[m.code]) add('error', m.code, 'Duplicate module code ' + m.code + '.');
      seen[m.code] = true;
      if (!m.title) add('warn', m.code, m.code + ' has no title.');
      if (m.year == null || m.year === '') add('warn', m.code, m.code + ' has no academic year — placed in an "unassigned" band.');
      if (!m.term) add('warn', m.code, m.code + ' has no term.');
      var st = ST.parseStatus(m.status);
      if (st.missing) add('warn', m.code, m.code + ' has no status — treated as Core.');
      if (st.unknown) add('warn', m.code, m.code + ' has unrecognised status "' + m.status + '" — treated as optional.');
      m.prerequisites.forEach(function (pc) {
        if (pc === m.code) add('error', m.code, m.code + ' lists itself as a prerequisite.');
        else if (!map[pc]) add('warn', m.code, m.code + ' lists prerequisite ' + pc + ', which is not a module in this programme.');
        else {
          var p = map[pc];
          if (p.year != null && m.year != null && (p.year > m.year || (p.year === m.year && ST.termOrder(p.term) > ST.termOrder(m.term))))
            add('warn', m.code, 'Prerequisite ' + pc + ' (Y' + p.year + ' ' + p.term + ') is taught after ' + m.code + ' (Y' + m.year + ' ' + m.term + ').');
        }
      });
    });
    project.connections.forEach(function (c) {
      if (!map[c.from] || !map[c.to]) add('warn', '', 'A ' + ST.EDGE_TYPES[c.type].label.toLowerCase() + ' connection refers to a missing module (' + c.from + ' → ' + c.to + ').');
    });
    // option pools: modules with the same pool letter in the same year form one selection group
    var pools = {};
    project.modules.forEach(function (m) {
      var st = ST.parseStatus(m.status);
      if (st.kind !== 'pool') return;
      var k = (m.year == null ? '?' : m.year) + '|' + st.pool;
      (pools[k] = pools[k] || []).push({ m: m, st: st });
    });
    Object.keys(pools).forEach(function (k) {
      var list = pools[k], picks = {};
      list.forEach(function (x) { picks[x.st.pick] = true; });
      var y = k.split('|')[0], letter = k.split('|')[1];
      if (Object.keys(picks).length > 1) add('warn', '', 'Option pool ' + letter + ' in Year ' + y + ' has inconsistent selection counts (' + list.map(function (x) { return x.m.status; }).join(', ') + ').');
      var pick = list[0].st.pick;
      if (pick != null && pick >= list.length) add('warn', '', 'Option pool ' + letter + ' in Year ' + y + ' asks students to choose ' + pick + ' but only contains ' + list.length + ' module(s).');
    });
    return issues;
  };

  ST.poolSummary = function (project) {
    var pools = {};
    project.modules.forEach(function (m) {
      var st = ST.parseStatus(m.status);
      if (st.kind !== 'pool') return;
      var k = 'Y' + (m.year == null ? '?' : m.year) + ' · ' + (st.pick == null ? 'set ' : 'pool ') + st.pool;
      (pools[k] = pools[k] || { pick: st.pick, codes: [] }).codes.push(m.code);
    });
    return pools;
  };

  /* ---------- three-way merge for re-importing updated spreadsheets ----------
     Each imported module remembers the values it had when imported (source.values).
     On re-import: fields the user has not edited take the new spreadsheet value;
     fields the user edited are kept (and reported if the spreadsheet also changed). */
  ST.IMPORT_FIELDS = ['title', 'year', 'term', 'status', 'credits', 'level'];

  function eq(a, b) {
    if (Array.isArray(a) || Array.isArray(b)) return (a || []).slice().sort().join('|') === (b || []).slice().sort().join('|');
    return (a == null ? '' : String(a)) === (b == null ? '' : String(b));
  }
  function mergeSet(cur, base, incoming) {
    var added = cur.filter(function (x) { return base.indexOf(x) < 0; });
    var removed = base.filter(function (x) { return cur.indexOf(x) < 0; });
    var out = incoming.slice();
    added.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    return out.filter(function (x) { return removed.indexOf(x) < 0; });
  }

  ST.mergeImport = function (project, incoming, mapped) {
    var report = { added: [], updated: [], unchanged: 0, conflicts: [], notInFile: [], skippedDeleted: [] };
    var map = ST.moduleMap(project), inFile = {};
    var deleted = project.deletedCodes || [];
    incoming.forEach(function (inc) {
      inFile[inc.code] = true;
      var ex = map[inc.code];
      if (!ex && deleted.indexOf(inc.code) >= 0) { report.skippedDeleted.push(inc.code); return; }
      if (!ex) { project.modules.push(inc); report.added.push(inc.code); return; }
      var base = ex.source && ex.source.values ? ex.source.values : null;
      var changed = false;
      ST.IMPORT_FIELDS.forEach(function (f) {
        if (!mapped[f]) return;
        var fileVal = inc[f], cur = ex[f];
        if (eq(fileVal, cur)) return;
        if (base && eq(cur, base[f])) { ex[f] = fileVal; changed = true; return; }
        if (!base && (cur == null || cur === '')) { ex[f] = fileVal; changed = true; return; }
        if (base && eq(fileVal, base[f])) return; // user edit, spreadsheet unchanged
        report.conflicts.push(inc.code + ' ' + f + ': kept your value "' + (cur == null ? '' : cur) + '" (spreadsheet now says "' + (fileVal == null ? '' : fileVal) + '")');
      });
      if (mapped.prerequisites) {
        var np = mergeSet(ex.prerequisites, base ? base.prerequisites || [] : ex.prerequisites, inc.prerequisites);
        if (!eq(np, ex.prerequisites)) { ex.prerequisites = np; changed = true; }
      }
      if (mapped.prerequisites && inc.requisiteNotes !== undefined) {
        var bn = base ? base.requisiteNotes || '' : ex.requisiteNotes;
        if (!eq(inc.requisiteNotes, ex.requisiteNotes) && eq(ex.requisiteNotes, bn)) { ex.requisiteNotes = inc.requisiteNotes; changed = true; }
      }
      if (mapped.streams && inc.streams.length) {
        var ns = mergeSet(ex.streams, base ? base.streams || [] : ex.streams, inc.streams);
        if (!eq(ns, ex.streams)) { ex.streams = ns; changed = true; }
      }
      ex.source = inc.source;
      if (ex.origin !== 'import') ex.origin = 'import';
      if (changed) report.updated.push(inc.code); else report.unchanged++;
    });
    project.modules.forEach(function (m) { if (m.origin === 'import' && !inFile[m.code]) report.notInFile.push(m.code); });
    return report;
  };
})(window.ST);
