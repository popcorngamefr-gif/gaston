#!/usr/bin/env node
// Gaston : assistant vocal 100 % local.
// Oreilles = whisper.cpp, cerveau = Ollama, voix = OmniVoice intégré (ou VoiceStudio, ou la voix du Mac).
// Aucune dépendance : Node 18+ suffit (dans l'app Mac, c'est le Node d'Electron).
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const VERSION = require('./package.json').version;

const { defaultConfig, VISAGE_INTEGRE, CERVEAUX, PERSONNALITE, PERSONNALITE_2_0 } = require('./lib/defaults');
const edition = require('./lib/edition');
const plateforme = require('./lib/plateforme');
const { Whisper, Ollama, VoiceStudio, MacVoice, VoixIntegree, convertir } = require('./lib/services');
const { N8nMcp } = require('./lib/n8n');
const { Brain } = require('./lib/brain');
const { Growth, defaultCaractere } = require('./lib/growth');
const puissance = require('./lib/puissance');

const PORT = Number(process.env.DARON_PORT || 41760);
const WHISPER_PORT = Number(process.env.DARON_WHISPER_PORT || 41761);
const VOIX_PORT = Number(process.env.DARON_VOIX_PORT || 41762);
const HOME_DIR = process.env.DARON_HOME || path.join(os.homedir(), '.assistant-daron');
const CONFIG_FILE = path.join(HOME_DIR, 'config.json');
const MEMORY_FILE = path.join(HOME_DIR, 'memoire.json');
const CARACTERE_FILE = path.join(HOME_DIR, 'caractere.json');
// Sa personnalité de base vit dans un simple fichier texte : modifiable dans l'app ou dans TextEdit,
// relu à chaque message (aucun redémarrage nécessaire).
const PERSO_FILE = path.join(HOME_DIR, 'personnalite.md');
// Ton visage scanné (glb, obj, ply ou usdz), affiché en hologramme.
const VISAGE_DIR = path.join(HOME_DIR, 'visage');
const VISAGE_EXT = ['glb', 'gltf', 'obj', 'ply', 'usdz', 'fbx'];
const VISAGE_DE_BASE = path.join(__dirname, 'public', 'visage', 'scan.fbx');
const visageFichier = (ext) => path.join(VISAGE_DIR, 'visage.' + ext);
const PUBLIC_DIR = path.join(__dirname, 'public');

// ── Fichiers ────────────────────────────────────────────────────────────────
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 }); // contient le jeton n8n
  fs.renameSync(tmp, file);
}

function loadConfig() {
  const d = defaultConfig();
  const c = readJson(CONFIG_FILE, {});
  if (!c.version) migrateV1(c);
  const out = {
    ...d, ...c,
    voix: { ...d.voix, ...(c.voix || {}) },
    n8n: { ...d.n8n, ...(c.n8n || {}) },
    ecoute: { ...d.ecoute, ...(c.ecoute || {}) },
  };
  if (!out.visage && edition.perso) out.visage = VISAGE_INTEGRE(); // pas de visage importé : celui livré avec l'app
  if (out.visage && out.visage.integre && !fs.existsSync(VISAGE_DE_BASE)) out.visage = null;
  let perso = null;
  try { perso = fs.readFileSync(PERSO_FILE, 'utf8'); } catch { /* pas encore de fichier */ }
  if (perso !== null && PERSONNALITE_2_0 && perso.trim() === PERSONNALITE_2_0.trim()) { perso = PERSONNALITE; writePerso(perso); }
  if (perso !== null && perso.trim()) out.personnalite = perso;
  else writePerso(out.personnalite);
  return out;
}
function writePerso(t) {
  try {
    fs.mkdirSync(HOME_DIR, { recursive: true });
    fs.writeFileSync(PERSO_FILE + '.tmp', t);
    fs.renameSync(PERSO_FILE + '.tmp', PERSO_FILE);
  } catch (e) { console.error('Personnalité non écrite : ' + e.message); }
}

