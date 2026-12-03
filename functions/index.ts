import { browserLocale } from '../src/lib/locale.ts';

export function onRequestGet({ request }: { request: Request }) {
  const target = new URL(request.url);
  target.pathname = '/' + browserLocale(request.headers.get('Accept-Language')) + '/';
  return new Response(null, {
    status: 302,
    headers: { Location: target.href, Vary: 'Accept-Language', 'Cache-Control': 'private, no-store' },
  });
}
