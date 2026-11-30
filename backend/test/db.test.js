// Test di integrazione: avvia il backend vero contro il MongoDB simulato.
//   npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const WebSocket = require('ws');
const { startMockDb, ACCOUNTS } = require('./mock-db');

let mock, server, base, port;

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}

async function api(method, url, { token, body } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function login(username, password) {
  const r = await api('POST', '/api/auth/login', { body: { username, password } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token;
}

before(async () => {
  mock = await startMockDb();
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, MONGODB_URI: mock.uri, DB_NAME: mock.dbName, JWT_SECRET: 'test_secret', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Il server non è partito:\n' + log)), 20000);
    const onData = d => { log += d; if (log.includes('Server in ascolto')) { clearTimeout(timer); resolve(); } };
    server.stdout.on('data', onData);
    server.stderr.on('data', onData);
    server.on('exit', code => { clearTimeout(timer); reject(new Error(`Server uscito (${code}):\n${log}`)); });
  });
});

after(async () => {
  server?.kill();
  await mock?.stop();
});

test('connessione al DB: il backend inizializza categorie e dolci del menu', async () => {
  assert.equal(await mock.db.collection('categorie').countDocuments(), 5);
  const dolci = (await mock.db.collection('dolci').find().toArray()).map(d => d.nome);
  assert.deepEqual(dolci, ['Cheesecake', 'Tiramisù', 'Nuvole golose', 'Cannolo siciliano', 'Caprese']);
});

test('login: credenziali giuste, sbagliate e account disattivato', async () => {
  const ok = await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'admin123' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ruolo, 'admin');
  assert.ok(ok.body.token);
  assert.equal((await api('POST', '/api/auth/login', { body: { username: 'admin', password: 'x' } })).status, 401);
  assert.equal((await api('POST', '/api/auth/login', { body: { username: 'spento', password: 'spento123' } })).status, 401);
});

test('le rotte protette rifiutano richieste senza token', async () => {
  assert.equal((await api('GET', '/api/prodotti')).status, 401);
  assert.equal((await api('GET', '/api/prodotti', { token: 'falso' })).status, 401);
});

test('registrazione crea un account e blocca username duplicati', async () => {
  const body = { username: 'nuovo', password: 'pw', nome: 'Nuovo', cognome: 'Utente' };
  assert.equal((await api('POST', '/api/auth/register', { body })).status, 201);
  assert.equal((await api('POST', '/api/auth/register', { body })).status, 409);
  const saved = await mock.db.collection('accounts').findOne({ username: 'nuovo' });
  assert.equal(saved.ruolo, 'staff');
});

test('utenti/me e accounts leggono dal DB senza esporre password', async () => {
  const token = await login('staff', 'staff123');
  const me = await api('GET', '/api/utenti/me', { token });
  assert.equal(me.body.username, 'staff');
  assert.equal(me.body.password, undefined);
  const list = await api('GET', '/api/accounts', { token });
  assert.ok(list.body.every(a => a.password === undefined));
  assert.ok(!list.body.some(a => a.nome === ACCOUNTS.spento.nome));
});

test('prodotti: crea, aggiorna, sincronizza categorie, elimina', async () => {
  const token = await login('staff', 'staff123');
  const created = await api('POST', '/api/prodotti', { token, body: { name: 'Frittatina classica', count: 3 } });
  assert.equal(created.status, 200);
  const id = created.body._id;

  await api('PATCH', `/api/prodotti/${id}`, { token, body: { count: 7 } });
  const sync = await api('POST', '/api/prodotti/sync-categorie', { token });
  assert.equal(sync.body.updated, 2); // Crocchè (seed) + Frittatina avevano categoria null

  const list = (await api('GET', '/api/prodotti', { token })).body;
  const p = list.find(x => x._id === id);
  assert.equal(p.count, 7);
  assert.equal(p.categoria, 'antipasto');

  await api('DELETE', `/api/prodotti/${id}`, { token });
  assert.equal(await mock.db.collection('prodotti').countDocuments({ name: 'Frittatina classica' }), 0);
});

