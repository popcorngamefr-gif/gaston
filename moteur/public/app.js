// Gaston, côté page : avatar, micro, détection de la voix, réveil, lecture des réponses, réglages.
'use strict';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const api = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  if (!r.ok) { let m = r.status; try { m = (await r.json()).error; } catch { /* */ } throw new Error(m); }
  return r.json();
};
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// Pont vers l'app (Mac ou Windows ; absent dans un simple navigateur).
const surWindows = () => Boolean(status && status.plateforme === 'windows');
const machine = () => (surWindows() ? 'PC' : 'Mac');
// Quelques mots changent sur Windows (voix du système, éditeur de texte).
function adapterPlateforme() {
  if (!surWindows()) return;
  for (const e of $$('.x-sys')) e.textContent = 'de Windows';
  for (const e of $$('.x-editeur')) e.textContent = 'le Bloc-notes';
  $('#cfgVoixMac').placeholder = 'Hortense';
}
const appMac = window.gastonApp || null;
if (appMac) document.body.classList.add('mac');

let config = null;
let status = null;
let mode = 'bouton';
let phase = 'repos'; // repos | ecoute | reflexion | parle
let convoUntil = 0; // fenêtre où l'on peut parler sans le mot de réveil
const CONVO_MS = 9000;

// L'avatar : l'orbe, ou ton visage 3D s'il y en a un. Les deux comprennent les mêmes ordres.
const orbe = window.Gaston.create($('#avatar'));
let visage = null;
const avatar = new Proxy({}, { get: (_, k) => (...a) => { const cible = visage || orbe; if (typeof cible[k] === 'function') return cible[k](...a); return undefined; } });
const moduleVisage = () => (window.Visage ? Promise.resolve(window.Visage) : new Promise((ok) => window.addEventListener('visage-pret', () => ok(window.Visage), { once: true })));
let boucheAuto = true;
const reglagesVisage = () => ({
  rotX: Number($('#cfgRotX').value), rotY: Number($('#cfgRotY').value), rotZ: Number($('#cfgRotZ').value), bouche: boucheAuto ? null : Number($('#cfgBouche').value),
});
let chargeVisage = 0;
async function chargerVisage() {
  const n = ++chargeVisage;
  if (visage) { visage.detruire(); visage = null; }
  const v = config && config.visage;
  const montrer = (troisD) => { $('#visage3d').hidden = !troisD; $('#avatar').hidden = troisD; };
  if (!v || !v.actif) { montrer(false); return; }
  try {
    const V = await moduleVisage();
    montrer(true);
    const cree = await V.create($('#visage3d'), '/api/visage/fichier?v=' + encodeURIComponent(v.date), v.ext, v);
    if (n !== chargeVisage) { cree.detruire(); return; }
    visage = cree;
    visage.setState(phase);
  } catch (e) {
    montrer(false);
    $('#visageMsg').textContent = 'Impossible d\'afficher ce scan : ' + e.message + '. Essaie de l\'exporter en GLB.';
    chip('Je n\'arrive pas à afficher ton visage 3D (' + e.message + '). Je reste en orbe.');
  }
}

function setPhase(p) {
  phase = p;
  document.body.dataset.phase = p;
  avatar.setState(p);
  const nom = (config && config.nom) || 'Gaston';
  const reveil = (config && config.motReveil) || nom;
  const hints = {
    repos: mode === 'bouton' ? `Clique sur ${nom}, ou maintiens la barre espace, et parle.` : `Dis « ${reveil} » suivi de ta question.`,
    ecoute: mode === 'bouton' ? "Je t'écoute… (reclique ou relâche pour envoyer)" : "Je t'écoute…",
    reflexion: `${nom} réfléchit…`,
    parle: `${nom} parle. Clique sur lui (ou Échap) pour le couper.`,
  };
  $('#hint').textContent = hints[p];
}

// ── Bulle de BD et historique ───────────────────────────────────────────────
let bulleTimer = null;
function showBulle(text) {
  const b = $('#bulle');
  b.textContent = text;
  b.hidden = !text;
  clearTimeout(bulleTimer);
}
function hideBulleLater() {
  clearTimeout(bulleTimer);
  bulleTimer = setTimeout(() => { if (phase === 'repos') $('#bulle').hidden = true; }, 12000);
}
function bubble(cls, text) {
  const d = el('div', { className: 'msg ' + cls, textContent: text });
  $('#chat').append(d);
  d.scrollIntoView({ block: 'end' });
  return d;
}
const chip = (text) => $('#chat').append(el('div', { className: 'chip', textContent: text }));

// ── Lecture des réponses, phrase par phrase, avec la bouche qui suit ────────
const audio = new Audio();
let outCtx = null;
let analyser = null;
function initMouth() {
  if (outCtx) return;
  try {
    outCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = outCtx.createMediaElementSource(audio);
    analyser = outCtx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    analyser.connect(outCtx.destination);
    const buf = new Float32Array(analyser.fftSize);
    const loop = () => {
      if (!audio.paused) {
        analyser.getFloatTimeDomainData(buf);
        let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        avatar.setLevel(Math.min(1, Math.sqrt(s / buf.length) * 6));
      } else avatar.setLevel(0);
      requestAnimationFrame(loop);
    };
    loop();
  } catch { /* pas grave : la bouche restera calme */ }
}

let queue = [];
let playing = false;
let streamDone = true;
let generation = 0;
let dernierTexte = '';

let derniereGeneration = Promise.resolve();
// Chrono d'un tour : fin de ta phrase, texte compris, premier mot, première voix.
let chrono = null;
function noteChrono(etape) {
  if (!chrono || chrono[etape]) return;
  chrono[etape] = performance.now();
  if (etape === 'voix') {
    const s = (a, b) => (chrono[a] && chrono[b] ? ((chrono[b] - chrono[a]) / 1000).toFixed(1).replace('.', ',') + ' s' : null);
    const parts = [
      s('fin', 'texte') && 'oreilles ' + s('fin', 'texte'),
      s(chrono.fin ? 'texte' : 'envoi', 'mot') && 'cerveau ' + s(chrono.fin ? 'texte' : 'envoi', 'mot'),
      s('mot', 'voix') && 'voix ' + s('mot', 'voix'),
      s(chrono.fin ? 'fin' : 'envoi', 'voix') && 'total ' + s(chrono.fin ? 'fin' : 'envoi', 'voix'),
    ].filter(Boolean);
    $('#chat').append(el('div', { className: 'chip chrono', textContent: '⏱ ' + parts.join(' · ') }));
    chrono = null;
  }
}
function speak(text, premiere = false) {
  const gen = generation;
  const precedente = derniereGeneration;
  const job = precedente.catch(() => {}).then(() => (gen !== generation ? Promise.reject(new Error('annulé')) : fetch('/api/voix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, premiere }) })
    .then(async (r) => {
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'voix indisponible');
      if ((r.headers.get('X-Moteur') || '').endsWith('-secours')) noteSecours();
      return URL.createObjectURL(await r.blob());
    })));
  job.catch(() => {});
  derniereGeneration = job;
  queue.push({ job, gen });
  if (!playing) playNext();
}

