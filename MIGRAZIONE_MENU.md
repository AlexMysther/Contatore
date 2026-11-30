# Migrazione del menu Pizzium sul database di produzione

Questo file serve per portare sul **database reale** (MongoDB su Railway) le modifiche al catalogo
preparate nel branch `claude/nifty-carson-6qz2yh`.

> **Stato: migrazione applicata il 30/11/2026** sul database `Pizzium_Tunisia` (indicato da `DB_NAME`
> nel `.env`). Catalogo da 101 a **82 voci**: rispetto a quanto scritto sotto, anche le 3 insalate
> si contano, nella categoria M.autunno (che raggruppa primi, secondi e insalate), quindi
> M.autunno ha 7 voci. Lo stock aveva solo 3 card (nessun ingrediente). Fidelity: 4 posti con
> Cheesecake, Tiramisù, Nuvole golose, Cannolo siciliano. Il backup è rimasto in locale
> (`backend/scripts/backup-2026-11-30T17-39-56-622Z.json`, escluso da git).

Puoi seguirlo a mano oppure aprirlo in Visual Studio Code con Claude Code e chiedere:
> «Leggi MIGRAZIONE_MENU.md e guidami nella migrazione del database.»

---

## Istruzioni per Claude Code

- Lavora nella cartella `backend/`. Il database di produzione è quello indicato da `MONGODB_URI`
  (e `DB_NAME`, se impostato) nel file `backend/.env`.
- **Non lanciare mai `--apply` senza conferma esplicita dell'utente.** Prima esegui sempre
  l'anteprima, mostrala all'utente e spiegala usando la checklist della sezione 3.
- Se l'anteprima mostra qualcosa di inatteso (vedi "Quando fermarsi"), fermati e chiedi.
- Dopo `--apply` annota il percorso del file di backup stampato dallo script: serve per il ripristino.
- Non modificare `backend/scripts/menu_pizzium.md` né lo script senza che l'utente lo chieda.

---

## 1. Prerequisiti

- Node.js 18 o superiore.
- Il file `backend/.env` con `MONGODB_URI` di produzione (è lo stesso usato da Railway).
- Il branch con le modifiche:

```bash
git fetch origin claude/nifty-carson-6qz2yh
```

```bash
git checkout claude/nifty-carson-6qz2yh
```

```bash
cd backend && npm install
```

Facoltativo, per verificare che il codice funzioni (usa il DB simulato; la prima volta scarica
MongoDB, circa 70 MB):

```bash
npm test
```

Devono risultare 14 test superati, 0 falliti.

## 2. Anteprima (non scrive nulla)

```bash
node scripts/aggiorna-menu.js
```

La prima riga deve dire `DB: <nome del db>  (DRY-RUN)`. Controlla che il nome del database sia
quello di produzione (di solito `contatore`).

## 3. Cosa controllare nell'anteprima

**Catalogo**: deve passare a **79 voci**: 59 ingredienti e 20 piatti
(antipasto 7, M.autunno 4, contorni 2, baciate 2, dolci 5).

