"""Regression checks for Excel mapping, validation and interchange."""

from io import BytesIO
import json
from pathlib import Path
import unittest

from openpyxl import Workbook, load_workbook

from workbook import export_excel, import_excel, inspect_excel, option_groups


class WorkbookTests(unittest.TestCase):
    def test_mapping_and_validation(self):
        book = Workbook()
        sheet = book.active
        sheet.title = "Read me"
        sheet.append(["Programme notes"])
        sheet = book.create_sheet("Modules")
        sheet.append(["Course structure"])
        sheet.append(["Module code", "Module title", "Year", "Semester", "Status", "Streams", "Prerequisites"])
        sheet.append(["X1", "Introduction", 1, "T1", "Core", "Digital; Control", None])
        sheet.append(["X2", "Intermediate", 2, "T2", "1A", "Control", "X1; X999"])
        sheet.append(["X3", "Intermediate option", 2, "T2", "Optional", None, "X1"])
        sheet.append(["x2", "Duplicate", 2, "T2", "Core", None, None])
        sheet.append(["X4", None, 3, "T1", "Core", None, None])
        sheet.append(["X5", "Missing year", "?", "T1", "2A", None, None])
        sheet.append(["X6", "Other choice", 2, "T1", "2A", None, None])
        output = BytesIO()
        book.save(output)

        candidates = inspect_excel(output.getvalue())
        self.assertEqual(candidates[0]["name"], "Modules")
        head = candidates[0]["headers"][0]
        self.assertEqual(head["row"], 2)
        result = import_excel(output.getvalue(), "fixture.xlsx", "Modules", 2, head["mapping"])
        self.assertEqual([module["status"] for module in result["modules"]], ["Core", "1A", "Optional", "2A", "2A"])
        self.assertEqual(result["modules"][0]["streams"], ["Digital", "Control"])
        self.assertEqual(option_groups(result["modules"])[(2, "A")], {1: 1, 2: 1})
        self.assertEqual(result["edges"], [{"from": "X1", "to": code, "type": "formal"} for code in ("X2", "X3")])
        self.assertEqual(len(result["source"]["rows"]), 7)
        for expected in ("duplicate module code", "title is blank", "unresolved", "year is unassigned", "inconsistent"):
            self.assertTrue(any(expected in issue for issue in result["issues"]), expected)

    def test_sample_excel_export(self):
        project = json.loads(Path("sample.json").read_text(encoding="utf-8"))
        project["edges"].append({"from": "DEMO101", "to": "DEMO111", "type": "formal"})
        project["modules"][0]["title"] = "=1+1"
        data = export_excel(project)
        with BytesIO(data) as stream:
            file = load_workbook(stream)
            self.assertEqual(file["Modules"]["B2"].value, "=1+1")
            self.assertEqual(file["Modules"]["B2"].data_type, "s")
            self.assertEqual(file["Modules"].max_row, 49)
            self.assertEqual(file["Connections"].max_row, len(project["edges"]) + 1)
        mapping = inspect_excel(data)[0]["headers"][0]["mapping"]
        back = import_excel(data, "round-trip.xlsx", "Modules", 1, mapping)
        self.assertEqual(len(back["modules"]), 48)
        self.assertEqual(back["edges"], [{"from": "DEMO101", "to": "DEMO111", "type": "formal"}])
        self.assertEqual(back["modules"][0]["streams"], project["modules"][0]["streams"])


if __name__ == "__main__":
    unittest.main()
