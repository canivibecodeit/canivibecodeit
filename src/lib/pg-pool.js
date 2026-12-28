/* A pg Pool that survives losing a connection (restart, failover, network
   cut). Both the pool, for a client nobody is using, and the client itself,
   while a transaction holds it, then emit 'error', and an 'error' without a
   listener ends the whole Node process. The query under way still fails for
   its caller, and the pool replaces a dead client by itself, so a log line is
   all there is to do: the error's code only, never its message, which can
   name the host. */
export async function openPool(options) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool(options);
  pool.on('error', (err) => console.error(`postgres: idle connection lost (${err?.code || 'no code'})`));
  pool.on('connect', (client) => client.on('error', () => {}));
  return pool;
}
