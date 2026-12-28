/* What a leaving member put in storage: their uploaded images and the share
   cards drawn for their builds. The keys are read before the account goes (the
   builds go with it), the objects are deleted after it is gone, one by one and
   by exact key. Storage trouble never stops the deletion: what is left over is
   logged. */
import { accountFiles, forgetBuildMedia } from './db.js';
import { shareCardKey } from './builds.js';
import { r2Configured, r2Delete } from './r2.js';

const AT_ONCE = 20;

export async function accountFileKeys(userId) {
  const { mediaKeys, buildIds } = await accountFiles(userId);
  return [...new Set([...mediaKeys, ...buildIds.map(shareCardKey)])];
}

// Never throws: by now the account no longer exists. An upload may have landed
// since the keys were read, so the upload records are read once more.
export async function deleteAccountFiles(userId, known) {
  let keys = known;
  try {
    keys = [...new Set([...known, ...(await accountFileKeys(userId))])];
  } catch (err) {
    console.error(`account delete: upload records not read again: ${err?.message || err}`);
  }
  let left = keys;
  let reason = 'storage is not set up';
  if (r2Configured()) {
    left = [];
    for (let i = 0; i < keys.length; i += AT_ONCE) {
      const batch = keys.slice(i, i + AT_ONCE);
      const results = await Promise.allSettled(batch.map((key) => r2Delete(key)));
      const bad = batch.filter((_, j) => results[j].status === 'rejected');
      left.push(...bad);
      reason = results.find((r) => r.status === 'rejected')?.reason?.message ?? reason;
      if (bad.length === batch.length) {
        // Storage is down: do not hold the visitor up for the rest.
        left.push(...keys.slice(i + AT_ONCE));
        break;
      }
    }
  }
  if (left.length) {
    console.error(`account delete: ${left.length} of ${keys.length} files left in storage (${reason}): ${left.join(' ')}`);
  }
  try {
    await forgetBuildMedia(userId);
  } catch (err) {
    console.error(`account delete: upload records not removed: ${err?.message || err}`);
  }
}
