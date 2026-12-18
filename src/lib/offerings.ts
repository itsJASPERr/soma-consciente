import catalog from '../content/participar/ofertas.json' with { type: 'json' };

export type Offering = (typeof catalog.offers)[number];

export const offerings = catalog.offers;
export const offeringIntro = catalog.intro;
export const circleOffering = offerings.find(offer => offer.slug === 'circulos');
export const retreatOffering = offerings.find(offer => offer.slug === 'encuentro-enero');

const januaryRetreatDates = {
  slug: 'encuentro-enero',
  pageSlug: 'retiro-enero-2027',
  startDate: '2027-01-23',
  endDate: '2027-01-24',
  language: 'Español',
};

export const retreatEditions = retreatOffering
  ? (retreatOffering.dates?.length ? retreatOffering.dates : [retreatOffering])
      .map(date => {
        const edition = { ...retreatOffering, ...januaryRetreatDates, ...date };
        return { ...edition, href: '/encuentros/' + edition.pageSlug + '/' };
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
  : [];

const retreatLocalDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Cordoba', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export const upcomingRetreatEditions = retreatEditions.filter(edition => edition.startDate >= retreatLocalDate);
export const nextRetreat = upcomingRetreatEditions.at(0);
export const retreatEntryPath = nextRetreat?.href ?? '/encuentros/';

export function offeringUrl(offer: Offering) {
  const href = offer.url?.trim();
  if (!href) return undefined;
  if (href.startsWith('/') && !href.startsWith('//') && !href.includes('\\')) return href;
  try {
    const url = new URL(href);
    return url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const circleUrl = circleOffering ? offeringUrl(circleOffering) : undefined;
export const yaninaWhatsApp = circleUrl?.match(/^https:\/\/wa\.me\/\d+(?=[?#]|$)/)?.[0];
