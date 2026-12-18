import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { onRequestGet } from '../functions/index.ts';

const origin = 'https://soma-consciente.com';
for (const [language, locale] of [
  ['es-AR,en;q=0.8', 'es'],
  ['en-US,es;q=0.7', 'en'],
  ['fr-FR,es;q=0.8,en;q=0.6', 'es'],
  ['es;q=0,en;q=0.5', 'en'],
  ['fr-FR', 'en'],
  [undefined, 'en'],
]) {
  const request = new Request(origin + '/?utm_source=locale-test', {
    headers: language ? { 'Accept-Language': language } : {},
  });
  const response = onRequestGet({ request });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), origin + '/' + locale + '/?utm_source=locale-test');
  assert.equal(response.headers.get('Vary'), 'Accept-Language');
}

const page = path => readFileSync('dist/' + path + '/index.html', 'utf8');
const retreat = '/encuentros/retiro-enero-2027/';
const englishRetreat = page('en' + retreat);
const spanishRetreat = page('es' + retreat);
assert.match(englishRetreat, /<html lang="en"/);
assert.match(englishRetreat, /<title>Retreat in Huerta Grande · January 23–24, 2027 · SOMA CONSCIENTE<\/title>/);
assert.match(englishRetreat, /From USD 400/);
assert.match(englishRetreat, /Installment amounts and the own-tent discount are estimates/);
assert.doesNotMatch(englishRetreat, /\$610\.000|pesos argentinos/);
assert.match(englishRetreat, /data-language-switch[^>]*href="\/es\/encuentros\/retiro-enero-2027\/"/);
assert.match(englishRetreat, /href="\/en\/equipo\/"/);
assert.match(englishRetreat, /src="\/media\/retreat\/reels\/music-en\.vtt" srclang="en"/);
assert.match(englishRetreat, /src="\/media\/retreat\/reels\/retiro-soma-enero-2027-en\.vtt" srclang="en" label="English" default/);
assert.match(englishRetreat, /Reconnect and ground/);
assert.match(englishRetreat, /Rekindle the flame/);
assert.match(englishRetreat, /Explore the session/);
assert.match(spanishRetreat, /\$610\.000/);
assert.match(spanishRetreat, /Desde \$610\.000\. Valores en pesos argentinos\./);
assert.match(spanishRetreat, /src="\/media\/retreat\/reels\/musica\.vtt" srclang="es"/);
assert.match(spanishRetreat, /src="\/media\/retreat\/reels\/retiro-soma-enero-2027\.vtt" srclang="es" label="Español" default/);
assert.match(spanishRetreat, /Reconectar y enraizar/);
assert.match(spanishRetreat, /Reavivar la llama/);
assert.match(spanishRetreat, /href="\/es\/equipo\/"/);
assert.match(page('en'), /og:image" content="https:\/\/soma-consciente\.com\/og\/soma-consciente-en\.png"/);
assert.ok(existsSync('dist/og/soma-consciente-en.png'));
for (const locale of ['en', 'es']) {
  for (const suffix of ['', '/solicitud', '/solicitud/recibida']) {
    const route = locale + '/acompanamiento' + suffix;
    if (suffix && !existsSync('dist/' + route + '/index.html')) continue;
    assert.doesNotMatch(page(route), /circle-price|\b(?:USD|ARS)\s+\d|SOMA confirms the final price before you pay\./,
      'The Circles page should omit pricing in ' + locale);
  }
}
assert.match(page('en/aulas/nicole'), /name="robots" content="noindex"/);
assert.match(page('en/aulas/jasper/musica-medicina/escuchar/que-es-la-musica'), /Listening Beyond Songs/);
for (const locale of ['es', 'en']) {
  for (const legalRoute of ['/politica-de-privacidad', '/terminos-y-condiciones']) {
    const legalPage = page(locale + legalRoute);
    assert.match(legalPage, /<meta name="robots" content="noindex"/);
    assert.doesNotMatch(legalPage, /privacy-draft|terms-draft|privacy-blank|\[(?:completar|to complete)|\b(?:borrador|draft)\b/i);
    if (locale === 'en') {
      assert.match(legalPage, legalRoute.endsWith('privacidad')
        ? /How SOMA Consciente handles data from contact requests/
        : /To request a change or cancellation, use the same channel/);
    }
  }
}
assert.ok(!existsSync('dist/en/mensajes/index.html'), 'The protected inbox must not be exported under a language prefix.');

console.log('PASS: browser locale selection, localized routes, USD and ARS pricing, social tags, learning content, and protected inbox.');
