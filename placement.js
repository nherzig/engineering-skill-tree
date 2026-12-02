const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const fullYear = /^(?:t(?:erm)?\s*1\s*\+\s*t(?:erm)?\s*2|full year|year[- ]long)$/i;
const numberedTerm = /^(?:t(?:erm)?|s(?:emester)?)?\s*(\d+)$/i;
const minimumWidth = width => Math.max(150, Math.round(width * 0.68));

function creditsOf(module) {
  return /^\d+(?:\.\d+)?$/.test(module.credits) ? Number(module.credits) : null;
}

function cardWidth(module, settings, normalHeight, height = normalHeight) {
  const { nodeSize, creditSize } = settings;
  const credits = creditsOf(module);
  if (!creditSize || credits === null) return nodeSize;
  const width = nodeSize * (credits / 15) * (normalHeight / height);
  return Math.round(Math.max(minimumWidth(nodeSize), Math.min(nodeSize * 5, width)));
}

function text(x, y, value, size = 12, align = "start") {
  return { kind: "text", x, y, text: value, size, align };
}

function yearLabel(year) {
  return year ? `Year ${year}` : "Year unassigned";
}

function groupModules(modules) {
  const years = new Map();
  for (const module of modules) {
    const year = module.year || 0;
    if (!years.has(year)) years.set(year, { year, terms: new Map(), spanning: [] });
    const group = years.get(year);
    if (fullYear.test(module.term)) {
      group.spanning.push(module);
      continue;
    }
    const number = module.term.match(numberedTerm);
    const key = number ? Number(number[1]) : module.term;
    if (!group.terms.has(key)) group.terms.set(key, []);
    group.terms.get(key).push(module);
  }
  for (const group of years.values()) {
    if (group.spanning.length) {
      for (const key of [1, 2]) {
        if (!group.terms.has(key)) group.terms.set(key, []);
      }
    }
    group.tracks = Array.from(group.terms, ([key, cards]) => ({
      key, label: typeof key === "number" ? `Term ${key}` : key || "Term unassigned", cards
    })).sort((a, b) => {
      const rank = key => typeof key === "number" ? key : key ? 1.5 : -1;
      return rank(a.key) - rank(b.key) || collator.compare(a.label, b.label);
    });
  }
  return Array.from(years.values());
}

function placeSpanning(cards, left, top, height, normalHeight, settings, put) {
  let x = left;
  for (const module of cards) {
    const width = cardWidth(module, settings, normalHeight, height);
    put(module, x, top, width, height);
    x += width + settings.gapX;
  }
  return x - settings.gapX;
}

function vertical(groups, height, settings, put) {
  const { nodeSize, labels, gapX, gapY } = settings;
  const guides = [], years = [];
  const columns = Math.min(6, Math.max(1, ...groups.flatMap(group => group.tracks.map(track => track.cards.length))));
  const cell = Math.max(nodeSize, ...groups.flatMap(group => group.tracks.flatMap(track =>
    track.cards.map(module => cardWidth(module, settings, height)))));
  const left = labels ? 174 : 30;
  const gridRight = left + (cell + gapX) * columns - gapX;
  let y = 35;
  for (const group of groups.sort((a, b) => b.year - a.year)) {
    const top = y;
    years.push({ year: group.year, x: left, y: top });
    guides.push(text(27, top + 11, yearLabel(group.year), 18));
    const ranges = new Map();
    const termLines = [];
    const spanningLeft = gridRight + gapX + 18;
    for (const { key, label, cards } of [...group.tracks].reverse()) {
      termLines.push(y - 15);
      guides.push(text(27, y + (y === top ? 32 : 15), label));
      const perRow = Math.ceil(cards.length / Math.max(1, Math.ceil(cards.length / columns))) || 1;
      const startY = y;
      for (let start = 0; start < Math.max(1, cards.length); start += perRow) {
        const row = cards.slice(start, start + perRow);
        let previous = -1;
        row.forEach((module, index) => {
          const ideal = module.branch === null ? Math.floor((columns - row.length) / 2) + index
            : Math.round(module.branch * (columns - 1));
          const column = Math.min(columns - row.length + index, Math.max(previous + 1, ideal));
          previous = column;
          const width = cardWidth(module, settings, height);
          put(module, left + column * (cell + gapX) + (cell - width) / 2, y, width, height);
        });
        y += height + (start + perRow >= cards.length ? gapY : Math.round(gapY * 0.65));
      }
      ranges.set(key, { top: startY, bottom: y - gapY });
    }
    let right = gridRight;
    if (group.spanning.length) {
      const top = ranges.get(2).top;
      const span = ranges.get(1).bottom - top;
      right = placeSpanning(group.spanning, spanningLeft, top, span, height, settings, put);
    }
    guides.push(...termLines.map((line, index) => ({
      kind: "line", x: 20, y: line, endX: (index ? gridRight : right) + 18, strong: index === 0
    })));
    y += 58;
  }
  return { guides, years };
}

