// Test dello script di migrazione del menu, su un DB simulato con il vecchio catalogo.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startMockDb } = require('./mock-db');
const { main } = require('../scripts/aggiorna-menu');

let mock, tmp;
const quiet = () => {};

before(async () => {
  mock = await startMockDb({ withSeed: false });
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-'));
  // vecchio formato: ingredienti collegati anche ad antipasti/contorni, nomi in Title Case
  await mock.db.collection('prodotti_disponibili').insertMany([
    { name: 'Würstel', categoria: 'ingrediente', prodotti_legati: ['Margherita Würstel'] },
    { name: 'Caciocavallo', categoria: 'ingrediente', prodotti_legati: ['Tagliere da Condividere', 'Calabria'] },
    { name: 'Besciamella', categoria: 'ingrediente', prodotti_legati: ['Frittatina Classica'] },
    { name: 'Frittatina Classica', categoria: 'antipasto' },
  ]);
  await mock.db.collection('prodotti').insertMany([
    { name: 'Würstel', count: 0, categoria: 'ingrediente', prodotti_legati: ['Margherita Würstel'] },
    { name: 'Caciocavallo', count: 1, categoria: 'ingrediente', prodotti_legati: ['Tagliere da Condividere', 'Calabria'] },
    { name: 'Besciamella', count: 3, categoria: 'ingrediente', prodotti_legati: ['Frittatina Classica'] },
    { name: 'Frittatina Classica', count: 5, categoria: 'antipasto' },
    { name: 'Pollo', count: 2, categoria: 'ingrediente' },
    { name: 'Datterini', count: 4, categoria: 'ingrediente' },
    { name: 'Ricotta vaccina', count: 2, categoria: 'ingrediente' },
    { name: 'Cornicione ripieno di ricotta vaccina', count: 3, categoria: 'ingrediente' },
    { name: 'Prosciutto cotto alla brace', count: 1, categoria: 'ingrediente' },
    { name: 'Coca Cola', count: 9, categoria: 'bevanda' },
    { name: 'Pepe nero', count: 1, categoria: 'ingrediente' },
    { name: 'Pepe macinato', count: 2, categoria: 'ingrediente' },
    { name: 'Guanciale croccante', count: 3, categoria: 'ingrediente' },
  ]);
});

after(async () => {
  await mock?.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('dry-run non modifica nulla', async () => {
  await main({ uri: mock.uri, dbName: mock.dbName, log: quiet });
  assert.equal(await mock.db.collection('prodotti_disponibili').countDocuments(), 4);
  assert.equal(await mock.db.collection('prodotti').countDocuments(), 13);
});

test('--apply migra catalogo e stock con backup', async () => {
  const { backupFile } = await main({ uri: mock.uri, dbName: mock.dbName, apply: true, backupDir: tmp, log: quiet });
  assert.ok(fs.existsSync(backupFile));

  const cat = await mock.db.collection('prodotti_disponibili').find().toArray();
  assert.equal(cat.length, 79);
  assert.ok(!cat.some(x => x.name === 'Besciamella'));

  const stock = Object.fromEntries((await mock.db.collection('prodotti').find().toArray()).map(x => [x.name, x]));
  assert.equal(stock.Pollo, undefined);                                         // eliminato
  assert.deepEqual(stock.Wurstel.prodotti_legati, ['Margherita wurstel']);      // rinominato
  assert.equal(stock.Wurstel.count, 0);                                         // quantità conservata
  assert.deepEqual(stock.Caciocavallo.prodotti_legati, ['Calabria', 'Tagliere da condividere']); // nomi del nuovo menu
  assert.equal(stock.Besciamella, undefined);                                   // ingrediente fuori menu: eliminato
  assert.equal(stock['Coca Cola'].count, 9);                                    // prodotto non di menu: non toccato
  assert.deepEqual(stock.Datterini.prodotti_legati, ['Liguria', 'Marinara secondo Pizzium', 'Bruschetta con datterini rossi', 'Insalata Caesar', 'Insalata marinara']);
  assert.equal(stock['Ricotta vaccina'].count, 5);                              // unita al vecchio cornicione
  assert.ok(stock['Ricotta vaccina'].prodotti_legati.some(p => p.startsWith('Cornicione ripieno')));
  assert.equal(stock['Cornicione ripieno di ricotta vaccina'], undefined);
  assert.deepEqual(stock['Prosciutto cotto'].prodotti_legati, ['Capricciosa special', 'Frittatina classica']);
  assert.equal(stock['Pepe nero'].count, 3);                                    // pepe unico
  assert.equal(stock['Pepe macinato'], undefined);
  assert.deepEqual(stock.Guanciale.prodotti_legati, ['Abruzzo', 'Basilicata', 'Insalata rustica']);
  assert.equal(stock.Guanciale.count, 3);
  assert.equal(stock['Frittatina classica'].count, 5);                          // piatto contato direttamente
  assert.equal(stock['Frittatina classica'].prodotti_legati, undefined);
});
