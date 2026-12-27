# app.py
"""Streamlit web application for steel surface defect detection and localisation.

Features
--------
1. Upload a steel strip image (grayscale or colour).
2. Run classification (ResNet‑50) to predict defect type.
3. Run YOLOv8 detection to draw bounding boxes around defects.
4. Generate a Grad‑CAM heat‑map explaining the classification.
5. Display original, annotated, and Grad‑CAM images side‑by‑side.
6. Allow download of the annotated image and a PDF/CSV inspection report.

The heavy models are loaded lazily on first use and cached for subsequent
inferences. All paths are resolved relative to the project root.
"""

import io
import torch
import os
from pathlib import Path
from typing import Tuple, List

import streamlit as st
import numpy as np
import cv2

# Ensure the ``src`` package is importable.
import src.preprocess as preprocess
import src.model as model_mod
import src.detect as detect_mod
import src.gradcam as gradcam_mod
import src.report as report_mod

# ---------------------------------------------------------------------------
# Helper utilities
# ---------------------------------------------------------------------------

def _load_models(device: str = "cpu"):
    """Load classification and detection models, caching them in ``st.session_state``.
    """
    if "clf_model" not in st.session_state:
        st.session_state.clf_model, st.session_state.det_model = model_mod.load_models(device)
    return st.session_state.clf_model, st.session_state.det_model


def _run_classification(clf_model, img_path: str) -> Tuple[str, float, np.ndarray]:
    """Run classification and return class name, confidence and a Tensor image.
    """
    img_rgb = preprocess.load_image(img_path)  # RGB ndarray
    tensor = preprocess.preprocess_for_classification(img_rgb)
    class_name, confidence = model_mod.predict_class(clf_model, tensor)
    return class_name, confidence, tensor


def _run_detection(det_model, img_path: str) -> Tuple[np.ndarray, List[Tuple[float, float, float, float]], List[int], List[float]]:
    """Run YOLOv8 detection and return annotated image and raw results.
    """
    annotated, boxes, class_ids, scores = detect_mod.detect_image(img_path)
    return annotated, boxes, class_ids, scores


def _run_gradcam(clf_model, img_path: str, device: str = "cpu") -> Tuple[np.ndarray, str, float]:
    """Create a Grad‑CAM overlay.
    """
    overlay, pred_class, confidence = gradcam_mod.gradcam_heatmap(img_path, device, clf_model)
    return overlay, pred_class, confidence

# ---------------------------------------------------------------------------
# Streamlit layout
# ---------------------------------------------------------------------------

def main():
    st.set_page_config(page_title="Steel Surface Inspection", layout="wide")
    st.title("🛠️ AI‑Based Steel Surface Defect Inspection")
    st.write(
        "Upload an image of a hot‑rolled steel strip and the system will classify the defect, "
        "draw localisation bounding boxes, and show a Grad‑CAM heat‑map for explainability."
    )

    device = "cuda" if torch.cuda.is_available() else "cpu"

    # Model loading – cached
    clf_model, det_model = _load_models(device)

    uploaded_file = st.file_uploader("Choose a steel strip image (PNG/JPG)", type=["png", "jpg", "jpeg"])
    if uploaded_file is not None:
        # Save uploaded file to a temporary location for OpenCV
        temp_dir = Path("./tmp_uploads")
        temp_dir.mkdir(exist_ok=True)
        img_path = temp_dir / uploaded_file.name
        img_path.write_bytes(uploaded_file.getvalue())

        # Display original image
        col1, col2, col3 = st.columns(3)
        with col1:
            st.subheader("Original Image")
            st.image(str(img_path), use_container_width=True)

        # Run pipelines
        with st.spinner("Running inference …"):
            class_name, class_conf, _ = _run_classification(clf_model, str(img_path))
            annotated_img, boxes, cls_ids, scores = _run_detection(det_model, str(img_path))
            gradcam_img, _, _ = _run_gradcam(clf_model, str(img_path), device)

        # Show results
        with col2:
            st.subheader("Classification")
            st.metric(label="Defect Class", value=class_name, delta=f"{class_conf*100:.1f}% confidence")
            st.subheader("Grad‑CAM Heatmap")
            st.image(cv2.cvtColor(gradcam_img, cv2.COLOR_BGR2RGB), use_container_width=True)

        with col3:
            st.subheader("Detection (YOLOv8)")
            st.image(cv2.cvtColor(annotated_img, cv2.COLOR_BGR2RGB), use_container_width=True)
            if boxes:
                st.write(f"Detected **{len(boxes)}** defect region(s).")
            else:
                st.write("No defects detected.")

        # Report download options
        st.markdown("---")
        st.subheader("Download Inspection Report")
        col_csv, col_pdf, col_img = st.columns(3)
        # CSV report
        csv_path = report_mod.generate_csv_report(
            image_path=str(img_path),
            pred_class=class_name,
            confidence=class_conf,
            boxes=boxes,
            class_ids=cls_ids,
            scores=scores,
        )
        with open(csv_path, "rb") as f:
            col_csv.download_button(
                label="Download CSV",
                data=f,
                file_name=Path(csv_path).name,
                mime="text/csv",
            )
        # PDF report
        pdf_path = report_mod.generate_pdf_report(
            original_path=str(img_path),
            annotated_img=annotated_img,
            pred_class=class_name,
            confidence=class_conf,
            boxes=boxes,
            class_ids=cls_ids,
            scores=scores,
        )
        with open(pdf_path, "rb") as f:
            col_pdf.download_button(
                label="Download PDF",
                data=f,
                file_name=Path(pdf_path).name,
                mime="application/pdf",
            )
        # Annotated image download
        annotated_path = Path("reports") / f"{Path(img_path).stem}_annotated.png"
        annotated_path.parent.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(annotated_path), annotated_img)
        with open(annotated_path, "rb") as f:
            col_img.download_button(
                label="Download Annotated Image",
                data=f,
                file_name=annotated_path.name,
                mime="image/png",
            )

        st.success("Inference completed!")

if __name__ == "__main__":
    main()
