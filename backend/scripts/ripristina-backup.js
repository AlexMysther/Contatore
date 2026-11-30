// Ripristina un backup scritto da aggiorna-menu.js --apply.
//   node scripts/ripristina-backup.js scripts/backup-XXXX.json           -> anteprima
//   node scripts/ripristina-backup.js scripts/backup-XXXX.json --apply   -> ripristino
// Sostituisce interamente prodotti_disponibili, prodotti e dolci con il contenuto
// del backup e rimette le impostazioni Fidelity com'erano.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const { MongoClient, BSON } = require('mongodb');

const COLLEZIONI = ['prodotti_disponibili', 'prodotti', 'dolci'];

async function ripristina({ file, uri = process.env.MONGODB_URI, dbName = process.env.DB_NAME || 'contatore',
                            apply = false, log = console.log }) {
  const backup = BSON.EJSON.parse(fs.readFileSync(file, 'utf8'), { relaxed: false });
  const client = new MongoClient(uri);
  await client.connect();
  try {
    const db = client.db(dbName);
    log(`DB: ${db.databaseName}  (${apply ? 'APPLY' : 'ANTEPRIMA'})  backup: ${file}`);
    for (const c of COLLEZIONI) {
      if (!backup[c]) continue;
      log(`  ${c}: ${await db.collection(c).countDocuments()} attuali -> ${backup[c].length} dal backup`);
    }
    log(`  settings.fidelity: ${backup.fidelity ? 'ripristinata' : 'non presente nel backup'}`);
    if (!apply) { log('\nAnteprima: nessuna modifica. Rilancia con --apply.'); return; }
    for (const c of COLLEZIONI) {
      if (!backup[c]) continue;
      await db.collection(c).deleteMany({});
      if (backup[c].length) await db.collection(c).insertMany(backup[c]);
    }
    if (backup.fidelity) await db.collection('settings').replaceOne({ _id: 'fidelity' }, backup.fidelity, { upsert: true });
    log('Ripristino completato.');
  } finally {
    await client.close();
  }
}

module.exports = { ripristina };

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error('Uso: node scripts/ripristina-backup.js <file-backup.json> [--apply]'); process.exit(1); }
  ripristina({ file, apply: process.argv.includes('--apply') })
    .catch(e => { console.error('ERRORE:', e.message); process.exit(1); });
}