// Réglages de la V1 : l'ancienne personnalité (trop sage) est remplacée si tu ne l'avais pas modifiée,
// et la voix passe sur le moteur intégré.
function migrateV1(c) {
  if (typeof c.personnalite === 'string' && c.personnalite.includes("tu ne te moques jamais méchamment")
    && c.personnalite.startsWith("Tu es {nom}, l'assistant vocal perso de ")) delete c.personnalite;
  if (c.voix && c.voix.mode === 'voicestudio') c.voix.mode = 'integree';
  c.version = 2;
}

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);
function saveConfig(input) {
  const c = loadConfig();
  const set = (k, v) => { if (v !== undefined) c[k] = v; };
  set('nom', str(input.nom, 40));
  if (typeof input.utilisateur === 'string') c.utilisateur = input.utilisateur.trim().slice(0, 40);
  if (input.accueilFait === true) c.accueilFait = true;
  set('motReveil', str(input.motReveil, 40));
  set('modele', str(input.modele, 100));
  set('personnalite', str(input.personnalite, 20000));
  set('habitudes', str(input.habitudes, 20000));
  if (['poli', 'familier', 'fleuri'].includes(input.langage)) c.langage = input.langage;
  if (typeof input.caractereFige === 'boolean') c.caractereFige = input.caractereFige;
  if (input.visage && typeof input.visage === 'object' && c.visage) {
    const v = input.visage;
    for (const k of ['rotX', 'rotY', 'rotZ']) if (typeof v[k] === 'number' && v[k] >= -180 && v[k] <= 180) c.visage[k] = v[k];
    if (v.bouche === null || (typeof v.bouche === 'number' && v.bouche >= 0 && v.bouche <= 1)) c.visage.bouche = v.bouche;
    if (typeof v.actif === 'boolean') c.visage.actif = v.actif;
  }
  if (input.ecoute && typeof input.ecoute === 'object') {
    const e = input.ecoute;
    if (Number.isInteger(e.silence) && e.silence >= 300 && e.silence <= 1500) c.ecoute.silence = e.silence;
    if (typeof e.coupure === 'boolean') c.ecoute.coupure = e.coupure;
  }
  // Un profil de puissance règle d'un coup le cerveau, la qualité de la voix et le silence.
  const pr = typeof input.profil === 'string' ? puissance.profil(input.profil) : null;
  if (pr) {
    c.profil = pr.id; c.modele = pr.modele; c.voix.qualite = pr.qualite; c.ecoute.silence = pr.silence;
  } else if (input.profil === 'perso') c.profil = 'perso';
  else if (input.modele !== undefined || (input.voix && input.voix.qualite !== undefined)) {
    const actuel = puissance.profil(c.profil);
    if (actuel && (c.modele !== actuel.modele || c.voix.qualite !== actuel.qualite)) c.profil = 'perso';
  }
  if (input.voix && typeof input.voix === 'object') {
    const v = input.voix;
    if (['integree', 'voicestudio', 'mac'].includes(v.mode)) c.voix.mode = v.mode;
    if (v.voixIntegree === null || (typeof v.voixIntegree === 'string' && c.voix.integrees.some((x) => x.id === v.voixIntegree))) c.voix.voixIntegree = v.voixIntegree;
    if (Number.isInteger(v.qualite) && v.qualite >= 4 && v.qualite <= 32) c.voix.qualite = v.qualite;
    if (typeof v.voiceId === 'string' || v.voiceId === null) c.voix.voiceId = v.voiceId;
    if (typeof v.vitesse === 'number' && v.vitesse >= 0.7 && v.vitesse <= 1.5) c.voix.vitesse = v.vitesse;
    if (typeof v.voixMac === 'string' && /^[\p{L} ()-]{1,40}$/u.test(v.voixMac)) c.voix.voixMac = v.voixMac;
  }
  if (input.n8n && typeof input.n8n === 'object') {
    const n = input.n8n;
    if (typeof n.url === 'string') {
      const u = n.url.trim();
      if (u && !/^https?:\/\/[^\s]+$/.test(u)) throw new Error("L'adresse n8n doit commencer par https://");
      c.n8n.url = u;
    }
    if (typeof n.jeton === 'string' && n.jeton !== '••••') c.n8n.jeton = n.jeton.trim();
    if (Array.isArray(n.autorises)) {
      c.n8n.autorises = n.autorises.slice(0, 50)
        .filter((w) => w && typeof w.id === 'string' && typeof w.nom === 'string')
        .map((w) => ({ id: w.id.slice(0, 40), nom: w.nom.slice(0, 120) }));
    }
  }
  writeConfig(c);
  return c;
}
function writeConfig(c) {
  c.version = 2;
  writePerso(c.personnalite);
  const { personnalite, ...reste } = c; // la personnalité est dans personnalite.md
  writeJson(CONFIG_FILE, reste);
}

// Version envoyée au navigateur : le jeton n'en sort jamais.
function publicConfig(c) {
  return { ...c, n8n: { ...c.n8n, jeton: c.n8n.jeton ? '••••' : '' } };
}

