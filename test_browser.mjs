import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.SKILL_TREE_PLAYWRIGHT || "playwright");
const output = ".test-output";
const base = process.env.SKILL_TREE_URL || "http://127.0.0.1:8765";
await mkdir(output, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.SKILL_TREE_CHROME,
  args: ["--no-first-run", "--disable-gpu"]
});

try {
  const page = await browser.newPage({ viewport: { width: 1512, height: 1000 }, acceptDownloads: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", prompt => prompt.accept());
  await page.goto(base);
  await page.getByText("Sample project loaded", { exact: true }).waitFor();
  await page.screenshot({ path: join(output, "editor.png") });
  assert.equal(await page.locator("[data-node]").count(), 48);
  assert.equal(await page.locator("[data-edge]").count(), 19);
  assert.ok(await page.locator("linearGradient").count() > 0);
  const position = code => page.locator(`[data-node="${code}"]`).getAttribute("transform");
  const y = value => Number(value.match(/translate\([^ ]+ ([^)]+)/)[1]);
  assert.ok(y(await position("DEMO401")) < y(await position("DEMO101")));
  assert.ok(y(await position("DEMO111")) < y(await position("DEMO101")));
  const oldView = await page.locator("#drawing").getAttribute("transform");
  await page.getByLabel("Jump to academic year").selectOption("4");
  assert.notEqual(await page.locator("#drawing").getAttribute("transform"), oldView);
  await page.getByRole("button", { name: "Automatic layout", exact: true }).click();

  const node = page.locator('[data-node="DEMO101"]');
  const before = await position("DEMO101");
  const linkedPath = page.getByRole("button", { name: "DEMO101 to DEMO111, Learning progression" }).locator("path").last();
  const pathBefore = await linkedPath.getAttribute("d");
  const box = await node.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 45, box.y + box.height / 2 - 20, { steps: 8 });
  await page.mouse.up();
  const after = await position("DEMO101");
  assert.notEqual(after, before);
  assert.notEqual(await linkedPath.getAttribute("d"), pathBefore);
  assert.ok(await page.getByLabel("Use manual positions").isChecked());
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await position("DEMO101"), before);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  assert.equal(await position("DEMO101"), after);
  await page.getByRole("button", { name: "Automatic layout", exact: true }).click();
  assert.equal(await position("DEMO101"), before);
  await page.getByLabel("Use manual positions").check();
  assert.equal(await position("DEMO101"), after);

  await page.getByRole("button", { name: "Modules", exact: true }).click();
  await page.getByRole("searchbox").fill("DEMO111");
  await page.getByRole("button", { name: "Edit row", exact: true }).click();
  await page.locator("#inline-module").getByLabel("Status").fill("1A");
  await page.getByRole("button", { name: "Save row" }).click();
  const properties = page.getByRole("complementary", { name: "Properties" });
  await properties.getByLabel("Formal prerequisites").fill("DEMO101");
  await properties.getByRole("button", { name: "Apply changes" }).click();

  await page.getByRole("button", { name: "＋ Connection", exact: true }).click();
  let modal = page.getByRole("dialog");
  await modal.getByLabel("To module").selectOption("DEMO102");
  await modal.getByLabel("Relationship type").selectOption("pathway");
  await modal.getByRole("button", { name: "Add connection" }).click();
  await page.getByRole("button", { name: "Connections", exact: true }).click();
  await page.getByRole("searchbox").fill("DEMO101");
  assert.equal(await page.getByRole("cell", { name: "Formal prerequisite", exact: true }).count(), 1);
  assert.ok(await page.getByRole("cell", { name: "Learning progression", exact: true }).count() > 0);
  await page.getByRole("button", { name: "Skill tree", exact: true }).click();
  await page.getByLabel("Optional modules", { exact: true }).uncheck();
  assert.equal(await page.locator("[data-node]").count(), 26);
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  const fitted = await page.locator("#drawing").getAttribute("transform");
  await page.getByRole("button", { name: "Zoom in" }).click();
  assert.notEqual(await page.locator("#drawing").getAttribute("transform"), fitted);

  async function saveDownload(action, filename) {
    const pending = page.waitForEvent("download", { timeout: 15000 });
    await action();
    const path = join(output, filename);
    await (await pending).saveAs(path);
    return path;
  }

  const saved = await saveDownload(() => page.getByRole("button", { name: "Save project" }).click(), "saved.json");
  const data = JSON.parse(await readFile(saved, "utf8"));
  assert.equal(data.modules.find(module => module.code === "DEMO111").status, "1A");
  assert.equal(data.edges.length, 21);
  assert.equal(Object.keys(data.positions).length, 1);
  await page.locator("#projectFile").setInputFiles(saved);
  await page.getByText("Project opened", { exact: true }).waitFor();
  assert.equal(await position("DEMO101"), after);
  assert.equal(await page.locator("[data-node]").count(), 26);
  assert.equal(await page.locator('[data-node="DEMO111"]').count(), 0);

  for (const [label, filename] of [
    ["Vector SVG", "full.svg"], ["High-resolution PNG", "full.png"],
    ["Module data · Excel", "full.xlsx"], ["Editable PowerPoint", "full.pptx"]
  ]) {
    await page.locator("#exportMenu summary").click();
    await saveDownload(() => page.getByRole("button", { name: label, exact: true }).click(), filename);
  }
  const svg = await readFile(join(output, "full.svg"), "utf8");
  assert.ok(svg.includes("Offshore Sensor Systems"));
  assert.ok(svg.includes("1A"));
  assert.equal((svg.match(/marker-end=/g) || []).length, 21);
  assert.equal((svg.match(/<title>/g) || []).length, 70);
  const png = await readFile(join(output, "full.png"));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.ok(png.readUInt32BE(16) > 3000 && png.readUInt32BE(20) > 3000);

  await page.getByRole("button", { name: "Add stream", exact: true }).click();
  modal = page.getByRole("dialog");
  await modal.getByLabel("Stream name").fill("Thermofluids");
  await modal.getByLabel("Colour").fill("#224466");
  await modal.getByRole("button", { name: "Save stream" }).click();
  await page.getByRole("button", { name: "＋ Module", exact: true }).click();
  await modal.getByLabel("Module code").fill("QA1");
  await modal.getByLabel("Title", { exact: true }).fill("Test module");
  await modal.getByLabel("Thermofluids").check();
  await modal.getByRole("button", { name: "Add module" }).click();
  assert.equal(await page.locator('[data-node="QA1"] [fill="#224466"]').count(), 1);
  await page.getByLabel("Show Thermofluids").uncheck();
  assert.equal(await page.locator('[data-node="QA1"]').count(), 0);
  await page.getByRole("button", { name: "Highlight Thermofluids" }).click();
  assert.equal(await page.locator('[data-node="QA1"]').count(), 1);
  await properties.getByRole("button", { name: "Delete", exact: true }).click();
  assert.equal(await page.locator('[data-node="QA1"]').count(), 0);

  await page.locator("#excelFile").setInputFiles(join(output, "full.xlsx"));
  await modal.getByLabel("Import mode").selectOption("replace");
  await modal.getByRole("button", { name: "Import modules" }).click();
  await modal.getByRole("heading", { name: "Import results" }).waitFor();
  assert.match(await modal.textContent(), /48 added/);
  await modal.getByRole("button", { name: "Done" }).click();
  assert.equal(await page.locator("[data-node]").count(), 48);
  assert.equal(await page.locator("[data-edge]").count(), 1);

  await page.setViewportSize({ width: 430, height: 900 });
  await page.screenshot({ path: join(output, "editor-narrow.png"), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);

  const layoutPage = await browser.newPage({ viewport: { width: 1400, height: 640 }, acceptDownloads: true });
  layoutPage.on("pageerror", error => errors.push(error.message));
  await layoutPage.goto(base);
  await layoutPage.getByText("Sample project loaded", { exact: true }).waitFor();
  const assertScroll = async selector => {
    const panel = layoutPage.locator(selector);
    assert.ok(await panel.evaluate(node => node.scrollHeight > node.clientHeight));
    await panel.hover();
    await layoutPage.mouse.wheel(0, 660);
    await layoutPage.waitForFunction(selector => document.querySelector(selector).scrollTop > 0, selector);
  };
  await assertScroll(".left .sidebar-content");
  await layoutPage.getByRole("button", { name: "Modules", exact: true }).click();
  await layoutPage.getByRole("button", { name: "DEMO101", exact: true }).click();
  await assertScroll("#inspector");
  const shortProperties = layoutPage.getByRole("complementary", { name: "Properties" });
  await shortProperties.getByLabel("Title", { exact: true }).fill("Mathematics for engineers");
  await shortProperties.getByRole("button", { name: "Add stream", exact: true }).click();
  const streamDialog = layoutPage.getByRole("dialog");
  await streamDialog.getByLabel("Stream name").fill("Mathematics");
  await streamDialog.getByRole("button", { name: "Save stream" }).click();
  assert.equal(await shortProperties.getByLabel("Title", { exact: true }).inputValue(), "Mathematics for engineers");
  assert.ok(await shortProperties.getByRole("checkbox", { name: "Mathematics", exact: true }).isChecked());
  await shortProperties.getByRole("button", { name: "Apply changes" }).click();
  await shortProperties.getByRole("button", { name: "Edit stream Mathematics", exact: true }).click();
  await streamDialog.getByLabel("Colour").fill("#123456");
  await streamDialog.getByRole("button", { name: "Save stream" }).click();
  assert.equal(await shortProperties.locator('[style="--swatch:#123456"]').count(), 1);

  const geometry = await layoutPage.evaluate(async () => {
    const { layout, exportGeometry } = await import("/graph.js");
    const { newProject, readProject, emptyModule } = await import("/model.js");
    const programme = readProject(await (await fetch("/sample.json")).json());
    const inspect = style => {
      programme.settings.layout = style;
      const { nodes, edges } = exportGeometry(programme);
      const term = (year, key) => nodes.filter(card => card.year === year && card.term === key);
      const full = nodes.find(card => card.code === "DEMO420");
      const radius = node => Math.hypot(node.x + node.width / 2, node.y + node.height / 2);
      const term1 = term(4, "T1");
      const term2 = term(4, "T2");
      const overlaps = nodes.flatMap((a, i) => nodes.slice(i + 1).filter(b =>
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height)
        .map(b => [a.code, b.code]));
      const obstructions = [];
      for (const edge of edges) {
        for (let i = 1; i < edge.points.length; i++) {
          const a = edge.points[i - 1], b = edge.points[i];
          for (let sample = 0; sample <= 100; sample++) {
            const t = sample / 100;
            const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
            const crossed = nodes.find(card => ![edge.from, edge.to].includes(card.code) &&
              x > card.x && x < card.x + card.width && y > card.y && y < card.y + card.height);
            if (crossed) obstructions.push([edge.from, edge.to, crossed.code]);
          }
        }
      }
      return { overlaps, obstructions, spans: style === "vertical"
        ? full.y <= Math.min(...term2.map(card => card.y)) && full.y + full.height >= Math.max(...term1.map(card => card.y + card.height))
        : -full.y >= Math.max(...term2.map(radius)) && -(full.y + full.height) <= Math.min(...term1.map(radius)),
        inner: Math.max(...term(1, "T2").map(radius)),
        outer: Math.min(...term2.map(radius)),
        moreCreditArea: full.width * full.height > term1[0].width * term1[0].height,
        zeroWidth: nodes.find(card => card.code === "DEMO105").width, standardWidth: term1[0].width };
    };
    const vertical = inspect("vertical"), radial = inspect("radial");
    programme.settings.mode = "manual";
    programme.positions.DEMO101 = { x: 500, y: 700 };
    programme.radialPositions.DEMO101 = { x: 44, y: -131 };
    const radialManual = layout(programme).byCode.get("DEMO101");
    programme.settings.layout = "vertical";
    const verticalManual = layout(programme).byCode.get("DEMO101");
    const obstacle = newProject();
    obstacle.settings.mode = "manual";
    obstacle.modules = [["A", "15"], ["B", "30"], ["C", "15"]].map(([code, credits]) =>
      ({ ...emptyModule(), code, title: code, credits }));
    obstacle.positions = { A: { x: 0, y: 100 }, B: { x: 700, y: 100 }, C: { x: 340, y: 100 } };
    obstacle.edges = [{ from: "A", to: "B", type: "formal" }];
    const { nodes, edges } = exportGeometry(obstacle);
    const a = nodes.find(node => node.code === "A"), b = nodes.find(node => node.code === "B");
    return { vertical, radial, positions: [radialManual.x, radialManual.y, verticalManual.x, verticalManual.y],
      ratio: b.width * b.height / (a.width * a.height),
      detour: edges[0].points.some(point => point.y < 100 || point.y > 100 + a.height) };
  });
  for (const view of [geometry.vertical, geometry.radial]) {
    assert.deepEqual(view.overlaps, []);
    assert.deepEqual(view.obstructions, []);
    assert.ok(view.spans && view.moreCreditArea && view.zeroWidth < view.standardWidth);
  }
  assert.ok(geometry.radial.inner < geometry.radial.outer);
  assert.deepEqual(geometry.positions, [44, -131, 500, 700]);
  assert.equal(geometry.ratio, 2);
  assert.ok(geometry.detour);

  await layoutPage.setViewportSize({ width: 1512, height: 1000 });
  await layoutPage.getByRole("button", { name: "Skill tree", exact: true }).click();
  await layoutPage.getByLabel("Layout style").selectOption("radial");
  await layoutPage.getByRole("button", { name: "Fit", exact: true }).click();
  await layoutPage.screenshot({ path: join(output, "editor-radial.png") });
  await layoutPage.locator("#exportMenu summary").click();
  const radialPpt = layoutPage.waitForEvent("download", { timeout: 15000 });
  await layoutPage.getByRole("button", { name: "Editable PowerPoint", exact: true }).click();
  await (await radialPpt).saveAs(join(output, "radial.pptx"));
  await layoutPage.locator("#exportMenu summary").click();
  const radialSvg = layoutPage.waitForEvent("download", { timeout: 15000 });
  await layoutPage.getByRole("button", { name: "Vector SVG", exact: true }).click();
  await (await radialSvg).saveAs(join(output, "radial.svg"));
  assert.deepEqual(errors, []);
  console.log("Browser passed: scrolling sidebars, stream edits in module properties, vertical and radial layouts, credit sizing, full-year spans, obstacle routing, project round-trip, and exports.");
} finally {
  await browser.close();
}
