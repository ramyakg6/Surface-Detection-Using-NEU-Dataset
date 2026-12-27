import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.main import create_app


class FakeInference:
    def run(self, image_path, output_dir):
        image = cv2.imread(image_path)
        annotated = output_dir / "annotated.png"
        heatmap = output_dir / "heatmap.png"
        assert cv2.imwrite(str(annotated), image)
        assert cv2.imwrite(str(heatmap), image)
        return {
            "predicted_class": "Scratches",
            "confidence": 0.87,
            "is_ambiguous": False,
            "uncertainty_warning": None,
            "boxes": [
                {
                    "class": "Scratches",
                    "class_id": 5,
                    "confidence": 0.76,
                    "xyxy": [1.0, 1.0, 5.0, 5.0],
                }
            ],
            "annotated_path": str(annotated),
            "gradcam_path": str(heatmap),
            "model_versions": "classifier.pth; detector.pt",
        }


@pytest.fixture
def client(tmp_path):
    database = (tmp_path / "test.sqlite").as_posix()
    app = create_app(
        load_models_on_startup=False,
        database_url=f"sqlite:///{database}",
        storage_dir=tmp_path / "storage",
        inference_runner=FakeInference(),
    )
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def inspector_token(client):
    response = client.post(
        "/api/auth/login",
        data={"username": "inspector", "password": "inspector12345"},
    )
    assert response.status_code == 200
    return response.json()["access_token"]


def _image_upload():
    success, encoded = cv2.imencode(".png", np.zeros((8, 8, 3), dtype=np.uint8))
    assert success
    return {"file": ("sample.png", encoded.tobytes(), "image/png")}


def test_login_and_authenticated_inspect(client, inspector_token):
    response = client.post(
        "/api/inspect",
        headers={"Authorization": f"Bearer {inspector_token}"},
        files=_image_upload(),
        data={"batch_id": "COIL-42", "shift": "Night"},
    )
    assert response.status_code == 200
    result = response.json()
    assert result["predicted_class"] == "Scratches"
    assert result["confidence"] == pytest.approx(0.87)
    assert result["num_boxes"] == 1
    assert result["inspection_id"] == result["id"]
    assert result["annotated_url"].startswith("/media/uploads/")
    assert result["coil_or_batch_id"] == "COIL-42"
    assert "is_ambiguous" in result

    # Media endpoint requires authentication
    unauth_media = client.get(result["annotated_url"])
    assert unauth_media.status_code == 401

    # Authenticated media request succeeds
    media_response = client.get(
        result["annotated_url"],
        headers={"Authorization": f"Bearer {inspector_token}"},
    )
    assert media_response.status_code == 200

    # Also test query parameter token access for media
    query_media = client.get(f"{result['annotated_url']}?token={inspector_token}")
    assert query_media.status_code == 200


def test_inspection_requires_login_and_rejects_non_image(client):
    response = client.post("/api/inspect", files=_image_upload())
    assert response.status_code == 401

    token = client.post(
        "/api/auth/login",
        data={"username": "inspector", "password": "inspector12345"},
    ).json()["access_token"]
    response = client.post(
        "/api/inspect",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("fake.png", b"not an image", "image/png")},
    )
    assert response.status_code == 415


