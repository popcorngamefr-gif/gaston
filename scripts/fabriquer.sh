#!/bin/bash
# Fabrique Gaston pour Mac (puce Apple) et Windows (bêta, x64) à partir des sources du dépôt.
#
#   bash scripts/fabriquer.sh
#
# Résultat dans dist/ :
#   Gaston-<version>-mac.zip      l'app Mac + l'installeur + le mode d'emploi
#   Gaston-<version>-windows.zip  l'app Windows (bêta) + l'installeur + le mode d'emploi
#   Gaston-maj-<version>.gaston   la mise à jour du moteur (double-clic dans une app déjà installée)
#   SHA256SUMS.txt                les empreintes, pour vérifier les téléchargements
#
# Pas besoin de Mac ni de PC : bash, node, python3, curl, unzip, zip et sed suffisent.
# C'est ce que fait GitHub Actions, sur Linux. L'app Mac n'est pas signée par Apple :
# l'installeur la signe sur le Mac de chaque personne.
set -euo pipefail

RACINE="$(cd "$(dirname "$0")/.." && pwd)"
ELECTRON_VERSION="${ELECTRON_VERSION:-38.2.0}"
VERSION=$(node -p "require('$RACINE/moteur/package.json').version")
DIST="$RACINE/dist"
CACHE="$RACINE/.cache"
TRAVAIL="$DIST/travail"

etape() { printf '\n\033[1m%s\033[0m\n' "$1"; }

etape "1. Vérification : aucune donnée perso dans les sources"
bash "$RACINE/scripts/verifier-partage.sh"

etape "2. Electron $ELECTRON_VERSION officiel, pour Mac et Windows"
mkdir -p "$CACHE"
telecharger_electron() {  # $1 = plateforme (darwin-arm64, win32-x64)
  local z="$CACHE/electron-v$ELECTRON_VERSION-$1.zip"
  if [ ! -s "$z" ]; then
    curl -fL --retry 3 -o "$z.part" "https://github.com/electron/electron/releases/download/v$ELECTRON_VERSION/electron-v$ELECTRON_VERSION-$1.zip"
    mv "$z.part" "$z"
  fi
  echo "$z"
}
ELECTRON_ZIP=$(telecharger_electron darwin-arm64)
ELECTRON_WIN_ZIP=$(telecharger_electron win32-x64)

rm -rf "$DIST" && mkdir -p "$TRAVAIL"

etape "3. Le moteur (sans les tests) et la coquille"
M="$TRAVAIL/moteur"
mkdir -p "$M"
cp -R "$RACINE/moteur/server.js" "$RACINE/moteur/package.json" "$RACINE/moteur/edition.json" \
      "$RACINE/moteur/lib" "$RACINE/moteur/public" "$RACINE/moteur/voix" "$M/"
find "$M" -name '__pycache__' -prune -exec rm -rf {} +

C="$TRAVAIL/coquille"
mkdir -p "$C"
cp "$RACINE/coquille/main.js" "$RACINE/coquille/preload.js" "$C/"
cp -R "$RACINE/coquille/icones" "$C/"
node -e "const p=require('$RACINE/coquille/package.json');p.version='$VERSION';require('fs').writeFileSync('$C/package.json',JSON.stringify(p,null,2))"
cp -R "$M" "$C/moteur"

etape "4. Gaston.app (Mac)"
APP_DIR="$TRAVAIL/Gaston"
mkdir -p "$APP_DIR"
# ditto garde les liens symboliques des frameworks d'Electron ; unzip -q en dépannage sur Linux.
if command -v ditto >/dev/null; then ditto -x -k "$ELECTRON_ZIP" "$APP_DIR"; else unzip -q "$ELECTRON_ZIP" -d "$APP_DIR"; fi
mv "$APP_DIR/Electron.app" "$APP_DIR/Gaston.app"
rm -f "$APP_DIR"/LICENSE* "$APP_DIR"/version
RES="$APP_DIR/Gaston.app/Contents/Resources"
rm -f "$RES/default_app.asar"
cp -R "$C" "$RES/app"
cp "$RACINE/coquille/icones/gaston.icns" "$RES/electron.icns"

python3 - "$APP_DIR/Gaston.app/Contents/Info.plist" "$VERSION" <<'PY'
import plistlib, sys
chemin, version = sys.argv[1], sys.argv[2]
with open(chemin, 'rb') as f:
    d = plistlib.load(f)
