/* Skill Tree Builder — left panel (programme, streams, filters, layout), right inspector and table view. */
(function (ST) {
  'use strict';

  var P = ST.panels = {};
  var esc = ST.esc;
  function app() { return ST.app; }
  function commit(label, fn, opts) { return app().commit(label, fn, opts); }

  /* Re-rendering panels replaces their DOM; keep keyboard focus on the equivalent field. */
  function preserveFocus(container, fn) {
    var ae = document.activeElement, key = null, selStart = null, selEnd = null;
    if (ae && container.contains(ae)) {
      key = ae.getAttribute('data-fk');
      try { selStart = ae.selectionStart; selEnd = ae.selectionEnd; } catch (e) { /* not a text input */ }
    }
    var scroll = container.scrollTop;
    fn();
    container.scrollTop = scroll;
    if (key) {
      var el = container.querySelector('[data-fk="' + CSS.escape(key) + '"]');
      if (el) { el.focus(); try { if (selStart != null) el.setSelectionRange(selStart, selEnd); } catch (e) { /* ignore */ } }
    }
  }

  P.init = function () {
    document.getElementById('left-panel').addEventListener('change', onLeftChange);
    document.getElementById('left-panel').addEventListener('input', onLeftInput);
    document.getElementById('left-panel').addEventListener('click', onLeftClick);
    document.getElementById('right-panel').addEventListener('change', onRightChange);
    document.getElementById('right-panel').addEventListener('click', onRightClick);
    document.getElementById('table-view').addEventListener('change', onTableChange);
    document.getElementById('table-view').addEventListener('click', onTableClick);
    document.getElementById('table-view').addEventListener('input', function (e) {
      if (e.target.id === 'table-search') { P.tableFilter = e.target.value; P.renderTable(); }
    });
    var cv = document.getElementById('connections-view');
    cv.addEventListener('change', onConnChange);
    cv.addEventListener('click', onConnClick);
    cv.addEventListener('input', function (e) {
      if (e.target.id === 'conn-search') { P.connFilter = e.target.value; P.renderConnections(); }
    });
  };

  P.renderAll = function () {
    P.renderLeft();
    P.renderInspector();
    if (app().mode === 'table') P.renderTable();
    if (app().mode === 'connections') P.renderConnections();
  };

  /* ================= LEFT PANEL ================= */
  var openSections = { programme: true, streams: true, view: true, layout: false };

  P.renderLeft = function () {
    var el = document.getElementById('left-panel');
    preserveFocus(el, function () { el.innerHTML = leftHtml(); });
  };

  function section(id, title, body, extra) {
    return '<details class="sec" data-sec="' + id + '"' + (openSections[id] ? ' open' : '') + '><summary>' + title + (extra || '') + '</summary><div class="sec-body">' + body + '</div></details>';
  }

  function leftHtml() {
    var p = app().project, d = p.display;
    var issues = ST.validate(p);
    var nCore = p.modules.filter(function (m) { return ST.parseStatus(m.status).kind === 'core'; }).length;
    var nUn = p.modules.filter(function (m) { return !m.streams.length; }).length;
    var h = '';

    var prog = '<label class="fld">Programme name<input type="text" data-fk="prog-name" data-prog="name" value="' + esc(p.programme.name) + '"></label>' +
      '<label class="fld">Programme code<input type="text" data-fk="prog-code" data-prog="code" value="' + esc(p.programme.code) + '" placeholder="optional"></label>' +
      '<div class="stats"><span><b>' + p.modules.length + '</b> modules</span><span><b>' + nCore + '</b> core</span><span><b>' + (p.modules.length - nCore) + '</b> optional</span></div>' +
      (issues.length ? '<button class="btn small warnbtn" data-act="show-issues">⚠ ' + issues.length + ' data warning' + (issues.length > 1 ? 's' : '') + '</button>' : '<div class="okline">✓ No data problems found</div>') +
      (p.importInfo ? '<div class="hint">Imported from <b>' + esc(p.importInfo.file) + '</b> (sheet "' + esc(p.importInfo.sheet) + '")</div>' : '');
    h += section('programme', 'Programme', prog);

    var st = '<div class="stream-list">';
    p.streams.forEach(function (s, i) {
      var count = p.modules.filter(function (m) { return m.streams.indexOf(s.id) >= 0; }).length;
      var hl = d.highlightStream === s.id;
      st += '<div class="stream-row' + (s.visible === false ? ' off' : '') + (hl ? ' hl' : '') + '" data-stream="' + s.id + '">' +
        '<input type="color" list="brand-colours" value="' + esc(s.color) + '" data-fk="sc-' + s.id + '" data-scolor="' + s.id + '" title="Stream colour' + (ST.swatchName(s.color) ? ': ' + ST.swatchName(s.color) : '') + ' (University of Sussex brand colours are suggested)">' +
        '<input type="text" class="sname" value="' + esc(s.name) + '" data-fk="sn-' + s.id + '" data-sname="' + s.id + '" title="Rename stream">' +
        '<span class="count" title="Modules in this stream">' + count + '</span>' +
        '<button class="icon-btn" data-act="s-vis" title="' + (s.visible === false ? 'Show' : 'Hide') + ' stream">' + (s.visible === false ? '◌' : '●') + '</button>' +
        '<button class="icon-btn' + (hl ? ' on' : '') + '" data-act="s-hl" title="Highlight this stream">★</button>' +
        '<span class="updown"><button class="icon-btn tiny" data-act="s-up" title="Move left in layout"' + (i === 0 ? ' disabled' : '') + '>▲</button><button class="icon-btn tiny" data-act="s-down" title="Move right in layout"' + (i === p.streams.length - 1 ? ' disabled' : '') + '>▼</button></span>' +
        '<button class="icon-btn danger" data-act="s-del" title="Delete stream">✕</button></div>';
    });
    var hlNone = d.highlightStream === '__none';
    st += '<div class="stream-row unassigned' + (d.showUnassigned === false ? ' off' : '') + (hlNone ? ' hl' : '') + '"><span class="swatch" style="background:' + ST.theme(p).unassigned + '"></span><span class="sname static">No stream</span><span class="count">' + nUn + '</span>' +
      '<button class="icon-btn" data-act="un-vis" title="Show/hide modules without a stream">' + (d.showUnassigned === false ? '◌' : '●') + '</button><button class="icon-btn' + (hlNone ? ' on' : '') + '" data-act="un-hl" title="Highlight modules without a stream">★</button></div>';
    st += '</div><div class="row-btns"><button class="btn small" data-act="s-add">+ Add stream</button>' +
      (d.highlightStream ? '<button class="btn small" data-act="s-clearhl">Clear highlight</button>' : '') +
      '<button class="btn small" data-act="s-all">Show all</button></div>' +
      '<button class="btn small block" data-act="s-suggest" title="Assign streams to modules that have none, using keywords in their titles">✨ Suggest streams for unassigned modules</button>' +
      '<p class="hint">Stream order sets the order of branches in the automatic layout (left to right, top to bottom, or around the semicircle). Colour pickers suggest the Sussex Brighton palette. Assign streams to modules in the inspector or the Table view.</p>';
    h += section('streams', 'Engineering streams', st);

    var v = '<div class="checks">' +
      chk('showOptional', 'Optional & option-pool modules', d.showOptional) +
      ST.EDGE_ORDER.map(function (t) {
        return '<label class="check"><input type="checkbox" data-edgevis="' + t + '"' + (d.edgeVisible[t] !== false ? ' checked' : '') + '><svg width="34" height="10"><path d="M2,5 H32" class="lg-' + t + '"/></svg> ' + ST.EDGE_TYPES[t].label + '</label>';
      }).join('') +
      chk('showYearLabels', 'Year labels', d.showYearLabels) +
      chk('showTermLabels', 'Term labels', d.showTermLabels) +
      chk('showPoolBadges', 'Option-pool badges (e.g. 1A, Set A)', d.showPoolBadges) +
      chk('showCredits', 'Credit values', d.showCredits) +
      chk('showLegend', 'Legend in exported images', d.showLegend) +
      '</div>';
    h += section('view', 'Show / hide', v);

    var lay = '<label class="fld">Arrangement<select data-disp="layout" data-fk="layout">' + Object.keys(ST.LAYOUTS).map(function (k) { return '<option value="' + k + '"' + (d.layout === k ? ' selected' : '') + '>' + ST.LAYOUTS[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld">Theme<select data-disp="theme" data-fk="theme"><option value="dark"' + (d.theme === 'dark' ? ' selected' : '') + '>Dark — South Downs green</option><option value="light"' + (d.theme === 'light' ? ' selected' : '') + '>Light — Seven Sisters chalk (print)</option></select></label>' +
      '<div class="checks">' + chk('creditSize', 'Size modules by credits', d.creditSize) + '</div>' +
      slider('nodeWidth', 'Module width', 120, 280, 2, d.nodeWidth) +
      slider('nodeHeight', 'Module height', 52, 120, 2, d.nodeHeight) +
      slider('hSpacing', 'Horizontal spacing', 6, 90, 2, d.hSpacing) +
      slider('vSpacing', 'Vertical spacing', 16, 140, 2, d.vSpacing) +
      slider('yearGap', 'Gap between years', 0, 120, 2, d.yearGap) +
      slider('laneFactor', 'Stream branch width', 0.8, 3, 0.05, d.laneFactor) +
      slider('maxPerRow', 'Max modules per row before staggering', 3, 20, 1, d.maxPerRow) +
      '<button class="btn small block" data-act="autolayout">⟲ Re-run automatic layout</button>' +
      '<p class="hint">Sizes apply to all arrangements. With “Size modules by credits”, a 15-credit module has the standard width, a 30-credit module is twice as wide, and year-long modules keep an area proportional to their credits. Manual positions are kept separately for each arrangement.</p>';
    h += section('layout', 'Layout & appearance', lay);
    return h;
  }
  function chk(key, label, val) { return '<label class="check"><input type="checkbox" data-disp="' + key + '"' + (val !== false ? ' checked' : '') + '> ' + label + '</label>'; }
  function slider(key, label, min, max, step, val) {
    return '<label class="fld slider">' + label + ' <output>' + (step < 1 ? Number(val).toFixed(2) : val) + '</output><input type="range" data-fk="sl-' + key + '" data-disp="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"></label>';
  }

  function onLeftInput(e) {
    var t = e.target;
    if (t.type === 'range' && t.hasAttribute('data-disp')) {
      var key = t.getAttribute('data-disp'), val = parseFloat(t.value);
      commit('Change ' + key, function (p) { p.display[key] = val; }, { coalesce: 'disp-' + key });
    }
  }

  function onLeftChange(e) {
    var t = e.target;
    if (t.hasAttribute('data-prog')) {
      var k = t.getAttribute('data-prog');
      commit('Edit programme ' + k, function (p) { p.programme[k] = ST.str(t.value); });
    } else if (t.hasAttribute('data-scolor')) {
      var id = t.getAttribute('data-scolor');
      commit('Change stream colour', function (p) { ST.streamById(p, id).color = t.value; }, { coalesce: 'scolor-' + id });
    } else if (t.hasAttribute('data-sname')) {
      var sid = t.getAttribute('data-sname'), name = ST.str(t.value);
      if (!name) { ST.toast('Stream name cannot be empty.', 'warn'); app().render(); return; }
      var other = ST.streamByName(app().project, name);
      if (other && other.id !== sid) { ST.toast('Another stream already has that name.', 'warn'); app().render(); return; }
      commit('Rename stream', function (p) { ST.streamById(p, sid).name = name; });
    } else if (t.hasAttribute('data-edgevis')) {
      var et = t.getAttribute('data-edgevis');
      commit('Toggle connection type', function (p) { p.display.edgeVisible[et] = t.checked; });
    } else if (t.hasAttribute('data-disp') && t.type !== 'range') {
      var key = t.getAttribute('data-disp');
      var val = t.type === 'checkbox' ? t.checked : t.value;
      commit('Display setting', function (p) { p.display[key] = val; });
      if (key === 'layout') ST.editor.fit();
    }
  }

  function onLeftClick(e) {
    var sum = e.target.closest('summary');
    if (sum) {
      var sec = sum.parentElement.getAttribute('data-sec');
      setTimeout(function () { openSections[sec] = sum.parentElement.open; }, 0);
      return;
    }
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    var row = b.closest('[data-stream]');
    var sid = row && row.getAttribute('data-stream');
    var p = app().project;
    switch (act) {
      case 's-vis': commit('Toggle stream', function (pp) { var s = ST.streamById(pp, sid); s.visible = s.visible === false; }); break;
      case 's-hl': commit('Highlight stream', function (pp) { pp.display.highlightStream = pp.display.highlightStream === sid ? null : sid; }); break;
      case 'un-vis': commit('Toggle unassigned', function (pp) { pp.display.showUnassigned = pp.display.showUnassigned === false; }); break;
      case 'un-hl': commit('Highlight unassigned', function (pp) { pp.display.highlightStream = pp.display.highlightStream === '__none' ? null : '__none'; }); break;
      case 's-clearhl': commit('Clear highlight', function (pp) { pp.display.highlightStream = null; }); break;
      case 's-all': commit('Show all streams', function (pp) { pp.streams.forEach(function (s) { s.visible = true; }); pp.display.showUnassigned = true; pp.display.highlightStream = null; pp.display.showOptional = true; }); break;
      case 's-up': case 's-down':
        commit('Reorder streams', function (pp) {
          var i = pp.streams.findIndex(function (s) { return s.id === sid; }), j = act === 's-up' ? i - 1 : i + 1;
          if (j < 0 || j >= pp.streams.length) return;
          var tmp = pp.streams[i]; pp.streams[i] = pp.streams[j]; pp.streams[j] = tmp;
        });
        break;
      case 's-del':
        var s = ST.streamById(p, sid);
        var n = p.modules.filter(function (m) { return m.streams.indexOf(sid) >= 0; }).length;
        ST.confirm('Delete stream', 'Delete the stream <b>' + esc(s.name) + '</b>?' + (n ? ' It will be removed from ' + n + ' module(s); the modules themselves are kept.' : ''), 'Delete', function () {
          commit('Delete stream', function (pp) {
            pp.streams = pp.streams.filter(function (x) { return x.id !== sid; });
            pp.modules.forEach(function (m) { m.streams = m.streams.filter(function (x) { return x !== sid; }); });
            if (pp.display.highlightStream === sid) pp.display.highlightStream = null;
          });
        }, true);
        break;
      case 's-add':
        commit('Add stream', function (pp) {
          var i = 1; while (ST.streamByName(pp, 'New stream ' + i)) i++;
          pp.streams.push({ id: ST.uid('s'), name: 'New stream ' + i, color: ST.PALETTE[pp.streams.length % ST.PALETTE.length], visible: true, keywords: '' });
        });
        setTimeout(function () { var inputs = document.querySelectorAll('.sname'); if (inputs.length) { var last = inputs[inputs.length - 1]; last.focus(); last.select(); } }, 0);
        break;
      case 's-suggest':
        var cnt = 0;
        commit('Suggest streams', function (pp) { cnt = ST.suggestStreams(pp, true); });
        ST.toast(cnt ? 'Suggested streams for ' + cnt + ' module(s) from their titles. Review them in the Table view.' : 'No suggestions — either every module already has a stream or no keywords matched. (Suggestions use keywords from the default streams.)', cnt ? 'ok' : 'info', 5000);
        break;
      case 'autolayout': app().autoLayout(false); break;
      case 'show-issues': app().setMode('table'); break;
    }
  }

  /* ================= RIGHT PANEL (inspector) ================= */
  P.renderInspector = function () {
    var el = document.getElementById('right-panel');
    preserveFocus(el, function () { el.innerHTML = inspectorHtml(); });
    el.querySelectorAll('[data-mixed]').forEach(function (cb) { cb.indeterminate = true; });
  };

  P.focusField = function (name) {
    setTimeout(function () {
      var el = document.querySelector('#right-panel [data-mf="' + name + '"]');
      if (el) { el.focus(); if (el.select) el.select(); }
    }, 30);
  };

  function moduleOptions(p, exclude, placeholder) {
    var mods = p.modules.filter(function (m) { return exclude.indexOf(m.code) < 0; }).slice()
      .sort(function (a, b) { return ((a.year || 0) - (b.year || 0)) || (ST.termOrder(a.term) - ST.termOrder(b.term)) || (a.code < b.code ? -1 : 1); });
    return '<option value="">' + placeholder + '</option>' + mods.map(function (m) {
      return '<option value="' + esc(m.code) + '">Y' + (m.year == null ? '?' : m.year) + ' ' + esc(m.term) + ' · ' + esc(m.code) + ' — ' + esc(m.title) + '</option>';
    }).join('');
  }

  function inspectorHtml() {
    var a = app(), p = a.project;
    var codes = Object.keys(a.selection.nodes);
    if (a.selection.edge) {
      var e = ST.findEdge(p, a.selection.edge);
      if (e) return edgeHtml(p, e);
    }
    if (codes.length === 1) {
      var m = ST.moduleMap(p)[codes[0]];
      if (m) return moduleHtml(p, m);
    }
    if (codes.length > 1) return multiHtml(p, codes);
    return emptyHtml(p);
  }

  function emptyHtml(p) {
    var pools = ST.poolSummary(p);
    var keys = Object.keys(pools);
    return '<div class="insp-empty"><h3>Inspector</h3><p>Select a module or a connection to see and edit its details.</p>' +
      '<ul class="tips"><li><b>Click</b> a module to select it; <b>Shift+click</b> or <b>Shift+drag</b> on empty space to select several.</li>' +
      '<li><b>Drag</b> modules sideways or slightly up/down. They stay in their year and term.</li>' +
      '<li>Drag from the <b>⊕</b> on a module to a later module to create a connection of the type chosen in the toolbar. All connections can also be edited in the <b>Connections</b> view.</li>' +
      '<li><b>Click a line</b> to change its type or delete it.</li>' +
      '<li>Scroll to zoom, drag the background to pan, press <b>F</b> to fit.</li></ul>' +
      (keys.length ? '<h4>Option pools</h4><ul class="pools">' + keys.map(function (k) { return '<li><b>' + esc(k) + '</b>: choose ' + (pools[k].pick == null ? 'from ' + pools[k].codes.length + ' modules' : pools[k].pick + ' of ' + pools[k].codes.length) + ' (' + pools[k].codes.map(esc).join(', ') + ')</li>'; }).join('') + '</ul>' : '') +
      '</div>';
  }

  function streamChecks(p, current, attr) {
    if (!p.streams.length) return '<p class="hint">No streams defined yet — add some in the left panel.</p>';
    return '<div class="stream-checks">' + p.streams.map(function (s) {
      var state = current(s.id);
      return '<label class="schk"><input type="checkbox" ' + attr + '="' + s.id + '"' + (state === true ? ' checked' : '') + (state === 'mixed' ? ' data-mixed="1"' : '') + '><span class="swatch" style="background:' + s.color + '"></span>' + esc(s.name) + '</label>';
    }).join('') + '</div>';
  }

  function moduleHtml(p, m) {
    var map = ST.moduleMap(p);
    var st = ST.parseStatus(m.status);
    var statusExplain = st.kind === 'pool' ? (st.pick == null ? 'Option set <b>' + esc(st.pool) + '</b>: students choose from this set (Year ' + (m.year == null ? '?' : m.year) + ').' : 'Option pool <b>' + esc(st.pool) + '</b>: students choose ' + st.pick + ' module' + (st.pick > 1 ? 's' : '') + ' from this pool (Year ' + (m.year == null ? '?' : m.year) + ').') :
      st.kind === 'core' ? (st.missing ? 'No status — treated as Core.' : 'Compulsory module — solid border.') : (st.unknown ? 'Unrecognised status — kept as text, drawn as optional.' : 'Optional module — dashed border.');
    var h = '<div class="insp"><div class="insp-head"><span class="kind">Module</span><div class="insp-actions"><button class="icon-btn" data-act="center" title="Centre view on this module">◎</button><button class="icon-btn danger" data-act="del-module" title="Delete module">🗑</button></div></div>';
    h += '<label class="fld">Module code<input type="text" data-fk="m-code" data-mf="code" value="' + esc(m.code) + '"></label>';
    h += '<label class="fld">Module title<textarea rows="2" data-fk="m-title" data-mf="title">' + esc(m.title) + '</textarea></label>';
    h += '<div class="fld-row"><label class="fld">Year<input type="number" min="0" max="8" data-fk="m-year" data-mf="year" value="' + (m.year == null ? '' : m.year) + '"></label>' +
      '<label class="fld">Term<input type="text" list="dl-terms" data-fk="m-term" data-mf="term" value="' + esc(m.term) + '"></label></div>';
    h += '<div class="fld-row"><label class="fld">Status<input type="text" list="dl-status" data-fk="m-status" data-mf="status" value="' + esc(m.status) + '"></label>' +
      '<label class="fld">Credits<input type="number" min="0" data-fk="m-credits" data-mf="credits" value="' + (m.credits == null ? '' : m.credits) + '"></label>' +
      '<label class="fld">Level<input type="number" min="3" max="8" data-fk="m-level" data-mf="level" value="' + (m.level == null ? '' : m.level) + '"></label></div>';
    h += '<p class="hint status-explain">' + statusExplain + ' Use <code>Core</code>, <code>Optional</code>, a pool code like <code>1A</code> / <code>2B</code>, or <code>Option set A</code>.</p>';
    h += '<h4>Streams</h4>' + streamChecks(p, function (id) { return m.streams.indexOf(id) >= 0; }, 'data-mstream');

    h += '<h4>Formal prerequisites <span class="hint-inline">(official)</span></h4><div class="chips">';
    if (!m.prerequisites.length) h += '<span class="hint">None</span>';
    m.prerequisites.forEach(function (pc) {
      var ok = !!map[pc];
      h += '<span class="chip' + (ok ? '' : ' bad') + '" title="' + (ok ? esc(map[pc].title) : 'Not a module in this programme') + '"><a data-goto="' + esc(pc) + '">' + esc(pc) + '</a>' + (ok ? '' : ' ⚠') + '<button data-delpre="' + esc(pc) + '" title="Remove prerequisite">×</button></span>';
    });
    h += '</div><select class="add-sel" data-fk="m-addpre" data-addpre="1">' + moduleOptions(p, [m.code].concat(m.prerequisites), '+ Add a formal prerequisite…') + '</select>';
    h += '<label class="fld">Prerequisite / co-requisite notes<textarea rows="2" data-fk="m-reqnotes" data-mf="requisiteNotes" placeholder="Wording that is not a module code, e.g. “or equivalent”">' + esc(m.requisiteNotes || '') + '</textarea></label>';
    var leads = p.modules.filter(function (x) { return x.prerequisites.indexOf(m.code) >= 0; });
    if (leads.length) h += '<p class="hint">Prerequisite for: ' + leads.map(function (x) { return '<a data-goto="' + esc(x.code) + '">' + esc(x.code) + '</a>'; }).join(', ') + '</p>';

    h += '<h4>Other connections <span class="hint-inline">(not prerequisites)</span></h4>';
    var conns = p.connections.filter(function (c) { return c.from === m.code || c.to === m.code; });
    if (!conns.length) h += '<p class="hint">None</p>';
    else h += '<ul class="conn-list">' + conns.map(function (c) {
      var out = c.from === m.code, other = out ? c.to : c.from;
      return '<li><span class="dir">' + (out ? '→' : '←') + '</span><a data-goto="' + esc(other) + '">' + esc(other) + '</a>' +
        '<select data-fk="ct-' + c.id + '" data-conntype="' + c.id + '">' + ST.EDGE_ORDER.map(function (t) { return '<option value="' + t + '"' + (t === c.type ? ' selected' : '') + '>' + ST.EDGE_TYPES[t].short + '</option>'; }).join('') + '</select>' +
        '<button class="icon-btn danger" data-delconn="' + c.id + '" title="Delete connection">×</button></li>';
    }).join('') + '</ul>';
    h += '<div class="add-conn"><select data-fk="m-newconn-type" id="newconn-type">' + ['progression', 'pathway'].map(function (t) { return '<option value="' + t + '">' + ST.EDGE_TYPES[t].short + '</option>'; }).join('') + '</select>' +
      '<select data-fk="m-newconn-dir" id="newconn-dir"><option value="out">leads to →</option><option value="in">← comes from</option></select>' +
      '<select class="add-sel" data-fk="m-newconn" data-addconn="1">' + moduleOptions(p, [m.code], 'choose module…') + '</select></div>';

    h += '<label class="fld">Notes<textarea rows="2" data-fk="m-notes" data-mf="notes" placeholder="Internal notes (exported to Excel)">' + esc(m.notes) + '</textarea></label>';

    h += '<div class="origin">';
    if (m.origin === 'import' && m.source) {
      h += '<p class="hint">Imported from <b>' + esc(m.source.file) + '</b>, sheet "' + esc(m.source.sheet) + '", row ' + m.source.row + '.</p>';
      var edited = ST.IMPORT_FIELDS.filter(function (f) { return m.source.values && String(m.source.values[f] == null ? '' : m.source.values[f]) !== String(m[f] == null ? '' : m[f]); });
      if (edited.length) h += '<p class="hint">Edited since import: ' + edited.join(', ') + '.</p>';
      if (m.source.raw) h += '<details><summary>Original spreadsheet row</summary><table class="raw">' + Object.keys(m.source.raw).map(function (k) {
        return '<tr><th>' + esc(k) + '</th><td>' + esc(m.source.raw[k]) + '</td></tr>';
      }).join('') + '</table></details>';
    } else h += '<p class="hint">Created in the application.</p>';
    if (m.pos && m.pos[p.display.layout || 'vertical'] && p.display.layoutMode === 'manual') h += '<button class="btn small" data-act="reset-pos">Reset to automatic position</button>';
    h += '</div></div>';
    return h;
  }

  function multiHtml(p, codes) {
    var map = ST.moduleMap(p);
    var mods = codes.map(function (c) { return map[c]; }).filter(Boolean);
    var h = '<div class="insp"><div class="insp-head"><span class="kind">' + mods.length + ' modules selected</span><div class="insp-actions"><button class="icon-btn danger" data-act="del-module" title="Delete selected modules">🗑</button></div></div>';
    h += '<p class="hint">' + mods.map(function (m) { return esc(m.code); }).join(', ') + '</p>';
    h += '<h4>Streams (applies to all selected)</h4>' + streamChecks(p, function (id) {
      var n = mods.filter(function (m) { return m.streams.indexOf(id) >= 0; }).length;
      return n === mods.length ? true : n ? 'mixed' : false;
    }, 'data-multistream');
    h += '<label class="fld">Set status for all<input type="text" list="dl-status" data-fk="multi-status" data-multistatus="1" placeholder="Core, Optional, 1A…"></label>';
    if (p.display.layoutMode === 'manual') h += '<button class="btn small" data-act="reset-pos">Reset to automatic positions</button>';
    h += '</div>';
    return h;
  }

  function edgeHtml(p, e) {
    var map = ST.moduleMap(p);
    var f = map[e.from], t = map[e.to];
    var h = '<div class="insp"><div class="insp-head"><span class="kind">Connection</span><div class="insp-actions"><button class="icon-btn danger" data-act="del-edge" title="Delete connection">🗑</button></div></div>';
    h += '<div class="edge-ends"><a data-goto="' + esc(e.from) + '"><b>' + esc(e.from) + '</b><br><small>' + esc(f ? f.title : '?') + '</small></a><span class="arrow">→</span><a data-goto="' + esc(e.to) + '"><b>' + esc(e.to) + '</b><br><small>' + esc(t ? t.title : '?') + '</small></a></div>';
    h += '<label class="fld">Connection type<select data-fk="edge-type" data-edgetype="1">' + ST.EDGE_ORDER.map(function (k) { return '<option value="' + k + '"' + (k === e.type ? ' selected' : '') + '>' + ST.EDGE_TYPES[k].label + '</option>'; }).join('') + '</select></label>';
    h += '<p class="hint">' + ST.EDGE_TYPES[e.type].desc + '.</p>';
    if (e.type === 'prerequisite') h += '<p class="hint">This link is stored in the <b>Prerequisites</b> field of ' + esc(e.to) + '. Changing its type removes it from that field.</p>';
    else h += '<p class="hint">Changing the type to “Formal prerequisite” adds ' + esc(e.from) + ' to the Prerequisites of ' + esc(e.to) + '.</p>';
    if (e.conn) h += '<label class="fld">Note<input type="text" data-fk="edge-note" data-edgenote="1" value="' + esc(e.note || '') + '" placeholder="optional description"></label>';
    h += '<button class="btn small" data-act="rev-edge">⇅ Reverse direction</button></div>';
    return h;
  }

  function onRightChange(e) {
    var t = e.target, a = app(), p = a.project;
    var code = Object.keys(a.selection.nodes)[0];
    if (t.hasAttribute('data-mf')) {
      var f = t.getAttribute('data-mf');
      if (f === 'code') {
        var nc = ST.str(t.value), res;
        a.selection.nodes = {}; a.selection.nodes[nc] = true;
        commit('Rename module', function (pp) { res = ST.renameModule(pp, code, nc); if (!res.ok) return false; });
        if (res && !res.ok) { a.selection.nodes = {}; a.selection.nodes[code] = true; ST.toast(res.msg, 'warn'); a.render(); }
        return;
      }
      var val = t.value;
      if (f === 'year' || f === 'credits' || f === 'level') val = ST.parseNumber(val);
      else if (f === 'term') val = ST.normaliseTerm(val);
      else if (f === 'status') val = ST.normaliseStatus(val);
      else if (f === 'title') val = ST.str(val);
      commit('Edit ' + f, function (pp) { ST.moduleMap(pp)[code][f] = val; });
      if (f === 'year' || f === 'term') ST.toast('Module moved to Year ' + (ST.moduleMap(a.project)[code].year) + ' ' + (ST.moduleMap(a.project)[code].term || '') + '.', 'info');
      return;
    }
    if (t.hasAttribute('data-mstream')) {
      var sid = t.getAttribute('data-mstream');
      commit('Change streams', function (pp) {
        var m = ST.moduleMap(pp)[code];
        if (t.checked) { if (m.streams.indexOf(sid) < 0) m.streams.push(sid); }
        else m.streams = m.streams.filter(function (x) { return x !== sid; });
        // keep stream order consistent with the stream list
        m.streams.sort(function (x, y) { return pp.streams.findIndex(function (s) { return s.id === x; }) - pp.streams.findIndex(function (s) { return s.id === y; }); });
      });
      return;
    }
    if (t.hasAttribute('data-multistream')) {
      var msid = t.getAttribute('data-multistream'), codes = Object.keys(a.selection.nodes);
      commit('Change streams', function (pp) {
        var map = ST.moduleMap(pp);
        codes.forEach(function (c) {
          var m = map[c];
          if (t.checked) { if (m.streams.indexOf(msid) < 0) m.streams.push(msid); }
          else m.streams = m.streams.filter(function (x) { return x !== msid; });
        });
      });
      return;
    }
    if (t.hasAttribute('data-multistatus')) {
      var sv = ST.normaliseStatus(t.value), cs = Object.keys(a.selection.nodes);
      if (!sv) return;
      commit('Set status', function (pp) { var map = ST.moduleMap(pp); cs.forEach(function (c) { map[c].status = sv; }); });
      return;
    }
    if (t.hasAttribute('data-addpre') && t.value) {
      var pre = t.value;
      commit('Add prerequisite', function (pp) { return ST.addConnection(pp, pre, code, 'prerequisite').ok ? undefined : false; });
      return;
    }
    if (t.hasAttribute('data-addconn') && t.value) {
      var other = t.value, type = document.getElementById('newconn-type').value, dir = document.getElementById('newconn-dir').value;
      var r;
      commit('Add connection', function (pp) { r = dir === 'out' ? ST.addConnection(pp, code, other, type) : ST.addConnection(pp, other, code, type); if (!r.ok) return false; });
      if (r && !r.ok) ST.toast(r.msg, 'warn');
      return;
    }
    if (t.hasAttribute('data-conntype')) {
      var cid = t.getAttribute('data-conntype'), nt = t.value;
      var edge = ST.findEdge(p, cid);
      var rr;
      commit('Change connection type', function (pp) { rr = ST.changeEdgeType(pp, edge, nt); });
      if (rr && !rr.ok) ST.toast(rr.msg, 'warn');
      return;
    }
    if (t.hasAttribute('data-edgetype')) {
      var ed = ST.findEdge(p, a.selection.edge), ntp = t.value, res2;
      commit('Change connection type', function (pp) { res2 = ST.changeEdgeType(pp, ed, ntp); });
      if (res2 && res2.ok) { a.selection.edge = res2.id; a.render(); ST.toast(ntp === 'prerequisite' ? ed.from + ' added to the prerequisites of ' + ed.to + '.' : (ed.type === 'prerequisite' ? ed.from + ' removed from the prerequisites of ' + ed.to + '.' : 'Connection type changed.'), 'ok'); }
      else if (res2) ST.toast(res2.msg, 'warn');
      return;
    }
    if (t.hasAttribute('data-edgenote')) {
      var eid = a.selection.edge, note = t.value;
      commit('Edit connection note', function (pp) { pp.connections.forEach(function (c) { if (c.id === eid) c.note = note; }); });
    }
  }

  function onRightClick(e) {
    var a = app(), p = a.project;
    var go = e.target.closest('[data-goto]');
    if (go) { var c = go.getAttribute('data-goto'); if (ST.moduleMap(p)[c]) { a.select({ nodes: [c] }); ST.editor.centerOn(c); } return; }
    var dp = e.target.closest('[data-delpre]');
    if (dp) {
      var code = Object.keys(a.selection.nodes)[0], pc = dp.getAttribute('data-delpre');
      commit('Remove prerequisite', function (pp) { var m = ST.moduleMap(pp)[code]; m.prerequisites = m.prerequisites.filter(function (x) { return x !== pc; }); });
      return;
    }
    var dc = e.target.closest('[data-delconn]');
    if (dc) { var id = dc.getAttribute('data-delconn'); commit('Delete connection', function (pp) { pp.connections = pp.connections.filter(function (x) { return x.id !== id; }); }); return; }
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'del-module' || act === 'del-edge') a.deleteSelection();
    else if (act === 'center') ST.editor.centerOn(Object.keys(a.selection.nodes)[0]);
    else if (act === 'rev-edge') {
      var ed = ST.findEdge(p, a.selection.edge), r;
      commit('Reverse connection', function (pp) { r = ST.reverseEdge(pp, ed); if (!r.ok) return false; });
      if (r && r.ok) a.select({ edge: r.id }); else if (r) ST.toast(r.msg, 'warn');
    } else if (act === 'reset-pos') {
      var codes = Object.keys(a.selection.nodes);
      commit('Reset position', function (pp) {
        var kind = pp.display.layout || 'vertical', map = ST.moduleMap(pp);
        // the automatic position is used wherever a module has no manual position
        codes.forEach(function (cc) { var m = map[cc]; if (m && m.pos) { delete m.pos[kind]; if (!Object.keys(m.pos).length) m.pos = null; } });
      });
    }
  }

  /* ================= TABLE VIEW ================= */
  P.tableFilter = '';
  P.tableSort = { key: 'year', dir: 1 };

  var COLS = [
    { key: 'code', label: 'Code', w: 90 },
    { key: 'title', label: 'Module title', w: 280 },
    { key: 'year', label: 'Year', w: 56, num: true },
    { key: 'term', label: 'Term', w: 70 },
    { key: 'status', label: 'Status', w: 86 },
    { key: 'credits', label: 'Credits', w: 64, num: true },
    { key: 'level', label: 'Level', w: 56, num: true },
    { key: 'streams', label: 'Streams (separate with ;)', w: 260 },
    { key: 'prerequisites', label: 'Formal prerequisites', w: 160 },
    { key: 'requisiteNotes', label: 'Requisite notes', w: 160 },
    { key: 'connections', label: 'Other connections', w: 150, ro: true },
    { key: 'notes', label: 'Notes', w: 180 },
    { key: 'origin', label: 'Origin', w: 70, ro: true }
  ];

  function cellValue(p, m, key) {
    if (key === 'streams') return m.streams.map(function (id) { var s = ST.streamById(p, id); return s ? s.name : ''; }).filter(Boolean).join('; ');
    if (key === 'prerequisites') return m.prerequisites.join('; ');
    if (key === 'connections') return p.connections.filter(function (c) { return c.from === m.code; }).map(function (c) { return '→' + c.to + ' (' + ST.EDGE_TYPES[c.type].short + ')'; }).join(', ');
    if (key === 'origin') return m.origin === 'import' ? 'Excel r' + (m.source ? m.source.row : '') : 'App';
    var v = m[key];
    return v == null ? '' : v;
  }

  P.renderTable = function () {
    var el = document.getElementById('table-view');
    var a = app(), p = a.project;
    preserveFocus(el, function () {
      var issues = ST.validate(p);
      var q = P.tableFilter.toLowerCase();
      var mods = p.modules.filter(function (m) { return !q || (m.code + ' ' + m.title + ' ' + m.status + ' ' + cellValue(p, m, 'streams')).toLowerCase().indexOf(q) >= 0; });
      var sk = P.tableSort.key, dir = P.tableSort.dir;
      mods.sort(function (x, y) {
        var r;
        if (sk === 'year') r = ((x.year == null ? 99 : x.year) - (y.year == null ? 99 : y.year)) || (ST.termOrder(x.term) - ST.termOrder(y.term)) || (ST.parseStatus(x.status).kind === 'core' ? 0 : 1) - (ST.parseStatus(y.status).kind === 'core' ? 0 : 1);
        else {
          var vx = cellValue(p, x, sk), vy = cellValue(p, y, sk);
          r = (typeof vx === 'number' && typeof vy === 'number') ? vx - vy : String(vx).localeCompare(String(vy));
        }
        return (r || x.code.localeCompare(y.code)) * dir;
      });
      var h = '<div class="table-tools"><input type="search" id="table-search" data-fk="table-search" placeholder="Filter modules…" value="' + esc(P.tableFilter) + '">' +
        '<button class="btn small" data-tact="add">+ Add module</button><span class="hint">' + mods.length + ' of ' + p.modules.length + ' modules · edits apply immediately and update the skill tree · streams are matched by name (new names create new streams)</span></div>';
      h += '<details class="issues-box"' + (issues.length ? ' open' : '') + '><summary>' + (issues.length ? '⚠ ' + issues.length + ' data warning(s)' : '✓ No data problems found') + '</summary><ul class="issues">' +
        issues.map(function (i) { return '<li class="' + i.level + '">' + (i.code ? '<a data-tgoto="' + esc(i.code) + '">' + esc(i.code) + '</a>: ' : '') + esc(i.msg) + '</li>'; }).join('') + '</ul></details>';
      h += '<div class="table-scroll"><table class="data"><thead><tr>' + COLS.map(function (c) {
        return '<th style="min-width:' + c.w + 'px" data-sort="' + c.key + '">' + c.label + (sk === c.key ? (dir > 0 ? ' ▲' : ' ▼') : '') + '</th>';
      }).join('') + '<th></th></tr></thead><tbody>';
      var issueCodes = {}; issues.forEach(function (i) { if (i.code) issueCodes[i.code] = i.level; });
      mods.forEach(function (m) {
        var sel = a.selection.nodes[m.code];
        var cols = ST.moduleColors(p, m);
        h += '<tr data-row="' + esc(m.code) + '" class="' + (sel ? 'sel ' : '') + (issueCodes[m.code] ? 'has-' + issueCodes[m.code] : '') + '">';
        COLS.forEach(function (c) {
          var v = cellValue(p, m, c.key);
          if (c.ro) { h += '<td class="ro">' + esc(v) + '</td>'; return; }
          var pre = c.key === 'streams' ? '<span class="mini-sw">' + cols.map(function (cc) { return '<i style="background:' + cc + '"></i>'; }).join('') + '</span>' : '';
          var list = c.key === 'term' ? ' list="dl-terms"' : c.key === 'status' ? ' list="dl-status"' : c.key === 'streams' ? '' : '';
          h += '<td>' + pre + '<input data-fk="t-' + esc(m.code) + '-' + c.key + '" data-col="' + c.key + '" value="' + esc(v) + '"' + list + (c.num ? ' inputmode="numeric"' : '') + '></td>';
        });
        h += '<td><button class="icon-btn" data-tact="show" title="Show in skill tree">◎</button></td></tr>';
      });
      h += '</tbody></table></div>';
      h += '<datalist id="dl-streams">' + p.streams.map(function (s) { return '<option value="' + esc(s.name) + '">'; }).join('') + '</datalist>';
      el.innerHTML = h;
    });
  };

  function onTableChange(e) {
    var t = e.target;
    var col = t.getAttribute('data-col');
    if (!col) return;
    var tr = t.closest('[data-row]'), code = tr.getAttribute('data-row');
    var a = app();
    if (col === 'code') {
      var nc = ST.str(t.value);
      var r;
      commit('Rename module', function (pp) { r = ST.renameModule(pp, code, nc); if (!r.ok) return false; });
      if (r && !r.ok) ST.toast(r.msg, 'warn');
      else if (a.selection.nodes[code]) { delete a.selection.nodes[code]; a.selection.nodes[nc] = true; }
      return;
    }
    commit('Edit ' + col, function (pp) {
      var m = ST.moduleMap(pp)[code];
      var v = t.value;
      if (col === 'year' || col === 'credits' || col === 'level') m[col] = ST.parseNumber(v);
      else if (col === 'term') m.term = ST.normaliseTerm(v);
      else if (col === 'status') m.status = ST.normaliseStatus(v);
      else if (col === 'streams') m.streams = ST.splitList(v).map(function (n) { return ST.ensureStream(pp, n); }).filter(function (x, i, arr) { return arr.indexOf(x) === i; });
      else if (col === 'prerequisites') {
        var parsed = ST.parseCodeList(v).codes.map(function (c) { var f = ST.findModuleCI(pp, c); return f ? f.code : c; });
        m.prerequisites = parsed.filter(function (c, i, arr) { return arr.indexOf(c) === i; });
      } else if (col === 'requisiteNotes') m.requisiteNotes = String(v).trim();
      else m[col] = ST.str(v);
    });
  }

  function onTableClick(e) {
    var a = app();
    var th = e.target.closest('[data-sort]');
    if (th) {
      var k = th.getAttribute('data-sort');
      if (P.tableSort.key === k) P.tableSort.dir *= -1; else P.tableSort = { key: k, dir: 1 };
      P.renderTable(); return;
    }
    var g = e.target.closest('[data-tgoto]');
    if (g) { var c = g.getAttribute('data-tgoto'); a.select({ nodes: [c] }); var row = document.querySelector('#table-view tr[data-row="' + CSS.escape(c) + '"]'); if (row) row.scrollIntoView({ block: 'center' }); return; }
    var b = e.target.closest('[data-tact]');
    if (b) {
      var act = b.getAttribute('data-tact');
      if (act === 'add') { a.addModule(); P.renderTable(); return; }
      if (act === 'show') { var code = b.closest('[data-row]').getAttribute('data-row'); a.setMode('graph'); a.select({ nodes: [code] }); ST.editor.centerOn(code); return; }
    }
    var tr = e.target.closest('tr[data-row]');
    if (tr && !a.selection.nodes[tr.getAttribute('data-row')]) {
      a.selection = { nodes: {}, edge: null }; a.selection.nodes[tr.getAttribute('data-row')] = true;
      document.querySelectorAll('#table-view tr.sel').forEach(function (r) { r.classList.remove('sel'); });
      tr.classList.add('sel');
      P.renderInspector();
    }
  }

  /* ================= CONNECTIONS VIEW ================= */
  P.connFilter = '';
  P.connType = '';

  function moduleSelect(p, value, attr, placeholder) {
    var mods = p.modules.slice().sort(function (a, b) { return ((a.year || 0) - (b.year || 0)) || (ST.termOrder(a.term) - ST.termOrder(b.term)) || (a.code < b.code ? -1 : 1); });
    var known = !value || mods.some(function (m) { return m.code === value; });
    return '<select ' + attr + '>' + (placeholder ? '<option value="">' + placeholder + '</option>' : '') +
      (known ? '' : '<option value="' + esc(value) + '" selected>' + esc(value) + ' (not in programme)</option>') +
      mods.map(function (m) {
        return '<option value="' + esc(m.code) + '"' + (m.code === value ? ' selected' : '') + '>' + esc(m.code) + ' — ' + esc(m.title) + ' (Y' + (m.year == null ? '?' : m.year) + ' ' + esc(m.term) + ')</option>';
      }).join('') + '</select>';
  }
  function typeSelect(value, attr, types) {
    return '<select ' + attr + '>' + (types || ST.EDGE_ORDER).map(function (t) { return '<option value="' + t + '"' + (t === value ? ' selected' : '') + '>' + ST.EDGE_TYPES[t].label + '</option>'; }).join('') + '</select>';
  }
  function edgeProblem(p, map, e) {
    if (e.from === e.to) return 'A module cannot lead to itself';
    if (!map[e.from]) return e.from + ' is not a module in this programme';
    if (!map[e.to]) return e.to + ' is not a module in this programme';
    var a = map[e.from], b = map[e.to];
    if (a.year != null && b.year != null && (a.year > b.year || (a.year === b.year && ST.termOrder(a.term) > ST.termOrder(b.term)))) return 'Leads backwards: ' + e.from + ' is taught after ' + e.to;
    return '';
  }

  P.renderConnections = function () {
    var el = document.getElementById('connections-view');
    var a = app(), p = a.project, map = ST.moduleMap(p);
    preserveFocus(el, function () {
      var all = ST.getEdges(p);
      var counts = {}; ST.EDGE_ORDER.forEach(function (t) { counts[t] = 0; });
      all.forEach(function (e) { counts[e.type]++; });
      var q = P.connFilter.toLowerCase();
      var list = all.filter(function (e) {
        if (P.connType && e.type !== P.connType) return false;
        if (!q) return true;
        var f = map[e.from], t = map[e.to];
        return (e.from + ' ' + e.to + ' ' + (f ? f.title : '') + ' ' + (t ? t.title : '') + ' ' + (e.note || '')).toLowerCase().indexOf(q) >= 0;
      });
      list.sort(function (x, y) {
        var fx = map[x.from], fy = map[y.from];
        return ((fx && fx.year || 0) - (fy && fy.year || 0)) || x.from.localeCompare(y.from) || x.to.localeCompare(y.to) || (ST.EDGE_ORDER.indexOf(x.type) - ST.EDGE_ORDER.indexOf(y.type));
      });
      var h = '<div class="table-tools"><input type="search" id="conn-search" data-fk="conn-search" placeholder="Filter by module code, title or note…" value="' + esc(P.connFilter) + '">' +
        '<select id="conn-type-filter" data-fk="conn-type-filter"><option value="">All types (' + all.length + ')</option>' + ST.EDGE_ORDER.map(function (t) {
          return '<option value="' + t + '"' + (P.connType === t ? ' selected' : '') + '>' + ST.EDGE_TYPES[t].label + ' (' + counts[t] + ')</option>';
        }).join('') + '</select>' +
        '<span class="hint">' + list.length + ' of ' + all.length + ' connections · changes update the skill tree immediately · formal prerequisites are stored in each module’s Prerequisites field</span></div>';
      h += '<div class="conn-add"><b>New connection</b>' + moduleSelect(p, '', 'id="nc-from" data-fk="nc-from"', 'From module…') +
        typeSelect(P.lastNewType || p.display.newEdgeType || 'progression', 'id="nc-type" data-fk="nc-type"') +
        moduleSelect(p, '', 'id="nc-to" data-fk="nc-to"', 'To module…') +
        '<button class="btn small primary" data-cact="add">+ Add</button></div>';
      h += '<div class="table-scroll"><table class="data conn-table"><thead><tr><th>Type</th><th>From</th><th></th><th>To</th><th>Note</th><th>Check</th><th></th></tr></thead><tbody>';
      if (!list.length) h += '<tr><td colspan="7" class="hint" style="padding:16px">No connections' + (all.length ? ' match the filter' : ' yet. Add one above, or drag from the ⊕ on a module in the skill tree') + '.</td></tr>';
      list.forEach(function (e) {
        var prob = edgeProblem(p, map, e);
        var sel = a.selection.edge === e.id;
        h += '<tr data-edge-row="' + esc(e.id) + '" class="' + (sel ? 'sel ' : '') + (prob ? 'has-warn' : '') + '">' +
          '<td><span class="lg-swatch"><svg width="30" height="10"><path d="M2,5 H28" class="lg-' + e.type + '"/></svg></span>' + typeSelect(e.type, 'data-ce="type" data-fk="ce-type-' + esc(e.id) + '"') + '</td>' +
          '<td>' + moduleSelect(p, e.from, 'data-ce="from" data-fk="ce-from-' + esc(e.id) + '"') + '</td><td class="arrow">→</td>' +
          '<td>' + moduleSelect(p, e.to, 'data-ce="to" data-fk="ce-to-' + esc(e.id) + '"') + '</td>' +
          '<td>' + (e.type === 'prerequisite' ? '<span class="hint">—</span>' : '<input data-ce="note" data-fk="ce-note-' + esc(e.id) + '" value="' + esc(e.note || '') + '" placeholder="optional">') + '</td>' +
          '<td class="' + (prob ? 'warn' : 'ok') + '">' + (prob ? '⚠ ' + esc(prob) : '✓') + '</td>' +
          '<td class="acts"><button class="icon-btn" data-cact="show" title="Show in skill tree">◎</button><button class="icon-btn" data-cact="reverse" title="Reverse direction">⇅</button><button class="icon-btn danger" data-cact="delete" title="Delete connection">✕</button></td></tr>';
      });
      h += '</tbody></table></div>';
      el.innerHTML = h;
    });
  };

  function rowEdge(t) {
    var tr = t.closest('[data-edge-row]');
    return tr ? ST.findEdge(app().project, tr.getAttribute('data-edge-row')) : null;
  }

  function onConnChange(e) {
    var t = e.target, a = app();
    if (t.id === 'conn-type-filter') { P.connType = t.value; P.renderConnections(); return; }
    if (t.id === 'nc-type') { P.lastNewType = t.value; return; }
    var field = t.getAttribute('data-ce');
    if (!field) return;
    var edge = rowEdge(t);
    if (!edge) return;
    var r;
    if (field === 'type') {
      commit('Change connection type', function (pp) { r = ST.changeEdgeType(pp, edge, t.value); if (!r.ok) return false; });
    } else if (field === 'note') {
      commit('Edit connection note', function (pp) { pp.connections.forEach(function (c) { if (c.id === edge.id) c.note = t.value; }); }, { coalesce: 'cnote-' + edge.id });
      return;
    } else {
      var from = field === 'from' ? t.value : edge.from, to = field === 'to' ? t.value : edge.to;
      commit('Change connection', function (pp) {
        ST.removeEdge(pp, edge);
        r = ST.addConnection(pp, from, to, edge.type);
        if (!r.ok) return false;
        if (edge.note) pp.connections.forEach(function (c) { if (c.id === r.id) c.note = edge.note; });
      });
    }
    if (r && !r.ok) { ST.toast(r.msg, 'warn'); P.renderConnections(); }
    else if (r && a.selection.edge === edge.id) a.selection.edge = r.id;
  }

  function onConnClick(e) {
    var b = e.target.closest('[data-cact]');
    var a = app();
    if (!b) {
      var tr = e.target.closest('[data-edge-row]');
      if (tr && e.target.tagName !== 'SELECT' && e.target.tagName !== 'INPUT') { a.select({ edge: tr.getAttribute('data-edge-row') }); }
      return;
    }
    var act = b.getAttribute('data-cact');
    if (act === 'add') {
      var from = document.getElementById('nc-from').value, to = document.getElementById('nc-to').value, type = document.getElementById('nc-type').value;
      if (!from || !to) { ST.toast('Choose the module the connection starts from and the module it leads to.', 'warn'); return; }
      var r;
      P.lastNewType = type;
      commit('Add ' + ST.EDGE_TYPES[type].label.toLowerCase(), function (pp) { r = ST.addConnection(pp, from, to, type); if (!r.ok) return false; });
      if (r && r.ok) { a.selection = { nodes: {}, edge: r.id }; P.renderConnections(); P.renderInspector(); ST.toast(ST.EDGE_TYPES[type].label + ' added: ' + from + ' → ' + to + '.', 'ok'); }
      else if (r) ST.toast(r.msg, 'warn');
      return;
    }
    var edge = rowEdge(b);
    if (!edge) return;
    if (act === 'show') {
      a.setMode('graph');
      a.select({ edge: edge.id });
      var n1 = a.layout.nodes[edge.from], n2 = a.layout.nodes[edge.to];
      if (n1 && n2) { ST.editor.centerOnPoint((n1.cx + n2.cx) / 2, (n1.cy + n2.cy) / 2); }
    } else if (act === 'reverse') {
      var rr;
      commit('Reverse connection', function (pp) { rr = ST.reverseEdge(pp, edge); if (!rr.ok) return false; });
      if (rr && !rr.ok) ST.toast(rr.msg, 'warn');
    } else if (act === 'delete') {
      commit('Delete connection', function (pp) { ST.removeEdge(pp, edge); });
      if (a.selection.edge === edge.id) { a.selection.edge = null; P.renderInspector(); }
      ST.toast(edge.type === 'prerequisite' ? 'Removed ' + edge.from + ' from the prerequisites of ' + edge.to + '.' : 'Connection deleted.');
    }
  }


  /* ================= HELP ================= */
  P.showHelp = function () {
    ST.modal({
      title: 'Quick guide', wide: true,
      body: '<div class="help">' +
        '<h3>Getting started</h3><ol><li><b>Import Excel</b> and check the column mapping. Year is taken from a Year column, or from FHEQ level (4 = Year 1 … 7 = Year 4).</li>' +
        '<li>Assign <b>streams</b> to modules: tick them in the inspector, type them in the Table view, or use <i>Suggest streams</i>. Each stream becomes a coloured branch.</li>' +
        '<li>Choose an <b>arrangement</b>: vertical (Year 1 at the bottom), horizontal (Year 1 on the left) or semicircle (Year 1 at the centre). Year-long modules (T1+T2) are drawn as one card spanning both terms.</li>' +
        '<li>Arrange modules by dragging them, or use <b>Auto layout</b>. Modules always stay in their year and term. Manual positions are kept separately for each arrangement.</li>' +
        '<li><b>Save</b> the project (.json, compatible with the earlier engineering-skill-tree app) and <b>Export</b> it as PNG, SVG, PowerPoint or Excel.</li></ol>' +
        '<h3>Connections</h3><ul><li><b>Formal prerequisite</b> (solid line) is stored in the module’s Prerequisites field and exported to Excel.</li>' +
        '<li><b>Learning progression</b> (dashed) and <b>Suggested pathway</b> (dotted) are extra relationships. They never change prerequisites.</li>' +
        '<li>To create one, pick a type in the toolbar, then drag from the ⊕ on a module to the module it leads to.</li>' +
        '<li>The <b>Connections</b> view lists every connection: change its type, ends or note, reverse it, delete it, or add new ones.</li></ul>' +
        '<h3>Module status</h3><ul><li><code>Core</code>: solid border. <code>Optional</code>: dashed border.</li><li><code>1A</code>, <code>2B</code> … are option pools: choose <i>number</i> modules from pool <i>letter</i>. <code>Option set A</code> is a named set without a number. Both have a dashed border and a badge.</li></ul>' +
        '<h3>Shortcuts</h3><table class="keys"><tr><td>Ctrl+S / Ctrl+Shift+S</td><td>Save / Save as</td></tr><tr><td>Ctrl+O</td><td>Open project</td></tr><tr><td>Ctrl+Z / Ctrl+Y</td><td>Undo / Redo</td></tr>' +
        '<tr><td>Delete</td><td>Delete selected module or connection</td></tr><tr><td>F</td><td>Fit to screen</td></tr><tr><td>Shift+click / Shift+drag</td><td>Multi-select</td></tr><tr><td>Esc</td><td>Clear selection</td></tr><tr><td>Mouse wheel</td><td>Zoom</td></tr></table>' +
        '<p class="hint">Your work is also auto-saved in this browser and restored when you reopen the app. Use Save to keep a project file you can share.</p></div>'
    });
  };
})(window.ST);
