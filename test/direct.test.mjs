/*
 * Direct mode on the node (optional): hub.json's direct config, the hub verifier and the rules it
 * holds the hub to (filter.js through the principal's `check`). hooked's guard runs that check
 * (its test/auth.test.mjs); hooked's `hub-join --direct` writes the hub.json (test/hubEnroll.test.mjs).
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { createHubVerifier } from '../server/direct.js';
import { resolveHubConfig } from '../server/config.js';
const { installNodeContext } = await import('./context.mjs');
const CTX = await installNodeContext();

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const HUB_TOKEN = 'hkh_' + 'z'.repeat(43);
const ALLOW_OFF = { terminal: false, runCommand: false, launch: false, bypassPermissions: false };

const event = (method = 'GET', body) => {
  const init = { method, headers: { authorization: `Bearer ${HUB_TOKEN}` } };
  if (body !== undefined) { init.body = body; init.headers['content-type'] = 'application/json'; }
  return { request: new Request('http://node.test/api/x', init), url: new URL('http://node.test/api/x') };
};

describe('hub.json in direct mode', () => {
  const file = { nodeId: 'srv', hubUrl: 'https://hub.example/', tokenFile: '/nonexistent', mode: 'direct', tunnel: false, hubTokenHash: sha256(HUB_TOKEN), allow: { terminal: true } };

  it('resolves to a direct config (no token file needed: nothing is dialled)', () => {
    expect(resolveHubConfig({ file, env: {} })).toEqual({ direct: {
      nodeId: 'srv', hubUrl: 'https://hub.example', hubTokenHash: sha256(HUB_TOKEN), allow: { ...ALLOW_OFF, terminal: true },
    } });
    expect(resolveHubConfig({ file: { ...file, mode: undefined }, env: {} }).direct).toBeTruthy(); // tunnel: false alone
  });

  it('stays idle without a hubTokenHash, and a tunnel config is unchanged', () => {
    expect(resolveHubConfig({ file: { ...file, hubTokenHash: undefined }, env: {} }).idle).toMatch(/direct/);
    expect(resolveHubConfig({ file: { nodeId: 'srv', hubUrl: 'https://hub.example', token: 'hkn_x' }, env: {} }).config.mode).toBe('tunnel');
    expect(resolveHubConfig({ file, env: { HOOKED_NODE_MODE: 'tunnel' } }).error).toMatch(/token file/);
  });
});

describe('the hub verifier and its rules', () => {
  const cfg = (allow = {}) => ({ hubUrl: 'https://hub.example', hubTokenHash: sha256(HUB_TOKEN), allow: { ...ALLOW_OFF, ...allow } });

  it('recognises the hub token only, and makes it a hub principal', async () => {
    let calls = 0;
    const v = createHubVerifier(cfg(), { onCall: () => { calls++; } });
    expect(await v('hkh_other', event())).toBeNull();
    expect(await v('', event())).toBeNull();
    const p = await v(HUB_TOKEN, event());
    expect(p).toMatchObject({ kind: 'hub', id: 'https://hub.example', scopes: ['read', 'drive'] });
    expect(typeof p.check).toBe('function');
    expect(calls).toBe(1);
  });

  it('applies the tunnel rules: /api only, no auth/tunnel paths, allow.*, writes need the node\'s drive flag', async () => {
    let drive = false;
    const p = await createHubVerifier(cfg(), { driveOn: () => drive })(HUB_TOKEN, event());
    expect(p.check('GET', '/api/sessions')).toBeNull();
    expect(p.check('GET', '/api/node/info')).toBeNull();
    expect(p.check('GET', '/')).toMatchObject({ status: 403 });
    expect(p.check('GET', '/api/auth/tokens')).toMatchObject({ status: 403 });
    expect(p.check('GET', '/api/hub/tunnel')).toMatchObject({ status: 403 });
    expect(p.check('GET', '/api/terminal')).toMatchObject({ status: 403, error: expect.stringMatching(/terminal/) });
    expect(p.check('GET', '/api/terminal-ws')).toMatchObject({ status: 403 });
    expect(p.check('POST', '/api/reply')).toMatchObject({ status: 403, error: expect.stringMatching(/multiMachineDrive/) });
    drive = true; // read on every request
    expect(p.check('POST', '/api/reply')).toBeNull();
    expect(p.check('POST', '/api/launch')).toMatchObject({ status: 403, error: expect.stringMatching(/launch/) });
  });

  it('opens the terminal when allowed', async () => {
    const p = await createHubVerifier(cfg({ terminal: true }))(HUB_TOKEN, event());
    expect(p.check('GET', '/api/terminal')).toBeNull();
  });

  it('refuses a write body asking for bypassPermissions unless allowed, and leaves the body readable', async () => {
    const body = JSON.stringify({ permissionMode: 'bypassPermissions' });
    const e = event('POST', body);
    const p = await createHubVerifier(cfg(), { driveOn: () => true })(HUB_TOKEN, e);
    expect(p.check('POST', '/api/mode')).toMatchObject({ status: 403, error: expect.stringMatching(/bypassPermissions/) });
    expect(await e.request.text()).toBe(body); // the route still reads it
    const ok = await createHubVerifier(cfg({ bypassPermissions: true }), { driveOn: () => true })(HUB_TOKEN, event('POST', body));
    expect(ok.check('POST', '/api/mode')).toBeNull();
    const plain = await createHubVerifier(cfg(), { driveOn: () => true })(HUB_TOKEN, event('POST', '{"permissionMode":"default"}'));
    expect(plain.check('POST', '/api/mode')).toBeNull();
  });

  it('checks every write body, even with bypass allowed: no Claude upgrade through /api/claude', async () => {
    const at = (pathname, body) => ({
      request: new Request(`http://node.test${pathname}`, { method: 'POST', headers: { authorization: `Bearer ${HUB_TOKEN}`, 'content-type': 'application/json' }, body }),
      url: new URL(`http://node.test${pathname}`),
    });
    const all = cfg({ bypassPermissions: true, terminal: true, runCommand: true, launch: true });
    const upgrade = await createHubVerifier(all, { driveOn: () => true })(HUB_TOKEN, at('/api/claude', '{"action":"upgrade"}'));
    expect(upgrade.check('POST', '/api/claude')).toMatchObject({ status: 403, error: expect.stringMatching(/restart or move/) });
    const restart = await createHubVerifier(all, { driveOn: () => true })(HUB_TOKEN, at('/api/claude', '{"action":"restart","id":"s"}'));
    expect(restart.check('POST', '/api/claude')).toBeNull();
  });
});
