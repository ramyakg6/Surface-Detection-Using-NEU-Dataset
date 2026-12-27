# src/preprocess.py
"""Utility functions for image preprocessing.

- Handles loading grayscale images and converting them to 3‑channel RGB.
- Provides transforms for classification (ResNet/EfficientNet) and detection (YOLOv8).
- Uses OpenCV and Torchvision transforms.
"""

import cv2
import numpy as np
from torchvision import transforms

# Common image size for classification models (ResNet/EfficientNet)
CLASS_IMG_SIZE = (224, 224)
# Detection models (YOLOv8) accept variable sizes, but we resize for consistency
DETECT_IMG_SIZE = (640, 640)

# Normalisation parameters for ImageNet pretrained models
_IMAGENET_MEAN = [0.485, 0.456, 0.406]
_IMAGENET_STD = [0.229, 0.224, 0.225]


def load_image(path: str) -> np.ndarray:
    """Load an image from *path*.

    Returns a 3‑channel NumPy array in RGB order (grayscale images are
    converted via ``cv2.COLOR_GRAY2RGB``).
    """
    img = cv2.imread(path, cv2.IMREAD_GRAYSCALE)
    if img is None:
        raise FileNotFoundError(f"Image not found: {path}")
    # Convert to 3‑channel RGB (required by pretrained models)
    img_rgb = cv2.cvtColor(img, cv2.COLOR_GRAY2RGB)
    return img_rgb


def preprocess_for_classification(img: np.ndarray) -> np.ndarray:
    """Resize, normalise and convert image to a tensor suitable for classification.

    Parameters
    ----------
    img: np.ndarray
        3‑channel RGB image.

    Returns
    -------
    torch.Tensor
        Normalised tensor of shape (3, 224, 224).
    """
    transform = transforms.Compose([
        transforms.ToPILImage(),
        transforms.Resize(CLASS_IMG_SIZE),
        transforms.ToTensor(),
        transforms.Normalize(mean=_IMAGENET_MEAN, std=_IMAGENET_STD),
    ])
    return transform(img)


def preprocess_for_detection(img: np.ndarray) -> np.ndarray:
    """Resize image for YOLOv8 detection while keeping aspect ratio.

    Returns the resized BGR image (YOLOv8 expects BGR).
    """
    resized = cv2.resize(img, DETECT_IMG_SIZE, interpolation=cv2.INTER_LINEAR)
    return resized


def overlay_boxes(image: np.ndarray, boxes, labels, scores, class_names, color=(0, 255, 0)):
    """Draw bounding boxes on *image*.

    Parameters
    ----------
    image: np.ndarray (BGR)
    boxes: iterable of (x1, y1, x2, y2)
    labels: iterable of integer class ids
    scores: iterable of confidence scores
    class_names: list mapping ids to readable names
    color: BGR tuple for box colour
    """
    for (x1, y1, x2, y2), cls_id, conf in zip(boxes, labels, scores):
        cv2.rectangle(image, (int(x1), int(y1)), (int(x2), int(y2)), color, 2)
        txt = f"{class_names[cls_id]} {conf:.2f}"
        cv2.putText(image, txt, (int(x1), int(y1) - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)
    return image
