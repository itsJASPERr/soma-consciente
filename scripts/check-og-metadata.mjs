/**
 * Verify social link previews in actual exported pages (not just source code).
 * Catch missing assets, incorrect dimensions, relative URLs and generic titles.
 */
import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import sharp from 'sharp';
import {socialWidth, socialHeight, socialPhotoPath, retreatCoverPath} from '../src/lib/social-covers.mjs';

const site='https://soma-consciente.com';
const defaultCover='/og/soma-consciente.png';
const imageFile=join('dist','og','soma-consciente.png');
assert.ok(existsSync(imageFile),'OG image not included in the build output');
const png=readFileSync(imageFile);
assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a','OG preview is not a PNG');
assert.equal(png.readUInt32BE(16),1200,'OG image width must be 1200px');
assert.equal(png.readUInt32BE(20),630,'OG image height must be 630px');
assert.ok(png.length>15000,'OG image is unexpectedly small or empty');

function findMeta(html,key){
  const tags=html.match(/<meta\s+[^>]*>/g)||[];
  const exact=tags.filter(tag=>tag.includes('property="'+key+'"')||tag.includes('name="'+key+'"'));
  assert.equal(exact.length,1,'Expected exactly one '+key+' tag');
  const match=exact[0].match(/content="([^"]*)"/);
  assert.ok(match,'Missing content in '+key);
  return match[1];
}
const routes=[
  ['', 'SOMA Consciente · La consciencia se vive'],
  ['aulas/', 'Las cuatro Aulas de SOMA'],
  ['aulas/jasper/', 'Música, círculos e integración'],
  ['aulas/yanina/bienestar-integral/', 'Bienestar integral'],
  ['encuentros/', 'Retiros SOMA en Huerta Grande', socialPhotoPath('retreats')],
  ['encuentros/retiro-enero-2027/', 'Retiro SOMA · 23 y 24 de enero de 2027 · Huerta Grande', retreatCoverPath('es', 'retiro-enero-2027')],
  ['encuentros/retiro-febrero-2027/', 'Retiro SOMA · 15 y 16 de febrero de 2027 · Huerta Grande', retreatCoverPath('es', 'retiro-febrero-2027')],
  ['acompanamiento/', 'Círculo de integración online', socialPhotoPath('integration-circle')],
  ['equipo/', 'Conocé al equipo de SOMA Consciente', socialPhotoPath('team')],
  ['enfoque/', 'Conocer, sentir, integrar', socialPhotoPath('cordoba-landscape')],
  ['nucleo/', 'El Núcleo · Donde las prácticas se encuentran', socialPhotoPath('cordoba-landscape')],
  ['biblioteca/', 'Biblioteca', socialPhotoPath('presence-practice')],
  ['biblioteca/primeros-pasos-meditacion/', 'Meditación', socialPhotoPath('meditation')],
  ['biblioteca/diario-de-integracion/', 'Diario', socialPhotoPath('integration-journal')],
  ['aulas/jasper/musica-medicina/escuchar/que-es-la-musica/', 'música']
];
for (const [relative,title,cover=defaultCover] of routes){
  const expectedImage=site+cover;
  assert.ok(existsSync(join('dist',cover)), 'Missing social image '+cover);
  const file=join('dist',relative,'index.html');
  assert.ok(existsSync(file),'Missing rendered page '+relative);
  const html=readFileSync(file,'utf8');
  const pageUrl=site+'/'+relative;
  assert.equal(findMeta(html,'og:url'),pageUrl,'Incorrect OG canonical URL');
  assert.equal(findMeta(html,'og:image'),expectedImage,'Invalid social image URL');
  assert.equal(findMeta(html,'og:image:secure_url'),expectedImage);
  const mimeTypes = { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg' };
  assert.equal(findMeta(html,'og:image:type'), mimeTypes[cover.split('.').pop()]);
  if (cover === defaultCover) {
    assert.equal(findMeta(html,'og:image:width'),'1200');
    assert.equal(findMeta(html,'og:image:height'),'630');
  }
  assert.equal(findMeta(html,'og:locale'),'es_AR');
  assert.equal(findMeta(html,'twitter:card'),'summary_large_image');
  assert.equal(findMeta(html,'twitter:image'),expectedImage);
  assert.equal(findMeta(html,'twitter:title'),findMeta(html,'og:title'));
  assert.equal(findMeta(html,'twitter:description'),findMeta(html,'og:description'));
  assert.equal(findMeta(html,'twitter:image:alt'),findMeta(html,'og:image:alt'));
  assert.ok(findMeta(html,'og:title').toLowerCase().includes(title.toLowerCase()),
    'Unexpected og:title for '+relative);
  assert.ok(findMeta(html,'og:description').length>=40,'Short or missing OG description');
  assert.ok(findMeta(html,'og:image:alt').length>20,'Missing image alt');
  if (relative === '') {
    assert.match(html, /<title>SOMA CONSCIENTE · Retiros de bienestar en Córdoba<\/title>/);
    assert.notEqual(findMeta(html,'description'),findMeta(html,'og:description'));
  }
  console.log('✓ OG metadata '+pageUrl);
}
const englishDefault = '/og/soma-consciente-en.png';
const localizedPages = [...readFileSync('dist/sitemap-0.xml', 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(match => new URL(match[1]))
  .filter(url => /^\/(en|es)\//.test(url.pathname));
assert.ok(localizedPages.some(page => page.pathname.startsWith('/en/')), 'No English pages in the sitemap');
assert.ok(localizedPages.some(page => page.pathname.startsWith('/es/')), 'No Spanish pages in the sitemap');
const images = new Map();
for (const { pathname } of localizedPages) {
  const [, locale, section, slug] = pathname.split('/');
  const html = readFileSync(join('dist', pathname, 'index.html'), 'utf8');
  const metadata = key => findMeta(html, key);
  const cover = new URL(metadata('og:image'));
  assert.equal(cover.origin, site, pathname + ' OG image origin');
  assert.equal(metadata('og:url'), site + pathname);
  assert.equal(metadata('og:locale'), locale === 'en' ? 'en_US' : 'es_AR');
  assert.equal(metadata('og:locale:alternate'), locale === 'en' ? 'es_AR' : 'en_US');
  assert.match(metadata('og:type'), /^(website|article)$/);
  assert.equal(metadata('og:image:secure_url'), cover.href);
  assert.equal(metadata('og:image:width'), String(socialWidth));
  assert.equal(metadata('og:image:height'), String(socialHeight));
  assert.equal(metadata('twitter:card'), 'summary_large_image');
  for (const key of ['title', 'description', 'image', 'image:alt']) {
    assert.equal(metadata('twitter:' + key), metadata('og:' + key));
  }
  assert.ok(metadata('og:title').trim().length > 12, pathname + ' social title');
  assert.ok(metadata('og:description').trim().length >= 40, pathname + ' social description');
  assert.ok(metadata('og:image:alt').trim().length > 20, pathname + ' image alt text');
  images.set(cover.pathname, metadata('og:image:type'));

  if (pathname === '/en/') {
    assert.match(html, /<title>Wellness Retreats in Córdoba, Argentina · SOMA Consciente<\/title>/);
    assert.equal(metadata('og:title'), 'SOMA Consciente · Four Paths, One Shared Purpose');
    assert.equal(cover.pathname, englishDefault);
  }
  if (pathname === '/es/') assert.equal(cover.pathname, defaultCover);
  if (section === 'acompanamiento') assert.equal(cover.pathname, socialPhotoPath('integration-circle'));
  if (section === 'biblioteca' && !slug) assert.equal(cover.pathname, socialPhotoPath('presence-practice'));
  if (section === 'encuentros' && slug.startsWith('retiro-')) {
    const january = slug.includes('enero');
    const month = locale === 'en' ? (january ? 'January' : 'February') : (january ? 'enero' : 'febrero');
    assert.match(metadata('og:title'), new RegExp(month));
    assert.equal(cover.pathname, retreatCoverPath(locale, slug));
    assert.match(metadata('og:image:alt'), new RegExp(month));
  }
}
for (const [path, mime] of images) {
  const size = await sharp(join('dist', path)).metadata();
  assert.equal(size.width, socialWidth, path + ' actual width');
  assert.equal(size.height, socialHeight, path + ' actual height');
  assert.equal(mime, 'image/' + size.format, path + ' actual format');
}
console.log('PASS: ' + localizedPages.length + ' bilingual social previews with ' + images.size +
  ' verified 1200×630 images.');