let secoursVu = false;
function noteSecours() {
  if (secoursVu) return;
  secoursVu = true;
  chip('Ma voix intégrée n\'est pas prête : je parle avec la voix de l\'ordinateur en attendant (Réglages > Voix).');
}

async function playNext() {
  const item = queue.shift();
  if (!item) {
    playing = false;
    if (streamDone && (phase === 'parle' || phase === 'reflexion')) endTurn();
    return;
  }
  playing = true;
  if (item.gen !== generation) return playNext();
  let url;
  try { url = await item.job; } catch (e) { const m = 'Voix : ' + e.message; const der = $('#chat').lastElementChild; if (item.gen === generation && !(der && der.textContent === m)) bubble('erreur', m); return playNext(); }
  if (item.gen !== generation) { URL.revokeObjectURL(url); return playNext(); }
  setPhase('parle');
  noteChrono('voix');
  initMouth();
  if (outCtx && outCtx.state === 'suspended') outCtx.resume();
  audio.src = url;
  try {
    await audio.play();
    await new Promise((res) => { audio.onended = res; audio.onerror = res; audio.onpause = res; });
  } catch { /* lecture bloquée */ }
  URL.revokeObjectURL(url);
  playNext();
}

let sourdJusqua = 0;
function endTurn() {
  setPhase('repos');
  sourdJusqua = performance.now() + 700;
  convoUntil = Date.now() + CONVO_MS;
  document.body.dataset.veille = mode === 'mains' ? '1' : '';
  // Une vanne, un gros mot, un rire : clin d'œil.
  if (/\[laughter\]|putain|bordel|merde|haha|mon vieux|t'abuses/i.test(dernierTexte) || Math.random() < 0.25) avatar.wink();
  hideBulleLater();
}

function interrupt() {
  generation++;
  queue = [];
  audio.pause();
  audio.removeAttribute('src');
  playing = false;
  streamDone = true;
  fetch('/api/annuler', { method: 'POST' }).catch(() => {});
  setPhase('repos');
}

// ── Envoi d'une phrase au cerveau ───────────────────────────────────────────
const propre = (t) => t.replace(/<think>[\s\S]*?<\/think>\s*/g, '').replace(/[*#`]/g, '').replace(/\[(laughter|sigh|[a-z-]+)\]/gi, (m, w) => (w.toLowerCase() === 'laughter' ? '(rire)' : w.toLowerCase() === 'sigh' ? '(soupir)' : ''));

async function ask(text) {
  text = text.trim();
  if (!text) return;
  if (phase === 'parle' || phase === 'reflexion') interrupt();
  generation++;
  hideConfirm();
  bubble('moi', text);
  setPhase('reflexion');
  showBulle('');
  streamDone = false;
  let lui = null;
  let brut = '';
  let premiere = true;
  if (!chrono) chrono = {};
  chrono.envoi = performance.now();
  try {
    const r = await fetch('/api/parler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'erreur ' + r.status);
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        const ev = JSON.parse(line);
        if (ev.t === 'texte') {
          noteChrono('mot');
          if (!lui) { lui = bubble('lui', ''); brut = ''; }
          brut += ev.text;
          lui.textContent = propre(brut);
          showBulle(lui.textContent);
        } else if (ev.t === 'dire') { speak(ev.text, premiere); premiere = false; }
        else if (ev.t === 'outil') { chip(ev.label); lui = null; }
        else if (ev.t === 'confirmer') showConfirm(ev.quoi);
        else if (ev.t === 'evolue') { avatar.sparkle(4); chip('Son caractère a évolué depuis la dernière fois.'); }
        else if (ev.t === 'erreur') { bubble('erreur', ev.message); showBulle(ev.message); }
      }
    }
  } catch (e) {
    bubble('erreur', e.message);
    showBulle(e.message);
  }
  dernierTexte = brut;
  streamDone = true;
  if (!playing && queue.length === 0) endTurn();
}

function showConfirm(quoi) { $('#confirmText').textContent = 'Lancer ' + quoi + ' ?'; $('#confirm').hidden = false; }
function hideConfirm() { $('#confirm').hidden = true; }
$('#confirmOui').onclick = () => ask('Oui');
$('#confirmNon').onclick = () => ask('Non');

// ── Micro et détection de la parole ─────────────────────────────────────────
let ctx = null;
let micReady = null;
let rec = null; // enregistrement en cours : { frames, started, lastVoice, manual, atelier }
let preroll = [];
let noise = 0.008;
let coupe = 0;
let loud = 0;

function initMic() {
  if (micReady) return micReady;
  micReady = (async () => {
    if (appMac && appMac.demanderMicro) await appMac.demanderMicro();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream);
    // Voie 1 : le son brut (envoyé à Whisper). Voie 2 : seulement la bande de la voix humaine,
    // pour la détection (les basses du frigo, de la clim ou des pas, et les sifflements aigus ne comptent plus).
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 250;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
    const merge = ctx.createChannelMerger(2);
    src.connect(merge, 0, 0);
    src.connect(hp); hp.connect(lp); lp.connect(merge, 0, 1);
    const proc = ctx.createScriptProcessor(2048, 2, 1);
    const mute = ctx.createGain(); mute.gain.value = 0;
    merge.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
    proc.onaudioprocess = (e) => onFrame(new Float32Array(e.inputBuffer.getChannelData(0)), e.inputBuffer.getChannelData(1));
  })().catch((e) => {
    micReady = null;
    bubble('erreur', "Pas d'accès au micro : " + e.message + '. Autorise le micro pour Gaston (Réglages Système > Confidentialité > Micro).');
    $('#histo').open = true;
    throw e;
  });
  return micReady;
}
async function micOn() { await initMic(); if (ctx.state === 'suspended') await ctx.resume(); }

// Sensibilité du micro (1 = il faut parler fort, 5 = il entend tout). Gardée dans cette app.
let sensibilite = 3;
try { sensibilite = Number(localStorage.getItem('gaston.sensibilite')) || 3; } catch { /* rien */ }
const niveaux = []; // énergie « voix » des 3 dernières secondes, pour mesurer le bruit de fond

function onFrame(f, bande) {
  let sum = 0;
  for (let i = 0; i < bande.length; i++) sum += bande[i] * bande[i];
  const rms = Math.sqrt(sum / bande.length);
  const frameMs = (f.length / ctx.sampleRate) * 1000;
  // Bruit de fond = le niveau le plus bas qu'on entend souvent (20e centile des 3 dernières secondes).
  niveaux.push(rms); if (niveaux.length > 70) niveaux.shift();
  if (niveaux.length % 10 === 0) { const t = niveaux.slice().sort((a, b) => a - b); noise = t[Math.floor(t.length * 0.2)]; }
  const facteur = [0, 6, 4.5, 3.5, 2.6, 2][Math.min(5, Math.max(1, Math.round(sensibilite)))];
  const thr = Math.max(0.006 * (6 - sensibilite) / 3, noise * facteur);
  if (vumetre && !$('#reglages').hidden) vumetre(rms, thr);

  if (rec) {
    rec.frames.push(f);
    if (rms > thr) rec.lastVoice = performance.now();
    const dur = rec.frames.length * frameMs;
    if (rec.atelier) { $('#recTemps').textContent = Math.floor(dur / 1000) + ' s'; if (dur > 20000) finishAtelierRec(); return; }
    if (phase === 'ecoute') avatar.setMic(rms);
    const silence = performance.now() - rec.lastVoice;
    const hasSpoken = rec.lastVoice > rec.started;
    // Fin automatique : silence après avoir parlé, ou durée maximale.
    const attente = (config && config.ecoute && config.ecoute.silence) || 600;
    if ((hasSpoken && silence > (rec.manual ? Math.max(900, attente + 300) : attente)) || dur > (rec.manual ? 30000 : 14000)) finishRec();
    else if (rec.manual && !hasSpoken && dur > 8000) cancelRec();
    return;
  }

  preroll.push(f);
  if (preroll.length > 8) preroll.shift(); // ~0,35 s gardées avant le début de la phrase

  // Lui couper la parole : il faut parler nettement plus fort que l'écho de sa voix, pendant ~0,4 s.
  if (mode === 'mains' && phase === 'parle' && config && config.ecoute && config.ecoute.coupure) {
    coupe = rms > thr * 2.4 ? coupe + 1 : Math.max(0, coupe - 2);
    if (coupe >= 9) { coupe = 0; interrupt(); chip('Tu lui as coupé la parole.'); startRec(false); convoUntil = Date.now() + CONVO_MS; }
    return;
  }
  coupe = 0;
  if (mode !== 'mains' || phase !== 'repos' || performance.now() < sourdJusqua) { loud = 0; return; }
  // Il faut environ un quart de seconde de voix continue : une porte qui claque ne suffit plus.
  loud = rms > thr ? loud + 1 : Math.max(0, loud - 2);
  if (loud >= 6) startRec(false);
}

function startRec(manual) {
  rec = { frames: preroll.slice(), started: performance.now(), lastVoice: manual ? 0 : performance.now(), manual };
  preroll = [];
  loud = 0;
  setPhase('ecoute');
}
function cancelRec() { rec = null; setPhase('repos'); }

async function finishRec() {
  const r = rec;
  rec = null;
  if (!r || r.atelier) return;
  const voiced = r.lastVoice - r.started;
  const total = r.frames.reduce((a, f) => a + f.length, 0) / ctx.sampleRate;
  if (total < 0.4 || (!r.manual && voiced < 150)) { setPhase('repos'); return; }
  setPhase('reflexion');
  chrono = { fin: performance.now() };
  const wav = encodeWav(r.frames, ctx.sampleRate, 16000);
  let text = '';
  try {
    const res = await fetch('/api/ecouter', { method: 'POST', body: wav, headers: { 'Content-Type': 'audio/wav' } });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error);
    text = j.text;
  } catch (e) { bubble('erreur', 'Écoute : ' + e.message); showBulle('Je t\'entends mal : ' + e.message); setPhase('repos'); return; }
  if (!text) { chrono = null; setPhase('repos'); return; }
  noteChrono('texte');
  route(text, r.manual);
}

