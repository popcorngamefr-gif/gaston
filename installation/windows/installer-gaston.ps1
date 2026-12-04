# installer-gaston.ps1 : installe Gaston (bêta Windows) et ce dont il a besoin.
# Rien n'est installé sans ton accord. Tu peux relancer le script autant de fois que tu veux.
# Le plus simple : double-clique sur « Installer Gaston.cmd », à côté de ce fichier.

# 'Continue' : les programmes (ollama, winget) écrivent leur progression sur stderr, ce n'est pas une erreur.
# Les vraies erreurs sont vérifiées une par une.
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest est 10 fois plus lent avec la barre de progression
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$Ici = Split-Path -Parent $MyInvocation.MyCommand.Path
$Local = $env:LOCALAPPDATA
$Donnees = Join-Path $HOME '.assistant-daron'
$Modeles = Join-Path $Donnees 'modeles'
$DossierApp = Join-Path $Local 'Programs\Gaston'
$OllamaDir = Join-Path $Local 'Programs\Ollama'
$OllamaExe = Join-Path $OllamaDir 'ollama.exe'
$WhisperVersion = 'v1.8.2'
$WhisperModele = 'ggml-large-v3-turbo-q5_0.bin'
$WhisperModeleUrl = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$WhisperModele"

function Vert($t)  { Write-Host $t -ForegroundColor Green }
function Rouge($t) { Write-Host $t -ForegroundColor Red }
function Info($t)  { Write-Host $t -ForegroundColor Cyan }
function Demander($q) { $r = Read-Host "$q [o/N]"; return ($r -eq 'o' -or $r -eq 'O' -or $r -eq 'oui') }
function Fin($code) { Write-Host ''; Read-Host 'Appuie sur Entrée pour fermer'; exit $code }
function Telecharger($url, $dest) {
  $part = "$dest.part"
  Invoke-WebRequest -Uri $url -OutFile $part -UseBasicParsing -ErrorAction Stop
  Move-Item -Force $part $dest -ErrorAction Stop
}

Write-Host ''
Info '=== Étape 1/7 : vérification de ton PC ==='
if (-not [Environment]::Is64BitOperatingSystem) { Rouge 'Il faut un Windows 64 bits.'; Fin 1 }
$build = [Environment]::OSVersion.Version.Build
if ($build -lt 17763) { Rouge 'Il faut Windows 10 (version 1809 ou plus récente) ou Windows 11.'; Fin 1 }
$RamGo = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
Write-Host "Mémoire vive : $RamGo Go"
$Nvidia = [bool](Get-CimInstance Win32_VideoController | Where-Object { $_.Name -match 'NVIDIA' })
if ($Nvidia) { Vert 'Carte graphique NVIDIA trouvée : la voix clonée et les oreilles iront plus vite.' }
else { Write-Host "Pas de carte NVIDIA : tout marche, mais sur le processeur. La voix clonée sera lente (la voix de Windows reste instantanée)." }

# Le cerveau s'adapte à la mémoire (mêmes profils que dans l'app, onglet Cerveau).
if     ($RamGo -ge 64) { $Modele = 'qwen3:32b';     $Taille = 20; $Profil = 'Monstre' }
elseif ($RamGo -ge 36) { $Modele = 'qwen3:30b-a3b'; $Taille = 19; $Profil = 'Costaud' }
elseif ($RamGo -ge 16) { $Modele = 'qwen3:8b';      $Taille = 5;  $Profil = 'Réactif' }
else                   { $Modele = 'qwen3:4b';      $Taille = 3;  $Profil = 'Éclair' }
Info "Cerveau choisi pour ton PC : profil $Profil ($Modele, environ $Taille Go). Tu pourras en changer dans l'app."
$Besoin = $Taille + 7
$Lecteur = (Get-Item $Local).PSDrive
$LibreGo = [math]::Floor($Lecteur.Free / 1GB)
Write-Host "Espace libre sur $($Lecteur.Name): : $LibreGo Go"
if ($LibreGo -lt $Besoin) { Rouge "Il faut environ $Besoin Go libres. Fais un peu de ménage puis relance."; Fin 1 }
Vert 'OK : assez de place.'
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
  Rouge "winget (le « Programme d'installation d'application » de Microsoft) manque."
  Write-Host "Installe-le depuis le Microsoft Store (il s'ouvre), puis relance ce script."
  Start-Process 'ms-windows-store://pdp/?productid=9NBLGGH4NNS1'
  Fin 1
}

