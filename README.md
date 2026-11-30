# Contatore
## Versione web (iPhone) – GitHub Pages

L'app `counter-app` viene pubblicata automaticamente su GitHub Pages ad ogni push su `main`
(workflow `.github/workflows/deploy-pages.yml`):

**https://alexmysther.github.io/Contatore/**

Su iPhone: apri il link in **Safari** → tasto **Condividi** → **Aggiungi alla schermata Home**.
L'app si aprirà a schermo intero come un'app normale.

Prima attivazione (una sola volta): su GitHub vai in *Settings → Pages* e imposta
**Source: GitHub Actions**.

Build locale: `cd counter-app && npx expo export -p web` (output in `dist/`).
Se il repository viene rinominato, aggiorna `experiments.baseUrl` in `app.json` e `BASE` in `app/+html.tsx`.

## Backend – database simulato per i test

In `backend/test/` c'è un MongoDB **in memoria** (`mongodb-memory-server`) con dati di prova:
non usa il `.env` né il database reale, e ogni avvio riparte da zero.

```bash
cd backend
npm install
npm test           # test di integrazione: backend vero + DB simulato
npm run dev:mock   # avvia il backend su http://localhost:3000 col DB simulato
```

Utenti di prova: `admin` / `admin123` (admin, permesso chiusura, PIN chiusura `1234`) e `staff` / `staff123`.
Al primo avvio viene scaricato il binario di MongoDB (~70 MB, poi resta in cache);
per usare un `mongod` già installato: `MONGOMS_SYSTEM_BINARY=/percorso/mongod npm test`.

## Menu e ingredienti

Il catalogo dell'app nasce da `backend/scripts/menu_pizzium.md`:
- **ingredienti**: collegati a pizze, insalate, antipasti e baciate (indice "Parte 2"; la ricotta vaccina anche al
  cornicione ripieno). La card di un ingrediente
  elenca i piatti che mancano o scarseggiano quando l'ingrediente è finito o quasi;
- **antipasti, primi, secondi, contorni, baciate, dolci**: si conta direttamente quanti ne restano,
  senza collegamenti (Patate al forno è insieme contorno e ingrediente: una sola card).

Nello stock i vecchi nomi passano sui nuovi (es. Cornicione ripieno di ricotta vaccina → Ricotta vaccina,
quantità sommate) e gli ingredienti non più in menu vengono eliminati; i prodotti aggiunti a mano
con altre categorie non vengono toccati. I dolci della Fidelity diventano quelli del menu
(i vecchi vengono eliminati e tolti dalle scelte).

Per allineare il database dopo aver modificato il menu:

```bash
cd backend
node scripts/aggiorna-menu.js           # anteprima, non scrive nulla
node scripts/aggiorna-menu.js --apply   # backup in scripts/backup-*.json + scrittura
```