const store = {
  config: loadConfig,
  memoire: () => readJson(MEMORY_FILE, []),
  ajouterMemoire(fait, source = 'demande') {
    const m = readJson(MEMORY_FILE, []);
    m.push({ fait, source, date: new Date().toISOString() });
    writeJson(MEMORY_FILE, m.slice(-200));
  },
  caractere: () => ({ ...defaultCaractere(), ...readJson(CARACTERE_FILE, {}) }),
  saveCaractere: (k) => writeJson(CARACTERE_FILE, k),
};

// ── Moteurs ─────────────────────────────────────────────────────────────────
const whisper = new Whisper({ port: WHISPER_PORT, home: HOME_DIR });
const ollama = new Ollama();
const n8n = new N8nMcp(() => loadConfig().n8n);
const voixIntegree = new VoixIntegree({ port: VOIX_PORT, home: HOME_DIR });
const growth = new Growth({ ollama, store });
const brain = new Brain({ ollama, n8n, store, growth });

// Les autres voix prononceraient « laughter » : on retire les balises d'émotion.
const sansBalises = (t) => t.replace(/\[[a-z-]+\]/gi, '').replace(/\s+/g, ' ').trim();

// Petites phrases qui reviennent (« Ouais ? », « Je t'écoute. ») : générées une fois, puis instantanées.
const cacheVoix = new Map();
async function synthesize(text, voixForcee, premiere = false) {
  const c = loadConfig();
  const v = { ...c.voix, ...(voixForcee ? { voixIntegree: voixForcee, mode: 'integree' } : {}) };
  if (premiere) v.qualite = Math.max(6, Math.round(v.qualite * 0.6));
  const cle = JSON.stringify([v.mode, v.voixIntegree, v.voiceId, v.voixMac, v.qualite, v.vitesse, text]);
  if (cacheVoix.has(cle)) return cacheVoix.get(cle);
  const a = await synthetiser(text, v);
  if (!a.secours && text.length <= 80) {
    cacheVoix.set(cle, a);
    if (cacheVoix.size > 60) cacheVoix.delete(cacheVoix.keys().next().value);
  }
  return a;
}
async function synthetiser(text, v) {
  const secours = async (e) => {
    if (!MacVoice.available()) throw e;
    // Moteur indisponible : on parle quand même, avec la voix du Mac.
    return { ...(await MacVoice.speak(sansBalises(text), v)), moteur: 'mac', secours: true, raison: e.message };
  };
  if (v.mode === 'integree') {
    try { return { ...(await voixIntegree.speak(text, v)), moteur: 'integree' }; } catch (e) { return secours(e); }
  }
  if (v.mode === 'voicestudio') {
    try { return { ...(await VoiceStudio.speak(sansBalises(text), v)), moteur: 'voicestudio' }; } catch (e) { return secours(e); }
  }
  return { ...(await MacVoice.speak(sansBalises(text), v)), moteur: 'mac' };
}

async function status() {
  const c = loadConfig();
  const out = { nom: c.nom, modele: c.modele, version: VERSION, cerveaux: CERVEAUX, machine: puissance.machine(), profils: puissance.PROFILS, recommande: puissance.recommande(), edition: edition.nom, plateforme: plateforme.nom };
  const [w, o, v, n, vi] = await Promise.allSettled([
    whisper.ping(),
    ollama.models(),
    c.voix.mode === 'voicestudio' ? VoiceStudio.voices() : Promise.reject(new Error('non utilisé')),
    n8n.configured() ? n8n.workflows() : Promise.reject(new Error('non relié')),
    voixIntegree.sante(),
  ]);
  const sv = vi.value;
  out.voixIntegree = {
    installe: voixIntegree.installe(), pret: Boolean(sv && sv.pret), demarre: Boolean(sv && !sv.pret && !sv.erreur),
    appareil: sv && sv.appareil, erreur: (sv && sv.erreur) || '', voix: c.voix.integrees, choisie: c.voix.voixIntegree,
  };
  out.whisper = w.value ? { ok: true } : { ok: false, info: whisper.findBinary() ? (whisper.findModel() ? 'Démarre au premier mot.' : 'Modèle Whisper manquant.') : 'Whisper pas installé.' };
  if (w.value === false && whisper.findBinary() && whisper.findModel()) out.whisper = { ok: true, info: 'En veille, démarre au premier mot.' };
  if (o.status === 'fulfilled') {
    const has = o.value.some((m) => m.nom === c.modele || m.nom === c.modele + ':latest');
    out.ollama = { ok: has, modeles: o.value.map((m) => m.nom), info: has ? '' : `Modèle ${c.modele} pas téléchargé.` };
  } else out.ollama = { ok: false, modeles: [], info: "Ollama n'est pas lancé." };
  out.voicestudio = v.status === 'fulfilled' ? { ok: true, voix: v.value } : { ok: false, voix: [], info: 'VoiceStudio fermé.' };
  out.macVoice = MacVoice.available();
  out.n8n = n.status === 'fulfilled' ? { ok: true, workflows: n.value } : { ok: false, workflows: [], info: n.reason && n.reason.message };
  return out;
}

