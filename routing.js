const clearance = 12;
const epsilon = 0.001;
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

function crosses(a, b, box) {
  if (Math.max(a.x, b.x) <= box.left || Math.min(a.x, b.x) >= box.right ||
      Math.max(a.y, b.y) <= box.top || Math.min(a.y, b.y) >= box.bottom) return false;
  let entry = 0;
  let exit = 1;
  for (const [start, end, low, high] of [
    [a.x, b.x, box.left + epsilon, box.right - epsilon],
    [a.y, b.y, box.top + epsilon, box.bottom - epsilon]
  ]) {
    const delta = end - start;
    if (!delta) {
      if (start < low || start > high) return false;
    } else {
      const first = (low - start) / delta;
      const last = (high - start) / delta;
      entry = Math.max(entry, Math.min(first, last));
      exit = Math.min(exit, Math.max(first, last));
      if (entry > exit) return false;
    }
  }
  return true;
}

function ports(node, padding, target) {
  const { x, y, width, height } = node;
  const midX = x + width / 2;
  const midY = y + height / 2;
  const arrowGap = target ? 3 : 0;
  return [
    { x: midX, y: y - padding, end: { x: midX, y: y - arrowGap } },
    { x: midX, y: y + height + padding, end: { x: midX, y: y + height + arrowGap } },
    { x: x - padding, y: midY, end: { x: x - arrowGap, y: midY } },
    { x: x + width + padding, y: midY, end: { x: x + width + arrowGap, y: midY } }
  ];
}

function router(nodes, padding) {
  const boxes = nodes.map(node => ({
    code: node.code, left: node.x - padding, top: node.y - padding,
    right: node.x + node.width + padding, bottom: node.y + node.height + padding
  }));
  const clear = (a, b) => !boxes.some(box => crosses(a, b, box));
  const viable = (node, target) => ports(node, padding, target).filter(port =>
    !boxes.some(box => box.code !== node.code && crosses(port, port.end, box)));
  let corners;
  let links;

  function prepareCorners() {
    const candidates = boxes.flatMap(box => [
      { x: box.left, y: box.top }, { x: box.right, y: box.top },
      { x: box.left, y: box.bottom }, { x: box.right, y: box.bottom }
    ]);
    corners = candidates.filter(point => !boxes.some(box => point.x > box.left && point.x < box.right &&
      point.y > box.top && point.y < box.bottom));
    links = corners.map(() => []);
    corners.forEach((point, index) => {
      for (let next = index + 1; next < corners.length; next++) {
        if (!clear(point, corners[next])) continue;
        const weight = distance(point, corners[next]);
        links[index].push([next, weight]);
        links[next].push([index, weight]);
      }
    });
  }

  return (from, to) => {
    const starts = viable(from, false);
    const ends = viable(to, true);
    if (!starts.length || !ends.length) return null;
    const direct = starts.flatMap(start => ends.filter(end => clear(start, end))
      .map(end => ({ start, end, weight: distance(start, end) }))).sort((a, b) => a.weight - b.weight)[0];
    if (direct) return [direct.start.end, direct.start, direct.end, direct.end.end];

    if (!corners) prepareCorners();
    const cost = corners.map(() => Infinity);
    const parent = corners.map(() => null);
    const visited = new Set();
    const destinations = corners.map(corner => ends.filter(end => clear(corner, end))
      .sort((a, b) => distance(corner, a) - distance(corner, b))[0]);
    for (const [index, corner] of corners.entries()) {
      for (const start of starts) {
        const weight = distance(start, corner);
        if (weight < cost[index] && clear(start, corner)) {
          cost[index] = weight;
          parent[index] = start;
        }
      }
    }
    let best = Infinity;
    let arrival = -1;
    while (true) {
      let index = -1;
      let minimum = best;
      for (let next = 0; next < corners.length; next++) {
        if (!visited.has(next) && cost[next] < minimum) {
          minimum = cost[next];
          index = next;
        }
      }
      if (index === -1) break;
      visited.add(index);
      const end = destinations[index];
      if (end && minimum + distance(corners[index], end) < best) {
        best = minimum + distance(corners[index], end);
        arrival = index;
      }
      for (const [next, weight] of links[index]) {
        if (minimum + weight + 4 < cost[next]) {
          cost[next] = minimum + weight + 4;
          parent[next] = index;
        }
      }
    }
    if (arrival < 0) return null;
    const end = destinations[arrival];
    const points = [end.end, end];
    let step = arrival;
    while (typeof step === "number") {
      points.push(corners[step]);
      step = parent[step];
    }
    points.push(step, step.end);
    return points.reverse();
  };
}

export function routeConnections(nodes, byCode, edges) {
  const route = router(nodes, clearance);
  let tight;
  return edges.map(edge => {
    const from = byCode.get(edge.from);
    const to = byCode.get(edge.to);
    let points = route(from, to);
    if (!points) {
      tight ??= router(nodes, 4);
      points = tight(from, to);
    }
    if (!points) {
      const pairs = ports(from, 4, false).flatMap(start => ports(to, 4, true).map(end => [start, end]));
      const [start, end] = pairs.sort(([a, b], [c, d]) => distance(a, b) - distance(c, d))[0];
      points = [start.end, end.end];
    }
    points = points.map(({ x, y }) => ({ x, y }));
    const path = points.map(({ x, y }, index) => `${index ? "L" : "M"} ${x} ${y}`).join(" ");
    return { ...edge, points, path };
  });
}