// Que faire de ce qui a été entendu ?
function route(text, manual) {
  const wake = norm(config.motReveil || config.nom);
  const n = norm(text);
  const at = wake ? (' ' + n + ' ').indexOf(' ' + wake + ' ') : -1;
  const words = text.split(/\s+/);
  const wakeLen = wake.split(' ').length;
  const apres = () => {
    const idx = words.findIndex((w, i) => norm(words.slice(i, i + wakeLen).join(' ')) === wake);
    return idx >= 0 ? words.slice(idx + wakeLen).join(' ').replace(/^[\s,.!?;:]+/, '') : text;
  };
  if (!manual && mode === 'mains' && at !== 0 && text.split(/\s+/).filter(Boolean).length < 2) { setPhase('repos'); return; }
  if (manual || mode === 'bouton' || Date.now() < convoUntil) {
    // Pendant une conversation, pas besoin de le nommer (mais on retire son nom s'il est en tête).
    ask(at === 0 ? (apres() || text) : text);
    return;
  }
  if (at < 0) { setPhase('repos'); return; } // pas pour lui
  const rest = apres();
  if (rest.split(/\s+/).filter(Boolean).length >= 2) ask(rest);
  else {
    // Juste son prénom : il répond et écoute la suite.
    generation++;
    speak(['Ouais ?', 'Je t\'écoute.', 'Quoi encore ?', 'Vas-y, crache le morceau.'][Math.floor(Math.random() * 4)]);
    streamDone = true;
  }
}

