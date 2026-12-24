// Runs Vite in-process so the parent script can stop it cleanly on Windows as well.
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
const s = await createServer({ configFile: fileURLToPath(new URL('./vite.config.js', import.meta.url)) }); await s.listen(); s.printUrls();
const stop = async () => { await s.close(); process.exit(0); }; process.on('message', (m) => { if (m === 'shutdown') stop(); }); process.on('SIGINT', stop); process.on('SIGTERM', stop);
