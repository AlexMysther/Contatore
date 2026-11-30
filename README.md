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
