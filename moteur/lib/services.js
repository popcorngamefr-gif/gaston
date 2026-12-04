// Les trois moteurs locaux : Whisper (oreilles), Ollama (cerveau), VoiceStudio ou macOS (voix).
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');

const plateforme = require('./plateforme');
const { parlerSapi } = require('./windows');

const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fb; } };

// ── Oreilles : whisper.cpp (serveur local, modèle gardé en mémoire) ─────────
class Whisper {
  constructor({ port, home }) {
    this.port = port;
    this.url = process.env.WHISPER_URL || `http://127.0.0.1:${port}`;
    this.home = home;
    this.modelDir = path.join(home, 'modeles');
    this.proc = null;
    this.lastError = '';
  }

  findBinary() { return plateforme.whisper(this.home); }

  findModel() {
    for (const m of ['ggml-large-v3-turbo-q5_0.bin', 'ggml-large-v3-turbo.bin', 'ggml-large-v3-turbo-q8_0.bin', 'ggml-small.bin', 'ggml-base.bin']) {
      const f = path.join(this.modelDir, m);
      if (fs.existsSync(f)) return f;
    }
    return null;
  }

  async ping() {
    try { const r = await fetch(this.url + '/', { signal: AbortSignal.timeout(1500) }); return r.status < 500; } catch { return false; }
  }

  // Démarre whisper-server si besoin. Renvoie un message d'erreur lisible ou ''.
  async ensure() {
    if (await this.ping()) return '';
    if (process.env.WHISPER_URL) return 'Le serveur Whisper indiqué ne répond pas.';
    const bin = this.findBinary();
    if (!bin) return "Whisper n'est pas installé. Lance le script d'installation (étape Whisper).";
    const model = this.findModel();
    if (!model) return `Le modèle Whisper manque dans ${this.modelDir}. Relance le script d'installation.`;
    if (!this.proc) {
      const threads = String(Math.max(4, Math.min(8, os.cpus().length - 2)));
      this.proc = spawn(bin, ['-m', model, '--host', '127.0.0.1', '--port', String(this.port), '-l', 'fr', '-t', threads, '-nt'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      this.proc.stderr.on('data', (d) => { this.lastError = String(d).slice(-400); });
      this.proc.on('exit', () => { this.proc = null; });
    }
    for (let i = 0; i < 120; i++) { // le premier chargement du modèle prend quelques secondes
      if (await this.ping()) return '';
      await new Promise((r) => setTimeout(r, 250));
    }
    return 'Whisper ne démarre pas. ' + this.lastError.trim().split('\n').pop();
  }

  stop() { if (this.proc) this.proc.kill(); }

  // wav : Buffer WAV 16 kHz mono. Renvoie le texte.
  async transcribe(wav) {
    const err = await this.ensure();
    if (err) throw new Error(err);
    const boundary = '----daron' + Date.now().toString(16);
    const parts = [];
    const field = (name, value) => parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
    field('temperature', '0.0');
    field('response_format', 'json');
    field('language', 'fr');
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="voix.wav"\r\nContent-Type: audio/wav\r\n\r\n`));
    parts.push(wav, Buffer.from(`\r\n--${boundary}--\r\n`));
    const body = Buffer.concat(parts);
    const r = await fetch(this.url + '/inference', {
      method: 'POST', body, headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary },
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error('Whisper a répondu ' + r.status);
    const j = await r.json();
    return cleanTranscript(j.text || '');
  }
}

// Whisper « hallucine » parfois des génériques de sous-titres sur du bruit.
const HALLUCINATIONS = [
  /sous-titr/i, /amara\.org/i, /merci d'avoir regard/i, /abonnez-vous/i, /^\W*$/,
  /^(merci|musique|\.\.\.)[\s.!]*$/i, /\[.*\]|\(.*\)/,
];
function cleanTranscript(t) {
  const s = String(t).replace(/\s+/g, ' ').trim();
  if (!s || s.length < 2) return '';
  if (HALLUCINATIONS.some((r) => r.test(s)) && s.length < 60) return '';
  return s;
}

// ── Cerveau : Ollama ────────────────────────────────────────────────────────
class Ollama {
  constructor() {
    this.url = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    this.noThink = new Set(); // modèles qui refusent l'option think
    this.noTools = new Set();
  }

  async models() {
    const r = await fetch(this.url + '/api/tags', { signal: AbortSignal.timeout(2500) });
    const j = await r.json();
    return (j.models || []).map((m) => ({ nom: m.name, taille: m.size }));
  }

  // Charge le modèle en mémoire d'avance (la première réponse est alors immédiate).
  async warm(model) {
    try {
      await fetch(this.url + '/api/chat', {
        method: 'POST', body: JSON.stringify({ model, messages: [], keep_alive: '2h' }),
        signal: AbortSignal.timeout(120000),
      });
    } catch { /* pas grave */ }
  }

  // Envoie la conversation, appelle onDelta(texte) au fil de l'eau.
  // Renvoie { content, toolCalls }.
  async chat({ model, messages, tools, onDelta, signal }) {
    const body = {
      model, messages, stream: true, keep_alive: '2h',
      options: { temperature: 0.8, top_p: 0.9, num_ctx: 8192 },
    };
    if (!this.noThink.has(model)) body.think = false; // réactivité : pas de « réflexion » cachée
    if (tools && tools.length && !this.noTools.has(model)) body.tools = tools;

    const r = await fetch(this.url + '/api/chat', { method: 'POST', body: JSON.stringify(body), signal });
    if (!r.ok) {
      const t = await r.text();
      if (r.status === 400 && /think/i.test(t) && !this.noThink.has(model)) { this.noThink.add(model); return this.chat({ model, messages, tools, onDelta, signal }); }
      if (r.status === 400 && /tools/i.test(t) && !this.noTools.has(model)) { this.noTools.add(model); return this.chat({ model, messages, tools, onDelta, signal }); }
      if (r.status === 404) throw new Error(`Le modèle ${model} n'est pas téléchargé. Dans le Terminal : ollama pull ${model}`);
      throw new Error('Ollama : ' + t.slice(0, 200));
    }
    let content = '';
    const toolCalls = [];
    let buf = '';
    const dec = new TextDecoder();
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let j;
        try { j = JSON.parse(line); } catch { continue; }
        if (j.error) throw new Error('Ollama : ' + j.error);
        const m = j.message || {};
        if (m.content) { content += m.content; onDelta && onDelta(m.content); }
        if (Array.isArray(m.tool_calls)) toolCalls.push(...m.tool_calls);
      }
    }
    return { content, toolCalls };
  }
}

