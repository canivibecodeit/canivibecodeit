/* What a fault may do to the site: a lost database connection must not end
   the process (lib/pg-pool.js), and the page served for a crash must have
   nothing in it that can crash as well. Run: npm test */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { openPool } from '../src/lib/pg-pool.js';

test('a dropped connection is one log line without connection details, not a crash', async () => {
  const pool = await openPool({ connectionString: 'postgres://user:pass@db.invalid:5432/app', max: 1 });
  const lines = [];
  const realError = console.error;
  console.error = (...args) => lines.push(args.join(' '));
  try {
    pool.emit('error', Object.assign(new Error('connect ECONNREFUSED db.invalid:5432'), { code: '57P01' }));
    // A client held by a transaction reports its own loss.
    const client = new EventEmitter();
    pool.emit('connect', client);
    client.emit('error', new Error('Connection terminated unexpectedly'));
  } finally {
    console.error = realError;
  }
  assert.deepEqual(lines, ['postgres: idle connection lost (57P01)']);
  await pool.end();
});

test('the 500 page reads nothing: no layout, no database, no request data', () => {
  const src = readFileSync(new URL('../src/pages/500.astro', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/^import .*?'([^']+)';$/gm)].map((m) => m[1]);
  assert.deepEqual(imports, [
    '@fontsource-variable/space-grotesk', '@fontsource-variable/jetbrains-mono', '../styles/global.css', '../lib/csp.js',
  ]);
  assert.doesNotMatch(src, /\bawait\b|Astro\.(url|request|locals|props|cookies)/);
});