// ── HTTP ────────────────────────────────────────────────────────────────────
function send(res, status, data, type = 'application/json; charset=utf-8') {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(typeof data === 'string' ? data : JSON.stringify(data));
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
const fail = (res, status, message) => send(res, status, { error: message });

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('trop gros'), { tooLarge: true })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJsonBody(req) {
  const b = await readBody(req, 1024 * 1024);
  try { return JSON.parse(b.toString('utf8') || '{}'); } catch { return null; }
}

const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const ALLOWED_ORIGINS = new Set([`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`]);
// Seule la page de l'app peut agir (bloque les autres sites et le DNS rebinding).
function guard(req) {
  if (!ALLOWED_HOSTS.has(String(req.headers.host || ''))) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.origin;
    if (origin && !ALLOWED_ORIGINS.has(origin)) return false;
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin' && site !== 'none') return false;
  }
  return true;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
function serveStatic(req, res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return fail(res, 404, 'Introuvable');
  fs.readFile(file, (err, data) => {
    if (err) return fail(res, 404, 'Introuvable');
    send(res, 200, data, MIME[path.extname(file)] || 'application/octet-stream');
  });
}

let busy = null; // une seule réponse à la fois

async function handleChat(req, res) {
  const b = await readJsonBody(req);
  const text = b && typeof b.text === 'string' ? b.text.trim().slice(0, 2000) : '';
  if (!text) return fail(res, 400, 'Rien à dire ?');
  if (busy) busy.abort(); // une nouvelle question coupe la réponse en cours
  const ctrl = new AbortController();
  busy = ctrl;
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  const emit = (ev) => { if (!res.writableEnded) res.write(JSON.stringify(ev) + '\n'); };
  res.on('close', () => { if (!res.writableFinished) ctrl.abort(); });
  try {
    await brain.reply(text, emit, ctrl.signal);
  } catch (e) {
    if (!ctrl.signal.aborted) {
      const msg = /fetch failed|ECONNREFUSED/.test(String(e.cause || e.message))
        ? "Je n'arrive pas à joindre Ollama. Ouvre l'app Ollama (ou lance « ollama serve »), puis réessaie."
        : e.message;
      emit({ t: 'erreur', message: msg });
    }
  } finally {
    if (busy === ctrl) busy = null;
    emit({ t: 'fin' });
    res.end();
  }
}

function openApp(name) {
  return new Promise((resolve) => {
    if (process.platform === 'win32' && name === 'Ollama') {
      const appOllama = path.join(path.dirname(plateforme.ollama() || ''), 'ollama app.exe');
      if (!fs.existsSync(appOllama)) return resolve(false);
      require('child_process').spawn(appOllama, [], { detached: true, stdio: 'ignore' }).unref();
      return resolve(true);
    }
    if (process.platform !== 'darwin') return resolve(false);
    execFile('open', ['-g', '-a', name], (err) => resolve(!err));
  });
}

