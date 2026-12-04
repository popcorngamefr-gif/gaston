#!/bin/bash
# Garde-fou : refuse de continuer si les sources contiennent des données perso.
# Lancé par le build et par les tests automatiques sur chaque modification.
#
# Pour ajouter un mot interdit sans l'écrire dans le dépôt public, mets-le dans la
# variable GASTON_MOTS_INTERDITS (séparés par des |), par exemple en secret GitHub.
set -uo pipefail

RACINE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$RACINE"
probleme=0

refuser() { printf '  \033[31mrefusé\033[0m  %s\n' "$1"; probleme=1; }

# 1. Fichiers qui n'ont rien à faire ici : scans 3D, audio, clés.
fichiers=$(git ls-files 2>/dev/null || find . -type f -not -path './.git/*' -not -path './dist/*' -not -path './.cache/*')
while IFS= read -r f; do
  case "$f" in
    *.fbx|*.glb|*.obj|*.ply|*.usdz) refuser "scan 3D : $f" ;;
    *.wav|*.mp3|*.m4a|*.aac|*.flac|*.ogg) refuser "fichier audio : $f" ;;
    *.pem|*.key|*.p12|*.mobileprovision|.env|*.env) refuser "clé ou secret : $f" ;;
    moteur/lib/perso.js) refuser "fichier de l'édition perso : $f" ;;
  esac
done <<< "$fichiers"

# 2. L'édition doit être « partage ».
if ! node -e "process.exit(require('./moteur/edition.json').perso === false ? 0 : 1)" 2>/dev/null; then
  refuser "moteur/edition.json doit contenir { \"perso\": false }"
fi

# 3. Jetons et secrets reconnaissables.
motif='(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|xox[bp]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)'
if grep -rEIl "$motif" --exclude-dir=.git --exclude-dir=dist --exclude-dir=.cache --exclude-dir=vendor . >/dev/null 2>&1; then
  for f in $(grep -rEIl "$motif" --exclude-dir=.git --exclude-dir=dist --exclude-dir=.cache --exclude-dir=vendor .); do refuser "jeton ou clé dans $f"; done
fi

# 4. Mots interdits fournis de l'extérieur (prénoms, adresses perso…).
if [ -n "${GASTON_MOTS_INTERDITS:-}" ]; then
  if grep -rEIil "$GASTON_MOTS_INTERDITS" --exclude-dir=.git --exclude-dir=dist --exclude-dir=.cache --exclude-dir=vendor . >/dev/null 2>&1; then
    for f in $(grep -rEIil "$GASTON_MOTS_INTERDITS" --exclude-dir=.git --exclude-dir=dist --exclude-dir=.cache --exclude-dir=vendor .); do refuser "mot interdit dans $f"; done
  fi
fi

if [ "$probleme" -ne 0 ]; then
  echo "Des données perso ou des secrets sont dans les sources. Rien n'est fabriqué."
  exit 1
fi
echo "  ok  aucune donnée perso trouvée"