function radial(groups, height, settings, put) {
  const { nodeSize, gapX, gapY } = settings;
  const guides = [], years = [];
  const placed = [];
  const place = (module, x, y, width, cardHeight) => {
    placed.push({ x, y, width, height: cardHeight });
    put(module, x, y, width, cardHeight);
  };
  const near = (a, b) => a.x < b.x + b.width + 16 && b.x < a.x + a.width + 16 &&
    a.y < b.y + b.height + 16 && b.y < a.y + a.height + 16;
  let previousRadius = 0;
  for (const group of groups.sort((a, b) => (a.year || 21) - (b.year || 21))) {
    const tracks = [];
    const spanningCount = group.spanning.length;
    // Reserve the apex for full-year cards. The term cards occupy both sides of that corridor.
    const shortestFullYear = 2 * height + gapY * 0.3 - 1;
    const centerWidth = group.spanning.reduce((sum, module) =>
      sum + cardWidth(module, settings, height, shortestFullYear) + gapX, 0);
    for (const track of group.tracks) {
      const { cards } = track;
      const maxWidth = Math.max(nodeSize, ...cards.map(module => cardWidth(module, settings, height)));
      const extent = Math.hypot(maxWidth, height) / 2;
      const step = 2 * extent + Math.min(24, gapX);
      const sideMargin = centerWidth / 2 + maxWidth / 2 + 16;
      let radius = Math.max(previousRadius + height + gapY * 0.3, extent + 36);
      if (spanningCount) radius = Math.max(radius, sideMargin + 50);
      const end = 0.12;
      const available = () => spanningCount ? Math.acos(sideMargin / radius) - end : Math.PI - 2 * end;
      const slots = spanningCount ? Math.ceil(cards.length / 2) : cards.length;
      const angleStep = () => 2 * Math.asin(Math.min(1, step / (2 * radius)));
      while (available() < Math.max(0, slots - 1) * angleStep()) radius *= 1.12;
      const distribute = (list, low, high) => {
        const angles = list.length < 2 ? 0 : (high - low) / (list.length - 1);
        return list.map((module, index) => {
          const angle = list.length === 1 ? (low + high) / 2 : high - index * angles;
          const width = cardWidth(module, settings, height);
          return { module, x: Math.round(radius * Math.cos(angle) - width / 2),
            y: Math.round(-radius * Math.sin(angle) - height / 2), width, height };
        });
      };
      let band;
      do {
        if (spanningCount) {
          const count = Math.ceil(cards.length / 2);
          const upper = Math.acos(sideMargin / radius);
          band = [...distribute(cards.slice(0, count), Math.PI - upper, Math.PI - end),
            ...distribute(cards.slice(count), end, upper)];
        } else band = distribute(cards, end, Math.PI - end);
        if (!band.some((card, index) => placed.some(other => near(card, other)) ||
            band.slice(0, index).some(other => near(card, other)))) break;
        radius += 14;
      } while (true);
      band.forEach(card => place(card.module, card.x, card.y, card.width, card.height));
      previousRadius = radius;
      const outer = radius + height / 2 + gapY * 0.12;
      tracks.push({ ...track, radius });
      guides.push({ kind: "arc", radius: outer, strong: track === group.tracks.at(-1) });
      guides.push(text(-radius, 55, track.label, 27, "middle"));
    }
    if (spanningCount) {
      const term1 = tracks.find(track => track.key === 1);
      const term2 = tracks.find(track => track.key === 2);
      const top = Math.round(-term2.radius - height / 2);
      const span = Math.round(-term1.radius + height / 2 - top);
      const width = group.spanning.reduce((sum, module) =>
        sum + cardWidth(module, settings, height, span) + gapX, -gapX);
      placeSpanning(group.spanning, -width / 2, top, span, height, settings, place);
    }
    if (tracks.length) {
      const radius = (tracks[0].radius + tracks.at(-1).radius) / 2;
      years.push({ year: group.year, x: 0, y: -radius });
      guides.push(text(radius, 55, yearLabel(group.year), 42, "middle"));
    }
    previousRadius += gapY * 0.35;
  }
  return { guides, years };
}

export function placeModules(modules, height, settings, put) {
  const groups = groupModules(modules);
  return settings.layout === "radial" ? radial(groups, height, settings, put) : vertical(groups, height, settings, put);
}

export function readableWidth(settings) {
  return settings.creditSize ? minimumWidth(settings.nodeSize) : settings.nodeSize;
}