function startOllamaServe() {
  const bin = plateforme.ollama();
  if (!bin) return false;
  const { spawn } = require('child_process');
  spawn(bin, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return true;
}

const AUTO_QUIT = process.argv.includes('--auto-quit');
const IDLE_MS = 20 * 60 * 1000;
let lastSeen = Date.now();
let inFlight = 0;

async function route(req, res) {
  lastSeen = Date.now();
  inFlight++;
  res.on('close', () => { inFlight--; lastSeen = Date.now(); });
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  if (!guard(req)) return fail(res, 403, 'Accès refusé.');

  try {
    if (req.method === 'GET' && p === '/api/status') return send(res, 200, await status());
    if (req.method === 'GET' && p === '/api/config') return send(res, 200, publicConfig(loadConfig()));
    if (req.method === 'PUT' && p === '/api/config') {
      const b = await readJsonBody(req);
      if (!b) return fail(res, 400, 'Requête illisible.');
      try {
        const avant = loadConfig();
        const c = saveConfig(b);
        n8n.ready = false;
        // Nouvelle personnalité = nouvelle conversation, sinon il imite ses anciennes réponses.
        const change = ['personnalite', 'langage', 'nom', 'utilisateur', 'habitudes', 'modele'].some((k) => avant[k] !== c[k]);
        if (change) brain.nouvelleConversation();
        return send(res, 200, { ...publicConfig(c), conversationRemiseAZero: change });
      } catch (e) { return fail(res, 400, e.message); }
    }
    if (req.method === 'POST' && p === '/api/config/defaut') {
      const b = await readJsonBody(req) || {};
      const d = defaultConfig();
      const c = loadConfig();
      if (b.champ === 'personnalite') c.personnalite = d.personnalite;
      if (b.champ === 'habitudes') c.habitudes = d.habitudes;
      writeConfig(c);
      brain.nouvelleConversation();
      return send(res, 200, publicConfig(c));
    }
    if (req.method === 'GET' && p === '/api/memoire') return send(res, 200, store.memoire());
    if (req.method === 'DELETE' && p.startsWith('/api/memoire/')) {
      const i = Number(p.split('/').pop());
      const m = store.memoire();
      if (Number.isInteger(i) && i >= 0 && i < m.length) { m.splice(i, 1); writeJson(MEMORY_FILE, m); }
      return send(res, 200, m);
    }
    if (req.method === 'POST' && p === '/api/ecouter') {
      let wav;
      try { wav = await readBody(req, 20 * 1024 * 1024); } catch { return fail(res, 413, 'Enregistrement trop long.'); }
      if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF') return fail(res, 400, 'Son illisible.');
      try { return send(res, 200, { text: await whisper.transcribe(wav) }); } catch (e) { return fail(res, 502, e.message); }
    }
    if (req.method === 'POST' && p === '/api/parler') return await handleChat(req, res);
    if (req.method === 'POST' && p === '/api/voix') {
      const b = await readJsonBody(req);
      const text = b && typeof b.text === 'string' ? b.text.trim().slice(0, 1000) : '';
      if (!text) return fail(res, 400, 'Texte vide.');
      try {
        // La première phrase part plus vite (moins d'étapes) : c'est elle qu'on attend.
        const a = await synthesize(text, null, b.premiere === true);
        res.writeHead(200, { 'Content-Type': a.type, 'Content-Length': a.data.length, 'Cache-Control': 'no-store', 'X-Moteur': a.moteur + (a.secours ? '-secours' : '') });
        return res.end(a.data);
      } catch (e) { return fail(res, 502, e.message); }
    }
    if (p.startsWith('/api/atelier/')) return await atelier(req, res, url);
    if (req.method === 'POST' && p === '/api/visage') {
      const ext = String(url.searchParams.get('ext') || '').toLowerCase();
      if (!VISAGE_EXT.includes(ext)) return fail(res, 400, 'Format non pris en charge. Exporte ton scan en FBX ou GLB (sinon OBJ, PLY ou USDZ).');
      let data;
      try { data = await readBody(req, 150 * 1024 * 1024); } catch { return fail(res, 413, 'Fichier trop gros (150 Mo maximum). Exporte le scan en qualité moyenne.'); }
      if (data.length < 100) return fail(res, 400, 'Fichier vide.');
      fs.mkdirSync(VISAGE_DIR, { recursive: true });
      for (const e of VISAGE_EXT) fs.rmSync(visageFichier(e), { force: true });
      fs.writeFileSync(visageFichier(ext), data);
      const c = loadConfig();
      c.visage = { integre: false, ext, date: new Date().toISOString(), actif: true, rotX: 0, rotY: 0, rotZ: 0, bouche: null };
      writeConfig(c);
      return send(res, 200, publicConfig(c));
    }
    if (req.method === 'GET' && p === '/api/visage/fichier') {
      const c = loadConfig();
      const fichier = c.visage && (c.visage.integre ? VISAGE_DE_BASE : visageFichier(c.visage.ext));
      if (!fichier || !fs.existsSync(fichier)) return fail(res, 404, 'Pas de visage.');
      const data = fs.readFileSync(fichier);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
      return res.end(data);
    }
    if (req.method === 'DELETE' && p === '/api/visage') {
      for (const e of VISAGE_EXT) fs.rmSync(visageFichier(e), { force: true });
      const c = loadConfig(); c.visage = edition.perso && fs.existsSync(VISAGE_DE_BASE) ? VISAGE_INTEGRE() : null; writeConfig(c); // retour au scan livré avec l'app, ou à l'orbe
      return send(res, 200, publicConfig(c));
    }
    if (req.method === 'POST' && p === '/api/cerveau/telecharger') return await pullModel(req, res);
    if (req.method === 'POST' && p === '/api/oublier') { brain.reset(); return send(res, 200, { ok: true }); }
    if (req.method === 'GET' && p === '/api/caractere') return send(res, 200, store.caractere());
    if (req.method === 'PUT' && p === '/api/caractere') {
      const b = await readJsonBody(req);
      if (!b || typeof b.traits !== 'string') return fail(res, 400, 'Requête illisible.');
      const k = store.caractere();
      const avantTraits = k.traits;
      k.traits = b.traits.slice(0, 3000);
      if (Array.isArray(b.idees)) k.idees = b.idees.map((i) => String(i).slice(0, 300)).filter(Boolean).slice(0, 6);
      store.saveCaractere(k);
      if (avantTraits !== k.traits) brain.nouvelleConversation();
      return send(res, 200, k);
    }
    if (req.method === 'POST' && p === '/api/caractere/zero') { store.saveCaractere(defaultCaractere()); return send(res, 200, store.caractere()); }
    if (req.method === 'POST' && p === '/api/reflechir') {
      // « Fin de conversation » à la demande : il relit, apprend et fait évoluer son caractère.
      const r = await brain.endConversation();
      return send(res, 200, { ok: true, resultat: r, caractere: store.caractere() });
    }
    if (req.method === 'POST' && p === '/api/annuler') { if (busy) busy.abort(); return send(res, 200, { ok: true }); }
    // Le prompt complet, exactement tel que le cerveau le reçoit au prochain message.
    if (req.method === 'GET' && p === '/api/prompt') {
      return send(res, 200, { prompt: brain.systemPrompt(), fichier: PERSO_FILE, echanges: brain.history.length / 2 });
    }
    if (req.method === 'POST' && p === '/api/ouvrir') {
      const b = await readJsonBody(req) || {};
      if (b.app === 'personnalite') {
        loadConfig(); // crée le fichier s'il manque
        if (process.platform === 'win32') { execFile('notepad.exe', [PERSO_FILE], () => {}); return send(res, 200, { ok: true, fichier: PERSO_FILE }); }
        if (process.platform !== 'darwin') return send(res, 200, { ok: false, fichier: PERSO_FILE });
        return execFile('open', ['-e', PERSO_FILE], (e) => send(res, 200, { ok: !e, fichier: PERSO_FILE }));
      }
      const app = { ollama: 'Ollama', voicestudio: 'VoiceStudio' }[b.app];
      if (!app) return fail(res, 400, 'App inconnue.');
      let ok = await openApp(app);
      if (!ok && b.app === 'ollama') ok = startOllamaServe(); // Ollama installé par Homebrew (sans app)
      return send(res, 200, { ok });
    }
    if (req.method === 'POST' && p === '/api/prechauffer') {
      refaireVoix();
      const c = loadConfig();
      ollama.warm(c.modele);
      whisper.ensure();
      if (c.voix.mode === 'integree' && voixIntegree.installe()) voixIntegree.ensure(false);
      brain.refreshBriefing();
      return send(res, 200, { ok: true });
    }
    if (req.method === 'GET' && !p.startsWith('/api/')) return serveStatic(req, res, p);
    return fail(res, 404, 'Introuvable');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) fail(res, 500, 'Erreur interne : ' + e.message);
  }
}

