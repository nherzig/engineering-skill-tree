import {
  applyImport, copy, defaults, edgeKey, edgeTypes, emptyModule, isCore, isOptional, newProject, palette,
  poolCode, positionField, readProject, removeModule, replaceModule, setPrerequisites, uniqueEdge
} from "./model.js";
import { defs, drawGraph, exportGeometry, layout, svgExport } from "./graph.js";

const $ = id => document.getElementById(id);
const viewport = $("viewport");
const drawing = $("drawing");
const dialog = $("dialog");
const inspector = $("inspector");
const h = value => String(value ?? "").replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
const checked = value => value ? "checked" : "";
const selected = (a, b) => a === b ? "selected" : "";
const splitCodes = value => Array.from(new Set(value.split(/[;,\s]+/).filter(Boolean).map(code => code.toUpperCase())));
let fieldNumber = 0;
function field(label, control) {
  const id = `field-label-${++fieldNumber}`;
  const labelled = control.replace(/<(input|select|textarea)\b/, `<$1 aria-labelledby="${id}"`);
  return `<label class="field"><span id="${id}">${label}</span>${labelled}</label>`;
}
const input = (name, value, extra = "") => `<input name="${name}" value="${h(value)}" ${extra}>`;
const option = (value, label, current) => `<option value="${h(value)}" ${selected(value, current)}>${h(label)}</option>`;

let project = newProject();
let previous = [];
let future = [];
let saved = JSON.stringify(project);
let currentView = "graph";
let currentModule = null;
let currentEdge = null;
let tableQuery = "";
let editingRow = null;
let graph;
let transform = { x: 24, y: 20, scale: 1 };
let drag;
let dragFrame;
let advanced = false;
let draft = false;

$("svgDefs").outerHTML = defs();

function status(message) {
  $("status").textContent = message;
}

function isDirty() {
  return JSON.stringify(project) !== saved;
}

function mayDiscard() {
  return (!isDirty() && !draft && !editingRow) || confirm("Replace this programme and discard unsaved changes?");
}

function setProject(next, message) {
  project = readProject(next);
  saved = JSON.stringify(project);
  previous = [];
  future = [];
  currentModule = currentEdge = editingRow = null;
  currentView = "graph";
  tableQuery = "";
  draft = false;
  render();
  fit(true);
  status(message);
}

function commit(next, message) {
  if (JSON.stringify(next) !== JSON.stringify(project)) {
    previous.push(project);
    if (previous.length > 60) previous.shift();
    project = next;
    future = [];
  }
  render();
  if (message) status(message);
}

function change(action, message) {
  const next = copy(project);
  action(next);
  commit(next, message);
}

function undo(redo = false) {
  const source = redo ? future : previous;
  if (!source.length) return;
  if (draft && !confirm("Discard unapplied module or connection edits?")) return;
  (redo ? previous : future).push(project);
  project = source.pop();
  editingRow = null;
  draft = false;
  render();
  status(redo ? "Change redone" : "Change undone");
}

function render() {
  if (!project.modules.some(module => module.code === currentModule)) currentModule = null;
  if (currentEdge && !uniqueEdge(project, currentEdge)) currentEdge = null;
  $("projectName").textContent = project.name;
  const years = new Set(project.modules.map(module => module.year).filter(Boolean)).size;
  $("projectMeta").textContent = `${project.modules.length} modules · ${years} academic ${years === 1 ? "year" : "years"} · ${project.streams.length} streams${isDirty() ? " · Unsaved changes" : ""}`;
  $("undo").disabled = !previous.length;
  $("redo").disabled = !future.length;
  $("addConnection").disabled = project.modules.length < 2;
  $("layoutPicker").value = project.settings.layout;
  document.querySelectorAll("[data-view]").forEach(button =>
    button.setAttribute("aria-pressed", button.dataset.view === currentView));
  $("graphPanel").hidden = currentView !== "graph";
  $("tablePanel").hidden = currentView === "graph";
  renderStreams();
  renderDisplay();
  renderGraph();
  if (!draft) renderInspector();
  if (currentView !== "graph") renderTable();
}

function renderStreams() {
  const { hiddenStreams, highlight } = project.settings;
  $("streamList").innerHTML = project.streams.map((stream, index) => `
    <div class="stream-row">
      <input type="checkbox" data-stream-show="${index}" ${checked(!hiddenStreams.includes(stream.name))} aria-label="Show ${h(stream.name)}">
      <span class="swatch" style="--swatch:${stream.color}" aria-hidden="true"></span>
      <span class="name">${h(stream.name)}</span>
      <button class="quiet small" data-stream-highlight="${index}" aria-pressed="${highlight === stream.name}" title="Highlight ${h(stream.name)}" aria-label="Highlight ${h(stream.name)}">◉</button>
      <button class="quiet small" data-stream-edit="${index}" title="Edit ${h(stream.name)}" aria-label="Edit ${h(stream.name)}">✎</button>
    </div>`).join("") || '<p class="muted">Add a stream to assign colours to modules.</p>';
}

