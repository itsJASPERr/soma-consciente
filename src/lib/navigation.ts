import { retreatCta } from './analytics';
import { nextRetreat, retreatEntryPath } from './offerings';

type Link = { href: string; label: string };
type NavigationGroup = Link & { children: readonly Link[] };

export const retreatNavTracking = nextRetreat
  ? retreatCta('details', 'site_header', nextRetreat.pageSlug)
  : retreatCta('listing', 'site_header');

export function navigationCurrent(href: string, currentPath: string) {
  const page = href.split('#')[0];
  if (currentPath === page) return 'page';
  if (page === retreatEntryPath && currentPath.startsWith('/encuentros/')) return 'location';
  if (page !== '/' && currentPath.startsWith(page)) return 'location';
}

export function navigation(locale: 'es' | 'en'): NavigationGroup[] {
  const english = locale === 'en';
  return [
    { href: retreatEntryPath, label: english ? 'Retreats' : 'Encuentros', children: [] },
    {
      href: '/acompanamiento/', label: english ? 'Integration' : 'Integración',
      children: [
        { href: '/acompanamiento/#circulos', label: english ? 'Integration circle' : 'Círculo de integración' },
        { href: '/acompanamiento/#grupo-whatsapp', label: english ? 'WhatsApp community' : 'Comunidad de WhatsApp' },
      ],
    },
    { href: '/biblioteca/', label: english ? 'Library' : 'Biblioteca', children: [] },
    {
      href: '/enfoque/', label: english ? 'About SOMA' : 'Conocé SOMA',
      children: [
        { href: '/enfoque/', label: english ? 'Approach' : 'Enfoque' },
        { href: '/nucleo/', label: english ? 'The Core' : 'El Núcleo' },
        { href: '/equipo/', label: english ? 'Team' : 'Equipo' },
        { href: '/aulas/', label: 'Aulas' },
      ],
    },
  ];
}
