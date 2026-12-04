// Gaston pour Mac (et Windows, en bêta) : la coquille de l'app.
// Elle démarre le « moteur » (serveur local + page), ouvre sa fenêtre, met une icône
// dans la barre des menus (ou près de l'horloge sur Windows), gère le raccourci global et les mises à jour (.gaston).
'use strict';

const { app, BrowserWindow, Tray, Menu, globalShortcut, dialog, session, systemPreferences, ipcMain, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

app.setName('Gaston');
const SUPPORT = path.join(app.getPath('appData'), 'Gaston');
const MOTEURS = path.join(SUPPORT, 'moteurs');
const REGLAGES = path.join(SUPPORT, 'app.json');
const MOTEUR_INTEGRE = path.join(__dirname, 'moteur');

const WIN = process.platform === 'win32';
const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
// Lancé depuis le Finder, le PATH est minimal : on ajoute Homebrew. Sur Windows : Ollama et les outils de winget.
if (WIN) {
  process.env.PATH = [path.join(LOCAL, 'Programs', 'Ollama'), path.join(LOCAL, 'Microsoft', 'WinGet', 'Links'), process.env.PATH].join(';');
  app.setAppUserModelId('local.gaston.app');
} else {
  process.env.PATH = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin', process.env.PATH].join(':');
}

const lire = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const ecrire = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 2)); };
const versionDe = (dir) => (lire(path.join(dir, 'package.json'), {}).version || null);
function cmp(a, b) {
  const pa = String(a).split('.').map(Number); const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
  return 0;
}

// Le moteur le plus récent : celui livré avec l'app, ou une mise à jour installée depuis.
function choisirMoteur() {
  let best = { dir: MOTEUR_INTEGRE, version: versionDe(MOTEUR_INTEGRE) };
  try {
    for (const d of fs.readdirSync(MOTEURS)) {
      const dir = path.join(MOTEURS, d);
      const v = versionDe(dir);
      if (v && fs.existsSync(path.join(dir, 'server.js')) && cmp(v, best.version) > 0) best = { dir, version: v };
    }
  } catch { /* pas encore de mise à jour */ }
  return best;
}

if (!app.requestSingleInstanceLock()) app.quit();

let moteur = null;
let moteurInfo = null;
let win = null;
let tray = null;
let quitting = false;
let raccourci = null;
const reglages = lire(REGLAGES, { dessus: false });

function url() { return `http://127.0.0.1:${moteur.PORT}/`; }

