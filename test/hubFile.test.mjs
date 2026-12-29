/*
 * hub.json as hooked's `mise run hub-join` writes it (scripts/hub/enroll.js in hookedlabs/hooked,
 * tested there), read back by this extension (server/config.js): the tunnel and direct shapes, the
 * plain-http refusal and the cluster rule of Che workspaces.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { resolveHubConfig, loadHubConfig } from '../server/config.js';
const { installNodeContext } = await import('./context.mjs');
await installNodeContext();

const ALLOW_OFF = { terminal: false, runCommand: false, launch: false, bypassPermissions: false };
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

let dir;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hooked-node-hubfile-')); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('hub.json written by hub-join', () => {
  it('tunnel mode: the token comes from hub-token', () => {
    const tokenFile = path.join(dir, 'hub-token');
    fs.writeFileSync(tokenFile, 'hkn_node-token\n', { mode: 0o600 });
    const file = path.join(dir, 'hub.json');
    fs.writeFileSync(file, JSON.stringify({ nodeId: 'mybox', hubUrl: 'https://hub.example', tokenFile, tunnel: true, localUrl: 'http://127.0.0.1:4123', allow: ALLOW_OFF }));
    expect(loadHubConfig({ file, env: {} })).toEqual({ config: {
      nodeId: 'mybox', hubUrl: 'https://hub.example', token: 'hkn_node-token', mode: 'tunnel', allow: ALLOW_OFF, localUrl: 'http://127.0.0.1:4123',
    } });
  });

  it('--allow launch --drive (a Che workspace): the allow keys it turned on', () => {
    const file = { nodeId: 'che-1', hubUrl: 'https://hub.example', token: 't', tunnel: true, allow: { ...ALLOW_OFF, launch: true } };
    expect(resolveHubConfig({ file, env: {} }).config.allow).toEqual({ ...ALLOW_OFF, launch: true });
  });

  it('direct mode: only the hash of the hub token', () => {
    const file = { nodeId: 'srv', hubUrl: 'https://hub.example', mode: 'direct', tunnel: false, url: 'https://srv.example:4123', hubTokenHash: sha256('hkh_x'), allow: ALLOW_OFF };
    expect(resolveHubConfig({ file, env: {} }).direct).toEqual({ nodeId: 'srv', hubUrl: 'https://hub.example', hubTokenHash: sha256('hkh_x'), allow: ALLOW_OFF });
  });
});

describe('the hub URL rule', () => {
  it('refuses plain http but on a loopback host', () => {
    expect(resolveHubConfig({ file: { hubUrl: 'http://hub.example', token: 't' } }).error).toMatch(/plain http/);
    expect(resolveHubConfig({ file: { hubUrl: 'http://127.0.0.1:4190', token: 't', nodeId: 'n' } }).config).toMatchObject({ hubUrl: 'http://127.0.0.1:4190' });
  });

  it('accepts plain http to a cluster Service with HOOKED_HUB_CLUSTER_HTTP=1 (Che workspaces)', () => {
    const file = { hubUrl: 'http://hooked.ns.svc:4123', token: 't', nodeId: 'che-1' };
    expect(resolveHubConfig({ file }).error).toMatch(/plain http/);
    expect(resolveHubConfig({ file, env: { HOOKED_HUB_CLUSTER_HTTP: '1' } }).config).toMatchObject({ hubUrl: 'http://hooked.ns.svc:4123', nodeId: 'che-1' });
  });
});
