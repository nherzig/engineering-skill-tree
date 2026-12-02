"""Build a single editable PowerPoint slide from the full graph geometry."""

from io import BytesIO
from math import cos, pi, sin

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_LINE_DASH_STYLE
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt


EDGE_STYLES = {
    "formal": ("#6950b6", MSO_LINE_DASH_STYLE.SOLID),
    "progression": ("#16766b", MSO_LINE_DASH_STYLE.DASH),
    "pathway": ("#a46016", MSO_LINE_DASH_STYLE.ROUND_DOT),
}


def rgb(color):
    return RGBColor.from_string(color.lstrip("#").upper())


def tint(color, amount=0.12):
    return "#" + "".join(f"{round(255 + (int(color[i:i+2], 16) - 255) * amount):02x}" for i in (1, 3, 5))


def export_powerpoint(graph):
    presentation = Presentation()
    bounds = graph["bounds"]
    width, height = bounds["width"], bounds["height"]
    if width <= 0 or height <= 0 or min(width, height) / max(width, height) < 0.025:
        raise ValueError("The graph is too narrow for a single editable PowerPoint slide. Try SVG or adjust the layout.")
    scale = min(0.019, 55 / width, 55 / height)
    unit = lambda value: Inches(value * scale)
    presentation.slide_width = unit(width)
    presentation.slide_height = unit(height)
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = rgb("#f9f8fd")
    sx = lambda x: unit(x - bounds["x"])
    sy = lambda y: unit(y - bounds["y"])

    def text(x, y, w, h, lines, size, color, bold=False, shape=None, centered=False, middle=False):
        box = shape if shape is not None else slide.shapes.add_textbox(sx(x), sy(y), unit(w), unit(h))
        frame = box.text_frame
        frame.clear()
        frame.margin_left = unit(13) if shape is not None else 0
        frame.margin_right = unit(10) if shape is not None else 0
        frame.margin_top = unit(11) if shape is not None else 0
        frame.margin_bottom = 0
        frame.word_wrap = False
        if middle:
            frame.vertical_anchor = MSO_ANCHOR.MIDDLE
        for index, line in enumerate(lines):
            paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
            paragraph.text = line
            paragraph.space_before = Pt(0)
            paragraph.space_after = Pt(0)
            if centered:
                paragraph.alignment = PP_ALIGN.CENTER
            paragraph.font.name = "Segoe UI"
            paragraph.font.size = Pt(size * scale * 72)
            paragraph.font.bold = bold
            paragraph.font.color.rgb = rgb(color)
        return box

    def connector(x1, y1, x2, y2, color, dash, arrow=False):
        line = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, sx(x1), sy(y1), sx(x2), sy(y2))
        line.line.color.rgb = rgb(color)
        line.line.width = Pt(max(0.5, scale * 105))
        line.line.dash_style = dash
        if arrow:
            arrowhead = OxmlElement("a:tailEnd")
            arrowhead.set("type", "triangle")
            line.line._get_or_add_ln().append(arrowhead)
        return line

    heading = graph["heading"]
    text(heading["x"], heading["y"] - 28, width - 55, 44, [graph["name"]], 30, "#211833", True)
    if graph["labels"]:
        for guide in graph["guides"]:
            if guide["kind"] == "text":
                centered = guide["align"] == "middle"
                size = guide["size"]
                label_width = max(144, len(guide["text"]) * size * 0.64)
                text(guide["x"] - label_width / 2 if centered else guide["x"], guide["y"] - size,
                     label_width, max(23, size * 1.35),
                     [guide["text"]], size, "#342455", size > 12, centered=centered)
                continue
            color = "#c9bbdf" if guide["strong"] else "#e3dcef"
            if guide["kind"] == "line":
                connector(guide["x"], guide["y"], guide["endX"], guide["y"], color, MSO_LINE_DASH_STYLE.SOLID)
            else:
                radius = guide["radius"]
                arc = slide.shapes.build_freeform(sx(-radius), sy(0))
                arc.add_line_segments([
                    (sx(-radius * cos(pi * step / 60)), sy(-radius * sin(pi * step / 60)))
                    for step in range(1, 61)
                ], close=False)
                shape = arc.convert_to_shape()
                shape.fill.background()
                shape.line.color.rgb = rgb(color)
                shape.line.width = Pt(max(0.5, scale * 70))

    for edge in graph["edges"]:
        color, dash = EDGE_STYLES[edge["type"]]
        segments = list(zip(edge["points"], edge["points"][1:]))
        for index, (start, end) in enumerate(segments):
            last = index == len(segments) - 1
            line = connector(start["x"], start["y"], end["x"], end["y"], color, dash, arrow=last)
            suffix = "" if last else f" · segment {index + 1}"
            line.name = f'{edge["from"]} → {edge["to"]} ({edge["type"]}){suffix}'

    for node in graph["nodes"]:
        x, y, w, h = (node[key] for key in ("x", "y", "width", "height"))
        colors = node["colors"]
        color = colors[0] if colors else "#786c91"
        box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, sx(x), sy(y), unit(w), unit(h))
        box.name = f'{node["code"]} · {node["title"]}'
        box.adjustments[0] = 0.12
        box.fill.solid()
        box.fill.fore_color.rgb = rgb(tint(color, 0.12 if colors else 0.045))
        box.line.color.rgb = rgb(color)
        box.line.width = Pt(max(0.5, scale * 95))
        if node["status"].lower() not in ("core", "compulsory"):
            box.line.dash_style = MSO_LINE_DASH_STYLE.DASH
        code = node["code"]
        if node["status"]:
            code += f'  ·  {node["status"]}'
        if node["credits"]:
            code += f'  ·  {node["credits"]} cr'
        lines = [code, *node["lines"]]
        if node["spansTerms"]:
            lines.append("T1 + T2")
        text(x, y, w, h, lines, 13, "#211833", True, box, middle=node["spansTerms"])
        for index, segment in enumerate(colors):
            length = (w - 26) / len(colors)
            bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, sx(x + 13 + length * index), sy(y + h - 10), unit(length), unit(3))
            bar.name = f'{node["code"]} stream colour {index + 1}'
            bar.fill.solid()
            bar.fill.fore_color.rgb = rgb(segment)
            bar.line.fill.background()

    for item in graph["legend"]:
        x, y = item["x"], item["y"]
        dash = MSO_LINE_DASH_STYLE.DASH if item.get("dash") else MSO_LINE_DASH_STYLE.SOLID
        if item.get("dash") == "2 6":
            dash = MSO_LINE_DASH_STYLE.ROUND_DOT
        if item["kind"] == "edge":
            connector(x, y - 4, x + 23, y - 4, item["color"], dash)
        else:
            mark = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, sx(x), sy(y - 13), unit(22), unit(13))
            mark.fill.solid()
            mark.fill.fore_color.rgb = rgb(item["color"] if item["kind"] == "stream" else "#ffffff")
            mark.line.color.rgb = rgb(item["color"])
            mark.line.dash_style = dash
        text(x + 31, y - 13, min(width - 55, len(item["label"]) * 9 + 30), 18, [item["label"]], 13, "#403456")

    output = BytesIO()
    presentation.save(output)
    return output.getvalue()
