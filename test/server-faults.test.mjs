/* What a fault may do to the site: a lost database connection must not end
   the process (lib/pg-pool.js). Run: npm test */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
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
