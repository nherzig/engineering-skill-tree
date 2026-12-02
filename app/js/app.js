/* Skill Tree Builder — application controller: state, undo/redo, persistence, toolbar and keyboard. */
(function (ST) {
  'use strict';

  var AUTOSAVE_KEY = 'skilltree.autosave.v1';
  var MAX_HISTORY = 150;

  var app = ST.app = {
    project: ST.newProject('New degree programme', true),
    layout: null,
    selection: { nodes: {}, edge: null },
    view: { scale: 1, tx: 0, ty: 0 },
    undoStack: [], redoStack: [],
    lastCoalesce: null,
    dirty: false,
    fileHandle: null,
    fileName: null,
    mode: 'graph'
  };

  /* ---------- history ---------- */
  function snapshot() { return JSON.stringify(app.project); }

  /* Apply a change to the project as one undoable step.
     opts.coalesce: consecutive commits with the same key within 1.5 s merge into one undo step (sliders, typing). */
  app.commit = function (label, fn, opts) {
    opts = opts || {};
    var now = Date.now();
    var before = snapshot();
    var result;
    try { result = fn(app.project); }
    catch (e) { console.error(e); app.project = JSON.parse(before); ST.toast('Change failed: ' + e.message, 'error'); app.render(); return; }
    if (result === false) { app.project = JSON.parse(before); app.render(); return false; }
    var after = snapshot();
    if (after === before) { app.render(); return result; }
    var merge = opts.coalesce && app.lastCoalesce && app.lastCoalesce.key === opts.coalesce && now - app.lastCoalesce.t < 1500;
    if (!merge) {
      app.undoStack.push({ label: label, state: before });
      if (app.undoStack.length > MAX_HISTORY) app.undoStack.shift();
    }
    app.lastCoalesce = opts.coalesce ? { key: opts.coalesce, t: now } : null;
    app.redoStack = [];
    app.project.modified = new Date().toISOString();
    app.markDirty();
    app.render();
    return result;
  };

  app.undo = function () {
    if (!app.undoStack.length) { ST.toast('Nothing to undo.'); return; }
    var e = app.undoStack.pop();
    app.redoStack.push({ label: e.label, state: snapshot() });
    app.project = JSON.parse(e.state);
    app.lastCoalesce = null;
    app.pruneSelection(); app.markDirty(); app.render();
    ST.toast('Undid: ' + e.label);
  };
  app.redo = function () {
    if (!app.redoStack.length) { ST.toast('Nothing to redo.'); return; }
    var e = app.redoStack.pop();
    app.undoStack.push({ label: e.label, state: snapshot() });
    app.project = JSON.parse(e.state);
    app.lastCoalesce = null;
    app.pruneSelection(); app.markDirty(); app.render();
    ST.toast('Redid: ' + e.label);
  };

  app.replaceProject = function (p, label) {
    if (app.project.modules.length && label) app.undoStack.push({ label: label, state: snapshot() });
    else { app.undoStack = []; }
    app.redoStack = [];
    app.project = p;
    app.selection = { nodes: {}, edge: null };
    app.markDirty();
    app.render();
  };

  app.pruneSelection = function () {
    var map = ST.moduleMap(app.project);
    Object.keys(app.selection.nodes).forEach(function (c) { if (!map[c]) delete app.selection.nodes[c]; });
    if (app.selection.edge && !ST.findEdge(app.project, app.selection.edge)) app.selection.edge = null;
  };

  /* ---------- autosave ---------- */
  var saveTimer = null;
  app.markDirty = function () {
    app.dirty = true;
    updateTitle();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      ST.storage.set(AUTOSAVE_KEY, JSON.stringify({ project: app.project, fileName: app.fileName, dirty: app.dirty }));
    }, 400);
  };
  function updateTitle() {
    var n = app.project.programme.name || 'Untitled';
    document.title = (app.dirty ? '• ' : '') + n + ' — Skill Tree Builder';
    var el = document.getElementById('doc-name');
    if (el) el.textContent = n + (app.fileName ? '  ·  ' + app.fileName : '') + (app.dirty ? '  •' : '');
  }

  /* ---------- rendering ---------- */
  app.render = function () {
    app.layout = ST.computeLayout(app.project);
    ST.editor.draw();
    ST.panels.renderAll();
    updateTitle();
    document.getElementById('btn-undo').disabled = !app.undoStack.length;
    document.getElementById('btn-redo').disabled = !app.redoStack.length;
    var lm = document.getElementById('layout-mode');
    if (lm) lm.value = app.project.display.layoutMode;
    var lk = document.getElementById('layout-kind');
    if (lk) lk.value = app.project.display.layout || 'vertical';
    var et = document.getElementById('new-edge-type');
    if (et) et.value = app.project.display.newEdgeType;
    document.body.classList.toggle('theme-light', app.project.display.theme === 'light');
    document.getElementById('welcome').hidden = app.project.modules.length > 0;
    if (app.mode === 'connections') ST.panels.renderConnections();
  };

  app.fit = function () { ST.editor.fit(); };

  /* Regenerate the automatic layout. In manual mode this resets manual positions to the automatic ones. */
  function hasManual(p, kind) { return p.modules.some(function (m) { return m.pos && m.pos[kind]; }); }
  app.hasManual = hasManual;
  app.autoLayout = function (silent) {
    var kind = app.project.display.layout || 'vertical';
    var hadManual = hasManual(app.project, kind) && app.project.display.layoutMode === 'manual';
    var run = function () {
      app.commit('Automatic layout', function (p) {
        p.modules.forEach(function (m) {
          if (!m.pos) return;
          delete m.pos[kind];
          if (!Object.keys(m.pos).length) m.pos = null;
        });
        p.display.layoutMode = 'auto';
      });
      app.fit();
      if (!silent) ST.toast('Automatic layout applied. Undo (Ctrl+Z) restores your manual positions.', 'ok');
    };
    if (hadManual && !silent) ST.confirm('Automatic layout', 'This replaces your manually arranged positions in the ' + ST.LAYOUTS[kind].toLowerCase() + ' layout with a fresh automatic layout. Positions in the other layouts are kept. You can undo this.', 'Re-arrange', run);
    else run();
  };

  /* Copy the current computed positions into manual positions (used when the user starts dragging in auto mode). */
  app.freezePositions = function (p) {
    var lay = ST.computeLayout(p);
    p.modules.forEach(function (m) {
      if (!lay.nodes[m.code]) return;
      m.pos = Object.assign({}, m.pos || {});
      m.pos[lay.kind] = lay.posOf(m.code);
    });
    p.display.layoutMode = 'manual';
  };

  /* ---------- file operations ---------- */
  app.newProject = function () {
    var go = function () {
      app.fileHandle = null; app.fileName = null;
      app.replaceProject(ST.newProject('New degree programme', true), null);
      app.dirty = false; app.view = { scale: 1, tx: 0, ty: 0 };
      app.render(); ST.editor.fit();
    };
    if (app.project.modules.length && app.dirty) ST.confirm('New project', 'Start a new project? Unsaved changes to the current project will be lost (save first if you need them).', 'Start new', go, true);
    else go();
  };

  app.openProject = async function () {
    try {
      var file, handle = null;
      if (window.showOpenFilePicker) {
        try {
          var hs = await window.showOpenFilePicker({ types: [{ description: 'Skill tree project', accept: { 'application/json': ['.json'] } }] });
          handle = hs[0]; file = await handle.getFile();
        } catch (e) { if (e && e.name === 'AbortError') return; handle = null; }
      }
      if (!file) { ST.pickFile('.json,.skilltree', function (f) { loadProjectFile(f, null); }); return; }
      loadProjectFile(file, handle);
    } catch (e) { ST.toast('Could not open project: ' + e.message, 'error', 6000); }
  };

  function loadProjectFile(file, handle) {
    if (/\.(xlsx|xlsm|xls|ods|csv)$/i.test(file.name)) { ST.openImportDialog(file); return; }
    file.text().then(function (txt) {
      var obj;
      try { obj = JSON.parse(txt); } catch (e) { throw new Error('"' + file.name + '" is not valid JSON.'); }
      var p = ST.readProjectFile(obj);
      app.fileHandle = handle; app.fileName = file.name;
      app.undoStack = []; app.redoStack = [];
      app.project = p; app.selection = { nodes: {}, edge: null };
      app.dirty = false;
      app.render(); ST.editor.fit();
      ST.storage.set(AUTOSAVE_KEY, JSON.stringify({ project: app.project, fileName: app.fileName, dirty: false }));
      var issues = ST.validate(p);
      ST.toast('Opened ' + file.name + ' (' + p.modules.length + ' modules' + (issues.length ? ', ' + issues.length + ' data warnings — see Table view' : '') + ').', 'ok', 5000);
    }).catch(function (e) { ST.toast(e.message, 'error', 7000); });
  }
  app.loadProjectFile = loadProjectFile;

  /* Projects are saved in the Codex-compatible format (see codex.js). */
  app.serialize = function () {
    return JSON.stringify(ST.toCodex(app.project), null, 2);
  };

  app.save = async function (saveAs) {
    var name = ST.safeFileName(app.project.programme.name) + '.json';
    try {
      var blob = new Blob([app.serialize()], { type: 'application/json' });
      var res = await ST.saveFile(blob, app.fileName && !saveAs ? app.fileName : name, 'application/json', '.json', saveAs ? null : app.fileHandle);
      if (!res) return;
      if (res !== 'download') { app.fileHandle = res; app.fileName = res.name; } else { app.fileName = app.fileName || name; }
      app.dirty = false; updateTitle();
      ST.storage.set(AUTOSAVE_KEY, JSON.stringify({ project: app.project, fileName: app.fileName, dirty: false }));
      ST.toast(res === 'download' ? 'Project downloaded as ' + name + ' (check your Downloads folder).' : 'Saved ' + app.fileName + '.', 'ok');
    } catch (e) { ST.toast('Save failed: ' + e.message, 'error', 6000); }
  };

  app.loadSample = function () {
    if (!window.ST_SAMPLE_PROJECT) { ST.toast('Sample project file not found (samples/sample-project.js).', 'error'); return; }
    var p = ST.readProjectFile(ST.clone(window.ST_SAMPLE_PROJECT));
    app.fileHandle = null; app.fileName = null;
    app.replaceProject(p, app.project.modules.length ? 'Load sample' : null);
    ST.editor.fit();
    ST.toast('Loaded the sample project. Save it under a new name to keep your changes.', 'ok', 5000);
  };

  app.importExcel = function () {
    ST.pickFile('.xlsx,.xlsm,.xls,.ods,.csv', function (f) { ST.openImportDialog(f); });
  };

  /* ---------- modules ---------- */
  app.addModule = function () {
    var p = app.project;
    var code = ST.nextFreeCode(p, 'NEW');
    var year = 1, term = 'T1';
    var selCode = Object.keys(app.selection.nodes)[0];
    var selMod = selCode && ST.moduleMap(p)[selCode];
    if (selMod) { year = selMod.year; term = selMod.term; }
    app.commit('Add module', function (proj) {
      var m = ST.blankModule(code);
      m.title = 'New module'; m.year = year; m.term = term; m.status = 'Core';
      proj.modules.push(m);
      proj.deletedCodes = (proj.deletedCodes || []).filter(function (c) { return c !== code; });
    });
    app.select({ nodes: [code] });
    ST.panels.focusField('title');
  };

  app.deleteSelection = function () {
    var p = app.project;
    var codes = Object.keys(app.selection.nodes);
    if (app.selection.edge) {
      var e = ST.findEdge(p, app.selection.edge);
      if (e) {
        app.commit('Delete connection', function (proj) { ST.removeEdge(proj, e); });
        app.selection.edge = null; app.render();
        ST.toast(e.type === 'prerequisite' ? 'Removed ' + e.from + ' from the prerequisites of ' + e.to + '.' : 'Connection deleted.');
      }
      return;
    }
    if (!codes.length) return;
    var msg = codes.length === 1 ? 'Delete module <b>' + ST.esc(codes[0]) + '</b>? Its prerequisite links and connections are removed too.' : 'Delete ' + codes.length + ' modules and their connections?';
    ST.confirm('Delete module', msg + ' You can undo this.', 'Delete', function () {
      app.commit('Delete module', function (proj) { codes.forEach(function (c) { ST.deleteModule(proj, c); }); });
      app.selection = { nodes: {}, edge: null }; app.render();
    }, true);
  };

  app.select = function (sel) {
    app.selection = { nodes: {}, edge: sel.edge || null };
    (sel.nodes || []).forEach(function (c) { app.selection.nodes[c] = true; });
    ST.editor.draw();
    ST.panels.renderInspector();
    if (app.mode === 'table') ST.panels.renderTable();
    if (app.mode === 'connections') ST.panels.renderConnections();
  };

  app.setMode = function (mode) {
    app.mode = mode;
    document.body.classList.toggle('mode-table', mode === 'table');
    document.body.classList.toggle('mode-connections', mode === 'connections');
    document.querySelectorAll('[data-mode]').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-mode') === mode); });
    if (mode === 'table') ST.panels.renderTable();
    else if (mode === 'connections') ST.panels.renderConnections();
    else { ST.editor.draw(); }
  };

  /* ---------- toolbar & keyboard ---------- */
  function bind(id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); }

  function initToolbar() {
    bind('btn-new', app.newProject);
    bind('btn-open', app.openProject);
    bind('btn-save', function () { app.save(false); });
    bind('btn-saveas', function () { app.save(true); });
    bind('btn-import', app.importExcel);
    bind('btn-undo', app.undo);
    bind('btn-redo', app.redo);
    bind('btn-add', app.addModule);
    bind('btn-autolayout', function () { app.autoLayout(false); });
    bind('btn-help', ST.panels.showHelp);
    bind('w-import', app.importExcel);
    bind('w-open', app.openProject);
    bind('w-sample', app.loadSample);
    bind('w-empty', function () { app.addModule(); });
    bind('zoom-in', function () { ST.editor.zoomBy(1.2); });
    bind('zoom-out', function () { ST.editor.zoomBy(1 / 1.2); });
    bind('zoom-fit', function () { ST.editor.fit(); });
    document.querySelectorAll('[data-mode]').forEach(function (b) { b.addEventListener('click', function () { app.setMode(b.getAttribute('data-mode')); }); });
    document.getElementById('layout-mode').addEventListener('change', function (e) {
      var v = e.target.value;
      app.commit(v === 'manual' ? 'Use manual layout' : 'Use automatic layout', function (p) {
        if (v === 'manual' && !hasManual(p, p.display.layout || 'vertical')) app.freezePositions(p);
        p.display.layoutMode = v;
      });
      ST.toast(v === 'manual' ? 'Showing your manual positions. Drag modules to arrange them.' : 'Showing the automatic layout. Your manual positions are kept — switch back any time.');
    });
    document.getElementById('layout-kind').addEventListener('change', function (e) {
      var v = e.target.value;
      app.commit('Switch to ' + ST.LAYOUTS[v].toLowerCase() + ' layout', function (p) { p.display.layout = v; });
      ST.editor.fit();
    });
    document.getElementById('new-edge-type').addEventListener('change', function (e) {
      app.project.display.newEdgeType = e.target.value; app.markDirty();
    });
    // export menu
    var menuBtn = document.getElementById('btn-export');
    var menu = document.getElementById('export-menu');
    menuBtn.addEventListener('click', function (e) { e.stopPropagation(); menu.hidden = !menu.hidden; });
    document.addEventListener('click', function () { menu.hidden = true; });
    menu.addEventListener('click', function (e) {
      var t = e.target.closest('[data-export]');
      if (!t) return;
      menu.hidden = true;
      ST.exporter.run(t.getAttribute('data-export'));
    });
  }

  function isTyping(e) {
    var t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  }

  function initKeyboard() {
    document.addEventListener('keydown', function (e) {
      var mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); app.save(e.shiftKey); return; }
      if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); app.openProject(); return; }
      if (document.querySelector('.modal-back')) return;
      if (isTyping(e)) return;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); app.undo(); return; }
      if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); app.redo(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); app.deleteSelection(); return; }
      if (e.key === 'Escape') { app.select({}); return; }
      if (app.mode !== 'graph') return;
      if (e.key === 'f' || e.key === 'F') { ST.editor.fit(); return; }
      if (e.key === '+' || e.key === '=') { ST.editor.zoomBy(1.2); return; }
      if (e.key === '-') { ST.editor.zoomBy(1 / 1.2); return; }
      if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); app.select({ nodes: app.project.modules.map(function (m) { return m.code; }) }); }
    });
  }

  /* ---------- start-up ---------- */
  app.init = function () {
    initToolbar();
    initKeyboard();
    ST.editor.init(document.getElementById('canvas'));
    ST.panels.init();
    var restored = false;
    var saved = ST.storage.get(AUTOSAVE_KEY);
    if (saved) {
      try {
        var obj = JSON.parse(saved);
        if (obj && obj.project && obj.project.modules && obj.project.modules.length) {
          app.project = ST.readProjectFile(obj.project);
          app.fileName = obj.fileName || null;
          app.dirty = !!obj.dirty;
          restored = true;
        }
      } catch (e) { console.warn('Autosave could not be restored', e); }
    }
    if (window.innerHeight < 860) document.getElementById('legend-box').classList.add('collapsed');
    app.render();
    ST.editor.fit();
    // brand fonts change text widths: re-render once they are ready
    ST.fontsReady.then(function () { app.render(); ST.editor.fit(); });
    if (restored) ST.toast('Restored your last session' + (app.fileName ? ' (' + app.fileName + ')' : '') + '.', 'info', 4000);
    window.addEventListener('resize', function () { ST.editor.draw(); });
    // Drag & drop a spreadsheet or project file anywhere
    document.addEventListener('dragover', function (e) { e.preventDefault(); });
    document.addEventListener('drop', function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadProjectFile(f, null);
    });
  };

  /* Brand fonts are embedded in fonts.js so the app also works offline from file://. */
  (function installFonts() {
    var st = document.createElement('style');
    st.id = 'brand-fonts';
    st.textContent = ST.fontFaceCSS();
    document.head.appendChild(st);
    ST.fontsReady = document.fonts && document.fonts.load ?
      Promise.all(['400 12px Inter', '600 12px Inter', '700 12px Inter', '800 12px Inter', '700 12px "Libre Baskerville"'].map(function (f) { return document.fonts.load(f); }))
        .then(function () { ST.clearMeasureCache && ST.clearMeasureCache(); }, function () {}) : Promise.resolve();
  })();

  document.addEventListener('DOMContentLoaded', app.init);
})(window.ST);