function renderDisplay() {
  const { settings } = project;
  const check = (key, label, value) => `<label class="check"><input type="checkbox" data-setting="${key}" ${checked(value)}>${label}</label>`;
  const range = (key, label, min, max) => `<label class="range"><span>${label} · ${settings[key]} px</span>
    <input type="range" data-setting="${key}" min="${min}" max="${max}" value="${settings[key]}" step="2"></label>`;
  $("displaySettings").innerHTML =
    check("optional", "Optional modules", settings.optional) +
    check("labels", "Year and term labels", settings.labels) +
    check("creditSize", "Size modules by credits", settings.creditSize) +
    check("mode", "Use manual positions", settings.mode === "manual") +
    `<details ${advanced ? "open" : ""}><summary>Connections and spacing</summary><div>
      ${Object.entries(edgeTypes).map(([key, value]) => check(key, value.label, !settings.hiddenEdges.includes(key))).join("")}
      ${range("nodeSize", "Module width", 180, 320)}
      ${range("gapX", "Horizontal spacing", 14, 120)}
      ${range("gapY", "Vertical spacing", 24, 140)}
    </div></details>`;
}

function renderGraph() {
  graph = layout(project);
  paintGraph();
  const empty = $("emptyGraph");
  empty.hidden = graph.nodes.length > 0;
  empty.innerHTML = project.modules.length
    ? "The current display settings hide all modules."
    : '<strong>No modules yet</strong><p>Import a programme workbook or add your first module.</p><button class="primary" data-empty-import>Import Excel</button>';
  $("viewStats").textContent = `${graph.nodes.length} visible · ${graph.edges.length} connections`;
  const years = [...graph.years].sort((a, b) => (a.year || 21) - (b.year || 21)).map(group => group.year);
  $("goToYear").innerHTML = option("", "↑ Jump to year", "") +
    years.map(year => option(year, year ? `Year ${year}` : "Year unassigned", "")).join("");
  $("goToYear").disabled = !years.length;
}

function paintGraph() {
  drawing.innerHTML = drawGraph(graph, {
    selected: currentModule, edgeSelected: currentEdge, highlight: project.settings.highlight, interactive: true
  });
  paintTransform();
}

function paintTransform() {
  drawing.setAttribute("transform", `translate(${transform.x} ${transform.y}) scale(${transform.scale})`);
  $("zoomLevel").value = `${Math.round(transform.scale * 100)}%`;
}

function fit(focusStart = false) {
  const { clientWidth: width, clientHeight: height } = viewport;
  if (!width || !height) return;
  focusStart &&= project.settings.layout === "vertical";
  const { x, y, right, bottom } = graph.bounds;
  const scaleX = (width - 36) / (right - x);
  const scaleY = (height - 67) / (bottom - y);
  const scale = Math.max(0.03, Math.min(1.12, focusStart ? scaleX : Math.min(scaleX, scaleY)));
  transform = {
    scale, x: (width - (right - x) * scale) / 2 - x * scale,
    y: focusStart && scaleX > scaleY ? height - 49 - bottom * scale :
      12 + (height - 64 - (bottom - y) * scale) / 2 - y * scale
  };
  paintTransform();
}

function zoom(factor, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  const scale = Math.max(0.03, Math.min(3.5, transform.scale * factor));
  transform.x = x - (x - transform.x) * (scale / transform.scale);
  transform.y = y - (y - transform.y) * (scale / transform.scale);
  transform.scale = scale;
  paintTransform();
}

function choose(module, edge = null, scroll = false) {
  if (draft && !confirm("Discard unapplied module or connection edits?")) return false;
  currentModule = module;
  currentEdge = edge;
  renderInspector();
  paintGraph();
  if (currentView !== "graph") renderTable();
  if (scroll && window.matchMedia("(max-width: 1000px)").matches) inspector.scrollIntoView({ block: "nearest" });
  return true;
}

function moduleChoices(current) {
  return option("", "Choose a module", current) + [...project.modules].sort((a, b) => a.code.localeCompare(b.code))
    .map(module => option(module.code, `${module.code} · ${module.title}`, current)).join("");
}

function prerequisiteCodes(code) {
  return project.edges.filter(edge => edge.to === code && edge.type === "formal").map(edge => edge.from);
}