// WAV mono 16 bits, au taux demandé (16 kHz pour Whisper, 24 kHz pour la voix).
function encodeWav(frames, rateIn, rateOut) {
  const len = frames.reduce((a, f) => a + f.length, 0);
  const all = new Float32Array(len);
  let o = 0; for (const f of frames) { all.set(f, o); o += f.length; }
  const ratio = rateIn / rateOut;
  const n = Math.floor(len / ratio);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (p, s) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rateOut, true); v.setUint32(28, rateOut * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.min(len, Math.floor((i + 1) * ratio));
    let s = 0; for (let j = a; j < b; j++) s += all[j];
    s = b > a ? s / (b - a) : all[a] || 0;
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

// ── Commandes : Gaston, espace, Échap, raccourci global ─────────────────────
async function parler() {
  if (phase === 'parle' || phase === 'reflexion') { interrupt(); return; }
  try { await micOn(); } catch { return; }
  if (rec && !rec.atelier) finishRec(); else if (!rec) startRec(true);
}
$('#orb').addEventListener('click', parler);
if (appMac && appMac.onParler) appMac.onParler(parler);

let spaceDown = false;
document.addEventListener('keydown', async (e) => {
  if (e.key === 'Escape') { if (rec && !rec.atelier) cancelRec(); interrupt(); return; }
  if (e.code !== 'Space' || spaceDown || e.target.closest('input, textarea, select, button, summary')) return;
  e.preventDefault();
  spaceDown = true;
  if (phase === 'parle' || phase === 'reflexion') interrupt();
  try { await micOn(); } catch { return; }
  if (!rec) startRec(true);
});
document.addEventListener('keyup', (e) => {
  if (e.code !== 'Space' || !spaceDown) return;
  spaceDown = false;
  if (rec && rec.manual && !rec.atelier) finishRec();
});

function setMode(m) {
  mode = m;
  $$('.mode').forEach((x) => { const on = x.dataset.mode === m; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
  document.body.dataset.veille = mode === 'mains' ? '1' : '';
  try { localStorage.setItem('gaston-mode', mode); } catch { /* */ }
  if (mode === 'mains') micOn().catch(() => {});
  setPhase(phase);
}
$$('.mode').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

$('#typer').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = $('#typerInput').value;
  $('#typerInput').value = '';
  ask(t);
});

// ── État des moteurs ────────────────────────────────────────────────────────
function pill(label, state, info, action) {
  const s = el('span', { className: 'pill ' + state, textContent: label, title: info || '' });
  if (action) s.append(el('button', { textContent: action.label, onclick: action.run }));
  return s;
}
const ouvrir = (app, apres = 3000) => api('/api/ouvrir', { method: 'POST', body: JSON.stringify({ app }) }).then(() => setTimeout(refreshStatus, apres));

function voixPill() {
  const v = config.voix.mode;
  if (v === 'mac') return pill('Voix rapide', 'ok');
  if (v === 'voicestudio') return pill('VoiceStudio', status.voicestudio && status.voicestudio.ok ? 'ok' : 'warn', 'VoiceStudio fermé : voix du Mac en secours.', status.voicestudio && status.voicestudio.ok ? null : { label: 'ouvrir', run: () => ouvrir('voicestudio', 8000) });
  const vi = status.voixIntegree;
  if (!vi.installe) return pill('Voix', 'warn', 'Voix intégrée pas installée', { label: 'installer', run: () => ouvrirReglages('voix') });
  if (!vi.voix.length) return pill('Voix', 'warn', 'Ajoute ta voix dans l\'Atelier', { label: 'ajouter', run: () => ouvrirReglages('voix') });
  return pill('Voix', vi.pret ? 'ok' : 'warn', vi.pret ? '' : (vi.erreur || 'démarre…'));
}

async function refreshStatus() {
  try { status = await api('/api/status'); } catch { return; }
  $('#services').replaceChildren(
    pill('Oreilles', status.whisper.ok ? 'ok' : '', status.whisper.info),
    pill('Cerveau', status.ollama.ok ? 'ok' : '', status.ollama.info || config.modele,
      status.ollama.ok ? null : { label: /pas téléchargé/.test(status.ollama.info) ? 'télécharger' : 'ouvrir Ollama', run: () => (/pas téléchargé/.test(status.ollama.info) ? ouvrirReglages('cerveau') : ouvrir('ollama')) }),
    voixPill(),
    // n8n est facultatif : on n'en parle que s'il est relié (ou en cours de branchement).
    ...(status.n8n.ok || config.n8n.url ? [pill('n8n', status.n8n.ok ? 'ok' : 'warn', status.n8n.ok ? status.n8n.workflows.length + ' workflows' : status.n8n.info)] : []),
  );
  $('#version').textContent = status.version;
  adapterPlateforme();
  if (!status.ollama.ok && status.ollama.info && phase === 'repos') $('#hint').textContent = status.ollama.info;
  if (!$('#reglages').hidden) { renderAtelier(); renderCerveaux(); }
}

// ── Réglages : onglets ──────────────────────────────────────────────────────
function showTab(t) {
  $$('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $$('.panel').forEach((p) => { p.hidden = p.dataset.panel !== t; });
}
$$('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
function ouvrirReglages(tab) {
  $('#reglages').hidden = false;
  $('#btnReglages').setAttribute('aria-expanded', 'true');
  fillForm(); loadMemoire(); loadCaractere();
  if (tab) showTab(tab);
}
$('#btnReglages').onclick = () => { if ($('#reglages').hidden) ouvrirReglages(); else $('#btnFermer').onclick(); };
// Modifications pas encore enregistrées : on ne les perd plus en fermant ni en changeant de voix ou de cerveau.
let modifie = false;
$('#reglages').addEventListener('input', (e) => { if (e.target.matches('input, textarea, select')) modifie = true; });
$('#reglages').addEventListener('change', (e) => { if (e.target.matches('input, select')) modifie = true; });
$('#btnFermer').onclick = async () => {
  if (modifie) await $('#btnSave').onclick();
  $('#reglages').hidden = true; $('#btnReglages').setAttribute('aria-expanded', 'false');
};

// ── Atelier voix ────────────────────────────────────────────────────────────
const PHRASES_A_LIRE = [
  "Salut tout le monde ! Aujourd'hui, on parle d'un jeu qui m'a fait veiller bien trop tard, et franchement, je ne regrette rien.",
  "Bon, les enfants sont couchés, la console est allumée, le café est prêt. On va pouvoir parler sérieusement de jeux vidéo.",
  "Je vous le dis tout net : ce jeu, c'est une pépite. Pas parfait, loin de là, mais il a un truc que les gros studios ont oublié.",
];

async function streamLines(url, body, onLine) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = ''; let last = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) { last = JSON.parse(l); onLine(last); } }
  }
  return last;
}

function renderAtelier() {
  if (!status) return;
  const vi = status.voixIntegree;
  const box = $('#moteurVoix');
  if (!vi.installe) {
    box.replaceChildren(
      el('span', { textContent: 'Moteur de voix pas encore installé (environ 10 minutes, une seule fois).' }),
      el('button', { textContent: 'Installer la voix', onclick: installerVoix }),
    );
  } else if (vi.pret) {
    box.replaceChildren(el('span', { textContent: `Moteur de voix prêt (${{ mps: 'puce graphique du Mac', cuda: 'carte graphique NVIDIA' }[vi.appareil] || 'processeur'}).` }));
  } else {
    box.replaceChildren(el('span', { textContent: vi.erreur ? 'Le moteur de voix a un souci : ' + vi.erreur : 'Le moteur de voix démarre… (la première fois, il charge le modèle)' }));
  }
  const ul = $('#listeVoix');
  ul.replaceChildren(...vi.voix.map((v) => {
    const choisie = vi.choisie === v.id;
    return el('li', { className: choisie ? 'on' : '' },
      el('span', { className: 'nom', textContent: v.nom }, el('small', { textContent: `${v.duree || '?'} s · « ${(v.texte || '').slice(0, 60)}${(v.texte || '').length > 60 ? '…' : ''} »` })),
      el('button', { className: 'ghost', textContent: '▶', title: 'Écouter', onclick: () => testerVoix(v.id) }),
      choisie ? el('span', { className: 'tag', textContent: 'utilisée' }) : el('button', { textContent: 'Utiliser', onclick: () => choisirVoix(v.id) }),
      el('button', { className: 'ghost', textContent: '✕', title: 'Supprimer', onclick: () => supprimerVoix(v) }),
    );
  }));
  if (!vi.voix.length) ul.replaceChildren(el('li', { textContent: 'Aucune voix pour l\'instant. Ajoute la tienne ci-dessous.' }));
}

async function installerVoix() {
  const log = $('#installLog');
  log.hidden = false; log.textContent = '';
  $('#moteurVoix').replaceChildren(el('span', { textContent: 'Installation en cours… Tu peux continuer à utiliser Gaston.' }));
  try {
    const fin = await streamLines('/api/atelier/installer', {}, (l) => {
      if (l.t === 'ligne') { log.textContent += l.text + '\n'; log.scrollTop = log.scrollHeight; }
    });
    log.textContent += fin && fin.ok ? '\nTerminé !' : '\nÉchec. Copie ce journal et envoie-le à Claude.';
  } catch (e) { log.textContent += '\n' + e.message; }
  refreshStatus();
}