// ── Atelier voix : fabriquer sa voix une fois pour toutes ───────────────────
const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'voix';
let installation = null; // installation du moteur de voix en cours

// Version de la préparation des voix : 2 = échantillon nettoyé (silences coupés, volume égalisé, grondements filtrés).
const PREP = 2;
let refaireEnCours = false;
async function refaireVoix() {
  if (refaireEnCours || !voixIntegree.installe()) return;
  const aRefaire = loadConfig().voix.integrees.filter((v) => (v.prep || 1) < PREP && fs.existsSync(path.join(voixIntegree.dossierEchantillons, v.id + '.wav')));
  if (!aRefaire.length) return;
  refaireEnCours = true;
  try {
    if (await voixIntegree.ensure(true)) return;
    for (const v of aRefaire) {
      try {
        const r = await voixIntegree.preparer(v.id, path.join(voixIntegree.dossierEchantillons, v.id + '.wav'), v.texte || null);
        const c = loadConfig();
        c.voix.integrees = c.voix.integrees.map((x) => (x.id === v.id ? { ...x, prep: PREP, texte: r.texte || x.texte, duree: r.duree || x.duree } : x));
        writeConfig(c);
        cacheVoix.clear();
        console.log('Voix « ' + v.nom + ' » repréparée.');
      } catch (e) { console.error('Voix « ' + v.nom + ' » non repréparée : ' + e.message); }
    }
  } finally { refaireEnCours = false; }
}

