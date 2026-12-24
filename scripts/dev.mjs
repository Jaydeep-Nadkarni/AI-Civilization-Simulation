#!/usr/bin/env node
// Starts the API server and the web client together and stops both on Ctrl+C.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'); const children = [];
const start = (name, args, cwd) => { const c = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }); c.on('exit', (code) => { if (!stopping) { console.error(`${name} stopped (${code})`); stop(code ?? 1); } }); children.push(c); return c; };
let stopping = false; const stop = (code = 0) => { if (stopping) return; stopping = true; for (const c of children) { if (c.connected) c.send('shutdown'); setTimeout(() => c.kill(), 9000).unref(); } const wait = setInterval(() => { if (children.every((c) => c.exitCode !== null || c.signalCode)) { clearInterval(wait); process.exit(code); } }, 100); };
start('server', ['server/src/index.js'], root); start('web', ['vite.run.mjs'], join(root, 'web'));
process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