async function testerVoix(id) {
  try {
    const r = await fetch('/api/atelier/tester', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ voix: id, texte: `Salut ${config.utilisateur || 'toi'}, c'est ${config.nom}. Alors, on bosse ou on glande ?` }) });
    if (!r.ok) throw new Error((await r.json()).error);
    const url = URL.createObjectURL(await r.blob());
    initMouth(); audio.src = url; setPhase('parle'); await audio.play();
    audio.onended = () => setPhase('repos');
  } catch (e) { $('#atelierMsg').textContent = e.message; }
}
async function choisirVoix(id) {
  config = await api('/api/config', { method: 'PUT', body: JSON.stringify({ voix: { voixIntegree: id, mode: 'integree' } }) });
  rafraichirSansEcraser(); refreshStatus();
}
async function supprimerVoix(v) {
  if (!window.confirm(`Supprimer la voix « ${v.nom} » ?`)) return;
  config = await api('/api/atelier/voix/' + encodeURIComponent(v.id), { method: 'DELETE' });
  refreshStatus();
}

async function importerAudio(blob, ext) {
  const msg = $('#atelierMsg');
  msg.textContent = 'Je fabrique ta voix… (quelques secondes, plus longtemps la première fois)';
  try {
    const nom = $('#nomVoix').value.trim() || 'Ma voix';
    const r = await fetch(`/api/atelier/importer?nom=${encodeURIComponent(nom)}&ext=${encodeURIComponent(ext)}`, { method: 'POST', body: blob });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    config = j.config;
    msg.textContent = `Voix « ${j.voix.nom} » prête. Il a compris : « ${j.voix.texte} ». Clique sur ▶ pour l'écouter.`;
    refreshStatus();
  } catch (e) { msg.textContent = 'Raté : ' + e.message; }
}
$('#fichierVoix').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (f) importerAudio(f, (f.name.split('.').pop() || 'wav').toLowerCase());
  e.target.value = '';
});
const drop = $('#drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault(); e.stopPropagation(); drop.classList.remove('over');
  const f = e.dataTransfer.files[0];
  if (f && /^audio\//.test(f.type || 'audio/')) importerAudio(f, (f.name.split('.').pop() || 'wav').toLowerCase());
});

$('#btnEnregistrer').onclick = async () => {
  try { await micOn(); } catch { return; }
  if (phase !== 'repos') interrupt();
  $('#texteALire').textContent = PHRASES_A_LIRE[Math.floor(Math.random() * PHRASES_A_LIRE.length)];
  $('#lecture').hidden = false;
  $('#btnEnregistrer').disabled = true;
  rec = { frames: [], started: performance.now(), lastVoice: 0, manual: true, atelier: true };
};
function finishAtelierRec() {
  const r = rec; rec = null;
  $('#lecture').hidden = true;
  $('#btnEnregistrer').disabled = false;
  if (!r) return;
  const sec = r.frames.reduce((a, f) => a + f.length, 0) / ctx.sampleRate;
  if (sec < 4) { $('#atelierMsg').textContent = 'Trop court : il faut au moins 5 secondes.'; return; }
  importerAudio(encodeWav(r.frames, ctx.sampleRate, 24000), 'wav');
}
$('#btnStopRec').onclick = finishAtelierRec;

// ── Cerveaux ────────────────────────────────────────────────────────────────
function renderProfils() {
  if (!status || !status.profils) return;
  const m = status.machine;
  $('#machineInfo').textContent = `Ton ${machine()} : ${m.puce || 'puce inconnue'}, ${m.ramGo} Go de mémoire. Gaston choisit son cerveau selon cette puissance : prends le profil conseillé, et passe au cran du dessus le jour où tu changes de Mac.`;
  const dispo = new Set(status.ollama.modeles);
  const has = (id) => dispo.has(id) || dispo.has(id + ':latest');
  $('#profils').replaceChildren(...status.profils.map((p) => {
    const on = config.profil === p.id;
    const tropGros = m.ramGo && p.ramMin > m.ramGo;
    let action;
    if (on) action = el('span', { className: 'tag', textContent: 'actif' });
    else if (tropGros) action = el('small', { textContent: `${p.ramMin} Go mini` });
    else action = el('button', { className: has(p.modele) ? '' : 'ghost', textContent: has(p.modele) ? 'Choisir' : `Choisir (${p.taille})`, onclick: () => choisirProfil(p) });
    const titre = el('b', { textContent: p.nom });
    if (status.recommande === p.id) titre.append(el('span', { className: 'reco', textContent: 'conseillé' }));
    return el('div', { className: 'profil' + (on ? ' on' : '') }, el('div', {}, titre, el('small', { textContent: p.info })), action);
  }));
}
async function choisirProfil(p) {
  const dispo = new Set(status.ollama.modeles);
  if (!dispo.has(p.modele) && !dispo.has(p.modele + ':latest')) {
    const log = $('#profilLog');
    log.hidden = false; log.textContent = 'Téléchargement du cerveau ' + p.modele + '…';
    try {
      const fin = await streamLines('/api/cerveau/telecharger', { modele: p.modele }, (l) => {
        if (l.t === 'progres') log.textContent = `${p.nom} : ${l.statut}${l.total ? ' ' + Math.round((l.fait / l.total) * 100) + ' %' : ''}`;
      });
      if (!fin || !fin.ok) { log.textContent = 'Échec : ' + ((fin && fin.message) || '?'); return; }
      log.textContent = 'Téléchargé.';
    } catch (e) { log.textContent = 'Échec : ' + e.message; return; }
  }
  config = await api('/api/config', { method: 'PUT', body: JSON.stringify({ profil: p.id }) });
  rafraichirSansEcraser(); await refreshStatus();
  $('#saveMsg').textContent = `Profil ${p.nom} activé.`;
  api('/api/prechauffer', { method: 'POST' }).catch(() => {});
}
function renderCerveaux() {
  renderProfils();
  if (!status) return;
  const dispo = new Set(status.ollama.modeles);
  const has = (id) => dispo.has(id) || dispo.has(id + ':latest');
  $('#cerveaux').replaceChildren(...status.cerveaux.map((c) => {
    const on = config.modele === c.id;
    let action;
    if (on) action = el('span', { className: 'tag', textContent: 'utilisé' });
    else if (has(c.id)) action = el('button', { textContent: 'Utiliser', onclick: () => utiliserCerveau(c.id) });
    else action = el('button', { className: 'ghost', textContent: `Télécharger (${c.taille})`, onclick: () => telechargerCerveau(c.id) });
    return el('div', { className: 'cerveau' + (on ? ' on' : '') }, el('div', {}, el('b', { textContent: c.nom }), el('small', { textContent: c.info })), action);
  }));
  $('#listeModeles').replaceChildren(...status.ollama.modeles.map((m) => el('option', { value: m })));
}
async function utiliserCerveau(id) {
  config = await api('/api/config', { method: 'PUT', body: JSON.stringify({ modele: id }) });
  rafraichirSansEcraser(); refreshStatus();
  api('/api/prechauffer', { method: 'POST' }).catch(() => {});
}
async function telechargerCerveau(id) {
  const log = $('#pullLog');
  log.hidden = false; log.textContent = 'Téléchargement de ' + id + '…';
  try {
    const fin = await streamLines('/api/cerveau/telecharger', { modele: id }, (l) => {
      if (l.t === 'progres') log.textContent = `${l.statut}${l.total ? ' : ' + Math.round((l.fait / l.total) * 100) + ' %' : ''}`;
    });
    if (fin && fin.ok) { log.textContent = 'Téléchargé.'; await utiliserCerveau(id); } else log.textContent = 'Échec : ' + ((fin && fin.message) || '?');
  } catch (e) { log.textContent = 'Échec : ' + e.message; }
  refreshStatus();
}