Write-Host ''
Info '=== Étape 2/7 : Ollama (le cerveau) ==='
if (Test-Path $OllamaExe) { Vert 'Ollama est déjà installé.' }
elseif (Demander "Installer Ollama (gratuit, fait tourner les modèles d'IA sur ton PC) ?") {
  winget install -e --id Ollama.Ollama --accept-source-agreements --accept-package-agreements
  if (-not (Test-Path $OllamaExe)) { Rouge "Échec de l'installation d'Ollama."; Fin 1 }
} else { Write-Host 'Sans Ollama, Gaston ne peut pas réfléchir. On s''arrête là.'; Fin 0 }
function OllamaRepond { try { Invoke-WebRequest -Uri 'http://127.0.0.1:11434/api/tags' -UseBasicParsing -TimeoutSec 2 | Out-Null; return $true } catch { return $false } }
if (-not (OllamaRepond)) {
  $appOllama = Join-Path $OllamaDir 'ollama app.exe'
  if (Test-Path $appOllama) { Start-Process $appOllama } else { Start-Process $OllamaExe -ArgumentList 'serve' -WindowStyle Hidden }
  for ($i = 0; $i -lt 30 -and -not (OllamaRepond); $i++) { Start-Sleep 1 }
}
if (-not (OllamaRepond)) { Rouge 'Ollama ne démarre pas. Lance « Ollama » depuis le menu Démarrer puis relance ce script.'; Fin 1 }
Vert 'Ollama tourne.'
$liste = (& $OllamaExe list) | Out-String
if ($liste -match [regex]::Escape($Modele)) { Vert "$Modele est déjà téléchargé." }
elseif (Demander "Télécharger le cerveau $Modele (environ $Taille Go) ?") {
  & $OllamaExe pull $Modele
  if ($LASTEXITCODE -ne 0) { Rouge 'Téléchargement interrompu. Relance le script, il reprendra.'; Fin 1 }
}

Write-Host ''
Info '=== Étape 3/7 : Whisper (les oreilles) ==='
$WhisperDir = Join-Path $Donnees 'whisper'
$WhisperExe = Join-Path $WhisperDir 'Release\whisper-server.exe'
if (Test-Path $WhisperExe) { Vert 'Whisper est déjà installé.' }
else {
  $zipNom = 'whisper-bin-x64.zip'; $zipTaille = '4 Mo'
  if ($Nvidia -and (Demander 'Prendre la version accélérée pour ta carte NVIDIA (450 Mo au lieu de 4 Mo) ?')) { $zipNom = 'whisper-cublas-12.4.0-bin-x64.zip'; $zipTaille = '450 Mo' }
  if (Demander "Télécharger whisper.cpp $WhisperVersion ($zipTaille, reconnaissance vocale locale) ?") {
    New-Item -ItemType Directory -Force -Path $WhisperDir | Out-Null
    $zip = Join-Path $env:TEMP $zipNom
    try {
      Telecharger "https://github.com/ggml-org/whisper.cpp/releases/download/$WhisperVersion/$zipNom" $zip
      Expand-Archive -Force -Path $zip -DestinationPath $WhisperDir -ErrorAction Stop
    } catch { Rouge "Téléchargement de Whisper raté : $($_.Exception.Message)"; Fin 1 }
    Remove-Item -Force $zip
    if (Test-Path $WhisperExe) { Vert 'Whisper est installé.' } else { Rouge 'whisper-server.exe introuvable dans le zip téléchargé.'; Fin 1 }
  }
}
New-Item -ItemType Directory -Force -Path $Modeles | Out-Null
$modeleWhisper = Join-Path $Modeles $WhisperModele
if (Test-Path $modeleWhisper) { Vert 'Le modèle Whisper est déjà là.' }
elseif (Demander 'Télécharger le modèle Whisper (550 Mo, très bon en français) ?') {
  try { Telecharger $WhisperModeleUrl $modeleWhisper; Vert 'Modèle Whisper téléchargé.' } catch { Rouge 'Téléchargement raté. Relance le script.'; Fin 1 }
}

