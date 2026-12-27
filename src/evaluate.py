# src/evaluate.py
"""Evaluation utilities for classification and detection models.

The module provides two high‑level functions:

* ``evaluate_classification`` – computes accuracy, precision, recall, F1‑score and a
  confusion matrix on a test ``DataLoader`` using scikit‑learn metrics.
* ``evaluate_detection`` – runs the Ultralytics YOLOv8 validator on the processed
  dataset and returns the mAP@0.5 metric.

Both functions are intended to be called from ``train.py`` after training or from
a separate notebook for reporting purposes.
"""

from pathlib import Path
from typing import Tuple, Dict, Any

import torch
import numpy as np
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, confusion_matrix

from torch.utils.data import DataLoader

# Classification -----------------------------------------------------------------

def evaluate_classification(model: torch.nn.Module, test_loader: DataLoader, device: str = "cpu") -> Dict[str, Any]:
    """Run inference on ``test_loader`` and return a dictionary of metrics.

    The returned dictionary contains:
    ``accuracy``, ``precision``, ``recall``, ``f1`` and ``confusion_matrix``.
    ``confusion_matrix`` is a NumPy array with shape ``(num_classes, num_classes)``.
    """
    model.to(device)
    model.eval()
    all_preds = []
    all_labels = []
    with torch.no_grad():
        for imgs, labels in test_loader:
            imgs = imgs.to(device)
            labels = labels.to(device)
            outputs = model(imgs)
            _, pred = torch.max(outputs, 1)
            all_preds.extend(pred.cpu().numpy())
            all_labels.extend(labels.cpu().numpy())

    y_true = np.array(all_labels)
    y_pred = np.array(all_preds)
    acc = accuracy_score(y_true, y_pred)
    prec = precision_score(y_true, y_pred, average="weighted", zero_division=0)
    rec = recall_score(y_true, y_pred, average="weighted", zero_division=0)
    f1 = f1_score(y_true, y_pred, average="weighted", zero_division=0)
    cm = confusion_matrix(y_true, y_pred)

    return {
        "accuracy": acc,
        "precision": prec,
        "recall": rec,
        "f1": f1,
        "confusion_matrix": cm,
    }

# Detection ---------------------------------------------------------------------

def evaluate_detection(data_root: Path, weights_path: str, device: str = "cpu") -> Tuple[float, Dict[str, Any]]:
    """Validate a YOLOv8 model on the processed dataset.

    Parameters
    ----------
    data_root: Path
        Directory that contains ``train``, ``val`` and ``test`` sub‑folders as
        created by ``dataset_prepare.py``.
    weights_path: str
        Path to the ``.pt`` file containing the trained detector weights.
    device: str, optional
        ``"cpu"`` or ``"cuda"``.

    Returns
    -------
    map50: float
        Mean Average Precision at IoU=0.5.
    stats: dict
        Full validation statistics returned by Ultralytics (contains per‑class
        AP, mAP@0.5:0.95, etc.).
    """
    from ultralytics import YOLO
    import yaml

    # Build temporary data YAML for the validator (same format as used in training).
    data_yaml_path = data_root / "dataset.yaml"
    yaml_content = {
        "path": str(data_root),
        "train": "train/images",
        "val": "val/images",
        "test": "test/images",
        "names": {i: name for i, name in enumerate([
            "Crazing",
            "Inclusion",
            "Patches",
            "Pitted surface",
            "Rolled‑in scale",
            "Scratches",
        ])},
    }
    data_yaml_path.write_text(yaml.dump(yaml_content))

    model = YOLO(weights_path)
    # Run validation on the *test* split.
    metrics = model.val(data=str(data_yaml_path), batch=16, imgsz=640, device=device, save=False, verbose=False)
    map50 = metrics.box.map50  # type: ignore[attr-defined]
    return map50, metrics.results_dict  # type: ignore[attr-defined]

__all__ = ["evaluate_classification", "evaluate_detection"]
