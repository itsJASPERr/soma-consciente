import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import Zernio, { ZernioApiError } from '@zernio/node';

const usage = `pnpm run zernio:accounts
pnpm run zernio:draft --account <id> --caption-file <path> --media-url <https-url>

Use repeated --media-url flags for an image carousel, in display order.
Use one MP4 or MOV URL for a Reel. The command always saves a draft.`;

class CommandError extends Error {}

function clientFromEnvironment() {
  const apiKey = process.env.ZERNIO_API_KEY?.trim();
  if (!apiKey) throw new CommandError('Set ZERNIO_API_KEY in the environment or .env.zernio.local.');
  return new Zernio({ apiKey, timeout: 15_000 });
}

function mediaItem(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new CommandError('Each --media-url must be a public HTTPS URL.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new CommandError('Each --media-url must be a public HTTPS URL without credentials or a fragment.');
  }
  const extension = extname(url.pathname).toLowerCase();
  if (['.jpg', '.jpeg', '.png'].includes(extension)) return { type: 'image', url: url.href };
  if (['.mp4', '.mov'].includes(extension)) return { type: 'video', url: url.href };
  throw new CommandError('Use a JPEG, PNG, MP4 or MOV media URL.');
}

function apiError(status, action) {
  const detail = status === 401 || status === 403 ? ' Check the key and its permissions.' : '';
  // SDK errors may include provider payloads and request details.
  return new CommandError('Zernio could not ' + action + ' (HTTP ' + status + ').' + detail);
}

async function requestZernio(action, request) {
  try {
    const result = await request();
    if (!result.response.ok) throw apiError(result.response.status, action);
    return result.data;
  } catch (error) {
    if (error instanceof ZernioApiError) throw apiError(error.statusCode, action);
    if (error instanceof CommandError) throw error;
    throw new CommandError('Zernio did not confirm the request to ' + action + '. Check the dashboard before retrying a draft.');
  }
}

export async function runZernio([command, ...args], createClient = clientFromEnvironment) {
  if (command === '--help' || args.includes('--help')) return usage;
  if (command === 'accounts' && args.length === 0) {
    const client = createClient();
    const accounts = [];
    const seenCursors = new Set();
    let cursor;
    do {
      const data = await requestZernio('list connected accounts', () =>
        client.accounts.listAccounts({ query: { limit: 100, cursor } }));
      if (!Array.isArray(data?.accounts)) throw new CommandError('Zernio returned an invalid account list.');
      for (const account of data.accounts) {
        accounts.push({
          id: account._id,
          platform: account.platform,
          username: account.username,
          active: account.isActive,
          needsReconnection: account.needsReconnection === true,
        });
      }
      cursor = data.pagination?.nextCursor;
      if (cursor && seenCursors.has(cursor)) throw new CommandError('Zernio repeated an account-list cursor.');
      if (cursor) seenCursors.add(cursor);
    } while (cursor);
    return accounts;
  }

  if (command !== 'draft') throw new CommandError(usage);
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        account: { type: 'string' },
        'caption-file': { type: 'string' },
        'media-url': { type: 'string', multiple: true },
      },
    }));
  } catch {
    throw new CommandError(usage);
  }
  const accountId = values.account?.trim();
  if (!accountId || !values['caption-file'] || !values['media-url']?.length) throw new CommandError(usage);
  const mediaItems = values['media-url'].map(mediaItem);
  if (mediaItems.length > 10 || (mediaItems.length > 1 && mediaItems.some(item => item.type === 'video'))) {
    throw new CommandError('Choose one video or up to ten images.');
  }
  let content;
  try {
    content = (await readFile(values['caption-file'], 'utf8')).trim();
  } catch {
    throw new CommandError('The caption file could not be read as UTF-8 text.');
  }
  if (!content || [...content].length > 2200) {
    throw new CommandError('The caption must contain between 1 and 2,200 characters.');
  }
  const body = {
    content,
    platforms: [{ platform: 'instagram', accountId }],
    mediaItems,
    isDraft: true,
    publishNow: false,
  };
  const idempotencyKey = 'soma-draft-' + createHash('sha256').update(JSON.stringify(body)).digest('hex');
  const client = createClient();
  const data = await requestZernio('save the Instagram draft', () =>
    client.posts.createPost({ body, headers: { 'Idempotency-Key': idempotencyKey } }));
  const draft = data?.post;
  if (!draft?._id || draft.status !== 'draft') {
    throw new CommandError('Zernio did not confirm the draft. Check the Zernio dashboard before retrying.');
  }
  return { id: draft._id, status: draft.status };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await runZernio(process.argv.slice(2));
    console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error instanceof CommandError ? error.message
      : 'Zernio did not confirm the request. For drafts, check the dashboard before retrying.');
    process.exitCode = 1;
  }
}
