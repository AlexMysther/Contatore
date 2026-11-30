// Database MongoDB simulato (in memoria) per sviluppo e test.
// Non tocca mai il database reale: ogni avvio parte da zero con dati di prova.
//
// Prima esecuzione: mongodb-memory-server scarica il binario di MongoDB
// (~70 MB, poi resta in cache). Per usare un mongod già installato:
//   MONGOMS_SYSTEM_BINARY=/percorso/mongod
const { MongoMemoryServer } = require('mongodb-memory-server');
const { MongoClient, ObjectId } = require('mongodb');

const DB_NAME = 'contatore_test';

// Utenti di prova (le password sono in chiaro come nel backend attuale)
const ACCOUNTS = {
  admin: { _id: new ObjectId(), username: 'admin', password: 'admin123', nome: 'Anna',  cognome: 'Admin', ruolo: 'admin', permessi: ['chiusura'], attivo: true },
  staff: { _id: new ObjectId(), username: 'staff', password: 'staff123', nome: 'Sara',  cognome: 'Staff', ruolo: 'staff', permessi: [],           attivo: true },
  spento:{ _id: new ObjectId(), username: 'spento', password: 'spento123', nome: 'Ugo', cognome: 'Inattivo', ruolo: 'staff', permessi: [],       attivo: false },
};

async function seed(db) {
  const now = new Date();
  await db.collection('accounts').insertMany(Object.values(ACCOUNTS).map(a => ({ ...a, createdAt: now })));
  await db.collection('chores').insertMany([
    { nome: 'Pulire forno',      categoria: 'Cucina',    order: 1, completato: false, sotto_task: [] },
    { nome: 'Riordinare tavoli', categoria: 'Tavolo',    order: 2, completato: false, sotto_task: [] },
    { nome: 'Inventario bibite', categoria: 'Magazzino', order: 3, completato: true,  sotto_task: [] },
  ]);
  await db.collection('prodotti_disponibili').insertMany([
    { name: 'Mozzarella',  categoria: 'ingredienti' },
    { name: 'Tiramisù',    categoria: 'dolci' },
    { name: 'Crocchè Napoli', categoria: 'antipasto' },
  ]);
  await db.collection('prodotti').insertMany([
    { name: 'Mozzarella', count: 10, categoria: null, createdAt: now },
    { name: 'Tiramisù',   count: 4,  categoria: 'dolci', createdAt: now },
  ]);
  await db.collection('segnalazioni').insertOne({
    categoria: 'Cucina', testo: 'Lampada rotta', autoreId: String(ACCOUNTS.staff._id),
    autoreNome: ACCOUNTS.staff.nome, stato: 'aperta', createdAt: now,
  });
  await db.collection('settings').insertMany([
    { _id: 'chiusura', avviata: false, pin: '1234' },
    { _id: 'fidelity', numSlots: 6, selectedIds: [] },
  ]);
  // 'categorie' e 'dolci' li crea il backend stesso al primo avvio
}

async function startMockDb({ withSeed = true } = {}) {
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(DB_NAME);
  if (withSeed) await seed(db);
  return {
    uri, dbName: DB_NAME, db, client,
    async stop() { await client.close(); await mongod.stop(); },
  };
}

module.exports = { startMockDb, ACCOUNTS, DB_NAME };
