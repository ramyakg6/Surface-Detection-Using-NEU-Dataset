# src/model.py
"""Model utilities for classification and detection.

- Loads a ResNet‑50 (or EfficientNet) classifier fine‑tuned for the 7 defect/no-defect classes.
- Provides a wrapper for the Ultralytics YOLOv8 detection model.
- Exposes simple ``predict_class`` and ``detect_defects`` functions used by the web app.
"""

import os
from pathlib import Path
from typing import Tuple, List

import torch
import torch.nn as nn
from torchvision import models, transforms

# YOLOv8 import – the ultralytics package lazily loads heavy dependencies
from ultralytics import YOLO

# ---------------------------------------------------------------------------
# Classification model
# ---------------------------------------------------------------------------

CLASS_NAMES = [
    "Crazing",
    "Inclusion",
    "Patches",
    "Pitted surface",
    "Rolled-in scale",
    "Scratches",
]

NUM_CLASSES = len(CLASS_NAMES)
DEFAULT_CLASSIFIER_WEIGHTS = os.getenv(
    "CLASSIFIER_WEIGHTS", "models/classifier_retrained_nov12.pth"
)
DEFAULT_DETECTOR_WEIGHTS = os.getenv("DETECTOR_WEIGHTS", "models/detector.pt")
DEFAULT_DETECTOR_CONF = float(os.getenv("DETECTOR_CONF_THRESHOLD", "0.45"))

def get_classification_model(weights_path: str = None, device: str = "cpu") -> nn.Module:
    """Return a ResNet‑50 model fine‑tuned for the NEU‑DET classes.

    Parameters
    ----------
    weights_path: str, optional
        Path to a ``.pth`` file containing the fine‑tuned weights. If ``None``,
        the model is initialized with ImageNet weights and a new classifier head.
        A specified but missing checkpoint raises ``FileNotFoundError``.
    device: str, default ``"cpu"``
        ``"cpu"`` or ``"cuda"``.
    """
    checkpoint_path = Path(weights_path) if weights_path else None
    if checkpoint_path is not None and not checkpoint_path.is_file():
        raise FileNotFoundError(f"Classifier weights not found: {checkpoint_path}")
    has_checkpoint = checkpoint_path is not None
    model = models.resnet50(
        weights=None if has_checkpoint else models.ResNet50_Weights.IMAGENET1K_V1
    )
    # Replace the final fully‑connected layer
    in_features = model.fc.in_features
    model.fc = nn.Linear(in_features, NUM_CLASSES)
    if has_checkpoint:
        state = torch.load(checkpoint_path, map_location=device)
        model.load_state_dict(state)
    model.to(device)
    model.eval()
    return model

# ---------------------------------------------------------------------------
# YOLOv8 detection model
# ---------------------------------------------------------------------------

def get_detection_model(weights_path: str = None, device: str = "cpu") -> YOLO:
    """Load a YOLOv8 model.

    If ``weights_path`` points to a custom ``.pt`` file it will be used. If it is
    ``None``, the smallest publicly available YOLOv8 model (``yolov8n``) is loaded.
    A specified but missing checkpoint raises ``FileNotFoundError``.
    """
    if weights_path:
        checkpoint_path = Path(weights_path)
        if not checkpoint_path.is_file():
            raise FileNotFoundError(f"Detector weights not found: {checkpoint_path}")
        model = YOLO(str(checkpoint_path))
    else:
        # ``yolov8n`` is ~5 MB and works well for a proof‑of‑concept.
        model = YOLO("yolov8n.pt")
    model.to(device)
    return model

# ---------------------------------------------------------------------------
# Inference helpers
# ---------------------------------------------------------------------------

def predict_class(model: nn.Module, img_tensor: torch.Tensor, return_details: bool = False) -> Tuple:
    """Return the predicted class name and confidence score.

    ``img_tensor`` must be a ``torch.Tensor`` of shape ``(3, H, W)`` ready for the
    classifier (already normalised). The function runs a forward pass on the
    provided ``model`` (already on the correct device) and returns the highest
    scoring class.

    If ``return_details=True``, returns a tuple ``(class_name, confidence, details)``
    where ``details`` contains uncertainty analysis, top-2 margins, and ambiguity flags.
    """
    with torch.no_grad():
        logits = model(img_tensor.unsqueeze(0))  # add batch dimension
        probs = torch.nn.functional.softmax(logits, dim=1).squeeze(0)
        sorted_probs, sorted_indices = torch.sort(probs, descending=True)
        confidence = float(sorted_probs[0])
        top_class = CLASS_NAMES[int(sorted_indices[0])]

    if not return_details:
        return top_class, confidence

    second_confidence = float(sorted_probs[1]) if len(sorted_probs) > 1 else 0.0
    second_class = CLASS_NAMES[int(sorted_indices[1])] if len(sorted_indices) > 1 else None
    margin = confidence - second_confidence
    # Ambiguous if top confidence is low (< 0.70) or margin between top-2 classes is narrow (< 0.15)
    is_ambiguous = bool(confidence < 0.70 or margin < 0.15)
    details = {
        "second_class": second_class,
        "second_confidence": second_confidence,
        "margin": margin,
        "is_ambiguous": is_ambiguous,
        "uncertainty_warning": (
            f"Ambiguous prediction: {top_class} ({confidence*100:.1f}%) is close to {second_class} ({second_confidence*100:.1f}%). Please inspect strip manually."
            if is_ambiguous else None
        ),
        "class_probabilities": {CLASS_NAMES[i]: float(probs[i]) for i in range(len(CLASS_NAMES))},
    }
    return top_class, confidence, details


def detect_defects(
    model: YOLO,
    img: "np.ndarray",
    conf: float = None,
    augment: bool = False,
) -> Tuple[List[Tuple[float, float, float, float]], List[int], List[float]]:
    """Run YOLOv8 on a NumPy image (BGR) and return boxes, class ids and scores.

    The returned ``boxes`` are ``(x1, y1, x2, y2)`` in pixel coordinates
    corresponding to the original image size.
    """
    threshold = conf if conf is not None else DEFAULT_DETECTOR_CONF
    results = model(img, conf=threshold, augment=augment)  # YOLO accepts a NumPy BGR image directly with confidence cutoff
    # ``results`` is a list with one element per image; we have only one.
    result = results[0]
    boxes = result.boxes.xyxy.cpu().numpy().tolist()
    class_ids = result.boxes.cls.cpu().numpy().astype(int).tolist()
    scores = result.boxes.conf.cpu().numpy().tolist()
    return boxes, class_ids, scores

# Convenience wrappers used by the Streamlit app -------------------------------------------------

def load_models(device: str = "cpu"):
    """Load both classification and detection models.

    Returns a tuple ``(clf_model, det_model)``.
    """
    clf = get_classification_model(DEFAULT_CLASSIFIER_WEIGHTS, device)
    det = get_detection_model(DEFAULT_DETECTOR_WEIGHTS, device)
    return clf, det

__all__ = [
    "CLASS_NAMES",
    "get_classification_model",
    "get_detection_model",
    "predict_class",
    "detect_defects",
    "load_models",
]
