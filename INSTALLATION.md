# Installation & Quick‑Start Guide

## Prerequisites
- **Operating System**: Windows 10/11 (Linux/macOS also works)
- **Python**: 3.10 or later (recommended: use the official Windows installer)
- **Git** (optional, for cloning the repository)

## 1. Clone the repository (or copy the folder you just created)
```bash
# If you have a remote repo URL replace <repo_url>
# git clone <repo_url>
# cd miniproject_ml
```
If you already have the folder on your machine, just `cd` into it:
```bash
cd "C:/Users/ramya/OneDrive/Pictures/Documents/Desktop/miniproject_ml"
```

## 2. Set up a virtual environment (highly recommended)
```bash
python -m venv venv
# Activate the environment
# Windows PowerShell
venv\Scripts\Activate.ps1
# Windows Command Prompt
venv\Scripts\activate.bat
# Linux/macOS
source venv/bin/activate
```
You should see the prompt change to indicate the virtual environment is active.

## 3. Install the required Python packages
```bash
pip install -r requirements.txt
```
This will install PyTorch, torchvision, Ultralytics YOLOv8, Streamlit, OpenCV, NumPy, scikit‑learn, Matplotlib, pandas, ReportLab, TorchCAM, and the auxiliary utilities.

## 4. Obtain the NEU‑DET dataset
1. Visit the official NEU‑DET download page (search for *NEU Surface Defect Database*).
2. Download the ZIP archive and extract it.
3. Place the extracted folder at the following location (create the parent directories if they do not exist):
```
miniproject_ml/data/NEU-DET/
```
The folder should contain an ``images`` directory (grayscale PNG/JPG files) and an ``annotations`` directory with Pascal‑VOC XML files.

## 5. Prepare the dataset for training
```bash
python dataset_prepare.py
```
The script will:
- Verify the dataset presence.
- Convert the Pascal‑VOC XML annotations to YOLOv8 text format.
- Split the data into ``train``, ``val`` and ``test`` folders under ``data/processed``.
- Write ``*_list.txt`` files for reference.

## 6. Train the classification model (ResNet‑50)
```bash
python src/train.py --mode classification --epochs 20 --batch-size 32
```
The best checkpoint will be saved to ``models/classifier.pth``.

## 7. Train the defect localisation model (YOLOv8)
```bash
python src/train.py --mode detection --epochs 50 --imgsz 640 --batch 16
```
The trained weights are stored under ``models/detector/weights`` (the folder ``detector`` is created automatically by the Ultralytics trainer).

## 8. Run the web application
```bash
streamlit run app.py
```
A browser window will open (default URL: http://localhost:8501). Use the UI to:
- Upload a steel‑strip image.
- View classification, Grad‑CAM heat‑map, and YOLOv8 bounding boxes.
- Download a PDF or CSV inspection report and the annotated image.

## 9. Optional – Evaluate model performance
### Classification
```bash
python -c "import torch; from src.model import get_classification_model; from src.train import get_classification_dataloaders; from src.evaluate import evaluate_classification; 
model = get_classification_model('models/classifier.pth'); train_loader, val_loader, test_loader = get_classification_dataloaders(Path('data/processed')); 
metrics = evaluate_classification(model, test_loader); print(metrics)"
```
### Detection (YOLOv8 mAP@0.5)
```bash
python -c "from src.evaluate import evaluate_detection; from pathlib import Path; map50, stats = evaluate_detection(Path('data/processed'), 'models/detector.pt'); print('mAP@0.5:', map50)"
```

---
**Note**: If you do not have a GPU, the training will fall back to the CPU and will be considerably slower. For faster training you can use Google Colab or any machine with an NVIDIA GPU (CUDA 11+).

---
### Clean‑up
To delete the virtual environment simply remove the ``venv`` folder:
```bash
rm -rf venv   # Linux/macOS
rd /s /q venv # Windows Command Prompt
```

---
Enjoy inspecting steel surfaces with AI! 🚀