function moduleForm(module, editing) {
  const sources = module.source;
  const pool = poolCode(module.status);
  const statusHelp = pool ? `Select ${pool[1]} from pool ${h(pool[2].toUpperCase())} in Year ${h(module.year ?? "unassigned")}.` :
    "Use Core, Optional or an option code such as 1A.";
  return `<form class="module-form">
    <div class="form-fields">
      ${field("Module code", input("code", module.code, "required maxlength=40"))}
      ${field("Title", `<textarea required name="title" rows="2">${h(module.title)}</textarea>`)}
      <div class="split">
        ${field("Year", input("year", module.year, 'type="number" min="1" max="20"'))}
        ${field("Term", input("term", module.term, 'placeholder="T1, T2, T1+T2"'))}
      </div>
      <div class="split">
        ${field("Status", input("status", module.status, 'list="status-options" maxlength="40"') + '<datalist id="status-options"><option value="Core"><option value="Optional"><option value="Option"></datalist>')}
        ${field("Credits", input("credits", module.credits, 'inputmode="decimal"'))}
      </div>
      <small class="muted">${statusHelp}</small>
      <div class="panel-heading stream-heading"><h3>Streams</h3>
        ${editing ? '<button type="button" class="quiet small" data-module-stream-add>Add stream</button>' : ""}</div>
      <div class="checks">${project.streams.map((stream, index) => `<div class="module-stream"><label class="check"><input type="checkbox" name="stream" value="${h(stream.name)}" ${checked(module.streams.includes(stream.name))}><span class="swatch" style="--swatch:${stream.color}"></span>${h(stream.name)}</label>
        ${editing ? `<button type="button" class="quiet small" data-module-stream-edit="${index}" aria-label="Edit stream ${h(stream.name)}" title="Edit stream ${h(stream.name)}">✎</button>` : ""}</div>`).join("") ||
        '<p class="muted">Define a stream to assign it here.</p>'}</div>
      ${field("Formal prerequisites", input("prerequisites", prerequisiteCodes(module.code).join("; "), 'placeholder="Module codes, separated by ;"'))}
      ${field("Prerequisite / co-requisite notes", `<textarea name="requisiteNotes" rows="2">${h(module.requisiteNotes)}</textarea>`)}
      ${sources ? `<small class="muted">Imported from ${h(sources.file)} · ${h(sources.sheet)} row ${h(sources.row)}.</small>` : ""}
    </div>
    <p class="error" role="alert" hidden></p>
    <div class="form-actions">
      <button class="primary" type="submit">${editing ? "Apply changes" : "Add module"}</button>
      ${editing ? '<button type="button" class="danger" data-delete-module>Delete</button>' : ""}
    </div>
  </form>`;
}

function edgeForm(edge, editing) {
  return `<form class="edge-form">
    <div class="form-fields">
      ${field("From module", `<select name="from" required>${moduleChoices(edge.from)}</select>`)}
      ${field("To module", `<select name="to" required>${moduleChoices(edge.to)}</select>`)}
      ${field("Relationship type", `<select name="type">${Object.entries(edgeTypes).map(([key, value]) => option(key, value.label, edge.type)).join("")}</select>`)}
    </div>
    <p class="error" role="alert" hidden></p>
    <div class="form-actions">
      <button class="primary" type="submit">${editing ? "Apply changes" : "Add connection"}</button>
      ${editing ? '<button type="button" class="danger" data-delete-edge>Delete</button>' : ""}
    </div>
  </form>`;
}

function renderInspector() {
  draft = false;
  const module = project.modules.find(item => item.code === currentModule);
  if (module) {
    const related = project.edges.filter(edge => edge.from === module.code || edge.to === module.code);
    inspector.innerHTML = `<section class="panel"><div class="panel-heading"><h2>Module properties</h2><button class="quiet small" data-clear-selection aria-label="Clear selection">×</button></div>
      ${moduleForm(module, true)}</section>
      ${related.length ? `<section class="panel"><div class="panel-heading"><h2>Connections</h2></div><div class="checks">${related.map(edge =>
        `<button class="quiet small" data-select-edge="${h(edgeKey(edge))}" title="${h(edgeTypes[edge.type].label)}">${h(edge.from)} → ${h(edge.to)} · ${h(edgeTypes[edge.type].label)}</button>`).join("")}</div></section>` : ""}`;
  } else if (currentEdge) {
    inspector.innerHTML = `<section class="panel"><div class="panel-heading"><h2>Connection properties</h2><button class="quiet small" data-clear-selection aria-label="Clear selection">×</button></div>${edgeForm(currentEdge, true)}</section>`;
  } else {
    inspector.innerHTML = `<section class="inspector-empty"><h2>Properties</h2><p class="muted">Select a module or connection to edit its details.</p>
      <p class="muted">Drag modules to reposition them. Drag the background to pan, and scroll to zoom.</p></section>`;
  }
}

function formError(form, error) {
  const node = form.querySelector(".error");
  node.textContent = error.message;
  node.hidden = false;
}

function submitModule(form, existing = emptyModule()) {
  const data = new FormData(form);
  const module = { ...existing };
  for (const key of ["code", "title", "term", "status", "credits", "requisiteNotes"]) {
    module[key] = data.get(key).trim();
  }
  module.code = module.code.toUpperCase();
  module.year = data.get("year") === "" ? null : Number(data.get("year"));
  module.streams = data.getAll("stream");
  const next = copy(project);
  replaceModule(next, module, existing.code);
  const codes = splitCodes(data.get("prerequisites")).map(code => code === existing.code ? module.code : code);
  setPrerequisites(next, module.code, codes);
  currentModule = module.code;
  currentEdge = null;
  draft = false;
  commit(next, `${module.code} ${existing.code ? "updated" : "added"}`);
  if (!existing.code) fit(true);
}

function submitEdge(form, existing) {
  const { from, to, type } = Object.fromEntries(new FormData(form));
  if (!from || !to || from === to) throw new Error("Choose two different modules.");
  const edge = { from, to, type };
  const next = copy(project);
  if (existing) next.edges = next.edges.filter(item => edgeKey(item) !== edgeKey(existing));
  if (uniqueEdge(next, edge)) throw new Error("This connection already exists.");
  next.edges.push(edge);
  currentModule = null;
  currentEdge = edge;
  draft = false;
  commit(next, "Connection saved");
}

