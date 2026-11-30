// Aggiorna il DB al menu Pizzium descritto in scripts/menu_pizzium.md.
//   node scripts/aggiorna-menu.js            -> dry-run (non scrive nulla)
//   node scripts/aggiorna-menu.js --apply    -> backup + scrittura
//
// Regole:
//  - ingredienti: collegati a pizze, insalate, antipasti e baciate (indice "Parte 2" del menu).
//    Nella card di un ingrediente compaiono i piatti che ne dipendono, cioè
//    quelli che mancano o scarseggiano quando l'ingrediente è finito o quasi.
//  - antipasti, primi, secondi, insalate, contorni, baciate e dolci: si contano direttamente,
//    senza collegamenti. Un contorno che ha lo stesso nome di un ingrediente
//    (Patate al forno) non diventa una seconda card: finisce tra i piatti
//    collegati di quell'ingrediente.
//  - stock: i vecchi nomi vengono portati sui nuovi (se due card finiscono sullo
//    stesso nome le quantità si sommano); gli ingredienti non più in menu si eliminano.
//  - dolci della Fidelity (collezione 'dolci'): diventano i dolci del menu; i vecchi
//    si eliminano e spariscono anche dalle scelte della Fidelity.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { MongoClient, BSON } = require('mongodb');

const MENU_FILE = path.join(__dirname, 'menu_pizzium.md');

// sezione del menu -> categoria nel catalogo (le categorie sono quelle già usate dall'app)
const SEZIONI_CONTATE = {
  Antipasti: 'antipasto', Primi: 'M.autunno', Secondi: 'M.autunno', Insalate: 'M.autunno',
  Contorni: 'contorni', Baciate: 'baciate', Dolci: 'dolci',
};
// sezioni i cui piatti possono comparire come collegati agli ingredienti
const SEZIONI_COLLEGABILI = ['Pizze regionali', 'Pizze classiche', 'Insalate', 'Antipasti', 'Baciate'];
// voci collegabili che non sono un piatto del menu
const EXTRA_COLLEGABILI = ['Cornicione ripieno (tutte le pizze tranne il calzone)'];

// Stock: elementi da togliere e vecchi nomi da portare sui nuovi (il resto si abbina ignorando maiuscole)
const STOCK_DA_ELIMINARE = ['Pollo', 'Lasagna'];
const STOCK_RINOMINA = {
  'Parmigiana': 'Parmigiana di melanzane',
  'Würstel': 'Wurstel',
  'Pinoli': 'Pinoli tostati',
  'Datterini rossi': 'Datterini',
  'Datterini gialli': 'Datterini',
  'Prosciutto cotto alla brace': 'Prosciutto cotto',
  'Prosciutto cotto alla brace alta qualità Lorenzi': 'Prosciutto cotto',
  'Cornicione ripieno di ricotta vaccina': 'Ricotta vaccina',
  'Pepe macinato': 'Pepe nero',
  'Guanciale amatriciano stagionato': 'Guanciale',
  'Guanciale croccante': 'Guanciale',
  'Mozzarella di bufala campana DOP': 'Mozzarella di bufala DOP',
};

const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(s => s.trim());
const isTableRow = line => line.trim().startsWith('|');
const isSeparator = line => /^\|[\s|:-]+\|$/.test(line.trim());

