// Runs before each test file: a hooked checkout is there, and hooked's data folder is a fresh
// temporary one unless the file sets its own (hooked reads its paths once, at import).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (!fs.existsSync(path.join(process.env.HOOKED_CHECKOUT, 'server', 'extensions.js'))) {
  throw new Error(`no hooked checkout at ${process.env.HOOKED_CHECKOUT} (set HOOKED_CHECKOUT)`);
}
process.env.HOOKED_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hooked-ext-node-test-'));
