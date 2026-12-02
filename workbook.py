"""Excel exchange for the skill tree editor."""

from collections import Counter
from datetime import date, datetime, time
from io import BytesIO
import re

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


FIELDS = {
    "code": ("module code", "code", "module identifier"),
    "title": ("module title", "module name", "title", "name"),
    "year": ("year", "academic year", "programme year", "stage"),
    "level": ("fheq level", "fheq", "level"),
    "term": ("term", "semester", "academic term"),
    "status": ("status", "core option", "core optional", "compulsory optional"),
    "credits": ("credit value", "credits", "credit"),
    "streams": ("streams", "stream", "engineering streams"),
    "prerequisites": ("prerequisites", "prerequisite", "formal prerequisites"),
    "requisites": ("pre co requisites if applicable", "pre co requisites", "prerequisite co requisite notes", "requisite notes"),
}
PALETTE = ["#7255d8", "#157968", "#2565b9", "#a65e18", "#aa427e", "#bb4b47", "#43752e", "#485980"]


def clean(value):
    return "" if value is None else str(value).strip()


def heading(value):
    return " ".join(re.findall(r"[a-z0-9]+", clean(value).lower()))


def json_value(value):
    return value.isoformat() if isinstance(value, (date, datetime, time)) else value


def read_excel(data):
    try:
        book = load_workbook(BytesIO(data), read_only=True, data_only=True)
        try:
            sheets = {}
            for sheet in book:
                if sheet.max_row and sheet.max_row > 15000 or sheet.max_column and sheet.max_column > 200:
                    continue
                sheets[sheet.title] = list(sheet.values)
            if not sheets:
                raise ValueError("No supported worksheet was found (limit 15,000 rows and 200 columns).")
            return sheets
        finally:
            book.close()
    except ValueError:
        raise
    except Exception as error:
        raise ValueError("Could not read this Excel workbook. Choose an unencrypted .xlsx or .xlsm file.") from error


def mapping_for(row):
    keys = [heading(value) for value in row]
    return {
        field: next((i for i, key in enumerate(keys) if key in aliases), None)
        for field, aliases in FIELDS.items()
    }


def inspect_excel(data):
    result = []
    for name, rows in read_excel(data).items():
        candidates = []
        for index, row in enumerate(rows[:60]):
            if not any(clean(value) for value in row):
                continue
            mapping = mapping_for(row)
            score = sum(value is not None for value in mapping.values())
            if mapping["code"] is not None and mapping["title"] is not None:
                score += 10
            candidates.append({
                "row": index + 1, "score": score, "mapping": mapping,
                "columns": [clean(value) for value in row]
            })
        if candidates:
            result.append({"name": name, "headers": sorted(candidates, key=lambda row: -row["score"])})
    return sorted(result, key=lambda sheet: -sheet["headers"][0]["score"])


def parts(value):
    return list(dict.fromkeys(item.strip() for item in re.split(r"[;,\n]+", clean(value)) if item.strip()))


def references(value):
    return list(dict.fromkeys(item.strip().upper() for item in re.split(
        r"\s*(?:[,;\n]|\band\b|&)\s*", clean(value), flags=re.I
    ) if item.strip()))