function openDialog(title, body, onSubmit) {
  dialog.innerHTML = `<div class="dialog-heading"><h2 id="dialog-title">${h(title)}</h2><button type="button" class="quiet small" data-close aria-label="Close dialog">×</button></div>${body}`;
  dialog.setAttribute("aria-labelledby", "dialog-title");
  if (!dialog.open) dialog.showModal();
  dialog.onclick = event => {
    if (event.target.closest("[data-close]")) dialog.close();
  };
  dialog.onsubmit = async event => {
    event.preventDefault();
    if (!onSubmit) return;
    try {
      await onSubmit(event.target);
    } catch (error) {
      formError(event.target, error);
    }
  };
}

function editStream(index, fromModule = false) {
  const old = project.streams[index];
  const moduleForm = fromModule ? inspector.querySelector(".module-form") : null;
  const pending = moduleForm ? new FormData(moduleForm) : null;
  const hadDraft = draft;
  const scroll = inspector.scrollTop;
  function restoreModuleDraft(newName) {
    if (!pending) return;
    renderInspector();
    const form = inspector.querySelector(".module-form");
    if (!form) return;
    for (const key of ["code", "title", "year", "term", "status", "credits", "prerequisites", "requisiteNotes"]) {
      form.elements[key].value = pending.get(key);
    }
    const assigned = new Set(pending.getAll("stream").map(name => name === old?.name ? newName : name));
    if (!old && newName) assigned.add(newName);
    for (const box of form.querySelectorAll('[name="stream"]')) box.checked = assigned.has(box.value);
    draft = hadDraft || (!old && !!newName);
    inspector.scrollTop = scroll;
  }
  const stream = old || { name: "", color: palette[project.streams.length % palette.length] };
  openDialog(old ? "Edit engineering stream" : "Add engineering stream", `<form><div class="form-fields">
    ${field("Stream name", input("name", stream.name, "required maxlength=80"))}
    ${field("Colour", input("color", stream.color, 'type="color"'))}
    </div><p class="error" role="alert" hidden></p>
    <div class="form-actions"><button class="primary" type="submit">Save stream</button>
    ${old ? '<button type="button" class="danger" data-delete-stream>Delete stream</button>' : ""}</div></form>`, form => {
    const data = new FormData(form);
    const name = data.get("name").trim();
    if (!name || project.streams.some(item => item !== old && item.name.toLowerCase() === name.toLowerCase())) {
      throw new Error("Enter a unique stream name.");
    }
    change(next => {
      const updated = { name, color: data.get("color") };
      if (old) {
        next.streams[index] = updated;
        for (const item of next.modules) item.streams = item.streams.map(value => value === old.name ? name : value);
        next.settings.hiddenStreams = next.settings.hiddenStreams.map(value => value === old.name ? name : value);
        if (next.settings.highlight === old.name) next.settings.highlight = name;
      } else next.streams.push(updated);
    }, "Stream saved");
    restoreModuleDraft(name);
    dialog.close();
  });
  dialog.querySelector("[data-delete-stream]")?.addEventListener("click", () => {
    if (!confirm(`Delete “${old.name}” and remove it from its modules?`)) return;
    change(next => {
      next.streams.splice(index, 1);
      for (const module of next.modules) module.streams = module.streams.filter(name => name !== old.name);
      next.settings.hiddenStreams = next.settings.hiddenStreams.filter(name => name !== old.name);
      if (next.settings.highlight === old.name) next.settings.highlight = "";
    }, "Stream deleted");
    restoreModuleDraft(null);
    dialog.close();
  });
}

function renderTable() {
  const panel = $("tablePanel");
  panel.innerHTML = `<div class="table-tools">${input("search", tableQuery, 'type="search" placeholder="Search by module code or title" aria-label="Search records"')}</div>
    <div id="tableRecords"></div>`;
  panel.querySelector("input").addEventListener("input", event => {
    tableQuery = event.target.value;
    renderRecords();
  });
  renderRecords();
}

