export const edgeTypes = {
  formal: { label: "Formal prerequisite", color: "#6950b6", dash: "" },
  progression: { label: "Learning progression", color: "#16766b", dash: "8 6" },
  pathway: { label: "Suggested pathway", color: "#a46016", dash: "2 6" }
};

export const palette = ["#7255d8", "#157968", "#2565b9", "#a65e18", "#aa427e", "#bb4b47", "#43752e", "#485980"];
export const defaults = {
  optional: true, labels: true, nodeSize: 216, gapX: 26, gapY: 48,
  mode: "automatic", layout: "vertical", creditSize: true, hiddenStreams: [], highlight: "", hiddenEdges: []
};
export const copy = value => structuredClone(value);
export const poolCode = status => /^(\d+)([a-z])$/i.exec(status);
export const isCore = status => /^(core|compulsory)$/i.test(status);
export const isOptional = status => /^(option|optional)$/i.test(status) || !!poolCode(status);
export const edgeKey = edge => JSON.stringify([edge.from, edge.to, edge.type]);
export const moduleFields = ["code", "title", "year", "term", "status", "credits", "streams", "requisiteNotes"];
export const emptyModule = () => ({
  code: "", title: "", year: 1, term: "T1", status: "Core", credits: "", streams: [], requisiteNotes: ""
});

export function newProject(name = "Untitled programme") {
  return { version: 1, name, modules: [], streams: [], edges: [], positions: {}, radialPositions: {},
    settings: copy(defaults), sources: [], deletedCodes: [] };
}

export const positionField = project => project.settings.layout === "radial" ? "radialPositions" : "positions";

export function uniqueEdge(project, edge) {
  return project.edges.some(item => edgeKey(item) === edgeKey(edge));
}

export function checkModule(project, module, current) {
  if (!module.code.trim() || !module.title.trim()) throw new Error("Enter a module code and title.");
  if (project.modules.some(item => item.code === module.code && item.code !== current)) {
    throw new Error(`Module code ${module.code} already exists.`);
  }
  if (module.year !== null && (!Number.isInteger(module.year) || module.year < 1 || module.year > 20)) {
    throw new Error("Enter an academic year from 1 to 20, or leave it blank.");
  }
}