test('catalogo: ingredienti collegati a pizze/insalate/antipasti, piatti contati senza collegamenti', async () => {
  const token = await login('staff', 'staff123');
  const cat = (await api('GET', '/api/prodotti-disponibili', { token })).body;
  const ingr = cat.find(x => x.name === 'Fior di latte');
  assert.equal(ingr.categoria, 'ingrediente');
  assert.ok(ingr.prodotti_legati.includes('Margherita'));
  assert.ok(ingr.prodotti_legati.includes('Frittatina classica'));
  assert.equal(cat.filter(x => x.name === 'Patate al forno').length, 1); // contorno = ingrediente
  for (const p of cat.filter(x => x.categoria !== 'ingrediente')) assert.equal(p.prodotti_legati, undefined, p.name);
  assert.deepEqual(new Set(cat.map(x => x.categoria)), new Set(['ingrediente', 'antipasto', 'M.autunno', 'contorni', 'baciate', 'dolci']));
  // la card dell'ingrediente finito porta con sé i piatti che ne dipendono
  const stock = (await api('GET', '/api/prodotti', { token })).body;
  const finito = stock.find(x => x.name === 'Fior di latte');
  assert.equal(finito.count, 0);
  assert.ok(finito.prodotti_legati.includes('Diavola'));
});

test('chores: elenco ordinato e aggiornamento', async () => {
  const token = await login('staff', 'staff123');
  const list = (await api('GET', '/api/chores', { token })).body;
  assert.deepEqual(list.map(c => c.order), [1, 2, 3]);
  await api('PATCH', `/api/chores/${list[0]._id}`, { token, body: { completato: true, assegnato_a: 'Sara' } });
  const doc = await mock.db.collection('chores').findOne({ order: 1 });
  assert.equal(doc.completato, true);
  assert.equal(doc.assegnato_a, 'Sara');
});

test('chiusura: permessi, PIN e notifica WebSocket', async () => {
  const staff = await login('staff', 'staff123');
  const admin = await login('admin', 'admin123');
  assert.equal((await api('POST', '/api/chiusura/avvia', { token: staff })).status, 403);

  const ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${admin}`);
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const msg = new Promise(res => ws.once('message', d => res(JSON.parse(d))));

  assert.equal((await api('POST', '/api/chiusura/avvia', { token: admin })).status, 200);
  assert.deepEqual(await msg, { type: 'chiusura', avviata: true });
  assert.equal((await api('GET', '/api/chiusura/stato', { token: staff })).body.avviata, true);

  assert.equal((await api('POST', '/api/chiusura/reset', { token: admin, body: { pin: '0000' } })).status, 403);
  assert.equal((await api('POST', '/api/chiusura/reset', { token: admin, body: { pin: '1234' } })).status, 200);
  ws.close();
});

test('segnalazioni: crea, risolvi (solo autore/admin), chiudi', async () => {
  const staff = await login('staff', 'staff123');
  const admin = await login('admin', 'admin123');
  const seg = (await api('POST', '/api/segnalazioni', { token: admin, body: { categoria: 'Tavolo', testo: 'Sedia rotta' } })).body;
  assert.equal(seg.stato, 'aperta');
  assert.equal((await api('PATCH', `/api/segnalazioni/${seg._id}/chiudi`, { token: admin })).status, 400);
  assert.equal((await api('PATCH', `/api/segnalazioni/${seg._id}/risolvi`, { token: staff })).status, 403);
  assert.equal((await api('PATCH', `/api/segnalazioni/${seg._id}/risolvi`, { token: admin })).status, 200);
  assert.equal((await api('PATCH', `/api/segnalazioni/${seg._id}/chiudi`, { token: admin })).status, 200);
  const aperte = (await api('GET', '/api/segnalazioni', { token: staff })).body;
  assert.equal(aperte.length, 1); // resta quella del seed
});

test('dolci e fidelity: solo admin può modificare', async () => {
  const staff = await login('staff', 'staff123');
  const admin = await login('admin', 'admin123');
  assert.equal((await api('POST', '/api/dolci', { token: staff, body: { nome: 'Babà' } })).status, 403);
  assert.equal((await api('POST', '/api/dolci', { token: admin, body: { nome: 'Babà' } })).status, 200);
  assert.equal((await api('PATCH', '/api/fidelity/config', { token: admin, body: { numSlots: 0 } })).status, 400);
  assert.equal((await api('PATCH', '/api/fidelity/config', { token: admin, body: { numSlots: 8 } })).status, 200);
  assert.equal((await api('GET', '/api/fidelity/config', { token: staff })).body.numSlots, 8);
});
