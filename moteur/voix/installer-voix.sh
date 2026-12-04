#!/bin/bash
# Installe le moteur de voix intégré de Gaston (OmniVoice) dans un dossier à part.
# Appelé par l'app (Atelier voix > Installer la voix) ou par le script d'installation.
#   bash installer-voix.sh <dossier> <chemin/voix.py>
# Rien n'est installé ailleurs que dans <dossier> (~/.assistant-daron/voix) et ~/.local/bin/uv.
set -euo pipefail

BASE="${1:-$HOME/.assistant-daron/voix}"
SCRIPT="${2:-$(cd "$(dirname "$0")" && pwd)/voix.py}"
VENV="$BASE/venv"
mkdir -p "$BASE"

echo "Étape 1/4 : l'outil uv (installe Python proprement, sans toucher au reste du Mac)"
UV=""
for c in "$(command -v uv 2>/dev/null || true)" /opt/homebrew/bin/uv /usr/local/bin/uv "$HOME/.local/bin/uv" "$HOME/.cargo/bin/uv"; do
  if [ -n "$c" ] && [ -x "$c" ]; then UV="$c"; break; fi
done
if [ -z "$UV" ]; then
  echo "uv absent : téléchargement depuis astral.sh (l'éditeur officiel)…"
  curl -LsSf https://astral.sh/uv/install.sh | env UV_NO_MODIFY_PATH=1 sh
  UV="$HOME/.local/bin/uv"
fi
[ -x "$UV" ] || { echo "ERREUR : uv introuvable après installation."; exit 1; }
echo "uv : $UV"

echo "Étape 2/4 : Python 3.11 rien que pour la voix"
if [ ! -x "$VENV/bin/python" ]; then
  "$UV" venv --python 3.11 "$VENV"
fi

echo "Étape 3/4 : PyTorch et OmniVoice (environ 1 Go, quelques minutes)"
"$UV" pip install --python "$VENV/bin/python" "torch==2.8.0" "torchaudio==2.8.0" "omnivoice==0.2.1"

echo "Étape 4/4 : téléchargement du modèle de voix (quelques Go la première fois, déjà là si VoiceStudio l'a récupéré)"
"$VENV/bin/python" "$SCRIPT" --telecharger --dossier "$BASE/voix"

echo "Le moteur de voix est prêt."
