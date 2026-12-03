import { globSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const pagesRoot = new URL('../src/pages/', import.meta.url);
const privateRoutes = new Set(['/404', '/mensajes']);

export default function localizedRoutes() {
  return {
    name: 'soma-localized-routes',
    hooks: {
      'astro:config:setup': ({ injectRoute }) => {
        for (const entry of globSync('**/*.astro', { cwd: fileURLToPath(pagesRoot) })) {
          const route = ('/' + entry.replaceAll('\\', '/').replace(/\.astro$/, '')).replace(/\/index$/, '');
          if (privateRoutes.has(route)) continue;
          for (const locale of ['es', 'en']) {
            injectRoute({ pattern: '/' + locale + route, entrypoint: fileURLToPath(new URL(entry.replaceAll('\\', '/'), pagesRoot)) });
          }
        }
      },
      'astro:build:done': async ({ dir, pages }) => {
        const redirects = pages.map(({ pathname }) => pathname)
          .filter(pathname => pathname.startsWith('es/') && pathname !== 'es/')
          .map(pathname => '/' + pathname.slice(3) + ' /' + pathname + ' 301');
        if (redirects.length) await appendFile(new URL('_redirects', dir), redirects.join('\n') + '\n');
      },
    },
  };
}