function renderRecords() {
  const target = $("tableRecords");
  const matches = (...values) => values.join(" ").toLowerCase().includes(tableQuery.trim().toLowerCase());
  if (currentView === "connections") {
    target.innerHTML = `<table><thead><tr><th>From</th><th>To</th><th>Relationship</th><th>Actions</th></tr></thead>
      <tbody>${project.edges.filter(edge => matches(edge.from, edge.to, edgeTypes[edge.type].label,
        project.modules.find(item => item.code === edge.from)?.title, project.modules.find(item => item.code === edge.to)?.title))
        .map(edge => `<tr class="${currentEdge && edgeKey(edge) === edgeKey(currentEdge) ? "selected" : ""}">
          <td>${h(edge.from)}</td><td>${h(edge.to)}</td><td>${h(edgeTypes[edge.type].label)}</td>
          <td><button class="quiet table-code" data-select-edge="${h(edgeKey(edge))}">Edit</button></td></tr>`).join("") ||
        '<tr><td colspan="4">No matching connections.</td></tr>'}</tbody></table>`;
    return;
  }
  target.innerHTML = `<table><thead><tr><th>Code</th><th>Module title</th><th>Year</th><th>Term</th><th>Status</th><th>Streams</th><th>Actions</th></tr></thead>
    <tbody>${project.modules.filter(module => module.code === editingRow || matches(module.code, module.title, ...module.streams))
      .map(module => module.code === editingRow
        ? `<tr class="selected"><td colspan="7"><form id="inline-module"><div class="mapping">
          ${field("Code", input("code", module.code, "required"))}
          ${field("Module title", input("title", module.title, "required"))}
          ${field("Year", input("year", module.year, 'type="number" min="1" max="20"'))}
          ${field("Term", input("term", module.term))}
          ${field("Status", input("status", module.status))}
          ${field("Credits", input("credits", module.credits))}
          </div><p class="error" role="alert" hidden></p><div class="form-actions">
          <button class="primary">Save row</button><button type="button" data-row-cancel>Cancel</button></div></form></td></tr>`
        : `<tr class="${module.code === currentModule ? "selected" : ""}">
          <td><button class="quiet table-code" data-select-module="${h(module.code)}">${h(module.code)}</button></td>
          <td>${h(module.title)}</td><td>${h(module.year ?? "—")}</td>
          <td>${h(module.term || "—")}</td><td>${h(module.status || "—")}</td>
          <td>${h(module.streams.join(", ") || "—")}</td><td><button class="quiet table-code" data-row-edit="${h(module.code)}">Edit row</button></td>
          </tr>`).join("") || '<tr><td colspan="7">No matching modules.</td></tr>'}</tbody></table>`;
}

async function request(path, value, binary = false) {
  const response = await fetch(path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value)
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || `The local service returned error ${response.status}.`);
  }
  return binary ? response.blob() : response.json();
}

function fileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Could not read the file. If Excel has it open, save and close it, then try again."));
    reader.readAsDataURL(file);
  });
}

const mappingLabels = {
  code: "Module code *", title: "Module title *", year: "Academic year",
  level: "FHEQ level (4–7)", term: "Term", status: "Status", credits: "Credits",
  streams: "Streams", prerequisites: "Formal prerequisites", requisites: "Combined requisite notes"
};

async function startImport(file) {
  if (file.size > 10_000_000) throw new Error("Choose an Excel workbook under 10 MB.");
  status(`Reading ${file.name}…`);
  const payload = { filename: file.name, data: await fileBase64(file) };
  const sheets = await request("/api/inspect", payload);
  if (!sheets.length) throw new Error("No worksheet with values was found.");
  let activeSheet = 0;
  let activeHeader = 0;
  let combine = false;
  let mode = project.modules.length ? "merge" : "replace";

  function showMapping() {
    const sheet = sheets[activeSheet];
    const header = sheet.headers[activeHeader];
    const assignments = Object.entries(mappingLabels).map(([key, label]) => field(label,
      `<select name="${key}" ${["code", "title"].includes(key) ? "required" : ""}>
      ${option("", "— Unmapped —", header.mapping[key] ?? "")}
      ${header.columns.map((name, index) => option(index, `${columnName(index)} · ${name || "(blank header)"}`, header.mapping[key])).join("")}</select>`
    )).join("");
    openDialog("Import Excel", `<form><div class="form-fields">
      <p class="muted">${h(file.name)}</p><div class="split">
      ${field("Worksheet", `<select id="importSheet">${sheets.map((item, i) => option(i, item.name, activeSheet)).join("")}</select>`)}
      ${field("Header row", `<select id="importHeader">${sheet.headers.map((item, i) => option(i, `Row ${item.row}`, activeHeader)).join("")}</select>`)}</div>
      <div class="mapping">${assignments}</div>
      <label class="check"><input type="checkbox" name="combined" ${checked(combine)}> Treat the combined pre/co-requisite column as formal prerequisites</label>
      <p class="muted">Leave this unchecked when the column mixes prerequisites and co-requisites. Its text will be available in each module's notes.</p>
      ${field("Import mode", `<select name="mode">${option("replace", "Start a new programme", mode)}${option("merge", "Refresh current programme, preserving edits", mode)}</select>`)}
      </div><p class="error" role="alert" hidden></p>
      <div class="form-actions"><button type="submit" class="primary">Import modules</button><button type="button" data-close>Cancel</button></div></form>`,
    async form => {
      const data = new FormData(form);
      if (data.get("mode") === "replace" && !mayDiscard()) return;
      if (data.get("mode") === "merge" && (draft || editingRow)) {
        throw new Error("Apply or cancel the open module or connection edits before refreshing.");
      }
      const mapping = Object.fromEntries(Object.keys(mappingLabels).map(key =>
        [key, data.get(key) === "" ? null : Number(data.get(key))]));
      const submit = form.querySelector("button[type=submit]");
      submit.disabled = true;
      try {
        const result = await request("/api/import", { ...payload, sheet: sheet.name, header: header.row, mapping, confirmCombined: data.has("combined") });
        if (!result.modules.length) throw new Error(result.issues.join(" "));
        const merge = data.get("mode") === "merge";
        const next = merge ? copy(project) : newProject(file.name.replace(/\.[^.]+$/, ""));
        const summary = applyImport(next, result, mapping, merge);
        if (!merge) {
          setProject(next, "Programme imported from Excel");
          saved = "";
          render();
        } else commit(next);
        const message = `${summary.added} added · ${summary.updated} updated · ${summary.kept} already current`;
        status(message);
        const issues = [...result.issues, ...summary.conflicts];
        if (summary.removed) issues.push(`${summary.removed} previously deleted or renamed modules stayed out of the programme.`);
        if (merge && result.edges.some(edge => !next.edges.some(item => edgeKey(item) === edgeKey(edge)))) {
          issues.push("Imported prerequisite changes for existing modules were left for review. Their existing connections were preserved.");
        }
        openDialog("Import results", `<p><strong>${message}</strong></p>
          ${issues.length ? `<ul class="issues">${issues.map(issue => `<li>${h(issue)}</li>`).join("")}</ul>` : '<p class="muted">No import issues found.</p>'}
          <div class="form-actions"><button class="primary" data-close>Done</button></div>`);
      } finally {
        submit.disabled = false;
      }
    });
    const form = dialog.querySelector("form");
    const remember = () => {
      combine = form.elements.combined.checked;
      mode = form.elements.mode.value;
    };
    $("importSheet").onchange = event => {
      remember();
      activeSheet = Number(event.target.value);
      activeHeader = 0;
      showMapping();
    };
    $("importHeader").onchange = event => {
      remember();
      activeHeader = Number(event.target.value);
      showMapping();
    };
  }
  showMapping();
  status("Review the worksheet and column mappings");
}

