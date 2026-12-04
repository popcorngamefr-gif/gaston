// Faux Ollama, faux whisper-server et faux n8n MCP pour tester sans Mac.
'use strict';
const http = require('http');

function listen(handler) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => handler(req, res, Buffer.concat(chunks)));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, port: server.address().port })));
}

async function fakeOllama() {
  const calls = [];
  const f = await listen((req, res, body) => {
    const json = (s, d) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
    if (req.url === '/api/tags') return json(200, { models: [{ name: 'qwen3:14b', size: 9e9 }] });
    if (req.url === '/api/pull') {
      calls.push({ pull: JSON.parse(body.toString()) });
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.write(JSON.stringify({ status: 'pulling manifest' }) + '\n');
      res.write(JSON.stringify({ status: 'downloading', completed: 50, total: 100 }) + '\n');
      return res.end(JSON.stringify({ status: 'success' }) + '\n');
    }
    if (req.url !== '/api/chat') return json(404, { error: 'not found' });
    const b = JSON.parse(body.toString() || '{}');
    calls.push(b);
    if (!b.messages || !b.messages.length) return json(200, { done: true });
    if (b.format) { // réflexion de fin de conversation
      return json(200, { message: { role: 'assistant', content: JSON.stringify({
        faits: ['Camille enregistre ses vidéos le mardi soir.'],
        caractere: "Je chambre Camille sur son workflow newsletter, qui est devenu mon souffre-douleur officiel. Je reste bienveillant et je propose des idées.",
        evolution: "Au fait, ton workflow newsletter est officiellement devenu mon souffre-douleur.",
        idees: ['Un rappel le mardi à vingt heures pour préparer le podcast.'],
      }) }, done: true });
    }
    const last = b.messages[b.messages.length - 1];
    const lastUser = [...b.messages].reverse().find((m) => m.role === 'user').content;
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    const line = (o) => res.write(JSON.stringify(o) + '\n');
    let tool = null;
    if (last.role === 'user') {
      if (/plant/i.test(lastUser)) tool = { name: 'n8n_etat', arguments: { workflow: 'digest' } };
      else if (/lance/i.test(lastUser)) tool = { name: 'n8n_lancer', arguments: { workflow: 'digest actu' } };
      else if (/volume/i.test(lastUser)) tool = { name: 'mac_volume', arguments: { niveau: '30' } };
      else if (/retiens/i.test(lastUser)) tool = { name: 'retenir', arguments: { fait: 'Il préfère les jeux indés.' } };
    }
    if (tool && b.tools) {
      line({ message: { role: 'assistant', content: '', tool_calls: [{ function: tool }] }, done: false });
      line({ message: { role: 'assistant', content: '' }, done: true });
      return res.end();
    }
    const text = last.role === 'tool' ? `D'après n8n, ${last.content.slice(0, 40)}. Tranquille.` : "Salut toi, alors on bosse encore à cette heure-ci ? Bon, je t'écoute. **Vas-y** 😄";
    const parts = text.match(/.{1,6}/gs);
    let i = 0;
    const iv = setInterval(() => {
      if (i < parts.length) line({ message: { role: 'assistant', content: parts[i++] }, done: false });
      else { clearInterval(iv); line({ message: { role: 'assistant', content: '' }, done: true }); res.end(); }
    }, 5);
  });
  return { ...f, calls };
}

async function fakeWhisper() {
  const calls = [];
  const f = await listen((req, res, body) => {
    calls.push({ url: req.url, size: body.length, type: req.headers['content-type'] });
    if (req.url === '/inference' && /RIFF/.test(body.toString('latin1'))) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ text: ' Gaston, quelle heure est-il ?\n' }));
    }
    res.writeHead(200); res.end('ok');
  });
  return { ...f, calls };
}

async function fakeN8n(token) {
  const calls = [];
  const f = await listen((req, res, body) => {
    if (req.headers.authorization !== 'Bearer ' + token) { res.writeHead(401); return res.end(); }
    const m = JSON.parse(body.toString());
    calls.push({ method: m.method, params: m.params, session: req.headers['mcp-session-id'] });
    if (m.id === undefined) { res.writeHead(202); return res.end(); }
    let result;
    if (m.method === 'initialize') result = { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'n8n' } };
    else if (m.method === 'tools/call') {
      const { name, arguments: a } = m.params;
      let data;
      if (name === 'search_workflows') data = { data: [{ id: 'TVOyoQgJmT5392Pi', name: 'Digest actu JV → page Actu', active: true }, { id: 'tn0q', name: 'Newsletter : mail « nouvel épisode »', active: true }] };
      if (name === 'search_workflow_executions') data = { data: a.status ? [{ id: '9', workflowId: 'tn0q', status: 'error', startedAt: new Date().toISOString() }] : [{ id: '1', workflowId: 'TVOyoQgJmT5392Pi', status: 'success', startedAt: new Date().toISOString() }, { id: '2', workflowId: 'TVOyoQgJmT5392Pi', status: 'error', startedAt: new Date().toISOString() }] };
      if (name === 'get_workflow_details') data = { workflow: { id: a.workflowId }, triggerInfo: 'Schedule trigger(s):\n\t<trigger 1>\n\t - Node name: Toutes les 2 h (6 h - 22 h)\n' };
      if (name === 'execute_workflow') data = { executionId: '1234', status: 'started' };
      result = { content: [{ type: 'text', text: JSON.stringify(data) }] };
    }
    // Réponse en flux SSE, comme le vrai serveur.
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Mcp-Session-Id': 'sess-1' });
    res.end('event: message\ndata: ' + JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\n\n');
  });
  return { ...f, calls };
}

module.exports = { fakeOllama, fakeWhisper, fakeN8n };
