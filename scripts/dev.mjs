#!/usr/bin/env node
// Starts the API server and the web client together and stops both on Ctrl+C.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'); const children = [];
// A PORT inherited from the caller means the page the caller will open, which is the web client. The API takes its port from .env.
const file = join(root, '.env'); const own = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}; const API = process.env.API_PORT || own.PORT || '4310'; const WEB = process.env.WEB_PORT || process.env.PORT || '5310';
const start = (name, args, cwd) => { const c = spawn(process.execPath, args, { cwd, env: { ...process.env, PORT: API, WEB_PORT: WEB }, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }); c.on('exit', (code) => { if (!stopping) { console.error(`${name} stopped (${code})`); stop(code ?? 1); } }); children.push(c); return c; };
let stopping = false; const stop = (code = 0) => { if (stopping) return; stopping = true; for (const c of children) { if (c.connected) c.send('shutdown'); setTimeout(() => c.kill(), 9000).unref(); } const wait = setInterval(() => { if (children.every((c) => c.exitCode !== null || c.signalCode)) { clearInterval(wait); process.exit(code); } }, 100); };
start('server', ['server/src/index.js'], root); start('web', ['vite.run.mjs'], join(root, 'web'));
process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
