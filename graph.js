import { edgeTypes, filterModules, isCore, poolCode, positionField } from "./model.js";
import { placeModules, readableWidth } from "./placement.js";
import { routeConnections } from "./routing.js";

const paper = "#f9f8fd";
const font = "Segoe UI, Arial, sans-serif";
const measure = document.createElement("canvas").getContext("2d");
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const labelSpace = 104;
const xml = value => String(value).replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[character]));

function wrap(value, width) {
  measure.font = "600 14px Segoe UI, Arial";
  const lines = [];
  let line = "";
  for (const word of value.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure.measureText(candidate).width <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const letter of word) {
      if (measure.measureText(line + letter).width > width && line) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function mix(color, amount) {
  return "#" + color.slice(1).match(/../g).map(channel =>
    Math.round(255 + (parseInt(channel, 16) - 255) * amount).toString(16).padStart(2, "0")
  ).join("");
}

function styleFor(module, streamMap) {
  return module.streams.map(name => streamMap.get(name)).filter(Boolean);
}

export function layout(project, full = false) {
  const { settings } = project;
  const { labels, mode } = settings;
  const displayed = full ? project.modules : filterModules(project);
  const visible = new Set(displayed.map(module => module.code));
  const streamMap = new Map(project.streams.map(stream => [stream.name, stream.color]));
  const streamIndex = new Map(project.streams.map((stream, index) => [stream.name, index]));
  const width = readableWidth(settings);
  const height = Math.max(78, ...project.modules.map(module => 44 + wrap(module.title, width - 28).length * 17));
  const modules = project.modules.map(module => ({
    ...module,
    branch: module.streams.length ? module.streams.reduce((sum, name) => sum + (streamIndex.get(name) ?? 0), 0) /
      (module.streams.length * Math.max(1, project.streams.length - 1)) : null
  })).sort((a, b) => (a.branch ?? 0.5) - (b.branch ?? 0.5) ||
    Number(isCore(b.status)) - Number(isCore(a.status)) || collator.compare(a.code, b.code));
  const nodes = [];
  const positions = project[positionField(project)];
  const { guides, years } = placeModules(modules, height, settings, (module, x, y, width, cardHeight) => {
    if (!visible.has(module.code)) return;
    const manual = mode === "manual" && Object.hasOwn(positions, module.code) && positions[module.code];
    nodes.push({ ...module, x: manual ? manual.x : x, y: manual ? manual.y : y, width, height: cardHeight,
      lines: wrap(module.title, width - 28), colors: styleFor(module, streamMap), spansTerms: cardHeight > height });
  });
  const byCode = new Map(nodes.map(node => [node.code, node]));
  const edges = project.edges.filter(edge => byCode.has(edge.from) && byCode.has(edge.to) &&
    (full || !settings.hiddenEdges.includes(edge.type)));
  const arcs = labels ? guides.filter(guide => guide.kind === "arc") : [];
  const arcRadius = Math.max(0, ...arcs.map(arc => arc.radius));
  const bounds = {
    x: Math.min(0, arcRadius ? -arcRadius - 36 : 0, ...nodes.map(node => node.x - 36)),
    y: Math.min(0, arcRadius ? -arcRadius - 36 : 0, ...nodes.map(node => node.y - 36)),
    right: Math.max(settings.layout === "radial" ? 0 : 650, arcRadius + 36,
      ...(labels ? guides.filter(guide => guide.kind === "line").map(guide => guide.endX + 30) : []),
      ...nodes.map(node => node.x + node.width + 36)),
    bottom: Math.max(80, ...nodes.map(node => node.y + node.height + 36))
  };
  return { nodes, byCode, edges, years, guides, bounds, labels, streams: project.streams, name: project.name };
}

function guidesMarkup(graph) {
  if (!graph.labels) return "";
  const strokes = graph.guides.filter(guide => guide.kind !== "text").map(guide => {
    const path = guide.kind === "line" ? `M ${guide.x} ${guide.y} H ${guide.endX}`
      : `M ${-guide.radius} 0 A ${guide.radius} ${guide.radius} 0 0 1 ${guide.radius} 0`;
    const width = (guide.strong ? 1.6 : 1) * (guide.kind === "arc" ? 2 : 1);
    return `<path d="${path}" fill="none" stroke="${guide.strong ? "#c9bbdf" : "#e3dcef"}" stroke-width="${width}"/>`;
  }).join("");
  const text = graph.guides.filter(guide => guide.kind === "text").map(guide =>
    `<text x="${guide.x}" y="${guide.y}" text-anchor="${guide.align}" font-size="${guide.size}" font-weight="${guide.size > 12 ? 700 : 600}" fill="${guide.size > 12 ? "#342455" : "#64577d"}">${xml(guide.text)}</text>`
  ).join("");
  return strokes + text;
}

export function defs() {
  const markers = Object.entries(edgeTypes).map(([type, style]) =>
    `<marker id="arrow-${type}" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M 0 0 L 8 4 L 0 8 z" fill="${style.color}"/></marker>`
  ).join("");
  return `<defs>${markers}<pattern id="grid" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#dcd6eb"/></pattern></defs>`;
}

export function drawGraph(graph, options = {}) {
  const { selected, edgeSelected, highlight, interactive = false } = options;
  const rows = guidesMarkup(graph);
  const routes = graph.routes ??= routeConnections(graph.nodes, graph.byCode, graph.edges);
  const edges = routes.map((edge, index) => {
    const from = graph.byCode.get(edge.from);
    const to = graph.byCode.get(edge.to);
    const style = edgeTypes[edge.type];
    const active = edgeSelected?.from === edge.from && edgeSelected?.to === edge.to && edgeSelected?.type === edge.type;
    const dim = highlight && (!from.streams.includes(highlight) || !to.streams.includes(highlight));
    return `<g ${interactive ? `data-edge="${index}" role="button" tabindex="0" aria-label="${xml(`${from.code} to ${to.code}, ${style.label}`)}"` : ""} opacity="${dim ? 0.22 : 1}"><title>${xml(`${from.code} → ${to.code} · ${style.label}`)}</title>
      ${interactive ? `<path d="${edge.path}" fill="none" stroke="transparent" stroke-width="14"/>` : ""}
      <path d="${edge.path}" fill="none" stroke="${style.color}" stroke-width="${active ? 3.8 : 2}" stroke-dasharray="${style.dash}" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#arrow-${edge.type})"/></g>`;
  }).join("");
  const nodes = graph.nodes.map((node, index) => {
    const { x, y, width, height, colors } = node;
    const main = colors[0] || "#786c91";
    const pattern = colors.length > 1 ? `node-fill-${index}` : "";
    const g = colors.length > 1 ? `<defs><linearGradient id="${pattern}">${colors.map((color, i) =>
      `<stop offset="${i / colors.length}" stop-color="${mix(color, 0.13)}"/><stop offset="${(i + 1) / colors.length}" stop-color="${mix(color, 0.13)}"/>`
    ).join("")}</linearGradient></defs>` : "";
    const badge = poolCode(node.status) ? ` · ${node.status}` : "";
    const cardTop = node.spansTerms ? Math.max(0, (height - 60 - node.lines.length * 17) / 2) : 0;
    const creditLabel = /^\d+(?:\.\d+)?$/.test(node.credits) ? `${node.credits} cr` : "";
    const dim = highlight && !node.streams.includes(highlight);
    const active = selected === node.code;
    const accessible = xml(`${node.code}, ${node.title}, ${node.status || "unclassified"}${creditLabel ? `, ${node.credits} credits` : ""}`);
    return `<g transform="translate(${x} ${y})" ${interactive ? `data-node="${xml(node.code)}" role="button" tabindex="0" aria-label="${accessible}"` : ""} opacity="${dim && !active ? 0.27 : 1}">
      <title>${accessible}</title>${g}
      ${active ? `<rect x="-4" y="-4" width="${width + 8}" height="${height + 8}" rx="14" fill="none" stroke="#7552d2" stroke-width="2"/>` : ""}
      <rect width="${width}" height="${height}" rx="10" fill="${pattern ? `url(#${pattern})` : mix(main, colors.length ? 0.11 : 0.035)}" stroke="${mix(main, 0.86)}" stroke-width="1.5" stroke-dasharray="${isCore(node.status) ? "" : "6 4"}"/>
      ${colors.map((color, i) => `<rect x="${13 + i * (width - 26) / colors.length}" y="${height - 10}" width="${(width - 26) / colors.length}" height="3" rx="1.5" fill="${color}"/>`).join("")}
      <text x="14" y="${cardTop + 21}" font-size="11" font-weight="700" letter-spacing="0.8" fill="#4d3d6c">${xml(node.code + badge)}</text>
      ${creditLabel ? `<text x="${width - 13}" y="${cardTop + 21}" text-anchor="end" font-size="10" font-weight="600" fill="#625475">${xml(creditLabel)}</text>` : ""}
      <text x="14" y="${cardTop + 41}" font-size="14" font-weight="600" fill="#211833">${node.lines.map((line, i) =>
        `<tspan x="14" dy="${i === 0 ? 0 : 17}">${xml(line)}</tspan>`).join("")}</text>
      ${node.spansTerms ? `<text x="14" y="${cardTop + 49 + node.lines.length * 17}" font-size="11" font-weight="600" fill="#625475">T1 + T2</text>` : ""}</g>`;
  }).join("");
  return `<g font-family="${font}">${rows}${edges}${nodes}</g>`;
}

function legendItems(graph) {
  return [
    ...Object.values(edgeTypes).map(style => ({ ...style, kind: "edge" })),
    { label: "Core", kind: "node", color: "#786c91", dash: "" },
    { label: "Optional / option pool", kind: "node", color: "#786c91", dash: "4 3" },
    ...graph.streams.map(stream => ({ ...stream, label: stream.name, kind: "stream" }))
  ];
}

export function exportGeometry(project) {
  const graph = layout(project, true);
  const items = legendItems(graph);
  const width = Math.max(650, graph.bounds.right - graph.bounds.x);
  const left = graph.bounds.x + 28;
  const legend = [];
  let x = left;
  let y = graph.bounds.bottom + 35;
  measure.font = "600 13px Segoe UI, Arial";
  for (const item of items) {
    const length = Math.min(width - 60, measure.measureText(item.label).width + 54);
    if (x + length > left + width - 55) {
      x = left;
      y += 26;
    }
    legend.push({ ...item, x, y });
    x += length;
  }
  const bounds = { x: graph.bounds.x, y: graph.bounds.y - labelSpace, width, height: y + 28 - graph.bounds.y + labelSpace };
  return {
    ...graph, bounds, legend, heading: { x: left, y: graph.bounds.y - 50 },
    edges: routeConnections(graph.nodes, graph.byCode, graph.edges)
  };
}

export function svgExport(project) {
  const graph = exportGeometry(project);
  const { x, y, width, height } = graph.bounds;
  const legend = graph.legend.map(item => {
    const symbol = item.kind === "edge"
      ? `<path d="M ${item.x} ${item.y - 4} h 23" stroke="${item.color}" stroke-width="2" stroke-dasharray="${item.dash}" stroke-linecap="round"/>`
      : `<rect x="${item.x}" y="${item.y - 13}" width="22" height="13" rx="3" fill="${item.kind === "stream" ? item.color : "white"}" stroke="${item.color}" stroke-dasharray="${item.dash || ""}"/>`;
    return `${symbol}<text x="${item.x + 31}" y="${item.y}" font-size="13" fill="#403456">${xml(item.label)}</text>`;
  }).join("");
  return { width, height, markup: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}" role="img">
    <title>${xml(project.name)} · Engineering skill tree</title>${defs()}
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${paper}"/>
    <g font-family="${font}"><text x="${graph.heading.x}" y="${graph.heading.y}" fill="#211833" font-weight="700" font-size="30">${xml(project.name)}</text>${legend}</g>
    ${drawGraph(graph)}</svg>` };
}