**Stock** (le card nell'app), riga per riga:

| Etichetta | Significato | Cosa aspettarsi |
|---|---|---|
| `AGGIORNA` | la card resta, con nome e piatti collegati aggiornati; la quantità si conserva | la maggior parte delle card |
| `UNISCI` | card doppia: la sua quantità si somma a un'altra card, poi viene tolta | es. Pepe macinato → Pepe nero, Cornicione ripieno di ricotta vaccina → Ricotta vaccina, Guanciale croccante → Guanciale |
| `ELIMINA` | card tolta | i vecchi ingredienti non più in menu (Besciamella, Piselli, Nutella, Sugo, Capperi, Focaccia, Stracciatella pugliese…) e Pollo/Lasagna |
| `NON TOCCATO` | prodotto che non è nel menu e non è un ingrediente (aggiunto a mano dall'app) | resta com'è; decidi tu a mano se serve ancora |

**Dolci Fidelity**: devono restare solo Cheesecake, Tiramisù, Nuvole golose, Cannolo siciliano,
Caprese. I vecchi (Sorbetto di Limone, Baciata alla Nutella, Tortino Cuore Caldo, Delizia di Limone,
Pastiera Napoletana) devono comparire come `ELIMINA`; Cannolo e Tiramisù al massimo come `RINOMINA`
(cambia solo la maiuscola: restano selezionati nella Fidelity se lo erano).

### Quando fermarsi

- Errore `Categorie inattese nel catalogo`: nel catalogo attuale c'è una categoria che lo script
  non conosce. Non forzare: chiedi come gestirla.
- Un ingrediente che si usa davvero compare come `ELIMINA`: va aggiunto al menu
  (`scripts/menu_pizzium.md`) o mappato in `STOCK_RINOMINA` dentro `scripts/aggiorna-menu.js`.
- Il nome del database non è quello di produzione.

## 4. Applicare

Solo dopo aver controllato l'anteprima:

```bash
node scripts/aggiorna-menu.js --apply
```

Lo script:
1. scrive un backup in `backend/scripts/backup-<data>.json` (catalogo, stock, dolci, impostazioni
   Fidelity); il file è escluso da git;
2. sostituisce il catalogo (`prodotti_disponibili`);
3. aggiorna, unisce o elimina le card dello stock (`prodotti`);
4. allinea i dolci Fidelity (`dolci`) e toglie dalle scelte Fidelity i dolci eliminati.

Verifica: apri l'app, controlla che le card degli ingredienti mostrino i piatti collegati
(es. Fior di latte → Margherita, Diavola, Frittatina classica, Baciata cotto e fior di latte…)
e che la Fidelity mostri i 5 dolci del menu.

## 5. Se qualcosa va storto: ripristino

```bash
node scripts/ripristina-backup.js scripts/backup-<data>.json
```

Mostra cosa verrebbe ripristinato. Per farlo davvero:

```bash
node scripts/ripristina-backup.js scripts/backup-<data>.json --apply
```

Rimette `prodotti_disponibili`, `prodotti` e `dolci` esattamente come erano (stessi id) e le
impostazioni Fidelity. Attenzione: eventuali modifiche fatte dall'app **dopo** la migrazione su
quelle collezioni vanno perse.

## 6. Dopo la migrazione

Per avere nell'app i colori delle nuove categorie (contorni, baciate) e, su un database nuovo,
i dolci presi dal menu, il branch va unito a `main` (pull request) e pubblicato.
La migrazione del database funziona anche senza questo passaggio.

Per modifiche future al menu: cambia `backend/scripts/menu_pizzium.md` e rilancia gli stessi
comandi (anteprima → `--apply`).

---

## Riepilogo del lavoro svolto

### Ambiente di test (commit `37bfbb2`)
- `backend/test/mock-db.js`: MongoDB in memoria con dati di prova (catalogo vero del menu).
- `backend/test/mock-server.js` → `npm run dev:mock`: avvia il backend sul DB simulato
  (utenti `admin`/`admin123`, `staff`/`staff123`, PIN chiusura `1234`).
- `backend/test/db.test.js` e `backend/test/aggiorna-menu.test.js` → `npm test`: 14 test.

### Menu e catalogo (commit `76afb22`, `dc59bcb`, `f0ef090`, `917a179`)
- Il catalogo nasce da `backend/scripts/menu_pizzium.md` (il menu fornito, con alcune note
  aggiunte nell'indice "Parte 2"); sostituisce il vecchio `ingredienti_menu_pizzium.md`.
- **Ingredienti** collegati a pizze, insalate, antipasti e baciate: la card di un ingrediente
  mostra i piatti che mancano o scarseggiano quando l'ingrediente è finito o quasi.
- **Antipasti, primi, secondi, contorni, baciate, dolci** si contano direttamente.
- Decisioni prese:
  - un solo **Datterini** (rossi e gialli insieme);
  - un solo **Prosciutto cotto** (Capricciosa, Frittatina, Baciata cotto e fior di latte);
  - **Ricotta vaccina** collegata a Piemonte, Calzone e al cornicione ripieno (tutte le pizze
    tranne il calzone); la vecchia card del cornicione viene unita;
  - un solo **Pepe nero** (pepe nero + macinato);
  - un solo **Guanciale** (amatriciano + croccante);
  - una sola **Mozzarella di bufala DOP** (Bufalina + antipasto col crudo);
  - **Salsiccia** (suino) e **Salsiccia fassona** (manzo) restano distinte;
  - **Patate al forno** è sia contorno sia ingrediente: una sola card;
  - primi e secondi restano nella categoria **M.autunno**;
  - contorni e baciate sono nuove categorie (con colori nell'app);
  - i vecchi ingredienti non più in menu vengono **eliminati** dallo stock;
  - i **dolci Fidelity** diventano i 5 dolci del menu; i vecchi vengono eliminati.
- I collegamenti ingrediente → antipasto/baciata sono presi dalla vecchia scansione del menu
  (il menu nuovo non elenca gli ingredienti degli antipasti): conviene ricontrollarli nelle
  tabelle "Antipasti" e "Baciate" della Parte 2.

### File toccati
- `backend/scripts/aggiorna-menu.js`: migrazione (anteprima / `--apply`, backup).
- `backend/scripts/ripristina-backup.js`: ripristino del backup.
- `backend/scripts/menu_pizzium.md`: menu e indice ingredienti.
- `backend/index.js`: su un DB vuoto i dolci vengono creati leggendo il menu.
- `counter-app/screens/home/index.styles.ts`: colori delle categorie contorni e baciate.
- `backend/package.json`: script `test` e `dev:mock`, dipendenza di sviluppo `mongodb-memory-server`.

### Problemi notati e non ancora risolti
- Le password degli utenti sono salvate in chiaro (`bcryptjs` è installato ma non usato).
- `PATCH /api/segnalazioni/:id/risolvi`: con un id non valido la richiesta resta senza risposta
  (la lettura dal DB è fuori dal `try`).
