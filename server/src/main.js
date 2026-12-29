/* Puts the pieces together and starts. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { Users } from './users.js';
import { Sessions } from './sessions.js';
import { Settings } from './settings.js';
import { Budget } from './budget.js';
import { Google } from './google.js';
import { loadArchive, loadFiles } from './files.js';
import { Knowledge } from './knowledge.js';
import { Chat, claude } from './chat.js';
import { createApp } from './app.js';

function start() {
  const config = loadConfig(process.env);
  const files = loadFiles(config.siteDir, path.join(path.dirname(fileURLToPath(import.meta.url)), '../public'));
  const archive = loadArchive(config.siteDir);
  const db = openDb(path.join(config.dataDir, 'app.db'));
  const users = new Users(db, { adminEmail: config.adminEmail });
  const sessions = new Sessions(db);
  const settings = new Settings(db);
  const budget = new Budget(db, { settings });
  const google = new Google({ id: config.googleId, secret: config.googleSecret, redirectUri: `${config.baseUrl}/${config.googleReturn}` });
  const chat = config.anthropicKey && new Chat({ client: claude(config.anthropicKey), knowledge: new Knowledge(archive), budget, settings });
  const server = createApp({ config, users, sessions, settings, budget, google, files, archive, chat });

  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => {
      server.close(() => { db.close(); process.exit(0); });
      server.closeIdleConnections();
      setTimeout(() => process.exit(0), 8000).unref(); // Docker waits ten seconds
    });
  }
  server.listen(config.port, () => console.log(`Archive ready on port ${server.address().port}, version ${config.version}`));
}

try { start(); } catch (err) { console.error(err.message); process.exit(1); }
