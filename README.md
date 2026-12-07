# Engineering Skill Tree Builder

An offline Windows tool that turns degree programme spreadsheets into interactive, editable **skill trees** in the style of a video game. Modules are grouped into colour-coded branches by engineering stream. Progression can be shown in three arrangements:

* **Vertical**: Year 1 at the bottom, Year 4 at the top.
* **Horizontal**: Year 1 on the left.
* **Semicircle**: Year 1 at the centre, later years on outer rings.

The look follows the **University of Sussex brand guidelines**: South Downs Green, Seven Sisters Chalk and English Channel Turquoise, the Brighton palette for streams, Inter for text and Libre Baskerville for titles.

Project files use the same JSON format as the previous, Python-based version of this repository, so existing project files still open (see §5).

![Vertical layout](docs/skill-tree-vertical.png)
![Semicircle layout](docs/skill-tree-radial.png)

*Screenshots show the built-in demo, a fully fictional programme with invented modules, codes, streams and connections. It does not describe an actual degree.*

---

## 1. Running it on Windows

1. Download or clone this repository, and keep its files together. Any folder works, for example `Documents` or a shared drive.
2. Open **`index.html`** in Microsoft Edge or Google Chrome. If double-clicking opens another browser, right-click the file and choose **Open with**.

That's all. Python is no longer needed. Nothing needs installing, no internet connection is needed, and there are no accounts or cloud services. Everything runs inside the browser on your own PC.

* **Recommended browser:** Microsoft Edge (built into Windows) or Google Chrome. In these browsers, *Save* writes straight back to the file you opened. In other browsers, saves and exports go to your Downloads folder instead.
* **Autosave:** your work is autosaved in the browser and restored the next time you open the app. Use **Save** to keep a project file you can share or back up.

## 2. Quick start

1. Click **Import Excel** (or drag a `.xlsx` onto the window).
2. Check the **column mapping** dialog. The app shows:
   * which worksheet and header row it found,
   * how each column was matched,
   * a preview of every module,
   * any problems: duplicate codes, unknown prerequisites, missing years, and so on.
3. Choose **Import**. Streams can be suggested automatically from module titles. Review them afterwards.
4. Edit the tree:
   * Click a module to edit it in the right-hand **Inspector**.
   * Drag modules to rearrange them.
   * Drag from the **⊕** on top of a module to a later module to connect them, or use the **⇄ Connections** view to add and edit connections in a list.
   * Choose **Vertical / Horizontal / Semicircle** from the *View* menu in the toolbar.
5. **Save** (Ctrl+S) creates a `.json` project file. **Export** produces PNG, SVG, PowerPoint or Excel.

Click **Help** in the toolbar for an in-app guide and the keyboard shortcuts.

## 3. Features

