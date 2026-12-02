/* Skill Tree Builder — shared utilities. Classic script (no modules) so the app runs from file://. */
window.ST = window.ST || {};

(function (ST) {
  'use strict';

  ST.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  ST.clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  ST.uid = function (prefix) {
    return (prefix || 'id') + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  };

  ST.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  ST.str = function (v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); };

  /* ---------- colours ---------- */
  ST.hexToRgb = function (hex) {
    var h = String(hex || '#888888').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var n = parseInt(h, 16);
    if (isNaN(n)) n = 0x888888;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };
  ST.rgbToHex = function (r, g, b) {
    return '#' + [r, g, b].map(function (v) { return ST.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'); }).join('');
  };
  ST.luminance = function (hex) {
    var c = ST.hexToRgb(hex);
    var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  ST.mix = function (hex1, hex2, t) {
    var a = ST.hexToRgb(hex1), b = ST.hexToRgb(hex2);
    return ST.rgbToHex(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
  };
  /* Pick a readable text colour for a set of fill colours (worst case across segments). */
  ST.textColorFor = function (colors) {
    if (!colors || !colors.length) return { fg: '#0f172a', halo: 'rgba(255,255,255,0.65)' };
    var maxL = 0, minL = 1;
    colors.forEach(function (c) { var l = ST.luminance(c); maxL = Math.max(maxL, l); minL = Math.min(minL, l); });
    // If any segment is fairly light, dark text with light halo; otherwise white text with dark halo.
    var avg = (maxL + minL) / 2;
    return avg > 0.28 ? { fg: '#0b1220', halo: 'rgba(255,255,255,0.72)' } : { fg: '#ffffff', halo: 'rgba(5,10,25,0.75)' };
  };

  /* University of Sussex brand colours (Brand guidelines: Brighton secondary palette first,
     then the South Downs secondary palette and the primary turquoise). */
  ST.BRAND = {
    green: '#033803', green80: '#356035', green60: '#688868', green40: '#9AAF9A', green20: '#CDD7CD',
    chalk: '#EAE5DD', chalk80: '#EEEAE4', chalk60: '#F2EFEC', chalk40: '#F7F5F1', chalk20: '#FBFAF8',
    turquoise: '#32D8C5', turquoise60: '#84E8DC', turquoise20: '#D6F7F3'
  };
  ST.BRAND_SWATCHES = [
    { name: 'Argus Red', color: '#FF3323' }, { name: 'North Laine Orange', color: '#FF9200' },
    { name: 'Carousel Yellow', color: '#FEFE00' }, { name: 'Rock Pink', color: '#FF00C5' },
    { name: 'Pavilion Purple', color: '#CA21E8' }, { name: 'Albion Blue', color: '#0713CB' },
    { name: 'Beach Hut Blue', color: '#00FFFF' }, { name: 'Stanmer Green', color: '#0FED8D' },
    { name: 'Shell Peach', color: '#F5C48A' }, { name: 'Heather Purple', color: '#5B3046' },
    { name: 'Rampion Lilac', color: '#A193F2' }, { name: 'Flint Grey', color: '#6F7587' },
    { name: 'Ocean Teal', color: '#003B4A' }, { name: 'Adonis Blue', color: '#3F77CA' },
    { name: 'Ditchling Green', color: '#6B8400' }, { name: 'Downland Green', color: '#A7D936' },
    { name: 'English Channel Turquoise', color: '#32D8C5' }, { name: 'South Downs Green', color: '#033803' },
    { name: 'Argus Red 60%', color: '#FF857B' }, { name: 'North Laine Orange 60%', color: '#FFBE66' },
    { name: 'Pavilion Purple 80%', color: '#D54DED' }, { name: 'Albion Blue 80%', color: '#3942D5' },
    { name: 'Stanmer Green 80%', color: '#3FF1A4' }
  ];
  ST.PALETTE = ST.BRAND_SWATCHES.map(function (s) { return s.color; });
  ST.swatchName = function (hex) {
    var h = String(hex || '').toUpperCase();
    for (var i = 0; i < ST.BRAND_SWATCHES.length; i++) if (ST.BRAND_SWATCHES[i].color === h) return ST.BRAND_SWATCHES[i].name;
    return '';
  };

  /* ---------- text measuring & wrapping ---------- */
  var measureCtx = null;
  ST.measure = function (text, font) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = font;
    return measureCtx.measureText(text).width;
  };
  ST.wrapText = function (text, font, maxWidth, maxLines) {
    var words = ST.str(text).split(' ').filter(Boolean);
    var lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var trial = cur ? cur + ' ' + w : w;
      if (ST.measure(trial, font) <= maxWidth || !cur) {
        cur = trial;
      } else {
        lines.push(cur); cur = w;
      }
      if (lines.length === maxLines) break;
    }
    if (lines.length < maxLines && cur) lines.push(cur);
    var consumed = lines.join(' ').split(' ').filter(Boolean).length;
    if (consumed < words.length && lines.length) {
      var last = lines[lines.length - 1];
      while (last.length > 1 && ST.measure(last + '…', font) > maxWidth) last = last.slice(0, -1);
      lines[lines.length - 1] = last.replace(/[\s,;:]+$/, '') + '…';
    }
    // Hard-truncate single very long words
    return lines.map(function (l) {
      if (ST.measure(l, font) <= maxWidth) return l;
      while (l.length > 1 && ST.measure(l + '…', font) > maxWidth) l = l.slice(0, -1);
      return l + '…';
    });
  };

  /* ---------- toasts ---------- */
  ST.toast = function (msg, kind, ms) {
    var host = document.getElementById('toasts');
    if (!host) { console.log(msg); return; }
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || 'info');
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(function () { el.classList.add('out'); }, ms || 3500);
    setTimeout(function () { el.remove(); }, (ms || 3500) + 400);
  };

  /* ---------- modal dialog ---------- */
  ST.modal = function (opts) {
    // opts: {title, body (html string or element), buttons:[{label, kind, action(close)}], wide}
    var back = document.createElement('div');
    back.className = 'modal-back';
    var box = document.createElement('div');
    box.className = 'modal' + (opts.wide ? ' wide' : '');
    box.innerHTML = '<div class="modal-head"><h2>' + ST.esc(opts.title) + '</h2><button class="icon-btn modal-x" title="Close">✕</button></div><div class="modal-body"></div><div class="modal-foot"></div>';
    var body = box.querySelector('.modal-body');
    if (typeof opts.body === 'string') body.innerHTML = opts.body; else if (opts.body) body.appendChild(opts.body);
    var foot = box.querySelector('.modal-foot');
    function close() { back.remove(); document.removeEventListener('keydown', onKey, true); if (opts.onClose) opts.onClose(); }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    (opts.buttons || [{ label: 'OK', kind: 'primary' }]).forEach(function (b) {
      var btn = document.createElement('button');
      btn.className = 'btn ' + (b.kind || '');
      btn.textContent = b.label;
      btn.onclick = function () { if (b.action) { if (b.action(close, box) === false) return; } close(); };
      foot.appendChild(btn);
    });
    box.querySelector('.modal-x').onclick = close;
    back.appendChild(box);
    document.body.appendChild(back);
    document.addEventListener('keydown', onKey, true);
    return { el: box, close: close };
  };

  ST.confirm = function (title, message, okLabel, onOk, danger) {
    ST.modal({
      title: title, body: '<p>' + message + '</p>',
      buttons: [{ label: 'Cancel' }, { label: okLabel || 'OK', kind: danger ? 'danger' : 'primary', action: function () { onOk(); } }]
    });
  };

  /* ---------- files ---------- */
  ST.supportsPicker = typeof window.showSaveFilePicker === 'function';

  /* Save a blob. `produce` may be a Blob or an async function returning one.
     The picker is opened first so it is still inside the user's click gesture. */
  ST.saveFile = async function (produce, suggestedName, mime, ext, existingHandle) {
    var handle = existingHandle || null;
    if (!handle && ST.supportsPicker) {
      try {
        var accept = {}; accept[mime] = [ext];
        handle = await window.showSaveFilePicker({ suggestedName: suggestedName, types: [{ description: ext.toUpperCase().slice(1) + ' file', accept: accept }] });
      } catch (e) {
        if (e && e.name === 'AbortError') return null; // user cancelled
        handle = null; // fall through to download
      }
    }
    var blob = typeof produce === 'function' ? await produce() : produce;
    if (handle) {
      var w = await handle.createWritable();
      await w.write(blob); await w.close();
      return handle;
    }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = suggestedName;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    return 'download';
  };

  ST.pickFile = function (accept, cb) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = function () { if (inp.files && inp.files[0]) cb(inp.files[0]); };
    inp.click();
  };

  ST.safeFileName = function (s) {
    return (ST.str(s) || 'skill-tree').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80);
  };

  ST.storage = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del: function (k) { try { window.localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
})(window.ST);
