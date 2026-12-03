import assert from 'node:assert/strict';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import Zernio from '@zernio/node';
import { runZernio } from './zernio.mjs';

function usingFakeApi(handle) {
  return () => new Zernio({
    apiKey: 'fixture-key',
    fetch: async (input, init) => {
      const request = new Request(input, init);
      assert.equal(new URL(request.url).origin, 'https://zernio.com');
      assert.equal(request.headers.get('Authorization'), 'Bearer fixture-key');
      return handle(request);
    },
  });
}

test('lists connected accounts and follows the Zernio cursor', async () => {
  const seen = [];
  const result = await runZernio(['accounts'], usingFakeApi(request => {
    const url = new URL(request.url);
    assert.equal(request.method, 'GET');
    assert.equal(url.pathname, '/api/v1/accounts');
    const cursor = url.searchParams.get('cursor');
    seen.push(cursor);
    return Response.json(cursor ? { accounts: [] } : {
      accounts: [{ _id: 'account', platform: 'instagram', username: 'soma', isActive: true, accessToken: 'private' }],
      pagination: { nextCursor: 'next-page' },
    });
  }));
  assert.deepEqual(seen, [null, 'next-page']);
  assert.deepEqual(result, [{ id: 'account', platform: 'instagram', username: 'soma', active: true, needsReconnection: false }]);
});

test('sends a draft-only Instagram request and keeps the retry key stable', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'soma-zernio-'));
  const caption = join(temp, 'caption.txt');
  t.after(async () => {
    await rm(caption, { force: true });
    await rmdir(temp);
  });
  await writeFile(caption, 'Nos vemos en Casa Sabia.\n');
  const media = ['https://soma-consciente.com/first.jpg', 'https://soma-consciente.com/second.png'];
  const args = ['draft', '--account', 'account', '--caption-file', caption, '--media-url', media[0], '--media-url', media[1]];
  const keys = [];
  const create = usingFakeApi(async request => {
    assert.equal(request.method, 'POST');
    assert.equal(new URL(request.url).pathname, '/api/v1/posts');
    keys.push(request.headers.get('Idempotency-Key'));
    assert.deepEqual(await request.json(), {
      content: 'Nos vemos en Casa Sabia.',
      platforms: [{ platform: 'instagram', accountId: 'account' }],
      mediaItems: media.map(url => ({ type: 'image', url })),
      isDraft: true,
      publishNow: false,
    });
    return Response.json({ post: { _id: 'draft-id', status: 'draft' } }, { status: 201 });
  });
  assert.deepEqual(await runZernio(args, create), { id: 'draft-id', status: 'draft' });
  await runZernio(args, create);
  assert.match(keys[0], /^soma-draft-[a-f\d]{64}$/);
  assert.equal(keys[1], keys[0]);
  await assert.rejects(runZernio([...args, '--publish-now'], create), /saves a draft/);
  await assert.rejects(runZernio([...args, '--media-url', 'https://soma-consciente.com/reel.mp4'], create), /one video or up to ten images/);
});

test('reports authentication failures without provider response contents', async () => {
  const create = usingFakeApi(() => Response.json({ error: 'sensitive provider details' }, { status: 403 }));
  await assert.rejects(runZernio(['accounts'], create), {
    message: 'Zernio could not list connected accounts (HTTP 403). Check the key and its permissions.',
  });
});