function parseMenu(md) {
  const piatti = [];             // { name, categoria }
  const collegabili = new Set(EXTRA_COLLEGABILI); // nomi di pizze e insalate
  const legati = new Map();      // ingrediente -> [piatti]
  let parte = 1, sezione = null, headerVisto = false;

  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('# ')) { if (/Parte 2/i.test(line)) parte = 2; sezione = null; continue; }
    if (line.startsWith('## ')) { sezione = line.slice(3).trim(); headerVisto = false; continue; }
    if (!sezione) continue;

    if (parte === 1) {
      if (SEZIONI_CONTATE[sezione] && line.startsWith('- ')) {
        const name = line.slice(2).trim();
        piatti.push({ name, categoria: SEZIONI_CONTATE[sezione] });
        if (SEZIONI_COLLEGABILI.includes(sezione)) collegabili.add(name);
      }
      if (SEZIONI_COLLEGABILI.includes(sezione) && isTableRow(line) && !isSeparator(line)) {
        if (!headerVisto) { headerVisto = true; continue; }
        collegabili.add(cells(line)[0]);
        // sezioni in tabella che si contano anche (le insalate, in M.autunno)
        if (SEZIONI_CONTATE[sezione]) piatti.push({ name: cells(line)[0], categoria: SEZIONI_CONTATE[sezione] });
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
  if (sconosciuti.length) throw new Error('Nell\'indice ci sono piatti che non sono nel menu (pizze/insalate/antipasti/baciate):\n  ' + sconosciuti.join('\n  '));

  // contorno con lo stesso nome di un ingrediente: stessa card, il contorno va tra i collegati
  const ingrPerNome = new Map(ingredienti.map(i => [i.name.toLowerCase(), i]));
  const piattiContati = piatti.filter(p => {
    const ingr = ingrPerNome.get(p.name.toLowerCase());
    if (!ingr) return true;
    ingr.prodotti_legati.push(`${p.name} (${p.categoria === 'contorni' ? 'contorno' : p.categoria})`);
    return false;
  });

  const catalogo = [...ingredienti, ...piattiContati];
  const nomi = catalogo.map(x => x.name.toLowerCase());
  const dup = catalogo.filter((x, i) => nomi.indexOf(x.name.toLowerCase()) !== i).map(x => x.name);
  if (dup.length) throw new Error('Nomi duplicati nel catalogo: ' + dup.join(', '));

  return { ingredienti, piatti: piattiContati, catalogo };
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
    const primoPerNome = new Map(); // nome nuovo -> voce del piano che resta
    const stockPiano = stock.map(doc => {
      if (STOCK_DA_ELIMINARE.includes(doc.name)) return { doc, azione: 'elimina' };
      const nuovo = byName.get((STOCK_RINOMINA[doc.name] ?? doc.name).toLowerCase());
      if (!nuovo) {
        if (doc.categoria === 'ingrediente') return { doc, azione: 'elimina', motivo: 'non più in menu' };
        return { doc, azione: 'fuori-menu' }; // prodotto aggiunto a mano: non lo tocco
      }
      const gia = primoPerNome.get(nuovo.name);
      if (gia) { gia.count += doc.count ?? 0; gia.uniti.push(doc.name); return { doc, azione: 'unisci', in: nuovo.name }; }
      const voce = { doc, azione: 'aggiorna', name: nuovo.name, categoria: nuovo.categoria, legati: nuovo.prodotti_legati,
                     count: doc.count ?? 0, uniti: [] };
      primoPerNome.set(nuovo.name, voce);
      return voce;
    });

    // ── piano per i dolci della Fidelity ────────────────────────────────────
    const colDolci = db.collection('dolci');
    const dolciMenu = piatti.filter(p => p.categoria === 'dolci').map(p => p.name);
    const dolciDb = await colDolci.find().toArray();
    const dolciDaTogliere = dolciDb.filter(d => !dolciMenu.some(n => n.toLowerCase() === d.nome.toLowerCase()));
    const dolciDaRinominare = dolciDb.map(d => ({ d, nome: dolciMenu.find(n => n.toLowerCase() === d.nome.toLowerCase()) }))
      .filter(x => x.nome && x.nome !== x.d.nome);
    const dolciDaAggiungere = dolciMenu.filter(n => !dolciDb.some(d => d.nome.toLowerCase() === n.toLowerCase()));

    // ── report ──────────────────────────────────────────────────────────────
    log(`DB: ${db.databaseName}  (${apply ? 'APPLY' : 'DRY-RUN'})`);
    log(`Catalogo attuale: ${vecchioCatalogo.length} voci -> nuovo: ${catalogo.length} voci`);
    log(`  ingredienti: ${ingredienti.length} (collegamenti a pizze/insalate: ${ingredienti.reduce((a, i) => a + i.prodotti_legati.length, 0)})`);
    for (const cat of new Set(piatti.map(p => p.categoria))) log(`  ${cat}: ${piatti.filter(p => p.categoria === cat).length}`);
    log('\nStock:');
    for (const p of stockPiano) {
      if (p.azione === 'elimina') log(`  ELIMINA     ${p.doc.name} (count ${p.doc.count})${p.motivo ? ' – ' + p.motivo : ''}`);
      else if (p.azione === 'unisci') log(`  UNISCI      ${p.doc.name} (count ${p.doc.count}) -> ${p.in}`);
      else if (p.azione === 'fuori-menu') log(`  NON TOCCATO ${p.doc.name} [${p.doc.categoria ?? '-'}] (count ${p.doc.count}) – non è nel menu`);
      else log(`  AGGIORNA    ${p.doc.name}${p.name !== p.doc.name ? ' -> ' + p.name : ''} (count ${p.doc.count}${p.uniti.length ? ' + ' + p.uniti.join(', ') + ' = ' + p.count : ''}) legati=${JSON.stringify(p.legati ?? [])}`);
    }
    log('\nDolci Fidelity:');
    for (const d of dolciDaTogliere) log(`  ELIMINA     ${d.nome}`);
    for (const x of dolciDaRinominare) log(`  RINOMINA    ${x.d.nome} -> ${x.nome}`);
    for (const n of dolciDaAggiungere) log(`  AGGIUNGI    ${n}`);
    if (!dolciDaTogliere.length && !dolciDaRinominare.length && !dolciDaAggiungere.length) log('  già allineati');
    const vecchiNomi = new Set(vecchioCatalogo.map(x => x.name.toLowerCase()));
    log('\nRimossi dal catalogo:', vecchioCatalogo.filter(x => !byName.has(x.name.toLowerCase())).map(x => x.name).join(', ') || '-');
    log('Aggiunti al catalogo:', catalogo.filter(x => !vecchiNomi.has(x.name.toLowerCase())).map(x => x.name).join(', ') || '-');

    if (!apply) { log('\nDry-run: nessuna modifica. Rilancia con --apply.'); return { stockPiano }; }

    // ── backup ──────────────────────────────────────────────────────────────
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(backupDir, `backup-${stamp}.json`);
    // EJSON conserva ObjectId e date: il file si ripristina con scripts/ripristina-backup.js
    fs.writeFileSync(backupFile, BSON.EJSON.stringify({ prodotti_disponibili: vecchioCatalogo, prodotti: stock, dolci: dolciDb,
      fidelity: await db.collection('settings').findOne({ _id: 'fidelity' }) }, null, 2, { relaxed: false }));
    log('\nBackup scritto:', backupFile);

    // ── scrittura: prima inserisco i nuovi, poi tolgo i vecchi ──────────────
    const ins = await colCat.insertMany(catalogo.map(x => ({ ...x })));
    const del = await colCat.deleteMany({ _id: { $in: vecchioCatalogo.map(x => x._id) } });
    log(`Catalogo: inseriti ${ins.insertedCount}, eliminati ${del.deletedCount}`);

    for (const p of stockPiano) {
      if (p.azione === 'elimina' || p.azione === 'unisci') { await colStock.deleteOne({ _id: p.doc._id }); continue; }
      if (p.azione === 'fuori-menu') continue;
      const upd = { $set: { name: p.name, categoria: p.categoria, count: p.count } };
      if (p.legati && p.legati.length) upd.$set.prodotti_legati = p.legati;
      else upd.$unset = { prodotti_legati: '' };
      await colStock.updateOne({ _id: p.doc._id }, upd);
    }
    log('Stock aggiornato.');

    if (dolciDaTogliere.length) {
      await colDolci.deleteMany({ _id: { $in: dolciDaTogliere.map(d => d._id) } });
      await db.collection('settings').updateOne({ _id: 'fidelity' },
        { $pull: { selectedIds: { $in: dolciDaTogliere.map(d => String(d._id)) } } });
    }
    for (const x of dolciDaRinominare) await colDolci.updateOne({ _id: x.d._id }, { $set: { nome: x.nome } });
    if (dolciDaAggiungere.length)
      await colDolci.insertMany(dolciDaAggiungere.map(nome => ({ nome, createdAt: new Date() })));
    log('Dolci Fidelity aggiornati.');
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
