"""
src/generate_no_defect.py
─────────────────────────
Crop "No_Defect" patches from NEU-DET images by selecting rectangular regions
that do NOT overlap any annotated bounding box.

Strategy
--------
For each 200×200 NEU-DET image we try six candidate rectangles:
  top-left, top-right, bottom-left, bottom-right, top-center, bottom-center
  (each 80×80, then 64×64 fallback)
We keep the first candidate that has zero IoU with every defect box.
If a valid patch is found it is saved to data/NEU-DET/images/ as
  no_defect_<n>.jpg

Target: ~300 images  (matches the 300 images per class in NEU-DET)

Usage:
    python src/generate_no_defect.py [--max 300]
"""

import os
import glob
import argparse
import xml.etree.ElementTree as ET
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent          # project root
IMG_DIR  = ROOT / "data" / "NEU-DET" / "images"
ANN_DIR  = ROOT / "data" / "NEU-DET" / "annotations"
OUT_DIR  = IMG_DIR                                      # save into same folder


def parse_boxes(xml_path: Path):
    """Return list of (xmin, ymin, xmax, ymax) from Pascal VOC XML."""
    boxes = []
    if not xml_path.exists():
        return boxes
    tree = ET.parse(xml_path)
    root = tree.getroot()
    for obj in root.findall("object"):
        bb = obj.find("bndbox")
        if bb is None:
            continue
        xmin = int(float(bb.find("xmin").text))
        ymin = int(float(bb.find("ymin").text))
        xmax = int(float(bb.find("xmax").text))
        ymax = int(float(bb.find("ymax").text))
        boxes.append((xmin, ymin, xmax, ymax))
    return boxes


def overlaps(cx1, cy1, cx2, cy2, boxes):
    """Return True if rectangle (cx1,cy1,cx2,cy2) overlaps any box."""
    for (bx1, by1, bx2, by2) in boxes:
        # check intersection
        ix1 = max(cx1, bx1)
        iy1 = max(cy1, by1)
        ix2 = min(cx2, bx2)
        iy2 = min(cy2, by2)
        if ix1 < ix2 and iy1 < iy2:
            return True
    return False


def candidate_regions(img_w: int, img_h: int, patch: int = 80):
    """Generate candidate (x1, y1, x2, y2) rectangles inside the image."""
    half = patch
    candidates = []
    # corners
    candidates.append((0,              0,              half,         half))          # top-left
    candidates.append((img_w - half,   0,              img_w,        half))          # top-right
    candidates.append((0,              img_h - half,   half,         img_h))         # bottom-left
    candidates.append((img_w - half,   img_h - half,   img_w,        img_h))         # bottom-right
    # center-top / center-bottom strips
    cx = img_w // 2
    cy = img_h // 2
    candidates.append((cx - half//2, 0,            cx + half//2, half))             # top-center
    candidates.append((cx - half//2, img_h - half, cx + half//2, img_h))            # bottom-center
    # center cross (sometimes defect free)
    candidates.append((cx - half//2, cy - half//2, cx + half//2, cy + half//2))    # center
    return candidates


def find_clean_patch(img, boxes, min_patch=64, max_patch=80):
    h, w = img.shape[:2]
    for patch_size in [max_patch, min_patch]:
        for (x1, y1, x2, y2) in candidate_regions(w, h, patch_size):
            if not overlaps(x1, y1, x2, y2, boxes):
                return img[y1:y2, x1:x2]
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--max", type=int, default=300,
                        help="Maximum number of no-defect patches to generate")
    args = parser.parse_args()

    # Collect all NEU-DET images (exclude any existing no_defect_ images)
    all_imgs = sorted(
        p for p in IMG_DIR.glob("*.jpg")
        if not p.name.startswith("no_defect_")
    )
    print(f"Found {len(all_imgs)} source NEU-DET images")

    saved = 0
    skipped = 0

    for img_path in all_imgs:
        if saved >= args.max:
            break

        # Find matching XML
        stem = img_path.stem            # e.g. "crazing_001"
        xml_path = ANN_DIR / (stem + ".xml")
        boxes = parse_boxes(xml_path)

        # Load image (grayscale → keep as is; BGR for saving)
        img = cv2.imread(str(img_path))
        if img is None:
            skipped += 1
            continue

        patch = find_clean_patch(img, boxes)
        if patch is None:
            skipped += 1
            continue

        out_name = f"no_defect_{saved + 1:04d}.jpg"
        out_path = OUT_DIR / out_name
        cv2.imwrite(str(out_path), patch)
        saved += 1

    print(f"Saved {saved} no-defect patches  (skipped {skipped} images with no clean region)")
    print(f"Output directory: {OUT_DIR}")


if __name__ == "__main__":
    main()
