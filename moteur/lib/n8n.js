// Client minimal du serveur MCP de n8n (transport « Streamable HTTP »).
// C'est le même accès que le connecteur n8n de Claude : un jeton d'accès MCP
// créé dans n8n (Réglages > n8n MCP), et l'adresse .../mcp-server/http.
'use strict';

const fmt = (iso) => {
  if (!iso) return '?';
  const d = new Date(iso);
  return d.toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' });
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

class N8nMcp {
  constructor(getCfg) {
    this.getCfg = getCfg; // () => { url, jeton }
    this.session = null;
    this.sessionKey = '';
    this.nextId = 1;
    this.cache = { at: 0, list: [] };
  }

  configured() {
    const c = this.getCfg();
    return Boolean(c.url && c.jeton);
  }

  async post(body, { timeout = 20000 } = {}) {
    const c = this.getCfg();
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: 'Bearer ' + c.jeton,
    };
    if (this.session) headers['Mcp-Session-Id'] = this.session;
    const r = await fetch(c.url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
    const sid = r.headers.get('mcp-session-id');
    if (sid) this.session = sid;
    if (r.status === 202 || body.id === undefined) return null;
    const text = await r.text();
    if (r.status === 401 || r.status === 403) throw new Error("n8n refuse le jeton d'accès (vérifie-le dans les réglages).");
    if (r.status === 404 && this.session) { this.session = null; throw Object.assign(new Error('session expirée'), { retry: true }); }
    if (!r.ok) throw new Error(`n8n a répondu ${r.status}.`);
    // Réponse JSON directe, ou flux SSE (lignes « data: {...} »).
    let msg = null;
    if ((r.headers.get('content-type') || '').includes('text/event-stream')) {
      for (const line of text.split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue;
        try { const j = JSON.parse(line.slice(5).trim()); if (j.id === body.id) msg = j; } catch { /* ligne partielle */ }
      }
    } else {
      try { msg = JSON.parse(text); } catch { /* vide */ }
    }
    if (!msg) throw new Error('Réponse illisible de n8n.');
    if (msg.error) throw new Error('n8n : ' + (msg.error.message || 'erreur'));
    return msg.result;
  }

  async ensureSession() {
    const c = this.getCfg();
    const key = c.url + '|' + c.jeton;
    if (this.sessionKey === key && this.ready) return;
    this.session = null;
    this.ready = false;
    await this.post({
      jsonrpc: '2.0', id: this.nextId++, method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'assistant-daron', version: '1.0.0' } },
    });
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    this.sessionKey = key;
    this.ready = true;
  }

  async call(name, args = {}, opts) {
    if (!this.configured()) throw new Error("n8n n'est pas encore relié (adresse et jeton dans les réglages).");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.ensureSession();
        const res = await this.post({ jsonrpc: '2.0', id: this.nextId++, method: 'tools/call', params: { name, arguments: args } }, opts);
        const txt = (res && res.content || []).filter((x) => x.type === 'text').map((x) => x.text).join('\n');
        if (res && res.isError) throw new Error('n8n : ' + txt.slice(0, 300));
        try { return JSON.parse(txt); } catch { return txt; }
      } catch (e) {
        if (attempt === 0 && (e.retry || /session/i.test(e.message))) { this.ready = false; continue; }
        throw e;
      }
    }
  }

  async workflows(force = false) {
    if (!force && Date.now() - this.cache.at < 5 * 60 * 1000 && this.cache.list.length) return this.cache.list;
    const r = await this.call('search_workflows', { limit: 200 });
    const list = (r && r.data || []).map((w) => ({ id: w.id, nom: w.name, actif: w.active, description: w.description || '' }));
    this.cache = { at: Date.now(), list };
    return list;
  }

  // Trouve le workflow le plus proche d'un nom dit à l'oral.
  static match(list, query) {
    const q = norm(query).split(' ').filter((w) => w.length > 2);
    if (!q.length) return null;
    let best = null; let bestScore = 0;
    for (const w of list) {
      const n = norm(w.nom + ' ' + (w.alias || ''));
      const score = q.filter((t) => n.includes(t)).length / q.length;
      if (score > bestScore) { best = w; bestScore = score; }
    }
    return bestScore >= 0.34 ? best : null;
  }

  // Résumé parlé des dernières exécutions.
  async etat(query) {
    const list = await this.workflows();
    const names = Object.fromEntries(list.map((w) => [w.id, w.nom]));
    const args = { limit: 50, startedAfter: new Date(Date.now() - 24 * 3600 * 1000).toISOString() };
    let cible = null;
    if (query) {
      cible = N8nMcp.match(list, query);
      if (!cible) return `Aucun workflow ne ressemble à « ${query} ». Ceux qui existent : ${list.map((w) => w.nom).join(' ; ')}.`;
      args.workflowId = cible.id;
    }
    const r = await this.call('search_workflow_executions', args);
    const execs = (r && (r.data || r.executions)) || (Array.isArray(r) ? r : []);
    if (!execs.length) return cible ? `« ${cible.nom} » n'a pas tourné ces dernières vingt-quatre heures.` : "Aucune exécution ces dernières vingt-quatre heures.";
    const par = {};
    for (const e of execs) {
      const nom = names[e.workflowId] || e.workflowName || e.workflowId;
      const p = par[nom] || (par[nom] = { ok: 0, ko: 0, dernier: null, derniereErreur: null });
      const st = e.status;
      if (st === 'success') p.ok++; else if (['error', 'crashed'].includes(st)) { p.ko++; p.derniereErreur = p.derniereErreur || e.startedAt; }
      p.dernier = p.dernier || e.startedAt;
    }
    const lignes = Object.entries(par).map(([nom, p]) =>
      `${nom} : ${p.ok} réussites, ${p.ko} plantages, dernier lancement ${fmt(p.dernier)}` + (p.derniereErreur ? `, dernier plantage ${fmt(p.derniereErreur)}` : ''));
    return 'Exécutions des dernières vingt-quatre heures (heure locale) :\n' + lignes.join('\n');
  }

  // Les plantages des dernières 24 h, en une phrase (vide si tout va bien).
  async plantages() {
    const list = await this.workflows();
    const names = Object.fromEntries(list.map((w) => [w.id, w.nom]));
    const r = await this.call('search_workflow_executions', {
      limit: 50, status: ['error', 'crashed'], startedAfter: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    });
    const execs = (r && r.data) || [];
    if (!execs.length) return 'aucun workflow n8n n\'a planté ces dernières vingt-quatre heures.';
    const par = {};
    for (const e of execs) { const n = names[e.workflowId] || e.workflowId; par[n] = (par[n] || 0) + 1; }
    return 'plantages n8n des dernières vingt-quatre heures : ' + Object.entries(par).map(([n, k]) => `${n} (${k} fois)`).join(', ') + '.';
  }

  // Lance un workflow publié (déclencheur planifié).
  async lancer(id) {
    let trigger;
    try {
      const d = await this.call('get_workflow_details', { workflowId: id, detailLevel: 'execution' });
      const info = (d && d.triggerInfo) || '';
      if (/not supported for direct execution/i.test(info)) {
        return { ok: false, message: "n8n ne permet pas de lancer ce workflow à distance (son déclencheur n'est pas planifié)." };
      }
      const m = info.match(/Node name:\s*(.+)/);
      if (m) trigger = m[1].trim();
    } catch { /* on tente sans nom de déclencheur */ }
    const args = { workflowId: id, executionMode: 'production' };
    if (trigger) args.triggerNodeName = trigger;
    const r = await this.call('execute_workflow', args, { timeout: 30000 });
    const execId = r && (r.executionId || r.id);
    return { ok: true, message: 'Lancé' + (execId ? ` (exécution ${execId})` : '') + '.' };
  }
}

module.exports = { N8nMcp, norm };