function columnName(index) {
  let name = "";
  for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) {
    name = String.fromCharCode(65 + (number - 1) % 26) + name;
  }
  return name;
}

function nameFor(extension) {
  const name = project.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim().replace(/[. ]+$/, "");
  return `${name || "Engineering skill tree"}.${extension}`;
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function pngBlob(image) {
  const url = URL.createObjectURL(new Blob([image.markup], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const source = new Image();
    source.src = url;
    await source.decode();
    const scale = Math.min(3, 12000 / Math.max(image.width, image.height),
      Math.sqrt(50_000_000 / (image.width * image.height)));
    if (scale < 0.1) throw new Error("This graph is too large for PNG. Export it as SVG.");
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(image.width * scale));
    canvas.height = Math.max(1, Math.floor(image.height * scale));
    canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob(blob =>
      blob ? resolve(blob) : reject(new Error("PNG creation failed. Try exporting as SVG.")), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function runExport(kind) {
  $("exportMenu").open = false;
  if (!project.modules.length) throw new Error("Add at least one module before exporting.");
  status("Preparing export…");
  let blob;
  let extension = { excel: "xlsx", powerpoint: "pptx" }[kind] || kind;
  if (kind === "svg" || kind === "png") {
    const image = svgExport(project);
    blob = kind === "svg" ? new Blob([image.markup], { type: "image/svg+xml;charset=utf-8" }) : await pngBlob(image);
  } else {
    blob = await request(`/api/${kind}`, kind === "powerpoint" ? exportGeometry(project) : project, true);
  }
  download(blob, nameFor(extension));
  status(`${extension.toUpperCase()} export ready`);
}

function showError(error) {
  status(error.message);
  openDialog("Operation could not be completed", `<p>${h(error.message)}</p><div class="form-actions"><button class="primary" data-close>Close</button></div>`);
}

$("newProject").onclick = () => {
  if (!mayDiscard()) return;
  openDialog("New programme", `<form>${field("Programme name", input("name", "", "required maxlength=150"))}
    <p class="error" role="alert" hidden></p><div class="form-actions"><button class="primary">Create programme</button><button type="button" data-close>Cancel</button></div></form>`,
  form => {
    const name = new FormData(form).get("name").trim();
    if (!name) throw new Error("Enter a programme name.");
    setProject(newProject(name), "New programme created");
    saved = "";
    render();
    dialog.close();
  });
};

$("renameProject").onclick = () => openDialog("Rename programme", `<form>${field("Programme name", input("name", project.name, "required maxlength=150"))}
  <p class="error" role="alert" hidden></p><div class="form-actions"><button class="primary">Rename</button><button type="button" data-close>Cancel</button></div></form>`,
form => {
  const name = new FormData(form).get("name").trim();
  if (!name) throw new Error("Enter a programme name.");
  change(next => { next.name = name; }, "Programme renamed");
  dialog.close();
});

$("openProject").onclick = () => { if (mayDiscard()) $("projectFile").click(); };
$("projectFile").onchange = async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    setProject(JSON.parse(await file.text()), "Project opened");
  } catch (error) {
    showError(error instanceof SyntaxError ? new Error("This file does not contain valid project JSON.") : error);
  }
};
$("saveProject").onclick = () => {
  if (draft || editingRow) {
    showError(new Error("Apply or cancel the open module or connection edits before saving."));
    return;
  }
  download(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), nameFor("json"));
  saved = JSON.stringify(project);
  render();
  status("Project saved to your browser downloads");
};
$("importExcel").onclick = () => $("excelFile").click();
$("emptyGraph").onclick = event => { if (event.target.closest("[data-empty-import]")) $("excelFile").click(); };
$("excelFile").onchange = event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (file) startImport(file).catch(showError);
};
$("exportMenu").onclick = event => {
  const kind = event.target.closest("[data-export]")?.dataset.export;
  if (kind) runExport(kind).catch(showError);
};
document.addEventListener("click", event => {
  if (!$("exportMenu").contains(event.target)) $("exportMenu").open = false;
});

