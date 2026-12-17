import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Resolve paths relative to this module so .env loading works regardless of
// whether the server is started from the repo root, from server/, via tsx,
// or from the compiled dist/ output.
const moduleDir = path.dirname(fileURLToPath(import.meta.url));

// 1. Workspace root .env (server/src or server/dist -> repo root)
dotenv.config({ path: path.resolve(moduleDir, '../../.env') });
// 2. Optional server-local .env overrides
dotenv.config({ path: path.resolve(moduleDir, '../.env'), override: true });
