"""Create a CLAHE-enhanced and class-balanced YOLO dataset in data/processed_clahe/
and package it as neu_det_dataset.zip for Google Colab training.

Enhancements:
1. Applies CLAHE (L-channel LAB contrast enhancement) to all train/val/test images
   to make faint Crazing cracks and Rolled-in scale flecks stand out clearly.
2. Oversamples Crazing (class 0) and Rolled-in scale (class 4) in train/ by adding
   horizontally flipped, vertically flipped, and 180-degree rotated copies with
   exact YOLO bounding-box coordinate transforms.
"""

from pathlib import Path
import shutil
import zipfile
import cv2

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "data" / "processed"
DST_DIR = ROOT / "data" / "processed_clahe"
OUT_ZIP = ROOT / "neu_det_dataset.zip"

OVERSAMPLE_CLASSES = {"0", "4"}  # 0: Crazing, 4: Rolled-in scale


def apply_clahe(img_bgr):
    lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    l_eq = clahe.apply(l_ch)
    merged = cv2.merge((l_eq, a_ch, b_ch))
    return cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)


def transform_yolo_lines(lines: list[str], mode: str) -> list[str]:
    out = []
    for line in lines:
        parts = line.strip().split()
        if len(parts) != 5:
            continue
        cls_id, xc, yc, w, h = parts[0], float(parts[1]), float(parts[2]), float(parts[3]), float(parts[4])
        if mode == "hflip":
            xc = 1.0 - xc
        elif mode == "vflip":
            yc = 1.0 - yc
        elif mode == "rot180":
            xc = 1.0 - xc
            yc = 1.0 - yc
        out.append(f"{cls_id} {xc:.6f} {yc:.6f} {w:.6f} {h:.6f}")
    return out


def main():
    if DST_DIR.exists():
        shutil.rmtree(DST_DIR)

    counts = {"train": 0, "val": 0, "test": 0, "oversampled": 0}

    for split in ("train", "val", "test"):
        img_src = SRC_DIR / split / "images"
        lbl_src = SRC_DIR / split / "labels"
        img_dst = DST_DIR / split / "images"
        lbl_dst = DST_DIR / split / "labels"
        img_dst.mkdir(parents=True, exist_ok=True)
        lbl_dst.mkdir(parents=True, exist_ok=True)

        for img_path in sorted(img_src.glob("*.*")):
            if img_path.suffix.lower() not in {".jpg", ".jpeg", ".png"}:
                continue
            img = cv2.imread(str(img_path), cv2.IMREAD_COLOR)
            if img is None:
                continue
            clahe_img = apply_clahe(img)
            cv2.imwrite(str(img_dst / img_path.name), clahe_img)

            lbl_path = lbl_src / f"{img_path.stem}.txt"
            lbl_lines = lbl_path.read_text(encoding="utf-8").splitlines() if lbl_path.exists() else []
            (lbl_dst / f"{img_path.stem}.txt").write_text("\n".join(lbl_lines), encoding="utf-8")
            counts[split] += 1

            # Oversample hard classes (Crazing & Rolled-in scale) in train only
            if split == "train" and any(line.strip().split()[0] in OVERSAMPLE_CLASSES for line in lbl_lines if line.strip()):
                for mode, flip_code in (("hflip", 1), ("vflip", 0), ("rot180", -1)):
                    aug_img = cv2.flip(clahe_img, flip_code)
                    aug_name = f"{img_path.stem}_{mode}{img_path.suffix}"
                    cv2.imwrite(str(img_dst / aug_name), aug_img)
                    aug_lines = transform_yolo_lines(lbl_lines, mode)
                    (lbl_dst / f"{img_path.stem}_{mode}.txt").write_text("\n".join(aug_lines), encoding="utf-8")
                    counts["oversampled"] += 1

    if OUT_ZIP.exists():
        OUT_ZIP.unlink()
    with zipfile.ZipFile(OUT_ZIP, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in DST_DIR.rglob("*"):
            if f.is_file():
                zf.write(f, f.relative_to(DST_DIR))

    size_mb = round(OUT_ZIP.stat().st_size / 1024 / 1024, 1)
    print(f"Done! Counts: {counts}")
    print(f"Zip created: {OUT_ZIP} ({size_mb} MB)")


if __name__ == "__main__":
    main()