def import_excel(data, filename, sheet_name, header, mapping, combined_as_formal=False):
    rows = read_excel(data).get(sheet_name)
    if not rows or not isinstance(header, int) or not 1 <= header <= len(rows):
        raise ValueError("Select a worksheet and header row.")
    columns = rows[header - 1]
    for field in ("code", "title"):
        if mapping.get(field) is None:
            raise ValueError("Map a column for both Module code and Module title.")
    chosen = [index for index in mapping.values() if index is not None]
    if any(type(index) is not int or not 0 <= index < len(columns) for index in chosen):
        raise ValueError("A mapped column is outside the worksheet.")
    if len(set(chosen)) != len(chosen):
        raise ValueError("Map each column to a single field.")

    modules, streams, edges, issues = [], {}, [], []
    seen = set()
    source = {"file": filename, "sheet": sheet_name, "header": [json_value(v) for v in columns], "rows": []}
    pending = []
    for row_number, row in enumerate(rows[header:], header + 1):
        if not any(clean(value) for value in row):
            continue
        source["rows"].append({"row": row_number, "values": [json_value(value) for value in row]})

        def get(field):
            index = mapping.get(field)
            return row[index] if index is not None and index < len(row) else None

        code, title = clean(get("code")).upper(), clean(get("title"))
        prefix = f"{sheet_name} row {row_number}"
        if not code or not title:
            issues.append(f"{prefix}: skipped because the module code or title is blank.")
            continue
        if code in seen:
            issues.append(f"{prefix}: duplicate module code {code}. The first occurrence was imported.")
            continue
        seen.add(code)
        raw_year = clean(get("year") if mapping.get("year") is not None else get("level"))
        match = re.fullmatch(r"(?:year\s*|level\s*|stage\s*)?(\d+)(?:\.0+)?", raw_year, re.I)
        year = int(match[1]) if match else 0
        if mapping.get("year") is None and mapping.get("level") is not None:
            year = year - 3 if 4 <= year <= 7 else 0
        if not 1 <= year <= 20:
            year = None
            issues.append(f"{prefix} ({code}): year is unassigned ({raw_year or 'blank'}).")
        status = clean(get("status"))
        if status.lower() not in {"core", "option", "optional", "compulsory"} and not re.fullmatch(r"\d+[a-z]", status, re.I):
            issues.append(f"{prefix} ({code}): status {status or '(blank)'} is unclassified.")
        stream_names = parts(get("streams"))
        for name in stream_names:
            if name not in streams:
                streams[name] = {"name": name, "color": PALETTE[len(streams) % len(PALETTE)]}
        requisite_notes = clean(get("requisites"))
        modules.append({
            "code": code, "title": title, "year": year, "term": clean(get("term")),
            "status": status, "credits": clean(get("credits")), "streams": stream_names,
            "requisiteNotes": requisite_notes, "source": {"file": filename, "sheet": sheet_name, "row": row_number},
        })
        formal = references(get("prerequisites"))
        mixed = references(requisite_notes)
        pending.extend((ref, code, True, prefix) for ref in formal)
        pending.extend((ref, code, combined_as_formal, prefix) for ref in mixed if ref not in formal)

    for ref, code, confirmed, prefix in pending:
        if ref not in seen or ref == code:
            issues.append(f"{prefix} ({code}): unresolved or self-referencing requisite {ref}.")
        elif confirmed:
            edges.append({"from": ref, "to": code, "type": "formal"})
    mixed_count = sum(not confirmed for _, _, confirmed, _ in pending)
    if mixed_count:
        issues.append(f"{mixed_count} references came from the combined pre/co-requisite column. Review the source notes before adding formal prerequisites.")
    for key, counts in option_groups(modules).items():
        if len(counts) > 1:
            issues.append(f"Year {key[0] or 'unassigned'} option pool {key[1]} has inconsistent selection counts.")
    if not modules:
        issues.append("No valid module rows were found. Check the header row and column mappings.")
    return {"modules": modules, "streams": list(streams.values()), "edges": edges, "issues": issues, "source": source}


def option_groups(modules):
    groups = {}
    for module in modules:
        match = re.fullmatch(r"(\d+)([a-z])", module["status"], re.I)
        if match:
            groups.setdefault((module["year"], match[2].upper()), Counter())[int(match[1])] += 1
    return groups


def export_excel(project):
    book = Workbook()
    modules = book.active
    modules.title = "Modules"
    modules.append(["Module Code", "Module Title", "Year", "Term", "Status", "Credits",
                    "Streams", "Prerequisites", "Prerequisite / co-requisite notes"])
    formal = {}
    for edge in project["edges"]:
        if edge["type"] == "formal":
            formal.setdefault(edge["to"], []).append(edge["from"])
    for module in project["modules"]:
        modules.append([module["code"], module["title"], module["year"], module["term"], module["status"],
                        module["credits"], "; ".join(module["streams"]), "; ".join(formal.get(module["code"], [])),
                        module["requisiteNotes"]])

    relationships = book.create_sheet("Connections")
    relationships.append(["From Module", "To Module", "Connection Type"])
    for edge in project["edges"]:
        relationships.append([edge["from"], edge["to"], edge["type"]])
    streams = book.create_sheet("Streams")
    streams.append(["Stream", "Colour"])
    for stream in project["streams"]:
        streams.append([stream["name"], stream["color"]])

    for sheet in book:
        sheet.freeze_panes = "A2"
        sheet.auto_filter.ref = sheet.dimensions
        for column in sheet.columns:
            sheet.column_dimensions[get_column_letter(column[0].column)].width = min(
                64, max(14, max(len(clean(cell.value)) for cell in column) + 3)
            )
            for cell in column:
                if isinstance(cell.value, str):
                    cell.data_type = "s"
                cell.alignment = Alignment(vertical="center", wrap_text=True)
                if cell.row == 1:
                    cell.fill = PatternFill("solid", fgColor="302557")
                    cell.font = Font(color="FFFFFF", bold=True)
        sheet.row_dimensions[1].height = 24
    output = BytesIO()
    book.save(output)
    return output.getvalue()
