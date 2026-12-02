# Engineering Skill Tree Builder

A local Windows editor for turning engineering degree programmes into interactive, editable skill trees.

## Run on Windows

1. Keep the files in this folder together. Install Python 3.10 or newer if Python is unavailable on your machine.
2. Double-click **Launch Skill Tree.cmd**. On the first run, the launcher creates a local Python environment and installs Excel and PowerPoint support. That setup uses the internet. A compatible Codex desktop runtime can also supply those packages when available.
3. The editor opens **sample.json**, a fully fictional programme with invented modules, codes, streams and connections. It demonstrates the editor and does not describe an actual degree.

1. Choose **New** for a blank programme, **Open project** for a saved JSON file, or **Import Excel** for an existing workbook.
2. Review the detected worksheet, header row and mapped columns. **Module code** and **Module title** are required. The remaining mappings are optional. For a workbook with multiple module sheets, import each sheet into the same project in turn.
3. Choose **Start a new programme** to import into a separate project. Choose **Refresh current programme** to match modules by code and update mapped fields that still match their last imported value. A refresh preserves locally edited fields, existing connections and manual positions. Check the results for conflicts and skipped rows. If a module disappears from the workbook, it stays in the project until you delete it.
4. Confirm formal prerequisites in the module properties or by creating a **Formal prerequisite** connection. If you have verified that all entries in a combined requisite column are formal prerequisites, you can also select that option at import. For existing modules, refresh preserves the current connections and flags discrepancies for review.

### Excel import conventions

Map columns for module code and title. Year, term, status, credits, streams and prerequisites are optional. Academic years can come from a year column or from FHEQ levels 4–7. Use `T1+T2` for a full-year module. Use `Core`, `Optional` or a pool code such as `1A` for status. Separate multiple stream names with semicolons.

Duplicate or incomplete rows and unresolved references are reported. The importer retains the original cell values in the project source snapshot. Review combined pre/co-requisite columns before treating their entries as formal prerequisites.

## Edit the project

- **Vertical** shows Year 1 at the bottom and later years above it. **Semicircle** puts Year 1 nearest the centre and later years on the outer rings. Both layouts show full-year cards across T1 and T2. Drag a module to reposition it without changing academic data. **Automatic layout** returns to arranged positions. Toggle **Use manual positions** to restore the overrides saved for the selected layout.
- Drag the graph background to pan, scroll to zoom, use **Jump to year** to go to an academic band, and use **Fit** to see the whole graph. Modules and edges can also be selected with Tab and Enter. The module and connection tables provide a second way to select them.
- **Modules** shows searchable records. Use **Edit row** to change academic fields inline, or select a module to edit its stream assignments, prerequisite codes and requisite notes. Use **＋ Module** to add a record.
- **Connections** lists the three relationship types. Use **＋ Connection** to select the source, destination and type. The module’s prerequisite field and formal prerequisite edges share the same data. Learning progression and suggested pathways use their own edge types.
- Add or edit streams from **Engineering streams** or directly in **Module properties**. Adding a stream from module properties selects it for that module. Use **Apply changes** to save the assignment. Stream names and colours apply across the programme. The left panel controls stream visibility and highlighting.
- **Size modules by credits** uses a 15-credit card as the reference area and varies width according to credits and term span. Cards have a minimum readable width and a maximum of five times the reference width. Blank credits use a reference-width card. Toggle credit sizing off for equal widths.
- Both side panels scroll independently when space is limited. Adjust optional-module visibility, year and term labels, connection visibility, module width and spacing in **Display**. Use **Undo** and **Redo** for committed edits.
- Connections route around cards when space permits. Dragging cards updates the routes. Manually overlapping cards can obscure a link where there is no clear route between its endpoints.
- Save a project to JSON to retain all programme data, source workbook snapshots, stream colours, relationships, manual positions and display settings. Reopen that file to continue editing. The workspace pan and zoom are session controls.

## Export

| Format | Contents |
|---|---|
| PNG | Complete graph, rasterized at up to 3× scale, subject to browser image limits. |
| SVG | Complete graph with vector shapes, editable text, connection paths and a legend. |
| Excel | Current academic data, stream assignments and formal prerequisites in **Modules**, all relationships in **Connections**, and colour definitions in **Streams**. |
| PowerPoint | A single slide of editable module shapes, labels and connector segments that follow the graph routes. Moving a shape in PowerPoint may require adjusting the nearby connector endpoints. |

Image and PowerPoint exports include all modules and connections even when filters are active. They use the currently selected automatic or manual layout and the current label setting. Use the project JSON to transfer the complete editor state. A fresh import from the Excel export reads its Modules sheet and formal prerequisites. Informal connections and stream colours in the supplementary sheets remain available for reference in Excel.

## Implementation and checks

The UI is HTML, CSS, JavaScript and SVG, served by a small Python HTTP server. SVG supports direct graph editing and vector export from the same geometry. The browser renders PNG locally. `openpyxl` handles typed Excel files and `python-pptx` produces native PowerPoint objects. There is no frontend build, cloud account or paid API.

The importer supports `.xlsx` and `.xlsm` files under 10 MB. It reads cell values and cached formula results, and does not execute spreadsheet macros or formulas. It reviews candidate headers in the first 60 rows and supports worksheets up to 15,000 rows and 200 columns. Older binary `.xls` files can be saved as `.xlsx` in Excel. Requisite entries with prose or unresolved codes are retained for manual review.

Automated workbook tests exercise header detection, duplicate and missing fields, unknown references, year and term mapping, option pools, multi-stream fields, and Excel round-tripping.

```powershell
.\.venv\Scripts\python.exe -m unittest -v test_workbook
```

The browser regression test is optional for maintainers. It needs Node.js, Playwright and Chrome or Playwright Chromium. Start `app.py --no-browser --port 8765` in a separate terminal and run `node test_browser.mjs`. Set `SKILL_TREE_CHROME` to a locally installed Chrome executable if using system Chrome, or `SKILL_TREE_PLAYWRIGHT` to a local Playwright package if needed. Screenshots and exported test files are placed in `.test-output`.
