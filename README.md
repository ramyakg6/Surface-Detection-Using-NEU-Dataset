# Steel Surface Inspection

A local web application for inspecting hot-rolled steel strip images in small rolling mills. It combines the existing ResNet-50 classifier, YOLOv8 detector, Grad-CAM, and report generators.

## Requirements

- Windows 10/11, or a Linux PC
- Python 3.10+
- Node.js 20+
- Existing model weights in `models/`

## Windows setup

```powershell
cd C:\Users\ramya\Music\miniproject\miniproject_ml
py -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
npm --prefix frontend install
```

## Run locally

Use two terminals.

Backend:

```powershell
python -m uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

Open API documentation at `http://localhost:8000/docs`.

Frontend:

```powershell
npm --prefix frontend run dev
```

Open `http://localhost:5173`.

## Default sign-in

- Supervisor: `admin` / `admin12345`
- Inspector: `inspector` / `inspector12345`

Change default users with these environment variables before the first startup:

- `DEFAULT_SUPERVISOR_USERNAME`
- `DEFAULT_SUPERVISOR_PASSWORD`
- `DEFAULT_INSPECTOR_USERNAME`
- `DEFAULT_INSPECTOR_PASSWORD`

Set a deployment secret:

```powershell
$env:JWT_SECRET="use-a-long-random-secret"
```

## Model weights

Defaults:

- `models/classifier_retrained_nov12.pth`
- `models/detector.pt`

Override paths:

```powershell
$env:CLASSIFIER_WEIGHTS="C:\weights\classifier.pth"
$env:DETECTOR_WEIGHTS="C:\weights\detector.pt"
python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Evaluation placeholder values are in `backend/model_metrics.json`. It does not show hardcoded UI accuracy claims.

## Tests

```powershell
python -m pytest backend\tests -q
npm --prefix frontend run build
npm --prefix frontend run lint
```

## Docker

```powershell
docker compose up --build
```

- Frontend: `http://localhost:5173`
- Backend/API docs: `http://localhost:8000/docs`

The database is stored in `inspections.db`, and uploaded/report files are stored in `backend/storage/`.

## Open on a phone

1. Connect the phone and mill PC to the same Wi-Fi.
2. Find the PC IP in Windows with `ipconfig`.
3. Open `http://<PC-IP>:5173` on the phone.
4. Allow TCP ports 5173 and 8000 through Windows Firewall if needed.

## Streamlit fallback

The original app remains available:

```powershell
streamlit run app.py
```
