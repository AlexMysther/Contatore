// Avvia il backend collegato al database simulato invece che a quello reale
// (le variabili impostate qui hanno la precedenza sul .env).
//   npm run dev:mock     -> http://localhost:3000
// Utenti: admin/admin123 (admin, permesso chiusura), staff/staff123
const { startMockDb, ACCOUNTS } = require('./mock-db');

(async () => {
  const mock = await startMockDb();
  process.env.MONGODB_URI = mock.uri;
  process.env.DB_NAME = mock.dbName;
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'mock_secret';
  console.log(`MongoDB simulato su ${mock.uri}`);
  console.log('Utenti di prova:', Object.values(ACCOUNTS).filter(a => a.attivo).map(a => `${a.username}/${a.password}`).join(', '));
  require('../index.js');

  const shutdown = async () => { await mock.stop(); process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
})();
