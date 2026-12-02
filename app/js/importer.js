/* Skill Tree Builder — Excel import: worksheet/column detection, mapping dialog, parsing and validation. */
(function (ST) {
  'use strict';

  /* Logical fields and the header patterns that identify them (tested against a normalised header). */
  ST.FIELD_DEFS = [
    { key: 'code', label: 'Module Code', required: true, patterns: [/^(module )?code$/, /\bmodule code\b/, /\b(course|unit|subject) code\b/, /\bcode\b/, /\bmodule id\b/, /^id$/] },
    { key: 'title', label: 'Module Title', required: true, patterns: [/\bmodule title\b/, /\btitle\b/, /\bmodule name\b/, /^name$/, /^module$/] },
    { key: 'year', label: 'Year', patterns: [/^(academic )?year$/, /\byear of study\b/, /\bstage\b/, /\byear\b/] },
    { key: 'level', label: 'FHEQ Level', patterns: [/\bfheq\b/, /^level$/, /\blevel\b/] },
    { key: 'term', label: 'Term', patterns: [/^term$/, /^semester$/, /\bterm\b/, /\bsemester\b/, /\bteaching (block|period)\b/, /\bsession\b/, /\bperiod\b/] },
    { key: 'status', label: 'Status', patterns: [/^status$/, /\bcore\b.*\boption/, /\boption.*\bcore\b/, /\bstatus\b/, /\bcompulsory\b/, /\bcategory\b/, /^type$/] },
    { key: 'credits', label: 'Credits', patterns: [/\bcredit/, /\bcats\b/, /\bects\b/] },
    { key: 'streams', label: 'Streams', patterns: [/\bstreams?\b/, /\bthemes?\b/, /\bdisciplines?\b/, /\bbranch(es)?\b/, /\bskills?\b/] },
    { key: 'prerequisites', label: 'Prerequisites', patterns: [/\bpre ?req/, /\brequisite/, /\bdepends\b/, /\bprior\b/] },
    { key: 'notes', label: 'Notes', patterns: [/\bnotes?\b/, /\bcomments?\b/, /\bremarks?\b/] }
  ];

  function normHeader(h) {
    return ST.str(h).toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
  }

  /* Score each header cell against each field; assign greedily (best score first, one column per field). */
  ST.autoMap = function (headers) {
    var cands = [];
    headers.forEach(function (h, col) {
      var n = normHeader(h);
      if (!n) return;
      ST.FIELD_DEFS.forEach(function (f) {
        for (var i = 0; i < f.patterns.length; i++) {
          if (f.patterns[i].test(n)) { cands.push({ field: f.key, col: col, score: 100 - i * 10 - n.length * 0.1 }); break; }
        }
      });
    });
    cands.sort(function (a, b) { return b.score - a.score; });
    var mapping = {}, usedCol = {};
    ST.FIELD_DEFS.forEach(function (f) { mapping[f.key] = -1; });
    cands.forEach(function (c) {
      if (mapping[c.field] >= 0 || usedCol[c.col]) return;
      // "Module code" must not be grabbed by title and vice versa
      if (c.field === 'title' && /\bcode\b/.test(normHeader(headers[c.col]))) return;
      if (c.field === 'code' && /\btitle\b/.test(normHeader(headers[c.col]))) return;
      mapping[c.field] = c.col; usedCol[c.col] = true;
    });
    var score = Object.keys(mapping).filter(function (k) { return mapping[k] >= 0; }).length;
    if (mapping.code >= 0) score += 2;
    if (mapping.title >= 0) score += 2;
    return { mapping: mapping, score: score };
  };

  ST.sheetRows = function (ws) {
    if (!ws || !ws['!ref']) return { rows: [], offset: 0 };
    var range = XLSX.utils.decode_range(ws['!ref']);
    var rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true, blankrows: true });
    return { rows: rows, offset: range.s.r };
  };

  ST.analyseSheet = function (name, ws) {
    var sr = ST.sheetRows(ws);
    var best = { headerRow: 0, mapping: null, score: -1 };
    for (var r = 0; r < Math.min(20, sr.rows.length); r++) {
      var nonEmpty = sr.rows[r].filter(function (c) { return ST.str(c); }).length;
      if (nonEmpty < 2) continue;
      var am = ST.autoMap(sr.rows[r]);
      if (am.score > best.score) best = { headerRow: r, mapping: am.mapping, score: am.score };
    }
    if (!best.mapping) best.mapping = ST.autoMap([]).mapping;
    var dataRows = sr.rows.length - best.headerRow - 1;
    return { name: name, rows: sr.rows, offset: sr.offset, headerRow: best.headerRow, mapping: best.mapping, score: best.score, dataRows: Math.max(0, dataRows) };
  };

  ST.colLetter = function (i) { return XLSX.utils.encode_col(i); };

  /* Parse rows into module records. Returns {modules, issues, mapped, skipped}. */
  ST.parseSheet = function (sheet, mapping, fileName) {
    var issues = [], modules = [], seen = {}, skipped = 0;
    var headers = sheet.rows[sheet.headerRow] || [];
    function cell(row, key) { var c = mapping[key]; return c >= 0 ? row[c] : undefined; }
    var mapped = {};
    Object.keys(mapping).forEach(function (k) { mapped[k] = mapping[k] >= 0; });
    // Year can come from a Year column or be derived from FHEQ level
    mapped.year = mapped.year || mapped.level;

    for (var r = sheet.headerRow + 1; r < sheet.rows.length; r++) {
      var row = sheet.rows[r] || [];
      var excelRow = sheet.offset + r + 1;
      if (!row.some(function (c) { return ST.str(c); })) continue;
      var code = ST.str(cell(row, 'code'));
      var title = ST.str(cell(row, 'title'));
      if (!code && !title) {
        skipped++;
        issues.push({ level: 'warn', msg: 'Row ' + excelRow + ' skipped: no module code or title.' });
        continue;
      }
      if (!code) {
        code = 'ROW' + excelRow;
        issues.push({ level: 'warn', msg: 'Row ' + excelRow + ' ("' + title + '") has no module code — given temporary code ' + code + '.' });
      }
      if (seen[code.toUpperCase()]) {
        var dup = code + '-DUP' + excelRow;
        issues.push({ level: 'error', msg: 'Duplicate module code ' + code + ' on row ' + excelRow + ' (first seen on row ' + seen[code.toUpperCase()] + '). Imported as ' + dup + ' so no data is lost — please fix the code.' });
        code = dup;
      }
      seen[code.toUpperCase()] = excelRow;

      var m = ST.blankModule(code);
      m.origin = 'import';
      m.title = title;
      if (!title) issues.push({ level: 'warn', msg: 'Row ' + excelRow + ' (' + code + ') has no title.' });
      m.level = mapping.level >= 0 ? ST.parseNumber(cell(row, 'level')) : null;
      var yr = mapping.year >= 0 ? ST.parseYear(cell(row, 'year')) : null;
      if (yr == null && mapping.level >= 0) yr = ST.yearFromLevel(cell(row, 'level'));
      m.year = yr;
      if (yr == null) issues.push({ level: 'warn', msg: 'Row ' + excelRow + ' (' + code + '): academic year could not be determined.' });
      m.term = ST.normaliseTerm(cell(row, 'term'));
      if (mapping.term >= 0 && !m.term) issues.push({ level: 'warn', msg: 'Row ' + excelRow + ' (' + code + ') has no term.' });
      var rawStatus = cell(row, 'status');
      m.status = mapping.status >= 0 ? ST.normaliseStatus(rawStatus) : 'Core';
      var ps = ST.parseStatus(m.status);
      if (mapping.status >= 0 && ps.missing) issues.push({ level: 'warn', msg: 'Row ' + excelRow + ' (' + code + ') has no status — treated as Core.' });
      if (ps.unknown) issues.push({ level: 'warn', msg: 'Row ' + excelRow + ' (' + code + '): status "' + m.status + '" not recognised — kept as text and drawn as optional.' });
      m.credits = mapping.credits >= 0 ? ST.parseNumber(cell(row, 'credits')) : null;
      m.streamNames = mapping.streams >= 0 ? ST.splitList(cell(row, 'streams')) : [];
      var pre = ST.parseCodeList(cell(row, 'prerequisites'));
      m.prerequisites = pre.codes;
      m.requisiteNotes = pre.leftovers.join('; ');
      if (pre.leftovers.length) issues.push({ level: 'info', msg: 'Row ' + excelRow + ' (' + code + '): prerequisite text "' + pre.leftovers.join('; ') + '" is not a module code — kept in the module requisite notes.' });
      m.notes = mapping.notes >= 0 ? ST.str(cell(row, 'notes')) : '';

      var raw = {};
      for (var c = 0; c < Math.max(headers.length, row.length); c++) {
        var h = ST.str(headers[c]) || ('Column ' + ST.colLetter(c));
        var v = row[c];
        if (v === undefined) v = '';
        raw[h] = v;
      }
      m.source = { file: fileName, sheet: sheet.name, row: excelRow, raw: raw, values: null };
      modules.push(m);
    }

    // Resolve prerequisite codes case-insensitively against imported codes
    var upper = {};
    modules.forEach(function (m) { upper[m.code.toUpperCase()] = m.code; });
    modules.forEach(function (m) {
      m.prerequisites = m.prerequisites.map(function (pc) { return upper[pc.toUpperCase()] || pc; });
      m.prerequisites.forEach(function (pc) {
        if (!upper[pc.toUpperCase()]) issues.push({ level: 'warn', msg: m.code + ' (row ' + m.source.row + ') references prerequisite ' + pc + ', which is not in this sheet.' });
        if (pc === m.code) issues.push({ level: 'error', msg: m.code + ' lists itself as a prerequisite.' });
      });
    });
    if (mapping.code < 0) issues.unshift({ level: 'error', msg: 'No column is mapped to Module Code.' });
    if (mapping.title < 0) issues.unshift({ level: 'warn', msg: 'No column is mapped to Module Title.' });
    if (mapping.year < 0 && mapping.level < 0) issues.unshift({ level: 'warn', msg: 'Neither Year nor FHEQ Level is mapped — modules will not be placed in years.' });
    return { modules: modules, issues: issues, mapped: mapped, skipped: skipped };
  };

  /* Finalise parsed modules for a given project: stream names → ids and baseline values for future merges. */
  ST.finaliseImported = function (project, parsed) {
    parsed.modules.forEach(function (m) {
      m.streams = (m.streamNames || []).map(function (n) { return ST.ensureStream(project, n); });
      delete m.streamNames;
      m.source.values = {
        title: m.title, year: m.year, term: m.term, status: m.status, credits: m.credits, level: m.level,
        prerequisites: m.prerequisites.slice(), streams: m.streams.slice(), requisiteNotes: m.requisiteNotes || ''
      };
    });
    return parsed.modules;
  };

  ST.readWorkbook = function (file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        try { resolve(XLSX.read(new Uint8Array(fr.result), { type: 'array', cellDates: true })); }
        catch (e) { reject(new Error('Could not read "' + file.name + '" as a spreadsheet: ' + e.message)); }
      };
      fr.onerror = function () { reject(new Error('Could not read the file.')); };
      fr.readAsArrayBuffer(file);
    });
  };

  /* ---------- import dialog ---------- */
  ST.openImportDialog = function (file) {
    ST.readWorkbook(file).then(function (wb) {
      var sheets = wb.SheetNames.map(function (n) { return ST.analyseSheet(n, wb.Sheets[n]); });
      var usable = sheets.filter(function (s) { return s.rows.length; });
      if (!usable.length) { ST.toast('The workbook has no data.', 'error'); return; }
      var cur = usable.slice().sort(function (a, b) { return b.score - a.score || b.dataRows - a.dataRows; })[0];
      showDialog(file.name, sheets, cur);
    }).catch(function (e) { ST.toast(e.message, 'error', 6000); });
  };

  function showDialog(fileName, sheets, sheet) {
    var project = ST.app.project;
    var hasModules = project.modules.length > 0;
    var mapping = ST.clone(sheet.mapping);
    var root = document.createElement('div');
    root.className = 'import-dialog';
    var progName = fileName.replace(/\.(xlsx|xlsm|xls|csv|ods)$/i, '');

    function headerOptions(sel) {
      var hdr = sheet.rows[sheet.headerRow] || [];
      var width = Math.max(hdr.length, (sheet.rows[sheet.headerRow + 1] || []).length);
      var html = '<option value="-1">(not in spreadsheet)</option>';
      for (var c = 0; c < width; c++) {
        var h = ST.str(hdr[c]);
        html += '<option value="' + c + '"' + (c === sel ? ' selected' : '') + '>' + ST.colLetter(c) + ': ' + ST.esc(h || '(no header)') + '</option>';
      }
      return html;
    }

    function render() {
      var parsed = ST.parseSheet(sheet, mapping, fileName);
      var counts = { error: 0, warn: 0, info: 0 };
      parsed.issues.forEach(function (i) { counts[i.level]++; });
      var years = {};
      parsed.modules.forEach(function (m) { var k = m.year == null ? '?' : m.year; years[k] = (years[k] || 0) + 1; });
      var statuses = {};
      parsed.modules.forEach(function (m) { statuses[m.status || '(blank)'] = (statuses[m.status || '(blank)'] || 0) + 1; });

      var html = '';
      html += '<div class="imp-grid">';
      html += '<label>Worksheet<select id="imp-sheet">' + sheets.map(function (s) {
        return '<option' + (s === sheet ? ' selected' : '') + ' value="' + ST.esc(s.name) + '">' + ST.esc(s.name) + ' (' + s.dataRows + ' rows)</option>';
      }).join('') + '</select></label>';
      html += '<label>Header row<input id="imp-header" type="number" min="1" value="' + (sheet.offset + sheet.headerRow + 1) + '"></label>';
      html += '<label class="span2">Programme name<input id="imp-name" type="text" value="' + ST.esc(hasModules && project.programme.name ? project.programme.name : progName) + '"></label>';
      html += '</div>';
      html += '<h3>Column mapping</h3><p class="hint">Columns were matched automatically. Adjust any that are wrong. Year is derived from FHEQ level (4→Year 1 … 7→Year 4) when there is no Year column.</p>';
      html += '<div class="map-grid">';
      ST.FIELD_DEFS.forEach(function (f) {
        html += '<label><span>' + f.label + (f.required ? ' *' : '') + '</span><select data-field="' + f.key + '">' + headerOptions(mapping[f.key]) + '</select></label>';
      });
      html += '</div>';
      html += '<h3>Preview</h3><div class="imp-summary">' +
        '<span class="pill">' + parsed.modules.length + ' modules</span>' +
        Object.keys(years).sort().map(function (y) { return '<span class="pill">Year ' + y + ': ' + years[y] + '</span>'; }).join('') +
        Object.keys(statuses).map(function (s) { return '<span class="pill muted">' + ST.esc(s) + ': ' + statuses[s] + '</span>'; }).join('') +
        '</div>';
      html += '<div class="preview-wrap"><table class="preview"><thead><tr><th>Row</th><th>Code</th><th>Title</th><th>Year</th><th>Term</th><th>Status</th><th>Credits</th><th>Streams</th><th>Prerequisites</th></tr></thead><tbody>';
      parsed.modules.slice(0, 200).forEach(function (m) {
        html += '<tr><td>' + m.source.row + '</td><td>' + ST.esc(m.code) + '</td><td>' + ST.esc(m.title) + '</td><td>' + (m.year == null ? '<span class="bad">?</span>' : m.year) +
          '</td><td>' + ST.esc(m.term) + '</td><td>' + ST.esc(m.status) + '</td><td>' + (m.credits == null ? '' : m.credits) + '</td><td>' + ST.esc((m.streamNames || []).join('; ')) + '</td><td>' + ST.esc(m.prerequisites.join('; ')) + '</td></tr>';
      });
      html += '</tbody></table></div>';
      html += '<h3>Checks <span class="pill ' + (counts.error ? 'err' : 'ok') + '">' + counts.error + ' errors</span><span class="pill ' + (counts.warn ? 'warnp' : 'ok') + '">' + counts.warn + ' warnings</span><span class="pill muted">' + counts.info + ' notes</span></h3>';
      html += '<ul class="issues">' + (parsed.issues.length ? parsed.issues.map(function (i) { return '<li class="' + i.level + '">' + ST.esc(i.msg) + '</li>'; }).join('') : '<li class="ok">No problems found.</li>') + '</ul>';
      html += '<h3>Options</h3>';
      if (hasModules) {
        html += '<label class="radio"><input type="radio" name="imp-mode" value="merge" checked> <b>Update the current project</b> — keeps your streams, positions, connections and edits; adds new modules and updates unedited fields.</label>';
        html += '<label class="radio"><input type="radio" name="imp-mode" value="replace"> <b>Start a new project</b> from this spreadsheet (current project is replaced).</label>';
      }
      html += '<label class="check"><input type="checkbox" id="imp-suggest"' + (mapping.streams >= 0 ? '' : ' checked') + '> Suggest streams for modules that have none, using keywords in module titles (you can change them afterwards).</label>';
      root.innerHTML = html;

      root.querySelector('#imp-sheet').onchange = function (e) {
        sheet = sheets.filter(function (s) { return s.name === e.target.value; })[0];
        mapping = ST.clone(sheet.mapping); render();
      };
      root.querySelector('#imp-header').onchange = function (e) {
        var hr = ST.clamp((parseInt(e.target.value, 10) || 1) - 1 - sheet.offset, 0, Math.max(0, sheet.rows.length - 1));
        sheet.headerRow = hr;
        sheet.mapping = ST.autoMap(sheet.rows[hr] || []).mapping;
        mapping = ST.clone(sheet.mapping); render();
      };
      root.querySelectorAll('select[data-field]').forEach(function (sel) {
        sel.onchange = function () { mapping[sel.getAttribute('data-field')] = parseInt(sel.value, 10); render(); };
      });
      root._parsed = parsed;
    }
    render();

    ST.modal({
      title: 'Import “' + fileName + '”', body: root, wide: true,
      buttons: [{ label: 'Cancel' }, {
        label: 'Import', kind: 'primary', action: function () {
          var parsed = root._parsed;
          if (mapping.code < 0) { ST.toast('Please map a column to Module Code.', 'error'); return false; }
          if (!parsed.modules.length) { ST.toast('No modules found with this mapping.', 'error'); return false; }
          var modeEl = root.querySelector('input[name="imp-mode"]:checked');
          var mode = modeEl ? modeEl.value : 'replace';
          var suggest = root.querySelector('#imp-suggest').checked;
          var name = ST.str(root.querySelector('#imp-name').value) || progName;
          applyImport(fileName, sheet, mapping, parsed, mode, suggest, name);
        }
      }]
    });
  }

  function importInfo(fileName, sheet, mapping, parsed) {
    var hdr = sheet.rows[sheet.headerRow] || [];
    var named = {};
    Object.keys(mapping).forEach(function (k) { if (mapping[k] >= 0) named[k] = ST.str(hdr[mapping[k]]) || ST.colLetter(mapping[k]); });
    return {
      file: fileName, sheet: sheet.name, headerRow: sheet.offset + sheet.headerRow + 1, columns: named,
      date: new Date().toISOString(), modules: parsed.modules.length,
      issues: parsed.issues.map(function (i) { return i.level + ': ' + i.msg; })
    };
  }

  function applyImport(fileName, sheet, mapping, parsed, mode, suggest, name) {
    if (mode === 'replace') {
      var p = ST.newProject(name, true);
      // Drop default streams that the spreadsheet already defines differently? Keep defaults; spreadsheet names are added.
      var mods = ST.finaliseImported(p, parsed);
      p.modules = mods;
      p.importInfo = importInfo(fileName, sheet, mapping, parsed);
      var n = suggest ? ST.suggestStreams(p, true) : 0;
      ST.app.replaceProject(p, 'Import ' + fileName);
      ST.app.autoLayout(true);
      ST.app.fit();
      ST.toast('Imported ' + mods.length + ' modules' + (n ? '; suggested streams for ' + n : '') + '.', 'ok', 5000);
      showReport(parsed, null);
    } else {
      var report;
      ST.app.commit('Update from ' + fileName, function (proj) {
        proj.programme.name = name;
        var mods = ST.finaliseImported(proj, parsed);
        report = ST.mergeImport(proj, mods, parsed.mapped);
        proj.importInfo = importInfo(fileName, sheet, mapping, parsed);
        if (suggest) {
          var added = {}; report.added.forEach(function (c) { added[c] = true; });
          var tmp = { modules: proj.modules.filter(function (m) { return added[m.code]; }), streams: proj.streams };
          ST.suggestStreams(tmp, true);
        }
      });
      showReport(parsed, report);
    }
  }

  function showReport(parsed, report) {
    var important = parsed.issues.filter(function (i) { return i.level !== 'info'; });
    if (!report && !important.length) return;
    var html = '';
    if (report) {
      html += '<p><b>' + report.added.length + '</b> new modules, <b>' + report.updated.length + '</b> updated, <b>' + report.unchanged + '</b> unchanged.</p>';
      if (report.conflicts.length) html += '<h3>Your edits were kept</h3><ul class="issues">' + report.conflicts.map(function (c) { return '<li class="info">' + ST.esc(c) + '</li>'; }).join('') + '</ul>';
      if (report.skippedDeleted && report.skippedDeleted.length) html += '<h3>Deleted earlier in this project (not re-added)</h3><p>' + report.skippedDeleted.map(ST.esc).join(', ') + '</p>';
      if (report.notInFile.length) html += '<h3>Not found in the spreadsheet (kept in project)</h3><p>' + report.notInFile.map(ST.esc).join(', ') + '</p>';
    }
    if (important.length) html += '<h3>Import warnings</h3><ul class="issues">' + important.map(function (i) { return '<li class="' + i.level + '">' + ST.esc(i.msg) + '</li>'; }).join('') + '</ul>';
    ST.modal({ title: 'Import report', body: html });
  }
})(window.ST);
