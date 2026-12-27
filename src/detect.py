# src/detect.py
"""Inference wrapper for YOLOv8 defect localisation.

Provides a high‑level ``detect_image`` function that:
1. Loads the detection model (using the helper in ``model.py``).
2. Runs inference on a NumPy BGR image.
3. Returns the original image with bounding boxes drawn and the raw detection results.
"""

from pathlib import Path
from typing import Tuple, List

import cv2
import numpy as np

from .model import DEFAULT_DETECTOR_WEIGHTS, get_detection_model, detect_defects, CLASS_NAMES
from .preprocess import overlay_boxes

# Environment variable can override the default weight location.
DEFAULT_WEIGHTS = DEFAULT_DETECTOR_WEIGHTS


def _load_model(device: str = "cpu"):
    """Load the YOLOv8 model once and cache it.
    """
    # Simple singleton pattern – the function attribute persists across calls.
    if not hasattr(_load_model, "model"):
        _load_model.model = get_detection_model(weights_path=DEFAULT_WEIGHTS, device=device)
    return _load_model.model


def detect_image(image_path: str, device: str = "cpu") -> Tuple[np.ndarray, List[Tuple[float, float, float, float]], List[int], List[float]]:
    """Run defect localisation on a single image.

    Parameters
    ----------
    image_path: str
        Path to the image file (grayscale or colour). The image is read with OpenCV.
    device: str, optional
        ``"cpu"`` or ``"cuda"``.

    Returns
    -------
    annotated_img: np.ndarray
        BGR image with bounding boxes drawn.
    boxes: list of (x1, y1, x2, y2)
    class_ids: list of int (indices into ``CLASS_NAMES``)
    scores: list of float confidence values
    """
    # Load and keep original colour order for drawing.
    img_bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
    if img_bgr is None:
        raise FileNotFoundError(f"Unable to read image: {image_path}")

    # YOLOv8 works directly with BGR arrays.
    model = _load_model(device)
    boxes, class_ids, scores = detect_defects(model, img_bgr)
    annotated = overlay_boxes(img_bgr.copy(), boxes, class_ids, scores, CLASS_NAMES)
    return annotated, boxes, class_ids, scores

__all__ = ["detect_image"]