async function demarrerMoteur() {
  moteurInfo = choisirMoteur();
  moteur = require(path.join(moteurInfo.dir, 'server.js'));
  for (let essai = 0; essai < 2; essai++) {
    const ok = await new Promise((resolve, reject) => {
      const srv = moteur.start({ autonome: false });
      srv.once('listening', () => resolve(true));
      srv.once('error', (e) => (e.code === 'EADDRINUSE' ? resolve(false) : reject(e)));
    });
    if (ok) return;
    // L'ancienne version (Assistant Daron) tourne peut-être encore : on l'arrête.
    if (!WIN) await new Promise((r) => execFile('pkill', ['-f', 'Assistant Daron.app/Contents/Resources/app/server.js'], () => r()));
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Le port ${moteur.PORT} est déjà pris par une autre app.`);
}

// Ollama doit tourner pour que Gaston réfléchisse.
function reveillerOllama() {
  fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(1500) }).catch(() => {
    if (WIN) {
      const dir = path.join(LOCAL, 'Programs', 'Ollama');
      const appOllama = path.join(dir, 'ollama app.exe');
      const lancer = fs.existsSync(appOllama) ? [appOllama, []] : [path.join(dir, 'ollama.exe'), ['serve']];
      if (fs.existsSync(lancer[0])) require('child_process').spawn(lancer[0], lancer[1], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      return;
    }
    execFile('open', ['-g', '-a', 'Ollama'], (err) => {
      if (!err) return;
      const bin = ['/opt/homebrew/bin/ollama', '/usr/local/bin/ollama'].find((b) => fs.existsSync(b));
      if (bin) require('child_process').spawn(bin, ['serve'], { detached: true, stdio: 'ignore' }).unref();
    });
  });
}

function creerFenetre() {
  win = new BrowserWindow({
    width: 460, height: 820, minWidth: 380, minHeight: 560,
    title: 'Gaston', backgroundColor: '#1b0d0b', show: false,
    ...(WIN ? { icon: path.join(__dirname, 'icones', 'gaston.png'), autoHideMenuBar: true } : { titleBarStyle: 'hiddenInset' }),
    alwaysOnTop: Boolean(reglages.dessus),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  win.loadURL(url());
  win.once('ready-to-show', () => win.show());
  // Fermer la fenêtre ne quitte pas Gaston : il reste dans la barre des menus.
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  // Rien d'autre que la page de Gaston dans cette fenêtre ; les liens externes vont au navigateur.
  win.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https:\/\//.test(u)) shell.openExternal(u); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(url())) e.preventDefault(); });
}

function afficher() { if (!win) creerFenetre(); win.show(); win.focus(); }
function parler() { afficher(); win.webContents.send('parler'); }

function icone(nom) {
  const img = nativeImage.createFromPath(path.join(__dirname, 'icones', nom));
  return img;
}

function creerTray() {
  let img;
  if (WIN) img = icone('gaston.png').resize({ width: 16, height: 16 });
  else { img = icone('trayTemplate.png'); img.setTemplateImage(true); }
  tray = new Tray(img);
  tray.setToolTip('Gaston');
  const menu = () => Menu.buildFromTemplate([
    { label: `Parler à Gaston${!raccourci ? '' : WIN ? '  (' + raccourci.replace('Control', 'Ctrl').replace('Space', 'Espace') + ')' : '  (' + raccourci.replace('Alt', '⌥').replace('Control', '⌃').replace(/\+/g, ' ') + ')'}`, click: parler },
    { label: 'Afficher Gaston', click: afficher },
    { type: 'separator' },
    { label: 'Installer une mise à jour…', click: choisirMaj },
    { label: 'Ouvrir le dossier de Gaston', click: () => shell.openPath(path.join(os.homedir(), '.assistant-daron')) },
    { label: `Version ${moteurInfo.version}`, enabled: false },
    { type: 'separator' },
    { label: 'Quitter Gaston', click: () => app.quit() },
  ]);
  // Sur Windows, un clic gauche montre Gaston, un clic droit ouvre le menu.
  tray.on('click', () => (WIN ? afficher() : tray.popUpContextMenu(menu())));
  tray.on('right-click', () => tray.popUpContextMenu(menu()));
}

function enregistrerRaccourci() {
  // Alt+Espace ouvre le menu des fenêtres sur Windows : on ne le prend pas.
  for (const r of WIN ? ['Control+Alt+Space', 'Alt+Shift+G'] : ['Alt+Space', 'Control+Alt+Space', 'Alt+Shift+G']) {
    try { if (globalShortcut.register(r, parler)) { raccourci = r; return; } } catch { /* pris */ }
  }
}

// ── Mises à jour : un fichier .gaston = le moteur zippé + un manifeste ──────
async function choisirMaj() {
  const r = await dialog.showOpenDialog(win || undefined, {
    title: 'Choisis la mise à jour de Gaston', filters: [{ name: 'Mise à jour Gaston', extensions: ['gaston'] }], properties: ['openFile'],
  });
  if (!r.canceled && r.filePaths[0]) return installerMaj(r.filePaths[0]);
  return { ok: false };
}

function extraire(zip, dest) {
  return new Promise((resolve, reject) => {
    // Windows 10 et 11 ont tar (bsdtar), qui sait ouvrir les zip.
    const cmd = process.platform === 'darwin' ? ['ditto', ['-x', '-k', zip, dest]] : WIN ? ['tar', ['-xf', zip, '-C', dest]] : ['unzip', ['-q', zip, '-d', dest]];
    execFile(cmd[0], cmd[1], (err) => (err ? reject(new Error('Fichier abîmé : ' + err.message)) : resolve()));
  });
}

async function installerMaj(fichier) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gaston-maj-'));
  try {
    if (!/\.gaston$/i.test(fichier)) throw new Error('Ce n\'est pas un fichier .gaston.');
    await extraire(fichier, tmp);
    const man = lire(path.join(tmp, 'manifest.json'), null);
    const src = path.join(tmp, 'moteur');
    if (!man || man.type !== 'gaston-moteur' || !/^\d+\.\d+\.\d+$/.test(man.version || '')) throw new Error('Ce fichier n\'est pas une mise à jour de Gaston.');
    if (!fs.existsSync(path.join(src, 'server.js')) || versionDe(src) !== man.version) throw new Error('Mise à jour incomplète.');
    if (man.coquilleMin && cmp(app.getVersion(), man.coquilleMin) < 0) {
      throw new Error(`Cette mise à jour demande la nouvelle app Gaston ${man.coquilleMin} (à installer avec le script, une seule fois).`);
    }
    if (cmp(man.version, moteurInfo.version) <= 0) {
      await dialog.showMessageBox(win, { message: `Gaston est déjà en version ${moteurInfo.version}.`, detail: `Ce fichier contient la version ${man.version}.` });
      return { ok: false };
    }
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', buttons: ['Mettre à jour', 'Annuler'], defaultId: 0, cancelId: 1,
      message: `Mettre Gaston à jour de ${moteurInfo.version} vers ${man.version} ?`,
      detail: (man.nouveautes || []).map((n) => '• ' + n).join('\n') + '\n\nTes voix, ses souvenirs et tes réglages sont gardés. Gaston va redémarrer.',
    });
    if (response !== 0) return { ok: false };
    const dest = path.join(MOTEURS, man.version);
    fs.mkdirSync(MOTEURS, { recursive: true });
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(src, dest, { recursive: true });
    // On garde seulement la nouvelle version et la précédente (pour revenir en arrière à la main si besoin).
    for (const d of fs.readdirSync(MOTEURS)) {
      if (d !== man.version && d !== path.basename(moteurInfo.dir)) fs.rmSync(path.join(MOTEURS, d), { recursive: true, force: true });
    }
    app.relaunch();
    app.quit();
    return { ok: true };
  } catch (e) {
    dialog.showMessageBox(win, { type: 'warning', message: 'Mise à jour impossible', detail: e.message });
    return { ok: false, message: e.message };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ── Échanges avec la page ───────────────────────────────────────────────────
ipcMain.handle('maj:choisir', () => choisirMaj());
ipcMain.handle('maj:fichier', (e, p) => installerMaj(String(p || '')));
ipcMain.handle('reglages', () => ({ login: app.getLoginItemSettings().openAtLogin, dessus: Boolean(reglages.dessus), raccourci, version: moteurInfo.version, plateforme: process.platform }));
ipcMain.handle('reglages:login', (e, v) => { app.setLoginItemSettings({ openAtLogin: v }); return v; });
ipcMain.handle('reglages:dessus', (e, v) => { reglages.dessus = v; ecrire(REGLAGES, reglages); if (win) win.setAlwaysOnTop(v); return v; });
ipcMain.handle('micro', async () => (process.platform === 'darwin' ? systemPreferences.askForMediaAccess('microphone') : true));

// Sur Windows, double-cliquer un .gaston relance Gaston avec le fichier en argument.
const majEnArgument = (argv) => argv.slice(1).find((a) => /\.gaston$/i.test(a));
app.on('second-instance', (e, argv) => { afficher(); const f = majEnArgument(argv); if (f && moteur) installerMaj(f); });
app.on('activate', afficher);
// Glisser un .gaston sur l'icône du Dock.
app.on('open-file', (e, f) => { e.preventDefault(); if (moteur) installerMaj(f); });

app.whenReady().then(async () => {
  // Micro et page : seule la page locale de Gaston a le droit d'écouter.
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => {
    cb(perm === 'media' && String(details.requestingUrl || '').startsWith('http://127.0.0.1:'));
  });
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => perm === 'media' && String(origin).startsWith('http://127.0.0.1:'));
  try {
    await demarrerMoteur();
  } catch (e) {
    dialog.showErrorBox('Gaston ne démarre pas', e.message);
    app.exit(1);
    return;
  }
  reveillerOllama();
  enregistrerRaccourci();
  creerTray();
  creerFenetre();
  const f = WIN && majEnArgument(process.argv);
  if (f) win.once('ready-to-show', () => installerMaj(f));
});

app.on('before-quit', (e) => {
  if (quitting === 'fini') return;
  e.preventDefault();
  if (quitting) return;
  quitting = true;
  globalShortcut.unregisterAll();
  // Il relit la dernière conversation avant de partir (30 s maximum), puis on quitte vraiment.
  Promise.resolve(moteur && moteur.stop()).catch(() => {}).finally(() => { quitting = 'fini'; app.quit(); });
});
app.on('window-all-closed', () => { /* reste dans la barre des menus */ });