async function atelier(req, res, url) {
  const p = url.pathname;
  if (req.method === 'POST' && p === '/api/atelier/importer') {
    const nom = String(url.searchParams.get('nom') || 'Ma voix').trim().slice(0, 40) || 'Ma voix';
    const ext = String(url.searchParams.get('ext') || 'wav').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'wav';
    let audio;
    try { audio = await readBody(req, 60 * 1024 * 1024); } catch { return fail(res, 413, 'Fichier trop gros (60 Mo maximum). 10 à 15 secondes de voix suffisent.'); }
    if (audio.length < 1000) return fail(res, 400, 'Fichier audio vide.');
    const c = loadConfig();
    let id = slug(nom);
    const ids = new Set(c.voix.integrees.map((v) => v.id));
    for (let i = 2; ids.has(id); i++) id = slug(nom) + '-' + i;
    const dir = voixIntegree.dossierEchantillons;
    fs.mkdirSync(dir, { recursive: true });
    const orig = path.join(dir, `${id}-original.${ext}`);
    const wav24 = path.join(dir, `${id}.wav`);
    const wav16 = path.join(os.tmpdir(), `gaston-${id}-${Date.now()}.wav`);
    fs.writeFileSync(orig, audio);
    try {
      await convertir(orig, wav24, 24000);
      // Whisper écrit ce que tu dis dans l'échantillon : le clonage est bien meilleur avec le texte exact.
      let texte = null;
      try { await convertir(orig, wav16, 16000); texte = await whisper.transcribe(fs.readFileSync(wav16)); } catch { /* le moteur transcrira lui-même */ }
      fs.rmSync(wav16, { force: true });
      const r = await voixIntegree.preparer(id, wav24, texte);
      const entree = { id, nom, texte: r.texte || texte || '', duree: r.duree, date: new Date().toISOString(), prep: PREP };
      const c2 = loadConfig();
      c2.voix.integrees = [...c2.voix.integrees.filter((v) => v.id !== id), entree];
      if (!c2.voix.voixIntegree) c2.voix.voixIntegree = id;
      c2.voix.mode = 'integree';
      writeConfig(c2);
      return send(res, 200, { voix: entree, config: publicConfig(c2) });
    } catch (e) {
      return fail(res, 502, e.message);
    }
  }
  if (req.method === 'DELETE' && p.startsWith('/api/atelier/voix/')) {
    const id = decodeURIComponent(p.split('/').pop());
    const c = loadConfig();
    if (!c.voix.integrees.some((v) => v.id === id)) return fail(res, 404, 'Voix inconnue.');
    c.voix.integrees = c.voix.integrees.filter((v) => v.id !== id);
    if (c.voix.voixIntegree === id) c.voix.voixIntegree = c.voix.integrees[0] ? c.voix.integrees[0].id : null;
    writeConfig(c);
    for (const f of fs.readdirSync(voixIntegree.dossierEchantillons, { withFileTypes: true }).map((d) => d.name)) {
      if (f === id + '.wav' || f.startsWith(id + '-original.')) fs.rmSync(path.join(voixIntegree.dossierEchantillons, f), { force: true });
    }
    fs.rmSync(path.join(voixIntegree.dossierVoix, id + '.pt'), { force: true });
    return send(res, 200, publicConfig(c));
  }
  if (req.method === 'POST' && p === '/api/atelier/tester') {
    const b = await readJsonBody(req) || {};
    const text = String(b.texte || '').trim().slice(0, 500);
    if (!text) return fail(res, 400, 'Texte vide.');
    try {
      const a = await synthesize(text, typeof b.voix === 'string' ? b.voix : null);
      res.writeHead(200, { 'Content-Type': a.type, 'Content-Length': a.data.length, 'Cache-Control': 'no-store', 'X-Moteur': a.moteur + (a.secours ? '-secours' : '') });
      return res.end(a.data);
    } catch (e) { return fail(res, 502, e.message); }
  }
  if (req.method === 'POST' && p === '/api/atelier/installer') {
    if (installation) return fail(res, 409, 'Installation déjà en cours.');
    const script = path.join(__dirname, 'voix', process.platform === 'win32' ? 'installer-voix.ps1' : 'installer-voix.sh');
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
    const emit = (o) => { if (!res.writableEnded) res.write(JSON.stringify(o) + '\n'); };
    installation = process.platform === 'win32'
      ? spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, voixIntegree.base, path.join(__dirname, 'voix', 'voix.py')], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
      : spawn('/bin/bash', [script, voixIntegree.base, path.join(__dirname, 'voix', 'voix.py')], { stdio: ['ignore', 'pipe', 'pipe'] });
    const ligne = (d) => String(d).split(/\r?\n|\r/).filter((l) => l.trim()).forEach((l) => emit({ t: 'ligne', text: l.slice(0, 300) }));
    installation.stdout.on('data', ligne);
    installation.stderr.on('data', ligne);
    installation.on('close', (code) => {
      installation = null;
      emit({ t: 'fin', ok: code === 0 });
      res.end();
      if (code === 0) voixIntegree.ensure(false);
    });
    return undefined;
  }
  return fail(res, 404, 'Introuvable');
}

