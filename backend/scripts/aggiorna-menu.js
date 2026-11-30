// Aggiorna il DB al menu Pizzium descritto in scripts/menu_pizzium.md.
//   node scripts/aggiorna-menu.js            -> dry-run (non scrive nulla)
//   node scripts/aggiorna-menu.js --apply    -> backup + scrittura
//
// Regole:
//  - ingredienti: collegati SOLO a pizze e insalate (indice "Parte 2" del menu).
//    Nella card di un ingrediente compaiono i piatti che ne dipendono, cioè
//    quelli che mancano o scarseggiano quando l'ingrediente è finito o quasi.
//  - antipasti, primi, secondi e dolci: si contano direttamente, senza collegamenti.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

const MENU_FILE = path.join(__dirname, 'menu_pizzium.md');

// sezione del menu -> categoria nel catalogo (le categorie sono quelle già usate dall'app)
const SEZIONI_CONTATE = { Antipasti: 'antipasto', Primi: 'M.autunno', Secondi: 'M.autunno', Dolci: 'dolci' };
// sezioni in tabella che possono comparire come piatti collegati agli ingredienti
const SEZIONI_COLLEGABILI = ['Pizze regionali', 'Pizze classiche', 'Insalate'];

// Stock: elementi da togliere e vecchi nomi da rinominare (il resto si abbina ignorando maiuscole)
const STOCK_DA_ELIMINARE = ['Pollo', 'Lasagna'];
const STOCK_RINOMINA = {
  'Parmigiana': 'Parmigiana di melanzane',
  'Würstel': 'Wurstel',
  'Pinoli': 'Pinoli tostati',
  'Prosciutto cotto alla brace': 'Prosciutto cotto alla brace alta qualità Lorenzi',
};

const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(s => s.trim());
const isTableRow = line => line.trim().startsWith('|');
const isSeparator = line => /^\|[\s|:-]+\|$/.test(line.trim());

function parseMenu(md) {
  const piatti = [];             // { name, categoria }
  const collegabili = new Set(); // nomi di pizze e insalate
  const legati = new Map();      // ingrediente -> [piatti]
  let parte = 1, sezione = null, headerVisto = false;

  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('# ')) { if (/Parte 2/i.test(line)) parte = 2; sezione = null; continue; }
    if (line.startsWith('## ')) { sezione = line.slice(3).trim(); headerVisto = false; continue; }
    if (!sezione) continue;

    if (parte === 1) {
      if (SEZIONI_CONTATE[sezione] && line.startsWith('- '))
        piatti.push({ name: line.slice(2).trim(), categoria: SEZIONI_CONTATE[sezione] });
      if (SEZIONI_COLLEGABILI.includes(sezione) && isTableRow(line) && !isSeparator(line)) {
        if (!headerVisto) { headerVisto = true; continue; }
        collegabili.add(cells(line)[0]);
      }
    } else if (isTableRow(line) && !isSeparator(line)) {
      if (!headerVisto) { headerVisto = true; continue; }
      const [ingr, lista] = cells(line);
      const arr = legati.get(ingr) ?? [];
      for (const p of lista.split(',').map(s => s.trim()).filter(Boolean))
        if (!arr.includes(p)) arr.push(p);
      legati.set(ingr, arr);
    }
  }

  const ingredienti = [...legati].map(([name, prodotti_legati]) => ({ name, categoria: 'ingrediente', prodotti_legati }));
  const sconosciuti = ingredienti.flatMap(i => i.prodotti_legati.filter(p => !collegabili.has(p)).map(p => `${i.name} -> ${p}`));
  if (sconosciuti.length) throw new Error('Nell\'indice ci sono piatti che non sono tra pizze/insalate:\n  ' + sconosciuti.join('\n  '));

  const catalogo = [...ingredienti, ...piatti];
  const nomi = catalogo.map(x => x.name.toLowerCase());
  const dup = catalogo.filter((x, i) => nomi.indexOf(x.name.toLowerCase()) !== i).map(x => x.name);
  if (dup.length) throw new Error('Nomi duplicati nel catalogo: ' + dup.join(', '));

  return { ingredienti, piatti, catalogo };
}

