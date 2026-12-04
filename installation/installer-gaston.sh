#!/bin/bash
# installer-gaston.sh : installe Gaston 2 et ce dont il a besoin.
# Rien n'est installé sans ton accord. Tu peux relancer le script autant de fois que tu veux.
#
# Utilisation (dans le Terminal) :
#   bash ~/Downloads/Gaston/installer-gaston.sh

set -u
ICI="$(cd "$(dirname "$0")" && pwd)"

vert()  { printf "\033[32m%s\033[0m\n" "$1"; }
rouge() { printf "\033[31m%s\033[0m\n" "$1"; }
info()  { printf "\033[36m%s\033[0m\n" "$1"; }
demander() { printf "%s [o/N] " "$1"; read -r rep; [ "$rep" = "o" ] || [ "$rep" = "O" ] || [ "$rep" = "oui" ]; }

MODELE="qwen3:14b"
WHISPER_FICHIER="ggml-large-v3-turbo-q5_0.bin"
WHISPER_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$WHISPER_FICHIER"
DOSSIER="$HOME/.assistant-daron/modeles"

echo ""
info "=== Étape 1/7 : vérification de ton Mac ==="
[ "$(uname -s)" = "Darwin" ] || { rouge "Ce script est fait pour macOS."; exit 1; }
[ "$(uname -m)" = "arm64" ] || { rouge "Il faut un Mac à puce Apple (M1 à M4). Si c'est le cas, ton Terminal tourne sous Rosetta : désactive-le."; exit 1; }
vert "OK : puce Apple."
RAM_GO=$(( $(sysctl -n hw.memsize) / 1073741824 ))
echo "Mémoire vive : ${RAM_GO} Go"
# Le cerveau s'adapte à la mémoire du Mac (mêmes profils que dans l'app, onglet Cerveau).
if   [ "$RAM_GO" -ge 64 ]; then MODELE="qwen3:32b";     TAILLE=20; PROFIL="Monstre"
elif [ "$RAM_GO" -ge 36 ]; then MODELE="qwen3:30b-a3b"; TAILLE=19; PROFIL="Costaud"
elif [ "$RAM_GO" -ge 16 ]; then MODELE="qwen3:8b";      TAILLE=5;  PROFIL="Réactif"
else                            MODELE="qwen3:4b";      TAILLE=3;  PROFIL="Éclair"; fi
info "Cerveau choisi pour ton Mac : profil $PROFIL ($MODELE, environ $TAILLE Go). Tu pourras en changer dans l'app."
BESOIN=$(( TAILLE + 6 ))
LIBRE_GO=$(df -g "$HOME" | awk 'NR==2 {print $4}')
echo "Espace libre : ${LIBRE_GO} Go"
if [ "$LIBRE_GO" -lt "$BESOIN" ]; then
  rouge "Il faut environ $BESOIN Go libres (cerveau $TAILLE Go, voix 4 Go, oreilles 0,6 Go, et 9 Go si tu prends le cerveau sans filtre). Fais un peu de ménage puis relance."
  exit 1
fi
vert "OK : assez de place."

echo ""
info "=== Étape 2/7 : Homebrew ==="
[ -x /opt/homebrew/bin/brew ] && eval "$(/opt/homebrew/bin/brew shellenv)"
if ! command -v brew >/dev/null 2>&1; then
  if demander "Homebrew (l'outil standard pour installer des logiciels sur Mac) manque. L'installer ?"; then
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    eval "$(/opt/homebrew/bin/brew shellenv)"
  else echo "D'accord, on s'arrête là."; exit 0; fi
fi
vert "Homebrew est prêt."

echo ""
info "=== Étape 3/7 : Ollama (le cerveau) ==="
if command -v ollama >/dev/null 2>&1 || [ -d "/Applications/Ollama.app" ]; then
  vert "Ollama est déjà installé."
elif demander "Installer Ollama (gratuit, fait tourner les modèles d'IA en local) ?"; then
  brew install ollama || { rouge "Échec de l'installation d'Ollama."; exit 1; }
else echo "Sans Ollama, Gaston ne peut pas réfléchir. On s'arrête là."; exit 0; fi
if ! curl -s -o /dev/null --max-time 2 http://127.0.0.1:11434/api/tags; then
  if [ -d "/Applications/Ollama.app" ]; then open -g -a Ollama; else brew services start ollama; fi
  for _ in $(seq 1 30); do curl -s -o /dev/null --max-time 1 http://127.0.0.1:11434/api/tags && break; sleep 1; done