// Télécharge un cerveau dans Ollama depuis l'app, avec la progression.
async function pullModel(req, res) {
  const b = await readJsonBody(req) || {};
  const model = String(b.modele || '');
  if (!/^[a-z0-9._/-]+(:[a-z0-9._-]+)?$/i.test(model) || model.length > 100) return fail(res, 400, 'Nom de modèle invalide.');
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
  const emit = (o) => { if (!res.writableEnded) res.write(JSON.stringify(o) + '\n'); };
  try {
    const r = await fetch(ollama.url + '/api/pull', { method: 'POST', body: JSON.stringify({ model, stream: true }) });
    if (!r.ok) throw new Error('Ollama a répondu ' + r.status);
    let buf = '';
    const dec = new TextDecoder();
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        try {
          const j = JSON.parse(line);
          if (j.error) throw new Error(j.error);
          emit({ t: 'progres', statut: j.status, fait: j.completed || 0, total: j.total || 0 });
        } catch (e) { if (e.message && !/JSON/.test(e.message)) throw e; }
      }
    }
    emit({ t: 'fin', ok: true });
  } catch (e) {
    emit({ t: 'fin', ok: false, message: /fetch failed/.test(e.message) ? "Ollama n'est pas lancé." : e.message });
  }
  res.end();
}

let leaving = false;
// Arrêt propre : il relit la dernière conversation (30 s maximum), puis coupe ses moteurs.
async function stop() {
  if (leaving) return;
  leaving = true;
  await Promise.race([brain.endConversation(), new Promise((r) => setTimeout(r, 30000))]);
  whisper.stop();
  voixIntegree.stop();
}

function start({ autonome = true } = {}) {
  const server = http.createServer(route);
  server.requestTimeout = 0;
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Gaston ${VERSION} est prêt : http://127.0.0.1:${PORT}/`);
    // On réveille tout de suite le cerveau, les oreilles et la voix : la première réponse sera rapide.
    const c = loadConfig();
    ollama.warm(c.modele);
    whisper.ensure().then((e) => e && console.log('Whisper : ' + e));
    if (c.voix.mode === 'integree' && voixIntegree.installe()) voixIntegree.ensure(false);
    brain.refreshBriefing();
  });
  // Toutes les minutes : une conversation finie ? Il la relit pour apprendre.
  setInterval(() => { brain.tick(); }, 60 * 1000).unref();
  if (!autonome) return server; // dans l'app Mac, c'est elle qui gère erreurs et arrêt
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') { console.log(`L'app tourne déjà : http://127.0.0.1:${PORT}/`); process.exit(0); }
    throw e;
  });
  const bye = async () => { await stop(); process.exit(0); };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
  if (AUTO_QUIT) {
    setInterval(() => {
      if (inFlight === 0 && Date.now() - lastSeen > IDLE_MS) { console.log('Inactive depuis 20 minutes : arrêt.'); bye(); }
    }, 60 * 1000).unref();
  }
  return server;
}

if (require.main === module) start();
module.exports = { start, stop, VERSION, PORT };