d.update({
  'CFBundleName': 'Gaston', 'CFBundleDisplayName': 'Gaston', 'CFBundleIdentifier': 'local.gaston.app',
  'CFBundleShortVersionString': version, 'CFBundleVersion': version,
  'NSMicrophoneUsageDescription': "Gaston t'écoute quand tu lui parles. Le son ne quitte jamais ton Mac.",
  'NSAppleEventsUsageDescription': "Gaston pilote la musique, le volume et les Rappels quand tu le lui demandes.",
  'LSApplicationCategoryType': 'public.app-category.productivity',
  'CFBundleDocumentTypes': [{'CFBundleTypeName': 'Mise à jour Gaston', 'CFBundleTypeRole': 'Viewer',
                             'CFBundleTypeExtensions': ['gaston'], 'LSHandlerRank': 'Owner'}],
})
with open(chemin, 'wb') as f:
    plistlib.dump(d, f)
PY

# Signature « ad hoc » (sans compte développeur) quand on est sur un Mac.
# L'installeur la refait de toute façon sur le Mac de chaque personne.
if command -v codesign >/dev/null; then
  codesign --force --deep --sign - "$APP_DIR/Gaston.app"
fi

cp "$RACINE/installation/installer-gaston.sh" "$RACINE/installation/LISEZMOI.md" "$APP_DIR/"
cp "$RACINE/LICENSE" "$APP_DIR/LICENCE.txt"

etape "5. Le zip Mac"
ZIP="$DIST/Gaston-$VERSION-mac.zip"
if command -v ditto >/dev/null; then
  (cd "$TRAVAIL" && ditto -c -k --keepParent Gaston "$ZIP")
else
  (cd "$TRAVAIL" && zip -qry "$ZIP" Gaston)
fi

etape "6. Le fichier de mise à jour"
MAJ="$TRAVAIL/maj"
mkdir -p "$MAJ"
cp -R "$M" "$MAJ/moteur"
node -e "
const fs = require('fs');
const notes = fs.existsSync('$RACINE/nouveautes.json') ? (JSON.parse(fs.readFileSync('$RACINE/nouveautes.json','utf8'))['$VERSION'] || []) : [];
fs.writeFileSync('$MAJ/manifest.json', JSON.stringify({ type: 'gaston-moteur', version: '$VERSION', edition: 'partage', coquilleMin: '2.0.0', nouveautes: notes }, null, 2));
"
(cd "$MAJ" && zip -qry "$DIST/Gaston-maj-$VERSION.gaston" manifest.json moteur)

etape "7. Gaston pour Windows (bêta)"
W="$TRAVAIL/win/Gaston-Windows"
mkdir -p "$W/app"
unzip -q "$ELECTRON_WIN_ZIP" -d "$W/app"
mv "$W/app/electron.exe" "$W/app/Gaston.exe"
rm -f "$W/app/resources/default_app.asar"
cp -R "$C" "$W/app/resources/app"
# PowerShell 5.1 lit un script sans BOM comme de l'ANSI : on ajoute le BOM UTF-8 et les fins de ligne Windows.
# (printf plutôt que sed 's/$/\r/', que le sed de macOS ne comprend pas.)
windows_txt() { { printf '\xef\xbb\xbf'; awk '{ printf "%s\r\n", $0 }' "$1"; } > "$2"; }
windows_txt "$RACINE/installation/windows/installer-gaston.ps1" "$W/installer-gaston.ps1"
windows_txt "$RACINE/moteur/voix/installer-voix.ps1" "$W/app/resources/app/moteur/voix/installer-voix.ps1"
cp "$RACINE/installation/windows/Installer Gaston.cmd" "$W/"
awk '{ printf "%s\r\n", $0 }' "$RACINE/installation/windows/LISEZMOI.md" > "$W/LISEZMOI.md"
awk '{ printf "%s\r\n", $0 }' "$RACINE/LICENSE" > "$W/LICENCE.txt"
(cd "$TRAVAIL/win" && zip -qry "$DIST/Gaston-$VERSION-windows.zip" Gaston-Windows)

rm -rf "$TRAVAIL"
(cd "$DIST" && shasum -a 256 * > SHA256SUMS.txt 2>/dev/null || sha256sum * > SHA256SUMS.txt)

etape "Terminé : Gaston $VERSION"
ls -lh "$DIST"