$("undo").onclick = () => undo();
$("redo").onclick = () => undo(true);
$("autoLayout").onclick = () => {
  change(next => { next.settings.mode = "automatic"; }, "Automatic layout applied");
  if (currentView === "graph") fit(true);
};
$("layoutPicker").onchange = event => {
  const layout = event.target.value;
  change(next => { next.settings.layout = layout; }, layout === "radial" ? "Semicircle layout" : "Vertical layout");
  if (currentView === "graph") fit(true);
};
$("addStream").onclick = () => editStream();
$("addModule").onclick = () => {
  if (draft && !confirm("Discard unapplied module or connection edits?")) return;
  openDialog("Add a module", moduleForm(emptyModule(), false), form => {
    submitModule(form);
    dialog.close();
  });
};
$("addConnection").onclick = () => {
  if (draft && !confirm("Discard unapplied module or connection edits?")) return;
  openDialog("Add a connection", edgeForm({ from: currentModule || "", to: "", type: "progression" }, false), form => {
    submitEdge(form);
    dialog.close();
  });
};

document.querySelector(".tabs").onclick = event => {
  const view = event.target.closest("[data-view]")?.dataset.view;
  if (!view || view === currentView) return;
  if (editingRow && !confirm("Discard unsaved row edits?")) return;
  editingRow = null;
  currentView = view;
  tableQuery = "";
  render();
};

$("streamList").onchange = event => {
  const index = event.target.dataset.streamShow;
  if (index === undefined) return;
  const name = project.streams[index].name;
  change(next => {
    const hidden = next.settings.hiddenStreams.filter(item => item !== name);
    next.settings.hiddenStreams = event.target.checked ? hidden : [...hidden, name];
  });
};
$("streamList").onclick = event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.streamEdit !== undefined) {
    if (draft) return showError(new Error("Apply or cancel the open edits before changing the stream list."));
    editStream(Number(button.dataset.streamEdit));
  }
  if (button.dataset.streamHighlight !== undefined) {
    const name = project.streams[button.dataset.streamHighlight].name;
    change(next => {
      next.settings.highlight = next.settings.highlight === name ? "" : name;
      if (next.settings.highlight) next.settings.hiddenStreams = next.settings.hiddenStreams.filter(item => item !== name);
    });
  }
};

$("displaySettings").onchange = event => {
  const { setting } = event.target.dataset;
  advanced = $("displaySettings").querySelector("details").open;
  change(next => {
    if (Object.hasOwn(edgeTypes, setting)) {
      const hidden = next.settings.hiddenEdges.filter(item => item !== setting);
      next.settings.hiddenEdges = event.target.checked ? hidden : [...hidden, setting];
    } else if (setting === "mode") next.settings.mode = event.target.checked ? "manual" : "automatic";
    else if (event.target.type === "range") next.settings[setting] = Number(event.target.value);
    else next.settings[setting] = event.target.checked;
  });
};
$("displaySettings").addEventListener("toggle", event => {
  if (event.target.tagName === "DETAILS") advanced = event.target.open;
}, true);

inspector.oninput = () => { draft = true; };
inspector.onsubmit = event => {
  event.preventDefault();
  try {
    if (currentModule) submitModule(event.target, project.modules.find(module => module.code === currentModule));
    else if (currentEdge) submitEdge(event.target, currentEdge);
  } catch (error) {
    formError(event.target, error);
  }
};
inspector.onclick = event => {
  const streamEdit = event.target.closest("[data-module-stream-edit]");
  if (streamEdit) editStream(Number(streamEdit.dataset.moduleStreamEdit), true);
  if (event.target.closest("[data-module-stream-add]")) editStream(undefined, true);
  if (event.target.closest("[data-clear-selection]")) choose(null);
  const edge = event.target.closest("[data-select-edge]")?.dataset.selectEdge;
  if (edge) choose(null, project.edges.find(item => edgeKey(item) === edge));
  if (event.target.closest("[data-delete-module]") && confirm(`Delete ${currentModule} and its connections?`)) {
    draft = false;
    change(next => removeModule(next, currentModule), "Module deleted");
  }
  if (event.target.closest("[data-delete-edge]") && confirm("Delete this connection?")) {
    draft = false;
    change(next => { next.edges = next.edges.filter(item => edgeKey(item) !== edgeKey(currentEdge)); }, "Connection deleted");
  }
};

