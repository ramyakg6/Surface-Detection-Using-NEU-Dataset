from pathlib import Path

import cv2


class InferenceEngine:
    """Loads the existing project models once and reuses their inference helpers."""

    def __init__(self, device: str = "cpu"):
        from src import model as model_module

        self.device = device
        self.classifier, self.detector = model_module.load_models(device)
        self.classifier_path = Path(model_module.DEFAULT_CLASSIFIER_WEIGHTS).name
        self.detector_path = Path(model_module.DEFAULT_DETECTOR_WEIGHTS).name
        self.model_module = model_module

    def run(self, image_path: str, output_dir: Path) -> dict:
        import numpy as np

        from src import gradcam, preprocess

        image_rgb = preprocess.load_image(image_path)
        tensor = preprocess.preprocess_for_classification(image_rgb)
        predicted_class, confidence, details = self.model_module.predict_class(
            self.classifier, tensor, return_details=True
        )
        image_bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
        if image_bgr is None:
            raise ValueError("The uploaded image could not be read.")
        boxes, class_ids, scores = self.model_module.detect_defects(
            self.detector, image_bgr, conf=0.45
        )
        annotated = preprocess.overlay_boxes(
            image_bgr.copy(), boxes, class_ids, scores, self.model_module.CLASS_NAMES
        )
        heatmap, _, _ = gradcam.gradcam_heatmap(image_path, self.device, self.classifier)

        output_dir.mkdir(parents=True, exist_ok=True)
        stem = Path(image_path).stem
        annotated_path = output_dir / f"{stem}_annotated.png"
        gradcam_path = output_dir / f"{stem}_gradcam.png"
        if not cv2.imwrite(str(annotated_path), annotated):
            raise RuntimeError("Could not save the annotated inspection image.")
        if not cv2.imwrite(str(gradcam_path), heatmap):
            raise RuntimeError("Could not save the Grad-CAM image.")

        detections = [
            {
                "class": self.model_module.CLASS_NAMES[class_id],
                "class_id": int(class_id),
                "confidence": float(score),
                "xyxy": [float(value) for value in box],
            }
            for box, class_id, score in zip(boxes, class_ids, scores)
        ]
        class_probs = details.get("class_probabilities", {})
        top_3 = [
            {"class": cls_name, "confidence": float(prob)}
            for cls_name, prob in sorted(class_probs.items(), key=lambda kv: kv[1], reverse=True)[:3]
        ]
        if predicted_class == "No_Defect":
            severity = "None"
        elif confidence >= 0.85 or len(detections) >= 3:
            severity = "High"
        elif confidence >= 0.65 or len(detections) >= 1:
            severity = "Medium"
        else:
            severity = "Low"
        return {
            "predicted_class": predicted_class,
            "confidence": float(confidence),
            "is_ambiguous": details.get("is_ambiguous", False),
            "uncertainty_warning": details.get("uncertainty_warning"),
            "second_class": details.get("second_class"),
            "second_confidence": details.get("second_confidence"),
            "margin": details.get("margin"),
            "top_3": top_3,
            "severity": severity,
            "boxes": detections,
            "annotated_path": str(annotated_path),
            "gradcam_path": str(gradcam_path),
            "model_versions": f"{self.classifier_path}; {self.detector_path}",
        }
