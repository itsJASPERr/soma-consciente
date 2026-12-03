import { ELEMENT_NODE, TEXT_NODE, parse, renderSync, walkSync } from 'ultrahtml';

const copyAttributes = new Set([
  'alt', 'aria-label', 'data-retreat-date', 'data-signup-action', 'data-signup-follow-up', 'data-signup-intro',
  'data-signup-title', 'placeholder', 'title',
]);
const copyMetadata = /^(description|og:(title|description|image:alt)|twitter:(title|description|image:alt))$/;
const linkAttributes = ['href', 'data-request-url', 'data-waitlist-return'];
const pagePath = /^\/(?:$|(?:aulas|biblioteca|equipo|enfoque|nucleo|encuentros|acompanamiento|programa-online|terminos-y-condiciones|politica-de-privacidad)(?:\/|$))/;
const structuredCopy = new Set(['description', 'name']);
const ignoredText = new Set(['script', 'style', 'svg', 'code', 'iframe', 'noscript']);
const entity = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, value) => {
    if (!value.startsWith('#')) return entity[value] ?? match;
    return String.fromCodePoint(value[1].toLowerCase() === 'x' ? parseInt(value.slice(2), 16) : Number(value.slice(1)));
  });
}

function encode(text) {
  return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function rewritePath(value, locale) {
  if (value.startsWith('//') || !pagePath.test(value.split(/[?#]/, 1)[0])) return value;
  return '/' + locale + value;
}

function inExcludedElement(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ignoredText.has(parent.name) || parent.attributes?.['data-notranslate'] !== undefined) return true;
  }
  return false;
}

export function localizeHtml(html, locale, lookup, origin = 'https://soma-consciente.com') {
  const document = parse(html);
  const t = value => {
    const key = value.trim();
    if (!key || !/\p{L}/u.test(key)) return value;
    const english = lookup(decode(key));
    return english === undefined ? value : value.replace(key, () => encode(english));
  };
  const localUrl = value => {
    if (value.startsWith(origin + '/')) return origin + rewritePath(value.slice(origin.length), locale);
    return rewritePath(value, locale);
  };
  const structured = (value, key) => {
    if (Array.isArray(value)) return value.map(item => structured(item, key));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, structured(item, name)]));
    }
    if (typeof value !== 'string') return value;
    if (key === 'url' || key === 'item') return localUrl(value);
    if (key === 'inLanguage' && locale === 'en') return 'en';
    return locale === 'en' && structuredCopy.has(key) ? lookup(value) ?? value : value;
  };

  walkSync(document, node => {
    if (node.type === TEXT_NODE && locale === 'en' && !inExcludedElement(node)) {
      node.value = t(node.value);
    }
    if (node.type !== ELEMENT_NODE) return;
    const attrs = node.attributes;
    if (node.name === 'script' && attrs.type === 'application/ld+json') {
      for (const child of node.children) {
        child.value = JSON.stringify(structured(JSON.parse(child.value))).replace(/</g, '\\u003c');
      }
    }
    for (const name of [...linkAttributes, 'data-url']) {
      const value = attrs[name];
      if (!value || (name === 'href' && node.name !== 'a' && node.name !== 'area')) continue;
      attrs[name] = localUrl(value);
      if (locale !== 'en' || !value.startsWith('https://wa.me/')) continue;
      const url = new URL(decode(value));
      const message = url.searchParams.get('text');
      if (!message) continue;
      const english = lookup(message);
      if (english) {
        url.searchParams.set('text', english);
        attrs[name] = encode(url.href);
      }
    }
    if (locale !== 'en' || inExcludedElement(node)) return;
    for (const name of Object.keys(attrs)) {
      if (copyAttributes.has(name)) attrs[name] = t(attrs[name]);
    }
    if (node.name === 'meta' && copyMetadata.test(attrs.name ?? attrs.property ?? '') && attrs.content) {
      attrs.content = t(attrs.content);
    }
  });
  return renderSync(document);
}