// ── Voix : VoiceStudio (voix clonée) ou voix macOS (secours, instantanée) ───
function isLoopbackUrl(u) {
  try { const { hostname, protocol } = new URL(u); return protocol === 'http:' && ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(hostname); } catch { return false; }
}
function voiceStudioBase() {
  if (process.env.VOICESTUDIO_URL) return process.env.VOICESTUDIO_URL.replace(/\/+$/, '');
  const support = path.join(os.homedir(), 'Library', 'Application Support');
  for (const name of ['VoiceStudio', 'voicestudio-electron', 'voicestudio']) {
    const rec = readJson(path.join(support, name, 'backend.json'), null);
    if (rec && typeof rec.url === 'string' && !rec.remote && isLoopbackUrl(rec.url)) return rec.url.replace(/\/+$/, '');
  }
  return 'http://127.0.0.1:3900';
}

function vsRequest(method, urlPath, { body, headers = {}, timeout = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(voiceStudioBase() + '/elevenlabs' + urlPath);
    const req = http.request(url, { method, headers, timeout }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

const VoiceStudio = {
  async voices() {
    const r = await vsRequest('GET', '/v1/voices', { timeout: 3000 });
    if (r.status !== 200) throw new Error('VoiceStudio a répondu ' + r.status);
    const j = JSON.parse(r.body.toString('utf8'));
    return (j.voices || []).map((v) => ({ id: v.voice_id, nom: v.name, categorie: v.category }));
  },
  async speak(text, { voiceId, vitesse }) {
    const payload = Buffer.from(JSON.stringify({
      text, model_id: 'eleven_multilingual_v2', language_code: 'fr', voice_settings: { speed: vitesse || 1 },
    }));
    const r = await vsRequest('POST', `/v1/text-to-speech/${encodeURIComponent(voiceId || 'default')}?output_format=mp3_44100_128`, {
      body: payload, headers: { 'Content-Type': 'application/json', 'Content-Length': payload.length, Accept: 'audio/mpeg' }, timeout: 120000,
    });
    if (r.status !== 200 || !r.body.length) throw new Error('VoiceStudio a répondu ' + r.status);
    return { type: 'audio/mpeg', data: r.body };
  },
};

// Voix du système (say sur Mac, SAPI sur Windows) : instantanée, toujours disponible, mais pas ta voix.
const MacVoice = {
  available() { return process.platform === 'darwin' || process.platform === 'win32'; },
  speak(text, { voixMac, vitesse }) {
    return new Promise((resolve, reject) => {
      const out = path.join(os.tmpdir(), `daron-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
      if (process.platform === 'win32') {
        return parlerSapi(text, { voix: voixMac === 'Thomas' ? 'Hortense' : voixMac, vitesse, sortie: out }).then(() => {
          const data = fs.readFileSync(out); fs.rmSync(out, { force: true }); resolve({ type: 'audio/wav', data });
        }).catch((e) => reject(new Error('Voix Windows indisponible : ' + e.message)));
      }
      const rate = String(Math.round(185 * (vitesse || 1)));
      execFile('say', ['-v', voixMac || 'Thomas', '-r', rate, '-o', out, '--data-format=LEI16@22050', '--', text], { timeout: 30000 }, (err) => {
        if (err) return reject(new Error('Voix macOS indisponible : ' + err.message));
        try { const data = fs.readFileSync(out); fs.rmSync(out, { force: true }); resolve({ type: 'audio/wav', data }); } catch (e) { reject(e); }
      });
    });
  },
};

module.exports = { Whisper, Ollama, VoiceStudio, MacVoice, cleanTranscript };

// ── Voix intégrée : OmniVoice piloté directement par Gaston (plus besoin de VoiceStudio) ──
class VoixIntegree {
  constructor({ port, home }) {
    this.port = port;
    this.url = process.env.GASTON_VOIX_URL || `http://127.0.0.1:${port}`;
    this.base = path.join(home, 'voix');
    this.dossierVoix = path.join(this.base, 'voix');
    this.dossierEchantillons = path.join(this.base, 'echantillons');
    this.python = process.env.GASTON_VOIX_PYTHON || plateforme.pythonVenv(path.join(this.base, 'venv'));
    this.script = path.join(__dirname, '..', 'voix', 'voix.py');
    this.proc = null;
    this.lastError = '';
  }

  installe() { return Boolean(process.env.GASTON_VOIX_URL) || fs.existsSync(this.python); }

  async sante() {
    try {
      const r = await fetch(this.url + '/sante', { signal: AbortSignal.timeout(1500) });
      return await r.json();
    } catch { return null; }
  }

  // Démarre le moteur s'il dort. Renvoie '' si prêt, sinon un message lisible.
  async ensure(attendre = true) {
    let s = await this.sante();
    if (!s) {
      if (!this.installe()) return "La voix intégrée n'est pas installée. Lance « Installer la voix » dans l'Atelier voix (ou le script d'installation).";
      if (!this.proc) {
        fs.mkdirSync(this.dossierVoix, { recursive: true });
        this.proc = spawn(this.python, [this.script, '--port', String(this.port), '--dossier', this.dossierVoix], {
          stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, env: { ...process.env, PYTORCH_ENABLE_MPS_FALLBACK: '1', TOKENIZERS_PARALLELISM: 'false', PYTHONIOENCODING: 'utf-8' },
        });
        this.proc.stderr.on('data', (d) => { this.lastError = String(d).slice(-600); });
        this.proc.on('exit', () => { this.proc = null; });
      }
      if (!attendre) return 'Le moteur de voix démarre…';
    }
    for (let i = 0; i < 360; i++) { // jusqu'à 3 minutes au tout premier lancement
      s = await this.sante();
      if (s && s.pret) return '';
      if (s && s.erreur) return 'Moteur de voix : ' + s.erreur;
      if (!this.proc && !s) return 'Le moteur de voix s\'est arrêté. ' + this.lastError.trim().split('\n').pop();
      if (!attendre) return 'Le moteur de voix démarre…';
      await new Promise((r) => setTimeout(r, 500));
    }
    return 'Le moteur de voix met trop de temps à démarrer.';
  }

  stop() { if (this.proc) this.proc.kill(); }

  async post(route, body, timeout = 120000) {
    const r = await fetch(this.url + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
    });
    if (!r.ok) { let m = r.status; try { m = (await r.json()).erreur; } catch { /* */ } throw new Error('Voix intégrée : ' + m); }
    return r;
  }

  async speak(text, { voixIntegree, vitesse, qualite }) {
    const err = await this.ensure();
    if (err) throw new Error(err);
    const r = await this.post('/dire', { texte: text, voix: voixIntegree || null, vitesse: vitesse || 1, etapes: qualite || 16 });
    return { type: 'audio/wav', data: Buffer.from(await r.arrayBuffer()) };
  }

  async preparer(id, wavPath, texte) {
    const err = await this.ensure();
    if (err) throw new Error(err);
    const r = await this.post('/preparer', { id, audio: wavPath, texte }, 300000);
    return r.json();
  }
}

// Convertit n'importe quel son (m4a, mp3, wav...) en WAV mono au taux voulu.
// Sur Mac : afconvert (intégré à macOS). Ailleurs : ffmpeg (installé par l'installeur Windows).
function convertir(entree, sortie, taux) {
  return new Promise((resolve, reject) => {
    const done = (err) => (err ? reject(new Error('Conversion du son impossible : ' + err.message.split('\n')[0])) : resolve(sortie));
    if (process.platform === 'darwin') {
      execFile('afconvert', ['-f', 'WAVE', '-d', `LEI16@${taux}`, '-c', '1', entree, sortie], { timeout: 60000 }, (e) => {
        if (!e) return resolve(sortie);
        execFile(plateforme.ffmpeg(), ['-y', '-loglevel', 'error', '-i', entree, '-ac', '1', '-ar', String(taux), sortie], { timeout: 60000 }, done);
      });
    } else {
      execFile(plateforme.ffmpeg(), ['-y', '-loglevel', 'error', '-i', entree, '-ac', '1', '-ar', String(taux), sortie], { timeout: 60000 }, done);
    }
  });
}

module.exports.VoixIntegree = VoixIntegree;
module.exports.convertir = convertir;
