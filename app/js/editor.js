/* Skill Tree Builder — interactive SVG canvas: pan, zoom, select, drag, create connections. */
(function (ST) {
  'use strict';

  var ed = ST.editor = {};
  var host, svg, viewport, content, overlay;
  var state = null; // current pointer interaction
  var rafPending = false;

  ed.init = function (el) {
    host = el;
    svg = el.querySelector('#graph');
    viewport = svg.querySelector('#viewport');
    content = svg.querySelector('#content');
    overlay = svg.querySelector('#overlay');
    svg.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('dblclick', onDblClick);
    svg.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    var lt = document.getElementById('legend-toggle');
    if (lt) lt.addEventListener('click', function () { document.getElementById('legend-box').classList.toggle('collapsed'); });
  };

  function app() { return ST.app; }

  ed.draw = function () {
    var a = app();
    if (!a.layout) return;
    var r = ST.renderGraph(a.project, a.layout, { live: true, selection: a.selection, prefix: 'v' });
    content.innerHTML = '<defs>' + r.defs + '</defs>' + r.body;
    ed.extent = r.extent;
    applyView();
    var th = ST.theme(a.project);
    host.style.background = 'radial-gradient(ellipse at 50% 30%, ' + th.bg2 + ', ' + th.bg + ' 70%)';
    // legend overlay
    var lsvg = document.getElementById('legend-svg');
    if (lsvg) {
      var lg = ST.renderLegend(a.project, 0, 0, { prefix: 'ov' });
      lsvg.setAttribute('width', lg.w); lsvg.setAttribute('height', lg.h);
      lsvg.setAttribute('viewBox', '0 0 ' + lg.w + ' ' + lg.h);
      lsvg.innerHTML = lg.svg;
      document.getElementById('legend-box').hidden = !a.project.modules.length;
    }
  };

  function scheduleDraw() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () { rafPending = false; app().layout = ST.computeLayout(app().project); ed.draw(); });
  }

  function applyView() {
    var v = app().view;
    viewport.setAttribute('transform', 'translate(' + v.tx + ',' + v.ty + ') scale(' + v.scale + ')');
    var z = document.getElementById('zoom-level');
    if (z) z.textContent = Math.round(v.scale * 100) + '%';
  }

  function toGraph(clientX, clientY) {
    var rect = svg.getBoundingClientRect(), v = app().view;
    return { x: (clientX - rect.left - v.tx) / v.scale, y: (clientY - rect.top - v.ty) / v.scale };
  }

  ed.fit = function () {
    var a = app();
    if (!a.layout) return;
    if (!ed.extent) ed.draw();
    var ex = ed.extent;
    var rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height || !ex) return;
    var pad = 40;
    var lb = document.getElementById('legend-box');
    var padL = (lb && !lb.hidden && !lb.classList.contains('collapsed')) ? lb.offsetWidth + 24 : pad;
    var w = ex.maxX - ex.minX, h = ex.maxY - ex.minY;
    var s = Math.min((rect.width - padL - pad) / w, (rect.height - 2 * pad) / h);
    s = ST.clamp(s, 0.15, 1.6);
    a.view.scale = s;
    a.view.tx = padL + (rect.width - padL - pad - w * s) / 2 - ex.minX * s;
    a.view.ty = (rect.height - h * s) / 2 - ex.minY * s;
    applyView();
  };

  ed.zoomBy = function (f, cx, cy) {
    var a = app(), rect = svg.getBoundingClientRect();
    if (cx == null) { cx = rect.width / 2; cy = rect.height / 2; }
    var v = a.view;
    var ns = ST.clamp(v.scale * f, 0.08, 4);
    var k = ns / v.scale;
    v.tx = cx - (cx - v.tx) * k;
    v.ty = cy - (cy - v.ty) * k;
    v.scale = ns;
    applyView();
  };

  ed.centerOn = function (code) {
    var a = app(), n = a.layout && a.layout.nodes[code];
    if (!n) return;
    var rect = svg.getBoundingClientRect();
    a.view.tx = rect.width / 2 - n.cx * a.view.scale;
    a.view.ty = rect.height / 2 - n.cy * a.view.scale;
    applyView();
  };

  ed.centerOnPoint = function (x, y) {
    var a = app(), rect = svg.getBoundingClientRect();
    a.view.tx = rect.width / 2 - x * a.view.scale;
    a.view.ty = rect.height / 2 - y * a.view.scale;
    applyView();
  };

  function onWheel(e) {
    e.preventDefault();
    var rect = svg.getBoundingClientRect();
    var f = Math.pow(1.0015, -e.deltaY * (e.deltaMode === 1 ? 30 : 1));
    ed.zoomBy(f, e.clientX - rect.left, e.clientY - rect.top);
  }

  function onDblClick(e) {
    var node = e.target.closest('[data-code]');
    if (node) { ST.panels.focusField('title'); }
  }

  function onDown(e) {
    if (e.button === 2) return;
    var a = app();
    var handle = e.target.closest('[data-handle]');
    var node = e.target.closest('.node[data-code]');
    var edge = e.target.closest('[data-edge]');
    var p = toGraph(e.clientX, e.clientY);
    svg.setPointerCapture && svg.setPointerCapture(e.pointerId);
    if (e.button === 1) { state = { kind: 'pan', sx: e.clientX, sy: e.clientY, tx: a.view.tx, ty: a.view.ty }; return; }

    if (handle) {
      var from = handle.getAttribute('data-handle');
      var n = a.layout.nodes[from];
      var hp = ST.handlePoint(a.layout, n);
      state = { kind: 'connect', from: from, x0: n.cx + hp.x, y0: n.cy + hp.y };
      host.classList.add('connecting');
      return;
    }
    if (node) {
      var code = node.getAttribute('data-code');
      if (e.shiftKey || e.ctrlKey) {
        var sel = Object.keys(a.selection.nodes);
        var i = sel.indexOf(code);
        if (i >= 0) sel.splice(i, 1); else sel.push(code);
        a.select({ nodes: sel });
        return;
      }
      if (!a.selection.nodes[code]) a.select({ nodes: [code] });
      state = { kind: 'drag', codes: Object.keys(a.selection.nodes), sx: p.x, sy: p.y, moved: false, before: null, orig: null };
      return;
    }
    if (edge) {
      a.select({ edge: edge.getAttribute('data-edge') });
      return;
    }
    if (e.shiftKey) {
      state = { kind: 'marquee', x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      return;
    }
    state = { kind: 'pan', sx: e.clientX, sy: e.clientY, tx: a.view.tx, ty: a.view.ty, clickClear: true };
    host.classList.add('panning');
  }

  function onMove(e) {
    if (!state) return;
    var a = app();
    if (state.kind === 'pan') {
      var dx = e.clientX - state.sx, dy = e.clientY - state.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) state.clickClear = false;
      a.view.tx = state.tx + dx; a.view.ty = state.ty + dy;
      applyView();
      return;
    }
    var p = toGraph(e.clientX, e.clientY);
    if (state.kind === 'drag') {
      var ddx = p.x - state.sx, ddy = p.y - state.sy;
      if (!state.moved) {
        if (Math.abs(ddx) * a.view.scale + Math.abs(ddy) * a.view.scale < 4) return;
        state.moved = true;
        state.before = JSON.stringify(a.project);
        if (a.project.display.layoutMode !== 'manual') {
          a.freezePositions(a.project);
          ST.toast('Switched to manual layout — your arrangement is saved with the project.', 'info');
        }
        state.orig = {};
        state.layout = a.layout;
        state.codes.forEach(function (c) {
          var n = a.layout.nodes[c];
          state.orig[c] = { x: n.cx, y: n.cy };
        });
        host.classList.add('dragging');
      }
      var mp = ST.moduleMap(a.project), kind = state.layout.kind;
      state.codes.forEach(function (c) {
        var o = state.orig[c];
        if (!mp[c] || !state.layout.nodes[c]) return;
        var r = state.layout.constrain(c, o.x + ddx, o.y + ddy);
        mp[c].pos = Object.assign({}, mp[c].pos || {});
        mp[c].pos[kind] = r.pos;
      });
      scheduleDraw();
      return;
    }
    if (state.kind === 'connect') {
      var target = hitNode(e);
      overlay.innerHTML = '<path d="M' + state.x0 + ',' + state.y0 + ' L' + p.x + ',' + p.y + '" class="temp-edge temp-' + a.project.display.newEdgeType + '"/>' +
        (target && target !== state.from ? targetRing(target) : '');
      return;
    }
    if (state.kind === 'marquee') {
      state.x1 = p.x; state.y1 = p.y;
      var x = Math.min(state.x0, state.x1), y = Math.min(state.y0, state.y1);
      overlay.innerHTML = '<rect class="marquee" x="' + x + '" y="' + y + '" width="' + Math.abs(state.x1 - state.x0) + '" height="' + Math.abs(state.y1 - state.y0) + '"/>';
    }
  }


  function targetRing(code) {
    var n = app().layout.nodes[code];
    return '<rect class="target-ring" x="' + (n.cx - n.w / 2 - 6) + '" y="' + (n.cy - n.h / 2 - 6) + '" width="' + (n.w + 12) + '" height="' + (n.h + 12) + '" rx="15"/>';
  }

  function hitNode(e) {
    var el = document.elementFromPoint(e.clientX, e.clientY);
    var n = el && el.closest && el.closest('.node[data-code]');
    return n ? n.getAttribute('data-code') : null;
  }

  function onUp(e) {
    if (!state) return;
    var a = app();
    var s = state; state = null;
    host.classList.remove('panning', 'dragging', 'connecting');
    if (s.kind === 'pan') {
      if (s.clickClear) a.select({});
      return;
    }
    if (s.kind === 'drag') {
      if (s.moved) {
        a.undoStack.push({ label: s.codes.length > 1 ? 'Move modules' : 'Move ' + s.codes[0], state: s.before });
        a.redoStack = [];
        a.lastCoalesce = null;
        a.markDirty();
        a.render();
      }
      return;
    }
    if (s.kind === 'connect') {
      overlay.innerHTML = '';
      var target = hitNode(e);
      if (!target || target === s.from) return;
      var type = a.project.display.newEdgeType || 'progression';
      var res;
      a.commit('Add ' + ST.EDGE_TYPES[type].label.toLowerCase(), function (p) {
        res = ST.addConnection(p, s.from, target, type);
        if (!res.ok) return false;
      });
      if (res && res.ok) {
        a.select({ edge: res.id });
        ST.toast(type === 'prerequisite' ? s.from + ' is now a formal prerequisite of ' + target + '.' : ST.EDGE_TYPES[type].label + ' added: ' + s.from + ' → ' + target + ' (prerequisites unchanged).', 'ok');
      } else if (res) ST.toast(res.msg, 'warn');
      return;
    }
    if (s.kind === 'marquee') {
      overlay.innerHTML = '';
      var x0 = Math.min(s.x0, s.x1), x1 = Math.max(s.x0, s.x1), y0 = Math.min(s.y0, s.y1), y1 = Math.max(s.y0, s.y1);
      var codes = a.project.modules.filter(function (m) {
        var n = a.layout.nodes[m.code];
        return ST.isModuleVisible(a.project, m) && n.cx >= x0 && n.cx <= x1 && n.cy >= y0 && n.cy <= y1;
      }).map(function (m) { return m.code; });
      a.select({ nodes: codes });
    }
  }
})(window.ST);
