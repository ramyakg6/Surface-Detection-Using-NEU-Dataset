"""
src/add_no_defect_to_split.py
──────────────────────────────
Distribute the generated no_defect_*.jpg images into the processed dataset split:
  240 → data/processed/train/images/
   30 → data/processed/val/images/
   30 → data/processed/test/images/

Also creates empty YOLO label .txt files (zero boxes = no defects for the detector).
Run AFTER generate_no_defect.py has produced at least 300 images.

Usage:
    python src/add_no_defect_to_split.py
"""

import shutil
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "data" / "NEU-DET" / "images"

SPLITS = {
    "train": 240,
    "val":    30,
    "test":   30,
}

def main():
    all_nd = sorted(SRC_DIR.glob("no_defect_*.jpg"))
    total_needed = sum(SPLITS.values())    # 300

    if len(all_nd) < total_needed:
        print(f"WARNING: Only {len(all_nd)} no_defect images available "
              f"(need {total_needed}). Using all available.")
        # Rebalance proportionally
        ratio = len(all_nd) / total_needed
        for k in SPLITS:
            SPLITS[k] = max(1, int(SPLITS[k] * ratio))

    random.seed(42)
    random.shuffle(all_nd)

    offset = 0
    for split_name, count in SPLITS.items():
        img_dst  = ROOT / "data" / "processed" / split_name / "images"
        lbl_dst  = ROOT / "data" / "processed" / split_name / "labels"
        img_dst.mkdir(parents=True, exist_ok=True)
        lbl_dst.mkdir(parents=True, exist_ok=True)

        batch = all_nd[offset: offset + count]
        offset += count

        for src_path in batch:
            dst_img = img_dst / src_path.name
            dst_lbl = lbl_dst / (src_path.stem + ".txt")

            shutil.copy2(src_path, dst_img)

            # Empty label = no bounding boxes (detector ignores these for training)
            if not dst_lbl.exists():
                dst_lbl.write_text("")

        print(f"[{split_name:5s}] copied {len(batch)} images → {img_dst}")

    print("Done. No_Defect class images added to processed splits.")


if __name__ == "__main__":
    main()