Write-Host ''
Info "=== Étape 4/7 : ffmpeg (pour importer un extrait de voix) ==="
if ((Get-Command ffmpeg -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $Local 'Microsoft\WinGet\Links\ffmpeg.exe'))) { Vert 'ffmpeg est déjà là.' }
elseif (Demander 'Installer ffmpeg (convertit les fichiers audio, gratuit) ?') {
  winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
}

Write-Host ''
Info '=== Étape 5/7 : installer Gaston ==='
$Source = Join-Path $Ici 'app'
if (-not (Test-Path (Join-Path $Source 'Gaston.exe'))) { Rouge "Le dossier « app » est introuvable à côté de ce script. Dézippe tout le dossier puis relance."; Fin 1 }
Get-Process Gaston -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 1
if (Test-Path $DossierApp) { Remove-Item -Recurse -Force $DossierApp }
New-Item -ItemType Directory -Force -Path $DossierApp | Out-Null
try { Copy-Item -Recurse -Force (Join-Path $Source '*') $DossierApp -ErrorAction Stop } catch { Rouge "Copie impossible : $($_.Exception.Message). Ferme Gaston s'il est ouvert, puis relance."; Fin 1 }
# Fichiers venus d'Internet : on retire la marque « téléchargé » pour que Windows les laisse tourner.
Get-ChildItem -Recurse $DossierApp | Unblock-File
$Exe = Join-Path $DossierApp 'Gaston.exe'
$Icone = Join-Path $DossierApp 'resources\app\icones\gaston.ico'
$wsh = New-Object -ComObject WScript.Shell
foreach ($lnk in @((Join-Path ([Environment]::GetFolderPath('Programs')) 'Gaston.lnk'), (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Gaston.lnk'))) {
  $s = $wsh.CreateShortcut($lnk); $s.TargetPath = $Exe; $s.WorkingDirectory = $DossierApp
  if (Test-Path $Icone) { $s.IconLocation = $Icone }
  $s.Save()
}
# Double-cliquer un fichier .gaston installe la mise à jour.
New-Item -Force -Path 'HKCU:\Software\Classes\.gaston' -Value 'Gaston.Maj' | Out-Null
New-Item -Force -Path 'HKCU:\Software\Classes\Gaston.Maj' -Value 'Mise à jour Gaston' | Out-Null
New-Item -Force -Path 'HKCU:\Software\Classes\Gaston.Maj\shell\open\command' -Value ('"' + $Exe + '" "%1"') | Out-Null
Vert 'Gaston est installé (menu Démarrer et Bureau).'

Write-Host ''
Info '=== Étape 6/7 : la voix clonée (facultatif maintenant) ==='
Write-Host "Le moteur de voix pèse environ 4 Go (plus avec une carte NVIDIA) et s'installe en une quinzaine de minutes."
Write-Host "Tu peux le faire ici, ou plus tard dans Gaston : Réglages, onglet Voix, bouton Installer la voix."
if (-not $Nvidia) { Write-Host "Sans carte NVIDIA, chaque phrase prendra plusieurs secondes : la voix de Windows reste disponible en attendant." }
if (Demander "L'installer maintenant ?") {
  $voixPs1 = Join-Path $DossierApp 'resources\app\moteur\voix\installer-voix.ps1'
  $voixPy = Join-Path $DossierApp 'resources\app\moteur\voix\voix.py'
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $voixPs1 (Join-Path $Donnees 'voix') $voixPy
  if ($LASTEXITCODE -eq 0) { Vert 'Moteur de voix prêt.' } else { Rouge "L'installation de la voix a échoué. Réessaie depuis l'app (onglet Voix), le journal y est affiché." }
}

Write-Host ''
Info '=== Étape 7/7 : c''est parti ==='
Start-Process $Exe
Vert 'Terminé ! Gaston s''ouvre.'
Write-Host '1. Présente-toi (ton prénom, le nom de ton assistant) et autorise le micro si Windows le demande.'
Write-Host '2. Réglages (roue dentée), onglet Voix : glisse un extrait de 10 à 15 s de ta voix, ou enregistre-toi.'
Write-Host "3. Clique sur l'orbe, ou appuie sur Ctrl + Alt + Espace depuis n'importe où, et parle."
Fin 0
