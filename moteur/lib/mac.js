// Actions sur le Mac, en liste fermée : pas de contrôle libre de la machine.
// Ouvrir une app, régler le volume, piloter la musique, créer un rappel,
// lancer un Raccourci Apple (celui-ci demande une confirmation orale).
'use strict';

const { execFile } = require('child_process');

const run = (cmd, args, timeout = 15000) => new Promise((resolve, reject) => {
  if (process.platform !== 'darwin' && !process.env.DARON_FAKE_MAC) return reject(new Error('Disponible seulement sur Mac.'));
  if (process.env.DARON_FAKE_MAC) { // tests hors Mac
    (global.__macCalls = global.__macCalls || []).push([cmd, ...args]);
    return resolve(cmd === 'shortcuts' && args[0] === 'list' ? 'Mode concentration\nRetour maison\n' : '');
  }
  execFile(cmd, args, { timeout }, (err, stdout, stderr) => (err ? reject(new Error((stderr || err.message).trim().slice(0, 200))) : resolve(String(stdout))));
});

// Texte passé à AppleScript : on le transmet en argument, jamais collé dans le script.
const osa = (script, ...args) => run('osascript', ['-e', script, ...args]);

const Mac = {
  async ouvrirApp(nom) {
    const n = String(nom || '').trim();
    if (!/^[\p{L}\p{N} .&'+-]{1,60}$/u.test(n)) return `Nom d'app bizarre : « ${n} ».`;
    try { await run('open', ['-a', n]); return `${n} est ouvert.`; } catch { return `Je ne trouve pas d'app « ${n} » sur le Mac.`; }
  },

  async volume(niveau) {
    let v;
    if (niveau === 'plus' || niveau === 'moins') {
      const cur = Number(String(await osa('output volume of (get volume settings)')).trim()) || 50;
      v = Math.max(0, Math.min(100, cur + (niveau === 'plus' ? 15 : -15)));
    } else if (niveau === 'muet') {
      await osa('set volume with output muted'); return 'Son coupé.';
    } else {
      v = Math.max(0, Math.min(100, Math.round(Number(niveau))));
      if (!Number.isFinite(v)) return 'Niveau de volume incompris.';
    }
    await osa('on run argv\nset volume output volume (item 1 of argv as integer) without output muted\nend run', String(v));
    return `Volume à ${v} pour cent.`;
  },

  async musique(action, app) {
    const cible = app === 'Spotify' ? 'Spotify' : 'Music';
    const cmd = { lecture: 'play', pause: 'pause', suivant: 'next track', precedent: 'previous track' }[action];
    if (!cmd) return 'Action musique inconnue.';
    try {
      await osa(`tell application "${cible}" to ${cmd}`);
      return { lecture: 'Musique lancée.', pause: 'Musique en pause.', suivant: 'Morceau suivant.', precedent: 'Morceau précédent.' }[action];
    } catch (e) { return `${cible} ne répond pas : ${e.message}`; }
  },

  // quand : date ISO locale optionnelle (ex. 2026-12-02T09:00).
  async rappel(texte, quand) {
    const t = String(texte || '').trim().slice(0, 200);
    if (!t) return 'Rappel vide.';
    const d = quand ? new Date(quand) : null;
    if (d && !Number.isNaN(d.getTime())) {
      const script = `on run argv
set d to current date
set year of d to (item 2 of argv as integer)
set month of d to (item 3 of argv as integer)
set day of d to (item 4 of argv as integer)
set hours of d to (item 5 of argv as integer)
set minutes of d to (item 6 of argv as integer)
set seconds of d to 0
tell application "Reminders" to make new reminder with properties {name:(item 1 of argv), remind me date:d}
end run`;
      await osa(script, t, String(d.getFullYear()), String(d.getMonth() + 1), String(d.getDate()), String(d.getHours()), String(d.getMinutes()));
      return `Rappel créé pour ${d.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`;
    }
    await osa('on run argv\ntell application "Reminders" to make new reminder with properties {name:(item 1 of argv)}\nend run', t);
    return 'Rappel créé.';
  },

  async raccourcis() {
    try { return String(await run('shortcuts', ['list'])).split('\n').map((s) => s.trim()).filter(Boolean); } catch { return []; }
  },

  async lancerRaccourci(nom) {
    await run('shortcuts', ['run', nom], 120000);
    return `Raccourci « ${nom} » lancé.`;
  },
};

module.exports = { Mac };
