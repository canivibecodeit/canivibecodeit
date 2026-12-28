/* Views of the house ad and the rec cards (rec_impressions), added up in
   memory and written together a few seconds later: one write per surface and
   day, however many pages were viewed. Clicks are not here; each is written
   as it happens.

   A failed write keeps its counts for the next try, and a normal stop
   (SIGTERM, which every deploy sends) writes what is left first. Only a
   crash loses counts, FLUSH_MS worth at most. */
import { recImpression } from './db.js';

const FLUSH_MS = 5 * 1000;
const STOP_MS = 3 * 1000;

const pending = new Map(); // "src\tday" -> count
let timer = null;
let writing = null;
let watching = false;

export function countView(src) {
  const key = `${src}\t${new Date().toISOString().slice(0, 10)}`;
  pending.set(key, (pending.get(key) ?? 0) + 1);
  soon();
}

function soon() {
  // The counts alone do not keep the process running.
  timer ??= setTimeout(() => void flushViews(), FLUSH_MS).unref();
  if (watching) return;
  watching = true;
  process.once('SIGTERM', stop);
}

// Resolves when everything counted before the call was tried once.
export async function flushViews({ record = recImpression } = {}) {
  while (writing) await writing;
  clearTimeout(timer);
  timer = null;
  writing = write(record).finally(() => (writing = null));
  await writing;
  if (pending.size) soon();
}

async function write(record) {
  let failed = null;
  for (const [key, count] of [...pending]) {
    const [src, day] = key.split('\t');
    try {
      await record(src, day, count);
      // Views that arrived during the write stay for the next one.
      const left = pending.get(key) - count;
      if (left) pending.set(key, left);
      else pending.delete(key);
    } catch (err) {
      failed = err;
    }
  }
  if (failed) console.error(`view count flush failed: ${failed.message}`);
}

// Write, then end by the same signal, as without this handler. A database
// that does not answer gets STOP_MS.
async function stop() {
  await Promise.race([flushViews(), new Promise((r) => setTimeout(r, STOP_MS))]);
  process.kill(process.pid, 'SIGTERM');
}