$("tablePanel").onclick = event => {
  const { selectModule, selectEdge, rowEdit } = event.target.dataset;
  if (selectModule) choose(selectModule, null, true);
  if (selectEdge) choose(null, project.edges.find(edge => edgeKey(edge) === selectEdge), true);
  if (rowEdit && (!editingRow || confirm("Discard unsaved row edits?"))) {
    if (draft && !confirm("Discard unapplied module or connection edits?")) return;
    currentModule = currentEdge = null;
    renderInspector();
    editingRow = rowEdit;
    renderRecords();
    $("inline-module").elements.code.focus();
  }
  if (event.target.closest("[data-row-cancel]")) {
    editingRow = null;
    renderRecords();
  }
};
$("tablePanel").onsubmit = event => {
  if (event.target.id !== "inline-module") return;
  event.preventDefault();
  const module = project.modules.find(item => item.code === editingRow);
  const values = Object.fromEntries(new FormData(event.target));
  const next = copy(project);
  const modified = { ...module };
  for (const key of ["code", "title", "term", "status", "credits"]) modified[key] = values[key].trim();
  modified.code = modified.code.toUpperCase();
  modified.year = values.year === "" ? null : Number(values.year);
  try {
    replaceModule(next, modified, module.code);
    editingRow = null;
    currentModule = modified.code;
    commit(next, `${modified.code} updated`);
  } catch (error) {
    formError(event.target, error);
  }
};

$("fit").onclick = () => fit();
$("zoomIn").onclick = () => zoom(1.2);
$("zoomOut").onclick = () => zoom(1 / 1.2);
$("goToYear").onchange = event => {
  if (event.target.value === "") return;
  const year = Number(event.target.value);
  const group = graph.years.find(item => item.year === year);
  if (group) {
    fit(true);
    if (project.settings.layout === "radial") {
      const scale = Math.max(transform.scale, 0.65);
      transform = { scale, x: viewport.clientWidth / 2 - group.x * scale,
        y: viewport.clientHeight * 0.43 - group.y * scale };
    } else transform.y = 30 - group.y * transform.scale;
    paintTransform();
  }
};
viewport.addEventListener("wheel", event => {
  event.preventDefault();
  const rect = viewport.getBoundingClientRect();
  zoom(Math.exp(Math.max(-2, Math.min(2, -event.deltaY * 0.0015))), event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });

viewport.onpointerdown = event => {
  if (event.button !== 0 || drag) return;
  const code = event.target.closest("[data-node]")?.dataset.node;
  const index = event.target.closest("[data-edge]")?.dataset.edge;
  const node = graph.byCode.get(code);
  if (index !== undefined) {
    choose(null, graph.edges[Number(index)]);
    return;
  }
  if (code && currentModule !== code && !choose(code)) return;
  drag = { id: event.pointerId, node, x: event.clientX, y: event.clientY, transform: { ...transform }, start: node ? { x: node.x, y: node.y } : null };
  viewport.setPointerCapture(event.pointerId);
};

viewport.onpointermove = event => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  viewport.classList.add("dragging");
  if (drag.node) {
    drag.node.x = Math.round(drag.start.x + dx / transform.scale);
    drag.node.y = Math.round(drag.start.y + dy / transform.scale);
    graph.routes = null;
    if (!dragFrame) dragFrame = requestAnimationFrame(() => {
      dragFrame = null;
      paintGraph();
    });
  } else {
    transform.x = drag.transform.x + dx;
    transform.y = drag.transform.y + dy;
    paintTransform();
  }
};

function finishDrag(event, cancelled) {
  if (drag?.id !== event.pointerId) return;
  const finished = drag;
  drag = null;
  if (dragFrame) cancelAnimationFrame(dragFrame);
  dragFrame = null;
  viewport.classList.remove("dragging");
  if (finished.node && finished.moved) {
    if (cancelled) {
      renderGraph();
      return;
    }
    change(next => {
      next.settings.mode = "manual";
      Object.defineProperty(next[positionField(next)], finished.node.code, {
        value: { x: finished.node.x, y: finished.node.y }, enumerable: true, writable: true, configurable: true
      });
    }, `${finished.node.code} moved · Manual layout`);
  } else if (!finished.moved && !finished.node && !cancelled) choose(null);
}
viewport.onpointerup = event => finishDrag(event, false);
viewport.onpointercancel = event => finishDrag(event, true);
viewport.onkeydown = event => {
  if (!["Enter", " "].includes(event.key)) return;
  const code = event.target.closest("[data-node]")?.dataset.node;
  const edge = event.target.closest("[data-edge]")?.dataset.edge;
  if (code || edge !== undefined) event.preventDefault();
  if (code) choose(code, null, true);
  if (edge !== undefined) choose(null, graph.edges[Number(edge)], true);
};

document.addEventListener("keydown", event => {
  if (dialog.open || event.target.closest("input, textarea, select")) return;
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key === "z" || key === "y") {
    event.preventDefault();
    undo(key === "y" || event.shiftKey);
  }
  if (key === "s") {
    event.preventDefault();
    $("saveProject").click();
  }
});

window.addEventListener("beforeunload", event => {
  if (isDirty() || draft || editingRow) event.preventDefault();
});

render();
try {
  const response = await fetch("/sample.json");
  if (response.ok) setProject(await response.json(), "Sample project loaded");
} catch (error) {
  status(`Sample project unavailable. ${error.message}`);
}
