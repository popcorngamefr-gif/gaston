# Installe le moteur de voix intégré de Gaston (OmniVoice) sur Windows, dans un dossier à part.
# Appelé par l'app (Atelier voix > Installer la voix) ou par l'installeur.
#   powershell -ExecutionPolicy Bypass -File installer-voix.ps1 <dossier> <chemin\voix.py>
# Rien n'est installé ailleurs que dans <dossier> (%USERPROFILE%\.assistant-daron\voix) et %USERPROFILE%\.local\bin\uv.exe.
param(
  [string]$Base = (Join-Path $HOME '.assistant-daron\voix'),
  [string]$Script = (Join-Path $PSScriptRoot 'voix.py')
)
# 'Continue' : uv et pip écrivent leur progression sur stderr ; les erreurs sont vérifiées par code de sortie.
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$Venv = Join-Path $Base 'venv'
$Python = Join-Path $Venv 'Scripts\python.exe'
New-Item -ItemType Directory -Force -Path $Base | Out-Null
function Verifier($etape) { if ($LASTEXITCODE -ne 0) { Write-Host "ERREUR pendant : $etape"; exit 1 } }

Write-Host "Étape 1/4 : l'outil uv (installe Python proprement, sans toucher au reste du PC)"
$Uv = $null
$cmd = Get-Command uv -ErrorAction SilentlyContinue
if ($cmd) { $Uv = $cmd.Source }
foreach ($c in @((Join-Path $HOME '.local\bin\uv.exe'), (Join-Path $HOME '.cargo\bin\uv.exe'))) { if (-not $Uv -and (Test-Path $c)) { $Uv = $c } }
if (-not $Uv) {
  Write-Host "uv absent : téléchargement depuis astral.sh (l'éditeur officiel)…"
  $env:UV_NO_MODIFY_PATH = '1'
  try { $installeur = Invoke-RestMethod -Uri 'https://astral.sh/uv/install.ps1' -UseBasicParsing -ErrorAction Stop } catch { Write-Host "ERREUR : téléchargement de uv impossible ($($_.Exception.Message))."; exit 1 }
  Invoke-Expression $installeur
  $Uv = Join-Path $HOME '.local\bin\uv.exe'
}
if (-not (Test-Path $Uv)) { Write-Host 'ERREUR : uv introuvable après installation.'; exit 1 }
Write-Host "uv : $Uv"

Write-Host 'Étape 2/4 : Python 3.11 rien que pour la voix'
if (-not (Test-Path $Python)) { & $Uv venv --python 3.11 $Venv; Verifier 'création de Python' }

$Nvidia = [bool](Get-CimInstance Win32_VideoController | Where-Object { $_.Name -match 'NVIDIA' })
if ($Nvidia) {
  Write-Host 'Étape 3/4 : PyTorch pour carte NVIDIA (CUDA, environ 3 Go) puis OmniVoice'
  & $Uv pip install --python $Python 'torch==2.8.0' 'torchaudio==2.8.0' --index-url 'https://download.pytorch.org/whl/cu128'; Verifier 'PyTorch CUDA'
} else {
  Write-Host 'Étape 3/4 : PyTorch (processeur, environ 1 Go) puis OmniVoice'
  & $Uv pip install --python $Python 'torch==2.8.0' 'torchaudio==2.8.0'; Verifier 'PyTorch'
}
& $Uv pip install --python $Python 'omnivoice==0.2.1'; Verifier 'OmniVoice'

Write-Host 'Étape 4/4 : téléchargement du modèle de voix (quelques Go la première fois)'
$env:PYTHONIOENCODING = 'utf-8'
& $Python $Script --telecharger --dossier (Join-Path $Base 'voix'); Verifier 'modèle de voix'

Write-Host 'Le moteur de voix est prêt.'
