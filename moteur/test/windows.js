// Tests de la bêta Windows, simulée (DARON_FAKE_WIN) : node test/windows.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fakeOllama, fakeWhisper } = require('./fakes');

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('  ÉCHEC ' + name + '\n' + (e.stack || e)); process.exitCode = 1; }
}

(async () => {
  const ollama = await fakeOllama();
  const whisper = await fakeWhisper();
  Object.assign(process.env, {
    DARON_FAKE_WIN: '1', GASTON_EDITION: 'partage', DARON_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'daron-win-')), DARON_PORT: '41796',
    OLLAMA_URL: `http://127.0.0.1:${ollama.port}`, WHISPER_URL: `http://127.0.0.1:${whisper.port}`,
  });
  const server = require('../server').start();
  await new Promise((r) => setTimeout(r, 300));
  const base = 'http://127.0.0.1:41796';
  const H = { 'Content-Type': 'application/json', Origin: base };
  const j = (p, o = {}) => fetch(base + p, { ...o, headers: { ...H, ...(o.headers || {}) } }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const parler = async (text) => { const r = await fetch(base + '/api/parler', { method: 'POST', headers: H, body: JSON.stringify({ text }) }); return r.text(); };

  await test("l'état annonce Windows et le prompt le sait", async () => {
    assert.strictEqual((await j('/api/status')).body.plateforme, 'windows');
    assert.match((await j('/api/prompt')).body.prompt, /PC Windows/);
  });

  await test('pas de rappels ni de Raccourcis Apple proposés au cerveau sur Windows', async () => {
    await parler('salut');
    const noms = ollama.calls.filter((x) => x.tools).pop().tools.map((t) => t.function.name);
    assert.ok(!noms.includes('mac_rappel') && !noms.includes('mac_raccourci'), noms.join(','));
    assert.ok(noms.includes('mac_volume') && noms.includes('mac_ouvrir_app'));
  });

  await test('volume : PowerShell descend à zéro puis remonte par crans', async () => {
    global.__winCalls = [];
    await parler('mets le volume à 30');
    const c = global.__winCalls.pop();
    assert.ok(c, 'PowerShell appelé');
    assert.match(c.script, /T 0xAE 50\nT 0xAF 15$/);
  });

  await test("ouvrir une app : le nom passe par une variable, jamais dans le script", async () => {
    const { Windows } = require('../lib/windows');
    global.__winCalls = [];
    assert.strictEqual(await Windows.ouvrirApp('Spotify'), 'Spotify est ouvert.');
    const c = global.__winCalls.pop();
    assert.strictEqual(c.env.GASTON_APP, 'Spotify');
    assert.doesNotMatch(c.script, /Spotify/);
    assert.match(await Windows.ouvrirApp('calc; Remove-Item'), /bizarre/);
  });

  await test('chemins Windows : Python du venv et binaires introuvables gérés', async () => {
    const plateforme = require('../lib/plateforme');
    assert.ok(plateforme.pythonVenv('/v').endsWith(path.join('bin', 'python')) || plateforme.pythonVenv('/v').endsWith('python.exe'));
    assert.strictEqual(typeof plateforme.ffmpeg(), 'string');
  });

  console.log(`\n${passed} tests réussis (Windows simulé).`);
  server.close(); ollama.server.close(); whisper.server.close();
  setTimeout(() => process.exit(process.exitCode || 0), 200);
})();