// ── Formulaire ──────────────────────────────────────────────────────────────
function fillAutorises() {
  const autorises = new Map((config.n8n.autorises || []).map((w) => [w.id, w.nom]));
  const list = status && status.n8n.ok ? status.n8n.workflows : [...autorises].map(([id, nom]) => ({ id, nom }));
  $('#cfgAutorises').replaceChildren(...list.map((w) => {
    const c = el('input', { type: 'checkbox', checked: autorises.has(w.id) });
    c.dataset.id = w.id; c.dataset.nom = w.nom;
    return el('label', {}, c, document.createTextNode(' ' + w.nom));
  }));
  if (!list.length) $('#cfgAutorises').textContent = 'Relie n8n pour choisir.';
}

// Remet à jour les réglages, sauf ce que l'utilisateur est en train de taper.
function rafraichirSansEcraser() {
  if (!modifie) return fillForm();
  $('#cfgModele').value = config.modele;
  $$('input[name=voixMode]').forEach((r) => { r.checked = r.value === config.voix.mode; });
  renderAtelier(); renderCerveaux();
}
function fillVisage() {
  const v = config.visage;
  $('#visageReglages').hidden = !v;
  $('#visageEtat').textContent = !v ? `Pas de visage pour l'instant : ${config.nom} est un orbe. Scanne ta tête avec une app gratuite (Scaniverse sur iPhone), exporte en FBX ou GLB, et glisse le fichier ici.`
    : v.integre ? `${config.nom} a ton visage : ton scan, en écran cathodique bleu.` : `${config.nom} utilise le scan que tu as importé (${v.ext.toUpperCase()}).`;
  $('#visageDropTitre').textContent = v ? 'Remplacer par un autre scan' : 'Importer ton scan';
  if (!v) return;
  $('#btnSupprVisage').hidden = !!v.integre;
  $('#btnSupprVisage').textContent = status && status.edition === 'perso' ? "Revenir à mon scan d'origine" : 'Retirer ce visage';
  $('#cfgVisageActif').checked = !!v.actif;
  for (const k of ['rotX', 'rotY', 'rotZ']) { $('#cfg' + k[0].toUpperCase() + k.slice(1)).value = v[k]; $('#' + k + 'Val').textContent = v[k] + '°'; }
  boucheAuto = v.bouche == null;
  $('#cfgBouche').value = v.bouche == null ? 0.4 : v.bouche; $('#boucheVal').textContent = v.bouche == null ? 'auto' : Math.round(v.bouche * 100) + ' %';
}
function fillForm() {
  modifie = false;
  fillVisage();
  $('#cfgSilence').value = config.ecoute.silence;
  $('#silenceVal').textContent = (config.ecoute.silence / 1000).toFixed(2).replace('.', ',') + ' s';
  $('#cfgCoupure').checked = !!config.ecoute.coupure;
  $('#cfgFige').checked = !!config.caractereFige;
  $('#brandName').textContent = config.nom;
  document.title = config.nom;
  $('#cfgNom').value = config.nom;
  $('#cfgUtilisateur').value = config.utilisateur || '';
  $('#cfgReveil').value = config.motReveil;
  $('#cfgModele').value = config.modele;
  $$('#segLangage button').forEach((b) => b.classList.toggle('on', b.dataset.langage === config.langage));
  $$('input[name=voixMode]').forEach((r) => { r.checked = r.value === config.voix.mode; });
  $('#cfgVoixMac').value = config.voix.voixMac;
  $('#cfgVitesse').value = config.voix.vitesse;
  $('#vitesseVal').textContent = '×' + config.voix.vitesse;
  $('#cfgQualite').value = config.voix.qualite;
  $('#qualiteVal').textContent = config.voix.qualite;
  $('#vsRow').hidden = config.voix.mode !== 'voicestudio';
  $('#cfgN8nUrl').value = config.n8n.url;
  $('#cfgN8nJeton').value = config.n8n.jeton;
  $('#cfgPerso').value = config.personnalite;
  $('#cfgHabitudes').value = config.habitudes;
  const sel = $('#cfgVoiceId');
  const vs = (status && status.voicestudio && status.voicestudio.voix) || [];
  sel.replaceChildren(...(vs.length ? vs.map((v) => el('option', { value: v.id, textContent: v.nom })) : [el('option', { value: config.voix.voiceId || '', textContent: config.voix.voiceId || 'Ouvre VoiceStudio pour voir tes voix' })]));
  if (config.voix.voiceId) sel.value = config.voix.voiceId;
  fillAutorises();
  renderAtelier();
  renderCerveaux();
  setPhase(phase);
}
$$('#segLangage button').forEach((b) => b.addEventListener('click', () => {
  config.langage = b.dataset.langage; modifie = true;
  $$('#segLangage button').forEach((x) => x.classList.toggle('on', x === b));
}));
$$('input[name=voixMode]').forEach((r) => r.addEventListener('change', () => { $('#vsRow').hidden = r.value !== 'voicestudio' || !r.checked; }));
const NOMS_SENSIBILITE = ['', 'très basse', 'basse', 'normale', 'haute', 'très haute'];
$('#cfgSensibilite').value = sensibilite;
$('#sensibiliteVal').textContent = NOMS_SENSIBILITE[sensibilite];
$('#cfgSensibilite').oninput = (e) => {
  sensibilite = Number(e.target.value);
  $('#sensibiliteVal').textContent = NOMS_SENSIBILITE[sensibilite];
  try { localStorage.setItem('gaston.sensibilite', String(sensibilite)); } catch { /* rien */ }
  initMic().catch(() => {});
};
function vumetre(rms, thr) {
  const pct = (v) => Math.min(100, Math.round(Math.sqrt(v / 0.15) * 100));
  $('#vuNiveau').style.width = pct(rms) + '%';
  $('#vuSeuil').style.left = pct(thr) + '%';
}
// Visage : import, réglages en direct, suppression.
async function importerVisage(f) {
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  $('#visageMsg').textContent = `Import de ${f.name} (${Math.round(f.size / 1048576)} Mo)…`;
  try {
    const r = await fetch('/api/visage?ext=' + encodeURIComponent(ext), { method: 'POST', body: f });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    config = j;
    fillVisage();
    await chargerVisage();
    if (visage) $('#visageMsg').textContent = 'Visage importé. Ferme les réglages pour le voir, puis ajuste l\'orientation si besoin.';
  } catch (e) { $('#visageMsg').textContent = 'Échec : ' + e.message; }
}
$('#fichierVisage').onchange = (e) => { if (e.target.files[0]) importerVisage(e.target.files[0]); e.target.value = ''; };
$('#dropVisage').addEventListener('dragover', (e) => { e.preventDefault(); $('#dropVisage').classList.add('over'); });
$('#dropVisage').addEventListener('dragleave', () => $('#dropVisage').classList.remove('over'));
$('#dropVisage').addEventListener('drop', (e) => { e.preventDefault(); $('#dropVisage').classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) importerVisage(f); });
for (const id of ['cfgRotX', 'cfgRotY', 'cfgRotZ', 'cfgBouche']) {
  $('#' + id).addEventListener('input', () => {
    if (id === 'cfgBouche') boucheAuto = false;
    const r = reglagesVisage();
    for (const k of ['rotX', 'rotY', 'rotZ']) $('#' + k + 'Val').textContent = r[k] + '°';
    $('#boucheVal').textContent = r.bouche == null ? 'auto' : Math.round(r.bouche * 100) + ' %';
    if (visage) visage.regler(r);
  });
}
$('#cfgVisageActif').onchange = async () => { await $('#btnSave').onclick(); chargerVisage(); };
$('#btnBoucheAuto').onclick = () => { boucheAuto = true; $('#boucheVal').textContent = 'auto'; modifie = true; if (visage) visage.regler(reglagesVisage()); };
$('#btnSupprVisage').onclick = async () => {
  if (!window.confirm('Oublier le scan importé et revenir à ton scan d\'origine ?')) return;
  config = await api('/api/visage', { method: 'DELETE' });
  fillVisage(); chargerVisage();
};
$('#cfgSilence').oninput = (e) => { $('#silenceVal').textContent = (Number(e.target.value) / 1000).toFixed(2).replace('.', ',') + ' s'; };
$('#cfgVitesse').oninput = (e) => { $('#vitesseVal').textContent = '×' + e.target.value; };
$('#cfgQualite').oninput = (e) => { $('#qualiteVal').textContent = e.target.value; };

