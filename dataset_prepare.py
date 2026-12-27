# dataset_prepare.py
"""Dataset preparation script for the NEU-DET (steel surface defect) dataset.

The script performs the following steps:
1. Verifies that the dataset exists under ``data/NEU-DET``.
2. Parses the Pascal VOC XML annotation files to extract bounding‑box coordinates.
3. Splits the images into train/val/test sets (80/10/10) while preserving class balance.
4. Saves the split information as ``*_list.txt`` files (one path per line).
5. Converts the Pascal VOC annotations to the YOLOv8 text format required by the
   Ultralytics trainer.

The script is deliberately lightweight – it does not download the dataset
automatically because the NEU‑DET archive is hosted on a university site that may
require manual agreement. The user should place the extracted folder at
``data/NEU-DET`` before running this script.
"""

import os
import random
import xml.etree.ElementTree as ET
from pathlib import Path
from shutil import copy2, rmtree

DATA_ROOT = Path(__file__).parent / "data" / "NEU-DET"
OUTPUT_ROOT = Path(__file__).parent / "data" / "processed"

TRAIN_RATIO = 0.8
VAL_RATIO = 0.1
TEST_RATIO = 0.1

# Mapping from class name (as used in the dataset) to a numeric id required by YOLO.
CLASS_MAP = {
    "crazing": 0,
    "inclusion": 1,
    "patches": 2,
    "pitted_surface": 3,
    "rolled-in_scale": 4,
    "scratches": 5,
}


def parse_annotation(xml_path: Path):
    """Parse a Pascal VOC XML file and return a list of objects.

    Each object is a tuple ``(class_id, x_min, y_min, x_max, y_max)``.
    """
    tree = ET.parse(xml_path)
    root = tree.getroot()
    objects = []
    for obj in root.findall('object'):
        name = obj.find('name').text.strip().lower().replace(" ", "_")
        if name == "rolled-in_scale":
            name = "rolled-in_scale"
        bbox = obj.find('bndbox')
        x_min = int(float(bbox.find('xmin').text))
        y_min = int(float(bbox.find('ymin').text))
        x_max = int(float(bbox.find('xmax').text))
        y_max = int(float(bbox.find('ymax').text))
        class_id = CLASS_MAP.get(name)
        if class_id is None:
            continue  # skip unknown classes
        objects.append((class_id, x_min, y_min, x_max, y_max))
    return objects


def convert_to_yolo_txt(objects, txt_path: Path, img_w: int = 200, img_h: int = 200):
    """Write YOLO‑style annotation file.

    YOLO format: ``class_id cx cy w h`` where coordinates are normalised to the
    image width/height and centre‑based.
    """
    lines = []
    for class_id, x_min, y_min, x_max, y_max in objects:
        w = x_max - x_min
        h = y_max - y_min
        cx = x_min + w / 2
        cy = y_min + h / 2
        # Normalise using the actual annotation image dimensions.
        cx_norm = cx / img_w
        cy_norm = cy / img_h
        w_norm = w / img_w
        h_norm = h / img_h
        lines.append(f"{class_id} {cx_norm:.6f} {cy_norm:.6f} {w_norm:.6f} {h_norm:.6f}")
    txt_path.parent.mkdir(parents=True, exist_ok=True)
    txt_path.write_text("\n".join(lines))


def prepare():
    if OUTPUT_ROOT.exists():
        rmtree(OUTPUT_ROOT)
    random.seed(42)

    if not DATA_ROOT.exists():
        raise FileNotFoundError(f"Dataset not found at {DATA_ROOT}. Please download and extract it.")

    # Gather all image files – NEU‑DET stores JPEGs in ``images`` sub‑folder.
    img_dir = DATA_ROOT / "images"
    ann_dir = DATA_ROOT / "annotations"
    images = sorted(img_dir.glob("*.png")) + sorted(img_dir.glob("*.jpg")) + sorted(img_dir.glob("*.jpeg"))
    if not images:
        raise RuntimeError("No image files found in the dataset directory.")

    # Build a mapping from class to list of image paths for stratified split.
    class_to_imgs = {c: [] for c in CLASS_MAP}
    for img_path in images:
        ann_path = ann_dir / (img_path.stem + ".xml")
        objs = parse_annotation(ann_path)
        # An image may contain multiple defect types; we assign it to the first one.
        if objs:
            class_id = objs[0][0]
            class_name = list(CLASS_MAP.keys())[list(CLASS_MAP.values()).index(class_id)]
            class_to_imgs[class_name].append((img_path, ann_path))

    # Perform stratified split
    train_list, val_list, test_list = [], [], []
    for class_name, items in class_to_imgs.items():
        random.shuffle(items)
        n = len(items)
        n_train = int(n * TRAIN_RATIO)
        n_val = int(n * VAL_RATIO)
        train_list.extend(items[:n_train])
        val_list.extend(items[n_train:n_train + n_val])
        test_list.extend(items[n_train + n_val:])

    # Helper to copy files and write YOLO txts
    def copy_split(split_items, split_name):
        img_out = OUTPUT_ROOT / split_name / "images"
        lbl_out = OUTPUT_ROOT / split_name / "labels"
        img_out.mkdir(parents=True, exist_ok=True)
        lbl_out.mkdir(parents=True, exist_ok=True)
        txt_file = OUTPUT_ROOT / f"{split_name}_list.txt"
        with txt_file.open("w") as f:
            for img_path, ann_path in split_items:
                # copy image
                dst_img = img_out / img_path.name
                copy2(img_path, dst_img)
                # convert annotation
                objects = parse_annotation(ann_path)
                tree = ET.parse(ann_path)
                size = tree.getroot().find("size")
                img_w = int(size.find("width").text)
                img_h = int(size.find("height").text)
                dst_txt = lbl_out / (img_path.stem + ".txt")
                convert_to_yolo_txt(objects, dst_txt, img_w, img_h)
                f.write(str(dst_img) + "\n")

    for split_items, name in [(train_list, "train"), (val_list, "val"), (test_list, "test")]:
        copy_split(split_items, name)

    print("Dataset preparation complete. Processed data stored in", OUTPUT_ROOT)

if __name__ == "__main__":
    prepare()
