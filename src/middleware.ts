import { defineMiddleware } from 'astro:middleware';
import { localizeHtml } from '../scripts/localize-html.mjs';
import { browserLocale, urlLocale } from './lib/locale';
import translations from './translations/en.json';

const english: Record<string, string> = translations;

export const onRequest = defineMiddleware(async (context, next) => {
  if (import.meta.env.DEV && context.url.pathname === '/') {
    const language = browserLocale(context.request.headers.get('Accept-Language'));
    return context.redirect('/' + language + '/' + context.url.search, 302);
  }
  const response = await next();
  const locale = urlLocale(context.url.pathname);
  if (!locale || !response.headers.get('Content-Type')?.includes('text/html')) return response;
  const headers = new Headers(response.headers);
  headers.delete('Content-Length');
  const translate = (key: string) => Object.hasOwn(english, key) ? english[key] : undefined;
  return new Response(localizeHtml(await response.text(), locale, translate, context.site?.origin), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});
