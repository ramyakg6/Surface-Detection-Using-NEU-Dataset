# src/report.py
"""Report generation utilities.

Two formats are supported:
* PDF – using ``reportlab`` to produce a one‑page document that contains the
  original image, the annotated image (with bounding boxes), the classification
  result and a table of detected objects.
* CSV – a simple tabular export with one row per detected defect.

Both functions return the path to the generated file so the caller can expose it
as a download in the Streamlit UI.
"""

import os
from pathlib import Path
from typing import List, Tuple

import cv2
import numpy as np
import pandas as pd
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas
from reportlab.platypus import Table, TableStyle, Image as RLImage

from .model import CLASS_NAMES


def _save_image(img: np.ndarray, out_path: Path) -> None:
    """Save a BGR ``np.ndarray`` as PNG.
    """
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), img)


def generate_csv_report(
    image_path: str,
    pred_class: str,
    confidence: float,
    boxes: List[Tuple[float, float, float, float]],
    class_ids: List[int],
    scores: List[float],
    output_dir: str = "reports",
) -> str:
    """Create a CSV file summarising detection results.

    The CSV columns are: ``box_x1, box_y1, box_x2, box_y2, class, confidence``.
    The file is saved under ``output_dir`` and the absolute path is returned.
    """
    rows = []
    for (x1, y1, x2, y2), cid, sc in zip(boxes, class_ids, scores):
        rows.append({
            "image": Path(image_path).name,
            "box_x1": x1,
            "box_y1": y1,
            "box_x2": x2,
            "box_y2": y2,
            "class": CLASS_NAMES[cid],
            "confidence": sc,
        })
    df = pd.DataFrame(rows)
    out_path = Path(output_dir) / f"{Path(image_path).stem}_report.csv"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)
    return str(out_path)


def generate_pdf_report(
    original_path: str,
    annotated_img: np.ndarray,
    pred_class: str,
    confidence: float,
    boxes: List[Tuple[float, float, float, float]],
    class_ids: List[int],
    scores: List[float],
    output_dir: str = "reports",
) -> str:
    """Generate a one‑page PDF report.

    The layout is simple: the original image on the left, the annotated image on
    the right, followed by a table of detections and the classification result.
    """
    out_path = Path(output_dir) / f"{Path(original_path).stem}_report.pdf"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    c = canvas.Canvas(str(out_path), pagesize=letter)
    width, height = letter

    # Title
    c.setFont("Helvetica-Bold", 16)
    c.drawCentredString(width / 2, height - 0.5 * inch, "Steel Surface Defect Inspection Report")

    # Classification info
    c.setFont("Helvetica", 12)
    c.drawString(0.5 * inch, height - inch, f"Image: {Path(original_path).name}")
    c.drawString(0.5 * inch, height - 1.2 * inch, f"Predicted defect: {pred_class} ({confidence * 100:.1f}%)")

    # Save temporary images for embedding
    tmp_original = Path(output_dir) / f"{Path(original_path).stem}_orig.png"
    tmp_annotated = Path(output_dir) / f"{Path(original_path).stem}_annot.png"
    cv2.imwrite(str(tmp_original), cv2.cvtColor(cv2.imread(original_path, cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB))
    cv2.imwrite(str(tmp_annotated), cv2.cvtColor(annotated_img, cv2.COLOR_BGR2RGB))

    # Place images side by side
    img_width = 3 * inch
    img_height = 3 * inch
    c.drawImage(str(tmp_original), 0.5 * inch, height - 4 * inch, width=img_width, height=img_height, preserveAspectRatio=True)
    c.drawImage(str(tmp_annotated), 4 * inch, height - 4 * inch, width=img_width, height=img_height, preserveAspectRatio=True)

    # Table of detections
    data = [["Box (x1, y1, x2, y2)", "Class", "Confidence"]]
    for (x1, y1, x2, y2), cid, sc in zip(boxes, class_ids, scores):
        data.append([f"({int(x1)},{int(y1)},{int(x2)},{int(y2)})", CLASS_NAMES[cid], f"{sc:.2f}"])

    table = Table(data, colWidths=[2.5 * inch, 2 * inch, 1.5 * inch])
    style = TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.lightgrey),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
    ])
    table.setStyle(style)
    table.wrapOn(c, width, height)
    table.drawOn(c, 0.5 * inch, height - 5.5 * inch)

    c.showPage()
    c.save()

    # Cleanup temporary images
    try:
        os.remove(tmp_original)
        os.remove(tmp_annotated)
    except OSError:
        pass

    return str(out_path)

__all__ = ["generate_csv_report", "generate_pdf_report"]
