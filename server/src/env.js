import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** The .env file is read again whenever a run starts, so adding a key needs no restart. */
export function readEnv() { const f = join(ROOT, '.env'); return { ...(existsSync(f) ? parseEnv(readFileSync(f, 'utf8')) : {}), ...Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '')) }; }