async function loadMemoire() {
  const m = await api('/api/memoire');
  const ul = $('#memoire');
  ul.replaceChildren(...m.map((x, i) => {
    const t = el('span', { className: 'txt' });
    if (x.source === 'appris') t.append(el('span', { className: 'tag', textContent: 'appris' }));
    t.append(x.fait);
    return el('li', {}, t, el('button', { className: 'ghost', textContent: 'Oublier', onclick: async () => { await api('/api/memoire/' + i, { method: 'DELETE' }); loadMemoire(); } }));
  }));
  if (!m.length) ul.textContent = 'Rien pour l\'instant. Dis-lui « retiens que… ».';
}

let caractere = null;
async function loadCaractere() {
  caractere = await api('/api/caractere');
  $('#cfgCaractere').value = caractere.traits;
  $('#cfgIdees').value = (caractere.idees || []).join('\n');
  const j = (caractere.journal || []).slice().reverse();
  $('#journal').replaceChildren(...j.map((x) => el('li', { textContent: new Date(x.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' : ' + x.changement + (x.annonce ? '' : ' (pas encore annoncé)') })));
  if (!j.length) $('#journal').textContent = `Pas encore de changement. (${caractere.conversations || 0} conversation(s) relue(s))`;
}
$('#btnReflechir').onclick = async () => {
  $('#saveMsg').textContent = 'Il relit la conversation…';
  try {
    const r = await api('/api/reflechir', { method: 'POST' });
    $('#saveMsg').textContent = r.resultat ? (r.resultat.evolution ? 'Son caractère a bougé.' : 'Relu, rien de neuf.') : 'Pas assez de conversation à relire.';
    if (r.resultat && r.resultat.evolution) avatar.sparkle(3);
    $('#chat').replaceChildren();
    loadCaractere(); loadMemoire();
  } catch (e) { $('#saveMsg').textContent = e.message; }
};
$('#btnCaractereZero').onclick = async () => { if (window.confirm('Effacer son caractère appris et repartir de zéro ?')) { await api('/api/caractere/zero', { method: 'POST' }); loadCaractere(); } };

$('#btnSave').onclick = async () => {
  const autorises = $$('#cfgAutorises input').filter((c) => c.checked).map((c) => ({ id: c.dataset.id, nom: c.dataset.nom }));
  const body = {
    utilisateur: $('#cfgUtilisateur').value.trim(),
    nom: $('#cfgNom').value.trim() || 'Gaston',
    motReveil: $('#cfgReveil').value.trim() || $('#cfgNom').value.trim() || 'Gaston',
    modele: $('#cfgModele').value.trim() || 'qwen3:14b',
    langage: config.langage,
    voix: {
      mode: ($$('input[name=voixMode]').find((r) => r.checked) || {}).value || 'integree',
      voiceId: $('#cfgVoiceId').value || null,
      vitesse: Number($('#cfgVitesse').value),
      qualite: Number($('#cfgQualite').value),
      voixMac: $('#cfgVoixMac').value.trim() || 'Thomas',
    },
    n8n: { url: $('#cfgN8nUrl').value.trim(), jeton: $('#cfgN8nJeton').value, autorises },
    personnalite: $('#cfgPerso').value,
    habitudes: $('#cfgHabitudes').value,
    caractereFige: $('#cfgFige').checked,
    ...(config.visage ? { visage: { ...reglagesVisage(), actif: $('#cfgVisageActif').checked } } : {}),
    ecoute: { silence: Number($('#cfgSilence').value), coupure: $('#cfgCoupure').checked },
  };
  try {
    config = await api('/api/config', { method: 'PUT', body: JSON.stringify(body) });
    let nouvelle = config.conversationRemiseAZero;
    if (caractere && ($('#cfgCaractere').value !== caractere.traits || $('#cfgIdees').value !== (caractere.idees || []).join('\n'))) {
      caractere = await api('/api/caractere', { method: 'PUT', body: JSON.stringify({ traits: $('#cfgCaractere').value, idees: $('#cfgIdees').value.split('\n').map((x) => x.trim()).filter(Boolean) }) });
      nouvelle = true;
    }
    if (nouvelle) $('#chat').replaceChildren();
    $('#saveMsg').textContent = nouvelle ? 'Enregistré. Nouvelle conversation : il repart sur ces bases.' : 'Enregistré.';
    if (!$('#promptComplet').hidden) voirPrompt();
    fillForm();
    refreshStatus();
    api('/api/prechauffer', { method: 'POST' }).catch(() => {});
  } catch (e) { $('#saveMsg').textContent = e.message; }
  setTimeout(() => { $('#saveMsg').textContent = ''; }, 3000);
};

$$('[data-defaut]').forEach((b) => b.addEventListener('click', async () => {
  config = await api('/api/config/defaut', { method: 'POST', body: JSON.stringify({ champ: b.dataset.defaut }) });
  fillForm();
}));
async function voirPrompt() {
  const r = await api('/api/prompt');
  $('#promptComplet').textContent = r.prompt;
  $('#promptComplet').hidden = false;
  $('#fichierPerso').textContent = r.fichier.replace(/^\/Users\/[^/]+/, '~');
  $('#btnVoirPrompt').textContent = 'Actualiser le prompt complet';
}
$('#btnVoirPrompt').onclick = () => voirPrompt().catch((e) => { $('#saveMsg').textContent = e.message; });
$('#btnOuvrirPerso').onclick = async () => {
  if (modifie) await $('#btnSave').onclick();
  const r = await api('/api/ouvrir', { method: 'POST', body: JSON.stringify({ app: 'personnalite' }) });
  $('#saveMsg').textContent = !r.ok ? 'Le fichier est ici : ' + r.fichier
    : surWindows() ? "Ouvert dans le Bloc-notes. Enregistre (Ctrl + S) : c'est pris en compte au prochain message." : "Ouvert dans TextEdit. Enregistre (Cmd + S) : c'est pris en compte au prochain message.";
};
// De retour dans l'app après TextEdit : on relit le fichier (sauf si tu es en train de taper ici).
window.addEventListener('focus', async () => {
  if (modifie || $('#reglages').hidden) return;
  try { config = await api('/api/config'); fillForm(); if (!$('#promptComplet').hidden) voirPrompt(); } catch { /* rien */ }
});
$('#btnOublier').onclick = async () => { await api('/api/oublier', { method: 'POST' }); $('#chat').replaceChildren(); $('#saveMsg').textContent = 'Conversation oubliée.'; };
$('#btnTestVoix').onclick = async () => { await $('#btnSave').onclick(); generation++; streamDone = true; speak(`Salut ${config.utilisateur || 'toi'}, c'est ${config.nom}. Prêt à te chambrer.`); };

// ── App Mac : mises à jour, ouverture de session, premier plan ──────────────
if (appMac) {
  $('#appMac').hidden = false;
  $('#appWeb').hidden = true;
  $('#btnMaj').onclick = () => appMac.installerMaj();
  appMac.reglages().then((r) => {
    $('#cfgLogin').checked = r.login; $('#cfgDessus').checked = r.dessus;
    if (r.raccourci && r.plateforme === 'win32') $('#raccourci').textContent = r.raccourci.replace('Control', 'Ctrl').replace('Space', 'Espace').replace(/\+/g, ' + ');
    else if (r.raccourci) $('#raccourci').textContent = r.raccourci.replace('Control', '⌃').replace('Alt', '⌥').replace('Shift', '⇧').replace('Space', 'Espace').replace(/\+/g, ' + ');
    else $('#raccourci').textContent = '(aucun raccourci libre)';
  });
  $('#cfgLogin').onchange = (e) => appMac.reglerLogin(e.target.checked);
  $('#cfgDessus').onchange = (e) => appMac.reglerDessus(e.target.checked);
  // Glisser un fichier .gaston n'importe où sur la fenêtre = mise à jour.
  let comptage = 0;
  const estMaj = (e) => [...(e.dataTransfer.items || [])].some((i) => i.kind === 'file') && !e.target.closest('#drop, #dropVisage');
  window.addEventListener('dragenter', (e) => { if (estMaj(e)) { comptage++; $('#dropMaj').hidden = false; } });
  window.addEventListener('dragleave', () => { if (--comptage <= 0) { comptage = 0; $('#dropMaj').hidden = true; } });
  window.addEventListener('dragover', (e) => { if (!e.target.closest('#drop, #dropVisage')) e.preventDefault(); });
  window.addEventListener('drop', (e) => {
    if (e.target.closest('#drop, #dropVisage')) return;
    e.preventDefault(); comptage = 0; $('#dropMaj').hidden = true;
    const f = e.dataTransfer.files[0];
    if (f && /\.gaston$/i.test(f.name)) appMac.installerMajFichier(f);
    else if (f) chip('Ce fichier n\'est pas une mise à jour (il faut un fichier .gaston).');
  });
}

// ── Accueil au premier lancement (version à partager) ───────────────────────
function accueil() {
  let langage = 'poli';
  let profilChoisi = (status && status.recommande) || null;
  $('#accueil').hidden = false;
  setTimeout(() => $('#accPrenom').focus(), 50);
  for (const b of $$('#accLangage button')) b.onclick = () => { langage = b.dataset.langage; for (const x of $$('#accLangage button')) x.classList.toggle('on', x === b); };
  const m = status && status.machine;
  $('#accMachine').textContent = m ? `Ton ${machine()} : ${m.puce || 'puce inconnue'}, ${m.ramGo} Go de mémoire. Le profil conseillé est déjà choisi.` : '';
  const profils = (status && status.profils) || [];
  const dessiner = () => $('#accProfils').replaceChildren(...profils.map((p) => {
    const possible = !m || m.ramGo >= p.ramMin;
    const r = el('input', { type: 'radio', name: 'accProfil', checked: p.id === profilChoisi, disabled: !possible, onchange: () => { profilChoisi = p.id; dessiner(); } });
    return el('label', { className: 'profil' + (p.id === profilChoisi ? ' on' : '') }, r,
      el('div', {}, el('b', {}, p.nom, p.id === status.recommande ? el('span', { className: 'reco', textContent: 'conseillé' }) : ''), el('small', {}, possible ? p.info : `Il faut ${p.ramMin} Go de mémoire.`)));
  }));
  dessiner();
  $('#accueilForm').onsubmit = async (e) => {
    e.preventDefault();
    const prenom = $('#accPrenom').value.trim();
    if (!prenom) return $('#accPrenom').focus();
    const nom = $('#accNom').value.trim() || 'Gaston';
    $('#accGo').disabled = true;
    try {
      config = await api('/api/config', { method: 'PUT', body: JSON.stringify({ utilisateur: prenom, nom, motReveil: nom, langage, accueilFait: true, ...(profilChoisi ? { profil: profilChoisi } : {}) }) });
      $('#accueil').hidden = true;
      fillForm();
      await refreshStatus();
      $('#hint').textContent = `Enchanté ${prenom}. Appuie sur l'orbe et parle à ${nom}.`;
    } catch (err) { chip("Impossible d'enregistrer : " + err.message); } finally { $('#accGo').disabled = false; }
  };
}

// ── Démarrage ───────────────────────────────────────────────────────────────
(async () => {
  config = await api('/api/config');
  try { if (localStorage.getItem('gaston-mode') === 'mains') setMode('mains'); } catch { /* */ }
  fillForm();
  setPhase('repos');
  chargerVisage();
  await refreshStatus();
  setInterval(refreshStatus, 15000);
  if (!config.accueilFait) return accueil();
  // Conseil de profil, une seule fois.
  try {
    const reco = status && status.profils && status.profils.find((p) => p.id === status.recommande);
    if (reco && config.profil === 'perso' && config.modele !== reco.modele && !localStorage.getItem('gaston.conseilProfil')) {
      localStorage.setItem('gaston.conseilProfil', '1');
      const b = el('button', { className: 'ghost', textContent: 'Voir les profils', onclick: () => ouvrirReglages('cerveau') });
      $('#chat').append(el('div', { className: 'chip' }, `Pour ton ${machine()}, le profil « ${reco.nom} » répondra plus vite. `, b));
      $('#histo').open = true;
    }
  } catch { /* rien */ }
})();