export function readProject(raw) {
  if (!raw || raw.version !== 1 || typeof raw.name !== "string" ||
      !Array.isArray(raw.modules) || !Array.isArray(raw.edges) || !Array.isArray(raw.streams)) {
    throw new Error("Choose a version 1 Skill Tree project JSON file.");
  }
  const project = { ...newProject(), ...raw, settings: { ...copy(defaults), ...raw.settings } };
  if (project.streams.some(stream => !stream || typeof stream.name !== "string" || !stream.name.trim() ||
      !/^#[0-9a-f]{6}$/i.test(stream.color)) ||
      new Set(project.streams.map(stream => stream.name)).size !== project.streams.length) {
    throw new Error("The project contains invalid or duplicate streams.");
  }
  const streamNames = new Set(project.streams.map(stream => stream.name));
  const codes = new Set();
  for (const module of project.modules) {
    if (!module || ["code", "title", "term", "status", "credits", "requisiteNotes"].some(key => typeof module[key] !== "string") ||
        !Array.isArray(module.streams) || module.streams.some(name => !streamNames.has(name)) || codes.has(module.code)) {
      throw new Error("The project contains incomplete modules, duplicate codes or unknown streams.");
    }
    checkModule({ modules: [] }, module);
    codes.add(module.code);
  }
  if (project.edges.some(edge => !edge || !codes.has(edge.from) || !codes.has(edge.to) ||
      edge.from === edge.to || !Object.hasOwn(edgeTypes, edge.type)) ||
      new Set(project.edges.map(edgeKey)).size !== project.edges.length) {
    throw new Error("The project contains invalid or duplicate connections.");
  }
  const { settings } = project;
  const invalidPositions = [project.positions, project.radialPositions].some(positions =>
    !positions || typeof positions !== "object" || Array.isArray(positions) ||
    Object.values(positions).some(position => !position || ![position.x, position.y].every(n => Number.isFinite(n) && Math.abs(n) <= 100000)));
  if (invalidPositions || !Array.isArray(project.sources) ||
      !Array.isArray(project.deletedCodes) ||
      !["manual", "automatic"].includes(settings.mode) ||
      !["vertical", "radial"].includes(settings.layout) || typeof settings.creditSize !== "boolean" ||
      !Array.isArray(settings.hiddenEdges) || !Array.isArray(settings.hiddenStreams) ||
      !["nodeSize", "gapX", "gapY"].every(key => Number.isFinite(settings[key]) && settings[key] >= 10 && settings[key] <= 500)) {
    throw new Error("The project's display settings or module positions are invalid.");
  }
  return project;
}

export function replaceModule(project, module, oldCode) {
  checkModule(project, module, oldCode);
  const index = project.modules.findIndex(item => item.code === oldCode);
  if (index < 0) {
    project.modules.push(module);
    project.deletedCodes = project.deletedCodes.filter(code => code !== module.code);
    return;
  }
  project.modules[index] = module;
  if (oldCode === module.code) return;
  if (!project.deletedCodes.includes(oldCode)) project.deletedCodes.push(oldCode);
  for (const field of ["positions", "radialPositions"]) {
    if (Object.hasOwn(project[field], oldCode)) {
      project[field] = Object.fromEntries(Object.entries(project[field]).map(([code, position]) =>
        [code === oldCode ? module.code : code, position]));
    }
  }
  for (const edge of project.edges) {
    if (edge.from === oldCode) edge.from = module.code;
    if (edge.to === oldCode) edge.to = module.code;
  }
}

export function removeModule(project, code) {
  project.modules = project.modules.filter(module => module.code !== code);
  project.edges = project.edges.filter(edge => edge.from !== code && edge.to !== code);
  delete project.positions[code];
  delete project.radialPositions[code];
  if (!project.deletedCodes.includes(code)) project.deletedCodes.push(code);
}

export function setPrerequisites(project, code, codes) {
  const byCode = new Set(project.modules.map(module => module.code));
  const invalid = codes.filter(source => source === code || !byCode.has(source));
  if (invalid.length) throw new Error(`Invalid prerequisite for ${code}: ${invalid.join(", ")}.`);
  project.edges = project.edges.filter(edge => edge.to !== code || edge.type !== "formal");
  for (const source of new Set(codes)) project.edges.push({ from: source, to: code, type: "formal" });
}

export function applyImport(project, result, fields, refreshing) {
  const summary = { added: 0, updated: 0, kept: 0, removed: 0, conflicts: [] };
  const added = new Set();
  const academic = ["title", "year", "term", "status", "credits", "streams", "requisiteNotes"];
  const activeFields = academic.filter(key => {
    const aliases = { year: ["year", "level"], requisiteNotes: ["requisites"] };
    return (aliases[key] || [key]).some(field => fields[field] != null);
  });
  const baselines = new Map(project.modules.map(module => [module.code, module.imported]));
  const required = new Set();
  for (const module of result.modules) {
    const snapshot = Object.fromEntries(academic.map(key => [key, copy(module[key])]));
    const current = project.modules.find(item => item.code === module.code);
    if (!current) {
      if (refreshing && project.deletedCodes.includes(module.code)) {
        summary.removed++;
        continue;
      }
      project.modules.push({ ...module, imported: snapshot });
      added.add(module.code);
      module.streams.forEach(name => required.add(name));
      summary.added++;
      continue;
    }
    const baseline = baselines.get(module.code);
    let changed = false;
    const conflicts = [];
    for (const key of activeFields) {
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      if (same(current[key], snapshot[key])) continue;
      if (!baseline || !same(current[key], baseline[key])) {
        if (!baseline || !same(baseline[key], snapshot[key])) conflicts.push(key);
        continue;
      }
      current[key] = copy(snapshot[key]);
      changed = true;
    }
    current.streams.forEach(name => required.add(name));
    if (baseline) {
      for (const key of activeFields) {
        if (!conflicts.includes(key)) baseline[key] = snapshot[key];
      }
    }
    if (conflicts.length) summary.conflicts.push(`${module.code}: kept edited ${conflicts.join(", ")}.`);
    summary[changed ? "updated" : "kept"]++;
  }
  for (const stream of result.streams) {
    if (required.has(stream.name) && !project.streams.some(item => item.name === stream.name)) {
      project.streams.push({ ...stream, color: project.streams.some(item => item.color === stream.color)
        ? palette[project.streams.length % palette.length] : stream.color });
    }
  }
  const codes = new Set(project.modules.map(module => module.code));
  for (const edge of result.edges) {
    if (added.has(edge.to) && codes.has(edge.from) && !uniqueEdge(project, edge)) project.edges.push(edge);
  }
  project.sources.push(result.source);
  return summary;
}

export function filterModules(project) {
  const { hiddenStreams, optional } = project.settings;
  return project.modules.filter(module => (optional || !isOptional(module.status)) &&
    (!module.streams.length || module.streams.some(name => !hiddenStreams.includes(name))));
}