| Area | What you can do |
|---|---|
| **Import** | Read `.xlsx/.xls/.ods/.csv` files. Worksheet, header row and columns are detected automatically, and you can map columns by hand. Optional columns can be missing. Duplicate codes, invalid prerequisite references, missing years/terms and unrecognised statuses are reported with row numbers. The original row data is kept with every module. |
| **Arrangements** | **Vertical** (bottom to top), **Horizontal** (left to right) and **Semicircle** (centre outwards: one ring per term, a dashed arc between years). Switch from the *View* menu at any time. Each arrangement keeps its own manual positions. |
| **Layout** | Automatic layout with one band (or ring) per year and term. Each stream has its own "lane", so related modules line up as branches. Neighbouring connected modules are pulled together. Crowded bands are split into staggered rows. Connections are routed around modules in between. |
| **Year-long modules** | `T1+T2` modules are drawn as one tall card **spanning both term rows** of their year (both columns in Horizontal). In the Semicircle they sit at the top of their year, and the space is kept clear for them. |
| **Credit sizing** | Optional (*Size by credits*): a 30-credit module is twice as wide as a 15-credit one. Year-long modules are sized by area. |
| **Manual layout** | Drag modules, or several at once with Shift+click or Shift+drag. A module can move freely across and a little along the progression, but **never leaves its year/term band or ring**. Use the **Layout: Automatic / Manual** switch to flip between the auto layout and your arrangement without losing either. **Auto layout** rebuilds only the current arrangement, and you can undo it. |
| **Streams** | Create, rename, recolour, reorder, hide, highlight or delete streams. The colour picker suggests the Sussex Brighton and South Downs palettes. A module can be in several streams: its fill is split into colour segments. Text colour and halo adapt to the fill so text stays readable. |
| **Status** | `Core` = solid border. `Optional` (also `Option` / `Elective`) = dashed border. Option pools = dashed border plus a **badge**: `1A` / `2B` mean "choose 1 from pool A" / "choose 2 from pool B"; `Option set A` (the previous version's wording) gives a "Set A" badge. Statuses are kept exactly as written. The Inspector lists pools ("choose 1 of 3"), and inconsistent pools are flagged. |
| **Connections** | **Formal prerequisite** (solid): stored in the module's Prerequisites field. **Learning progression** (dashed) and **Suggested pathway** (dotted): stored separately, and they never change prerequisites. Create them by dragging on the tree, or in the **Connections view**, which lists every connection with filters. Each row lets you change the type, *from* and *to* module, write a note, reverse, delete or "show in tree". Connections that lead backwards or point to unknown modules are flagged. Click a line on the tree to edit it in the Inspector. |
| **Editing** | Inspector for one module, several modules, or a connection. **Table view** lets you edit all module data like a spreadsheet: sort, filter, see warnings, and type streams/prerequisites as `A; B`. Add and delete modules. Undo/redo (Ctrl+Z / Ctrl+Y) covers every change, including drags and imports. |
| **Display** | Show or hide optional modules, each connection type, year and term labels, pool badges, credits and the export legend. Adjustable module size, spacing, year gap, branch width and row-split threshold. Dark theme (South Downs green) or light print theme (Seven Sisters chalk). Zoom, pan, fit to screen. |
| **Export** | **PNG** (high resolution, up to 3×). **SVG** (vector, with editable text and the brand fonts embedded). **PowerPoint**: every module is a native rounded rectangle with editable text, and every connection is a native line with an arrow. Colours, dash styles and the legend can all be edited in PowerPoint. **Excel**: Modules, Connections, Streams and Original-import sheets. Exports always include the whole tree, not just what is on screen. |
| **Re-import** | Importing an updated spreadsheet into an existing project **merges** it. New modules are added. Fields you have not edited take the new spreadsheet values. Fields you *have* edited are kept and listed. Streams, positions and informal connections are preserved. Modules missing from the new file are reported, not deleted. |

## 4. Spreadsheet format and assumptions

The importer recognises a typical module-catalogue export. The fictional `samples/Demo Programme in Applied Engineering.xlsx` uses this layout:

| Column | Interpreted as |
|---|---|
| `Semester` (`T1`, `T2`, `T1+T2`) | Term. `T1+T2` is a year-long module and spans both term rows. |
| `Core/Option` (`Core`, `Option`) | Status. `Option` is normalised to `Optional`. |
| `Credit value` | Credits. Blank stays blank, and `0` is kept. |
| `FHEQ Level` (4–7) | Level. **Year is derived from it: 4→1, 5→2, 6→3, 7→4** (3→Foundation), when there is no Year column. |
| `Module Title`, `Module code` | Title and code. Whitespace is trimmed, and both `H6098` and `860H1` code styles work. |
| `Pre/Co-requisites (if applicable)` | Text such as `" DEMO101, DEMO102 and DEMO103"` is split on `, ; / & + and or` into module codes. |

Other assumptions:

* A `Year` column (`1`, `Year 2`, `Y3`) takes priority over FHEQ level when both exist.
* Terms also accept `Autumn/Spring/Summer`, `Semester 1`, `Term 2` and `Full year`.
* A `Streams` column is optional. Names are separated by `;` (or `,`), and unknown names create new streams.
* **Pre- and co-requisites are both treated as formal prerequisites.** "or" alternatives are not modelled. Any wording that is not a module code is kept in the module's **Requisite notes**, and the original text is always kept in its original-row data, shown in the Inspector.
* Status values matching `[number][letter]` are option pools. All modules with the same letter **in the same year** form one selection group.
* Duplicate codes are imported with a `-DUP<row>` suffix so no data is lost, and they are reported as errors to fix.

## 5. Project files

A project is a single readable JSON file in the **same format as the previous, Python-based version of this repository** (`version: 1`, with `modules`, `streams`, `edges`, `settings`, `sources`, `deletedCodes`, and so on). That means:

* Files saved by the previous version open here. Their streams, option sets, connections (`formal` / `progression` / `pathway`), year-long modules, requisite notes and settings (vertical/radial, credit sizing, hidden streams and connection types, highlight, labels, spacing) are all read.
* Files saved here still pass the previous version's validation (this is checked by the tests).
* Anything this app adds goes under a single extra key, `skillTreeBuilder`. It holds programme details, stream keywords, FHEQ levels, notes, this app's manual positions, unresolved prerequisites, connection notes and import details. The previous version ignores that key.
* Keys this app does not know about (at top level, in `settings` or in a module) are written back unchanged. So are the previous version's `positions` and `radialPositions`.
* Each imported module's **original spreadsheet row and imported values** are kept in `sources` (used for safe re-import). Modules you delete are listed in `deletedCodes`, so a re-import does not bring them back.

Older `.skilltree.json` files from the first version of this app still open.

## 6. Sample files (`samples/`)

Everything in `samples/` is **fictional**: invented modules, codes, streams and connections.

* `Demo Programme in Applied Engineering.json`: the demo project. It is also built into the app via `sample-project.js`, under the **Open the example** button.
* `Demo Programme in Applied Engineering.xlsx`: a spreadsheet version of the demo, laid out like a module-catalogue export, for trying **Import Excel**. It includes a few formal prerequisites, an option pool, a blank and a zero credit value, and a year-long module.

`docs/` holds the screenshots used in this README.

## 7. Technology

* **Plain HTML, CSS and JavaScript, with no build step and no server.** This gives the simplest possible launch for academic staff (double-click), works fully offline, and is easy to maintain: open any `.js` file in a text editor.
* **Custom SVG graph engine** (`app/js/render.js`, `layout.js`, `editor.js`). It gives full control over the things a generic graph library makes awkward:
  * segmented multi-stream fills,
  * status border styles,
  * band-constrained dragging,
  * the bottom-to-top lane layout,
  * routing edges around modules,
  * one source for both the screen view and the SVG/PNG export.
* **SheetJS 0.18.5** (Excel read/write) and **PptxGenJS 3.12.0** (PowerPoint), both stored locally in `app/vendor/`.

| File | Purpose |
|---|---|
| `app/js/model.js` | Data model, normalisation, validation, keeping graph and data in sync, re-import merge |
| `app/js/codex.js` | Reading and writing the shared JSON format |
| `app/js/importer.js` | Worksheet and column detection, mapping dialog, parsing |
| `app/js/layout.js` | Vertical, horizontal and semicircle layouts, band/ring constraints |
| `app/js/render.js` | SVG drawing, Sussex themes and legend |
| `app/js/fonts.js` | Embedded Inter and Libre Baskerville fonts (SIL Open Font Licence) |
| `app/js/editor.js` | Pan, zoom, select, drag, connect |
| `app/js/panels.js` | Left panel, Inspector, Table view, Connections view, help |
| `app/js/export.js` | PNG, SVG, PPTX, XLSX |
| `app/js/app.js` | State, undo/redo, save/open, autosave, toolbar, shortcuts |

## 8. Testing

`tests/tests.html` runs 69 automated checks against the fictional demo spreadsheet and project. It covers:

* column detection, module counts, years, terms and statuses,
* pool and option-set parsing, and prerequisite parsing,
* multi-stream modules,
* keeping formal and informal links separate,
* invalid-reference and pool warnings,
* for each arrangement: year ordering, no overlapping modules, year-long cards spanning both terms, and the SVG export containing every module,
* credit sizing,
* for each arrangement: a dragged position surviving save and reopen, and modules staying in their year/term,
* JSON compatibility: saved files pass a copy of the previous version's validation, a full round trip loses nothing, and a previous-version file's settings are read while its unknown keys and positions are written back unchanged,
* embedded brand fonts.

The page fetches the sample spreadsheet, so it needs a local web server. From the project folder, run:

```
python -m http.server 8000
```

Then open <http://localhost:8000/tests/tests.html>. The **last run: 69 passed, 0 failed.**

These were also checked by hand in the browser:

* opening a 49-module project file saved by the previous version (year-long modules, option sets),
* the Connections view: add, change type, delete, and undo,
* dragging in all three arrangements, with modules held in their year/term,

* the import dialog with the real file,
* dragging (auto→manual switch, band constraint, undo) and creating connections by dragging,
* changing connection types with prerequisite sync, and undo/redo,
* table edits,
* save → reopen with identical positions,
* re-import merge using a deliberately modified spreadsheet with a duplicate, an invalid reference, a missing year, a removed row and a renamed title,
* light theme and highlighting,
* PNG, SVG and Excel output.

PowerPoint exports (vertical and semicircle) were opened and rendered in Microsoft PowerPoint. The app was also confirmed to run directly from `file://` in Edge.

## 9. Changes from the previous version

The previous version (Python server, `app.py`, `workbook.py`, `powerpoint.py`) is in the git history. This version:

* runs entirely in the browser, so there is no Python setup or first-run download;
* adds the **Horizontal** arrangement next to Vertical and Semicircle;
* follows the University of Sussex brand (Brighton palette, Inter and Libre Baskerville);
* adds the **Connections view** alongside creating connections by dragging on the tree;
* shows option pools as badges on the tree;
* reads `.xls`, `.ods` and `.csv` as well as `.xlsx`;
* keeps the same JSON project format.

## 10. Known limitations

* PowerPoint connections are **straight line segments** (editable). They are not curves, and they are not "glued" connectors, so moving a shape in PowerPoint does not drag its lines with it. Multi-stream modules are separate colour rectangles under the editable rounded rectangle, because PowerPoint fills cannot be set as split gradients through the library.
* Excel export includes informal connections on a *Connections* sheet, but Excel **re-import** only reads module data. Informal connections and positions live in the project file.
* "Or" alternatives in prerequisites, and co-requisite vs prerequisite, are not distinguished.
* Option pools are shown as badges, not as graphical groupings.
* The semicircle gets busy when there are many connections. Hide a connection type, or highlight a stream, to read it more easily.
* The previous version's manual positions (`positions` / `radialPositions`) are kept in the file but not used. This version keeps its own positions, so a tree hand-arranged in the previous version opens with the automatic layout.
* PowerPoint uses the Inter and Libre Baskerville fonts. If they are not installed on the PC, PowerPoint substitutes similar fonts. They are free from Google Fonts. PNG and SVG exports embed them, so they are always correct.
* Automatic stream suggestions are keyword-based and need reviewing.
* Very large programmes (hundreds of modules) have not been tested for performance. About 50 modules is instant.
* The direct-to-file *Save* needs Edge or Chrome. Other browsers download a copy instead.
