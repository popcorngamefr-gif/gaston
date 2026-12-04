// Tests de la version à partager (aucune donnée perso, accueil au premier lancement) : node test/partage.js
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
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'daron-partage-'));
  const ollama = await fakeOllama();
  const whisper = await fakeWhisper();
  Object.assign(process.env, {
    GASTON_EDITION: 'partage', DARON_HOME: home, DARON_PORT: '41795', OLLAMA_URL: `http://127.0.0.1:${ollama.port}`,
    WHISPER_URL: `http://127.0.0.1:${whisper.port}`, DARON_FAKE_MAC: '1',
  });
  const server = require('../server').start();
  await new Promise((r) => setTimeout(r, 300));
  const base = 'http://127.0.0.1:41795';
  const H = { 'Content-Type': 'application/json', Origin: base };
  const j = (p, o = {}) => fetch(base + p, { ...o, headers: { ...H, ...(o.headers || {}) } }).then(async (r) => ({ status: r.status, body: await r.json() }));

  await test('premier lancement : rien de perso, accueil à faire, profil choisi selon la mémoire', async () => {
    const c = (await j('/api/config')).body;
    assert.strictEqual(c.accueilFait, false);
    assert.strictEqual(c.utilisateur, '');
    assert.strictEqual(c.visage, null, "pas de visage livré : l'orbe");
    assert.strictEqual(c.habitudes, '');
    assert.deepStrictEqual(c.n8n.autorises, []);
    const s = (await j('/api/status')).body;
    assert.strictEqual(s.edition, 'partage');
    assert.strictEqual(c.profil, s.recommande);
  });

  await test("le prompt ne parle de personne tant qu'on ne s'est pas présenté, ni de workflows", async () => {
    const p = (await j('/api/prompt')).body.prompt;
    assert.doesNotMatch(p, /\{utilisateur\}|\{nom\}/);
    assert.match(p, /n8n n'est pas relié/);
    assert.doesNotMatch(p, /Workflows n8n que tu as le droit/);
    assert.doesNotMatch(p, /--- Ce que tu sais de/, 'aucune fiche perso livrée');
  });

  await test('personnalité de départ classique : pas de daron, poli, pas de cerveau sans filtre', async () => {
    const d = require('../lib/defaults');
    const c = d.defaultConfig();
    assert.strictEqual(c.langage, 'poli');
    assert.ok(!/daron/i.test(c.personnalite), 'la personnalité publique ne parle pas de daron');
    assert.ok(!d.CERVEAUX.some((x) => x.id.includes('abliterated')), 'pas de cerveau sans filtre');
  });

  await test("accueil : prénom, nom de l'assistant, langage et profil enregistrés", async () => {
    const r = await j('/api/config', { method: 'PUT', body: JSON.stringify({ utilisateur: 'Camille', nom: 'Jeannot', motReveil: 'Jeannot', langage: 'poli', accueilFait: true, profil: 'eclair' }) });
    assert.strictEqual(r.status, 200);
    const c = r.body;
    assert.strictEqual(c.utilisateur, 'Camille');
    assert.strictEqual(c.nom, 'Jeannot');
    assert.strictEqual(c.accueilFait, true);
    assert.strictEqual(c.modele, 'qwen3:4b');
    const p = (await j('/api/prompt')).body.prompt;
    assert.match(p, /Tu es Jeannot, l'assistant vocal de Camille/);
    assert.match(p, /s'appelle Camille/);
  });

  await test("sans n8n, le cerveau ne reçoit pas les outils n8n", async () => {
    const r = await fetch(base + '/api/parler', { method: 'POST', headers: H, body: JSON.stringify({ text: 'salut' }) });
    await r.text();
    const call = ollama.calls.filter((x) => x.tools).pop();
    assert.ok(call, "appel au cerveau");
    const noms = call.tools.map((t) => t.function.name);
    assert.ok(!noms.some((n) => n.startsWith('n8n_')), noms.join(','));
    assert.ok(noms.includes('mac_volume'));
  });

  await test("supprimer un visage importé ramène à l'orbe", async () => {
    const c = (await j('/api/visage', { method: 'DELETE' })).body;
    assert.strictEqual(c.visage, null);
  });

  console.log(`\n${passed} tests réussis (version à partager).`);
  server.close(); ollama.server.close(); whisper.server.close();
  setTimeout(() => process.exit(process.exitCode || 0), 200);
})();