def test_history_filters_and_supervisor_review(client, inspector_token):
    inspected = client.post(
        "/api/inspect",
        headers={"Authorization": f"Bearer {inspector_token}"},
        files=_image_upload(),
        data={"batch_id": "COIL-42"},
    )
    inspection_id = inspected.json()["id"]

    history = client.get(
        "/api/inspections",
        headers={"Authorization": f"Bearer {inspector_token}"},
        params={"defect_class": "Scratches", "batch_id": "COIL-42", "page": 1},
    )
    assert history.status_code == 200
    assert history.json()["total"] == 1
    assert history.json()["items"][0]["id"] == inspection_id

    denied = client.patch(
        f"/api/inspections/{inspection_id}",
        headers={"Authorization": f"Bearer {inspector_token}"},
        json={"verdict": "Accepted", "reviewer_note": "Checked"},
    )
    assert denied.status_code == 403

    supervisor_token = client.post(
        "/api/auth/login",
        data={"username": "admin", "password": "admin12345"},
    ).json()["access_token"]
    reviewed = client.patch(
        f"/api/inspections/{inspection_id}",
        headers={"Authorization": f"Bearer {supervisor_token}"},
        json={"verdict": "Rework", "reviewer_note": "Check the guide roller."},
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["verdict"] == "Rework"

    search = client.get(
        "/api/inspections",
        headers={"Authorization": f"Bearer {inspector_token}"},
        params={"search": "COIL-42"},
    )
    assert search.status_code == 200
    assert search.json()["total"] == 1


def test_metrics_are_loaded_from_json_and_have_honest_placeholders(client, inspector_token):
    response = client.get(
        "/api/model-info",
        headers={"Authorization": f"Bearer {inspector_token}"},
    )
    assert response.status_code == 200
    metrics = response.json()["metrics"]
    assert metrics["classifier"]["accuracy"] == pytest.approx(1.0)
    assert metrics["classifier"]["split"] == "test"
    assert metrics["classifier"]["n_samples"] == 180
    assert metrics["classifier"]["evaluated_model"] == "classifier_retrained_nov12.pth"
    assert metrics["detector"]["map50"] == pytest.approx(0.8041)
    assert metrics["detector"]["map50_95"] == pytest.approx(0.4620)


def test_model_sample_images_are_served(client):
    response = client.get("/samples/crazing_1.jpg")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("image/jpeg")


def test_batch_processing_and_existing_report_downloads(client, inspector_token):
    headers = {"Authorization": f"Bearer {inspector_token}"}
    batch = client.post(
        "/api/inspect/batch",
        headers=headers,
        files=[("files", ("one.png", _image_upload()["file"][1], "image/png"))],
        data={"batch_id": "BATCH-7"},
    )
    assert batch.status_code == 202
    job = client.get(f"/api/jobs/{batch.json()['job_id']}", headers=headers)
    assert job.status_code == 200
    assert job.json()["status"] == "completed"
    assert job.json()["completed"] == 1
    inspection_id = job.json()["results"][0]["id"]

    csv_report = client.get(f"/api/inspections/{inspection_id}/report.csv", headers=headers)
    pdf_report = client.get(f"/api/inspections/{inspection_id}/report.pdf", headers=headers)
    assert csv_report.status_code == 200
    assert b"box_x1" in csv_report.content
    assert pdf_report.status_code == 200
    assert pdf_report.content.startswith(b"%PDF")


def test_delete_inspection_removes_record_and_files(client, inspector_token):
    inspected = client.post(
        "/api/inspect",
        headers={"Authorization": f"Bearer {inspector_token}"},
        files=_image_upload(),
        data={"batch_id": "COIL-DEL"},
    )
    assert inspected.status_code == 200
    data = inspected.json()
    inspection_id = data["id"]

    # Unauthenticated delete is rejected
    unauth = client.delete(f"/api/inspections/{inspection_id}")
    assert unauth.status_code == 401

    # Authenticated delete removes record and uploaded media
    deleted = client.delete(
        f"/api/inspections/{inspection_id}",
        headers={"Authorization": f"Bearer {inspector_token}"},
    )
    assert deleted.status_code == 200
    assert deleted.json() == {"status": "deleted", "id": inspection_id}

    # Detail and history no longer include the deleted inspection
    missing = client.get(
        f"/api/inspections/{inspection_id}",
        headers={"Authorization": f"Bearer {inspector_token}"},
    )
    assert missing.status_code == 404

    media_after = client.get(
        data["image_url"],
        headers={"Authorization": f"Bearer {inspector_token}"},
    )
    assert media_after.status_code == 404

    history = client.get(
        "/api/inspections",
        headers={"Authorization": f"Bearer {inspector_token}"},
        params={"batch_id": "COIL-DEL"},
    )
    assert history.status_code == 200
    assert history.json()["total"] == 0

    # Deleting again returns 404
    deleted_again = client.delete(
        f"/api/inspections/{inspection_id}",
        headers={"Authorization": f"Bearer {inspector_token}"},
    )
    assert deleted_again.status_code == 404
