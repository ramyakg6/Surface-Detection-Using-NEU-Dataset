# zip_dataset_for_colab.ps1
# Run this script once to create neu_det_dataset.zip for upload to Google Drive
# Usage: .\zip_dataset_for_colab.ps1

$project = "c:\Users\ramya\Music\miniproject\miniproject_version_2"
$dataDir = "$project\data\processed"
$output  = "$project\neu_det_dataset.zip"

if (!(Test-Path $dataDir)) {
    Write-Error "Dataset not found at $dataDir"
    exit 1
}

Write-Host "Zipping dataset from: $dataDir"
Write-Host "Output: $output"

if (Test-Path $output) {
    Remove-Item $output -Force
    Write-Host "Removed old zip."
}

Compress-Archive -Path "$dataDir\*" -DestinationPath $output -CompressionLevel Optimal

$sizeMB = [math]::Round((Get-Item $output).Length / 1MB, 1)
Write-Host ""
Write-Host "Done! neu_det_dataset.zip = $sizeMB MB"
Write-Host ""
Write-Host "Next steps:"
Write-Host "  1. Upload neu_det_dataset.zip to Google Drive (root or any folder)"
Write-Host "  2. Open colab_train_detector.ipynb in Google Colab"
Write-Host "  3. Set Runtime > Change runtime type > T4 GPU"
Write-Host "  4. Run all cells — training takes ~15-20 minutes"
Write-Host "  5. Download detector_best.pt and place it at models\detector.pt"
