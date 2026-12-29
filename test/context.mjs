// A real extension context for the tests (hooked's server/ext/context.js), installed the way start() does.
// HOOKED_DATA_DIR is set before (hooked's paths are read once): the test file's own, else the fresh
// one of test/setup.mjs. `over` replaces names, e.g. principalOf to fake the guard.
export async function installNodeContext(over = {}) {
  const { buildContext } = await import('@hooked/server/ext/context.js');
  const { useNodeContext } = await import('../server/core.js');
  const ctx = { ...buildContext({ id: 'node', service: false }), ...over };
  useNodeContext(ctx);
  return ctx;
}
