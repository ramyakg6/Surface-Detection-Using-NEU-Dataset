# src/gradcam.py
"""Grad‑CAM visualisation utilities for the classification model.

The function ``gradcam_heatmap`` returns a heat‑map image (RGB) that can be
overlayed onto the original image to explain why the classifier chose a
particular class.

It relies on the ``torchcam`` library which works with any torchvision
model that exposes a feature‑map layer. For ResNet‑50 we use the ``layer4``
output.
"""

from typing import Optional, Tuple

import cv2
import numpy as np
import torch
from torchcam.methods import GradCAM
from torchvision import transforms

from .model import DEFAULT_CLASSIFIER_WEIGHTS, get_classification_model, CLASS_NAMES
from .preprocess import load_image

# Normalisation parameters – must match those used during training.
_IMAGENET_MEAN = [0.485, 0.456, 0.406]
_IMAGENET_STD = [0.229, 0.224, 0.225]


def _prepare_tensor(img: np.ndarray, device: str = "cpu") -> torch.Tensor:
    """Convert a NumPy RGB image to a normalised ``torch.Tensor``.

    The image is first resized to 224×224 (the classifier input size).
    """
    pil_img = transforms.ToPILImage()(img)
    transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=_IMAGENET_MEAN, std=_IMAGENET_STD),
    ])
    return transform(pil_img).unsqueeze(0).to(device)


def gradcam_heatmap(
    image_path: str,
    device: str = "cpu",
    model: Optional[torch.nn.Module] = None,
) -> Tuple[np.ndarray, str, float]:
    """Generate a Grad‑CAM heat‑map for *image_path*.

    Returns a tuple ``(overlay, predicted_class, confidence)`` where *overlay*
    is a BGR ``np.ndarray`` ready for ``st.image`` and the other two values are
    the classification result.
    """
    # Load original image (grayscale -> 3‑channel RGB) and keep a copy for overlay.
    orig_rgb = load_image(image_path)  # returns RGB as np.ndarray
    orig_bgr = cv2.cvtColor(orig_rgb, cv2.COLOR_RGB2BGR)

    # Reuse the app's classifier, or load the configured trained weights.
    if model is None:
        model = get_classification_model(
            weights_path=DEFAULT_CLASSIFIER_WEIGHTS, device=device
        )
    model.eval()
    tensor = _prepare_tensor(orig_rgb, device)

    # Remove the extractor's hooks on exit so repeated app runs don't accumulate them.
    with GradCAM(model, target_layer="layer4") as cam_extractor:
        out = model(tensor)
        probs = torch.nn.functional.softmax(out, dim=1).squeeze(0)
        confidence, pred_idx = torch.max(probs, dim=0)
        class_name = CLASS_NAMES[int(pred_idx)]
        activation_map = cam_extractor(pred_idx.item(), out)
        heatmap = activation_map[0].squeeze().cpu().numpy()
    heatmap = (heatmap - heatmap.min()) / (heatmap.max() - heatmap.min() + 1e-8)  # [0,1]
    heatmap = np.uint8(255 * heatmap)
    heatmap = cv2.applyColorMap(heatmap, cv2.COLORMAP_JET)

    # Resize heatmap to original image size.
    heatmap_resized = cv2.resize(heatmap, (orig_bgr.shape[1], orig_bgr.shape[0]))
    # Overlay with 0.4 alpha.
    overlay = cv2.addWeighted(orig_bgr, 0.6, heatmap_resized, 0.4, 0)
    return overlay, class_name, float(confidence.detach())

__all__ = ["gradcam_heatmap"]