fi
curl -s -o /dev/null --max-time 2 http://127.0.0.1:11434/api/tags && vert "Ollama tourne." || { rouge "Ollama ne démarre pas. Essaie : brew services restart ollama"; exit 1; }
if ollama list 2>/dev/null | awk '{print $1}' | grep -qx "$MODELE"; then
  vert "$MODELE est déjà téléchargé."
elif demander "Télécharger le cerveau $MODELE (environ $TAILLE Go) ?"; then
  ollama pull "$MODELE" || { rouge "Téléchargement interrompu. Relance le script, il reprendra."; exit 1; }
fi

echo ""
info "=== Étape 4/7 : Whisper (les oreilles) ==="
if command -v whisper-server >/dev/null 2>&1; then vert "Whisper est déjà installé."
elif demander "Installer whisper.cpp (reconnaissance vocale locale) ?"; then
  brew install whisper-cpp || { rouge "Échec de l'installation de Whisper."; exit 1; }
fi
mkdir -p "$DOSSIER"
if [ -s "$DOSSIER/$WHISPER_FICHIER" ]; then vert "Le modèle Whisper est déjà là."
elif demander "Télécharger le modèle Whisper (550 Mo, très bon en français) ?"; then
  curl -L --fail --progress-bar -o "$DOSSIER/$WHISPER_FICHIER.part" "$WHISPER_URL" \
    && mv "$DOSSIER/$WHISPER_FICHIER.part" "$DOSSIER/$WHISPER_FICHIER" \
    || { rouge "Téléchargement raté. Relance le script."; exit 1; }
fi

echo ""
info "=== Étape 5/7 : ranger l'ancienne version ==="
pkill -f "Assistant Daron.app/Contents/Resources/app/server.js" 2>/dev/null && echo "Ancien Assistant Daron arrêté."
osascript -e 'quit app "Gaston"' 2>/dev/null
if [ -d "/Applications/Assistant Daron.app" ] && demander "Supprimer l'ancienne app « Assistant Daron » ? (ses souvenirs et réglages sont gardés, Gaston les reprend)"; then
  rm -rf "/Applications/Assistant Daron.app" && vert "Ancienne app supprimée."
fi

echo ""
info "=== Étape 6/7 : installer Gaston ==="
[ -d "$ICI/Gaston.app" ] || { rouge "Gaston.app introuvable à côté de ce script. Dézippe tout le dossier Gaston puis relance."; exit 1; }
rm -rf "/Applications/Gaston.app"
cp -R "$ICI/Gaston.app" /Applications/ || { rouge "Copie impossible dans Applications."; exit 1; }
# L'app n'est pas signée par un développeur Apple : on retire la quarantaine et on la signe pour ce Mac seulement.
xattr -cr "/Applications/Gaston.app"
codesign --force --deep --sign - "/Applications/Gaston.app" >/dev/null 2>&1 && vert "Gaston est dans Applications et signé pour ton Mac." || rouge "Signature impossible : si macOS bloque l'ouverture, fais clic droit sur Gaston puis Ouvrir."

echo ""
info "=== Étape 7/7 : ta voix (facultatif maintenant) ==="
echo "Le moteur de voix intégré pèse environ 4 Go et s'installe en une dizaine de minutes."
echo "Tu peux le faire ici, ou plus tard dans Gaston : Réglages, onglet Voix, bouton Installer la voix."
if demander "L'installer maintenant ?"; then
  bash "/Applications/Gaston.app/Contents/Resources/app/moteur/voix/installer-voix.sh" "$HOME/.assistant-daron/voix" "/Applications/Gaston.app/Contents/Resources/app/moteur/voix/voix.py" \
    && vert "Moteur de voix prêt." || rouge "L'installation de la voix a échoué. Réessaie depuis l'app (onglet Voix), le journal y est affiché."
fi

echo ""
vert "Terminé ! J'ouvre Gaston."
open -a "/Applications/Gaston.app"
echo "1. Présente-toi (ton prénom, le nom de ton assistant) et autorise le micro quand macOS le demande."
echo "2. Réglages (roue dentée), onglet Voix : glisse un extrait de 10 à 15 s de ta voix, ou enregistre-toi."
echo "3. Clique sur Gaston, ou appuie sur Option + Espace depuis n'importe où, et parle."