async function main({ uri = process.env.MONGODB_URI, dbName = process.env.DB_NAME || 'contatore', apply = false,
                      backupDir = __dirname, log = console.log } = {}) {
  const { ingredienti, piatti, catalogo } = parseMenu(fs.readFileSync(MENU_FILE, 'utf8'));
  const byName = new Map(catalogo.map(x => [x.name.toLowerCase(), x]));

  const client = new MongoClient(uri);
  await client.connect();
  try {
    const db = client.db(dbName);
    const colCat = db.collection('prodotti_disponibili');
    const colStock = db.collection('prodotti');
    const vecchioCatalogo = await colCat.find().toArray();
    const stock = await colStock.find().toArray();

    const categorieNote = new Set(['ingrediente', ...Object.values(SEZIONI_CONTATE)]);
    const strane = vecchioCatalogo.filter(x => !categorieNote.has(x.categoria));
    if (strane.length) throw new Error('Categorie inattese nel catalogo, mi fermo: ' + [...new Set(strane.map(x => x.categoria))].join(', '));

    // ── piano per lo stock ──────────────────────────────────────────────────
    const stockPiano = stock.map(doc => {
      if (STOCK_DA_ELIMINARE.includes(doc.name)) return { doc, azione: 'elimina' };
      const nuovo = byName.get((STOCK_RINOMINA[doc.name] ?? doc.name).toLowerCase());
      if (!nuovo) return { doc, azione: 'fuori-menu', name: doc.name, categoria: doc.categoria, legati: undefined };
      return { doc, azione: 'aggiorna', name: nuovo.name, categoria: nuovo.categoria, legati: nuovo.prodotti_legati };
    });

    // ── report ──────────────────────────────────────────────────────────────
    log(`DB: ${db.databaseName}  (${apply ? 'APPLY' : 'DRY-RUN'})`);
    log(`Catalogo attuale: ${vecchioCatalogo.length} voci -> nuovo: ${catalogo.length} voci`);
    log(`  ingredienti: ${ingredienti.length} (collegamenti a pizze/insalate: ${ingredienti.reduce((a, i) => a + i.prodotti_legati.length, 0)})`);
    for (const cat of new Set(piatti.map(p => p.categoria))) log(`  ${cat}: ${piatti.filter(p => p.categoria === cat).length}`);
    log('\nStock:');
    for (const p of stockPiano) {
      if (p.azione === 'elimina') log(`  ELIMINA     ${p.doc.name} (count ${p.doc.count})`);
      else if (p.azione === 'fuori-menu') log(`  FUORI MENU  ${p.doc.name} (count ${p.doc.count}) -> resta, senza piatti collegati`);
      else log(`  AGGIORNA    ${p.doc.name}${p.name !== p.doc.name ? ' -> ' + p.name : ''} (count ${p.doc.count}) legati=${JSON.stringify(p.legati ?? [])}`);
    }
    const vecchiNomi = new Set(vecchioCatalogo.map(x => x.name.toLowerCase()));
    log('\nRimossi dal catalogo:', vecchioCatalogo.filter(x => !byName.has(x.name.toLowerCase())).map(x => x.name).join(', ') || '-');
    log('Aggiunti al catalogo:', catalogo.filter(x => !vecchiNomi.has(x.name.toLowerCase())).map(x => x.name).join(', ') || '-');

    if (!apply) { log('\nDry-run: nessuna modifica. Rilancia con --apply.'); return { stockPiano }; }

    // ── backup ──────────────────────────────────────────────────────────────
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(backupDir, `backup-${stamp}.json`);
    fs.writeFileSync(backupFile, JSON.stringify({ prodotti_disponibili: vecchioCatalogo, prodotti: stock }, null, 2));
    log('\nBackup scritto:', backupFile);

    // ── scrittura: prima inserisco i nuovi, poi tolgo i vecchi ──────────────
    const ins = await colCat.insertMany(catalogo.map(x => ({ ...x })));
    const del = await colCat.deleteMany({ _id: { $in: vecchioCatalogo.map(x => x._id) } });
    log(`Catalogo: inseriti ${ins.insertedCount}, eliminati ${del.deletedCount}`);

    for (const p of stockPiano) {
      if (p.azione === 'elimina') { await colStock.deleteOne({ _id: p.doc._id }); continue; }
      const upd = { $set: { name: p.name, categoria: p.categoria } };
      if (p.legati && p.legati.length) upd.$set.prodotti_legati = p.legati;
      else upd.$unset = { prodotti_legati: '' };
      await colStock.updateOne({ _id: p.doc._id }, upd);
    }
    log('Stock aggiornato.');
    return { stockPiano, backupFile };
  } finally {
    await client.close();
  }
}

module.exports = { parseMenu, main, MENU_FILE };

if (require.main === module) {
  main({ apply: process.argv.includes('--apply') })
    .catch(e => { console.error('ERRORE:', e.message); process.exit(1); });
}
