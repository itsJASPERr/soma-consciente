type Link = { href: string; label: string };
type NavigationGroup = Link & { children: readonly Link[] };

export function navigationCurrent(href: string, currentPath: string) {
  const page = href.split('#')[0];
  if (currentPath === page) return 'page';
  if (page !== '/' && currentPath.startsWith(page)) return 'location';
}

export function navigation(locale: 'es' | 'en'): NavigationGroup[] {
  const english = locale === 'en';
  return [
    { href: '/encuentros/', label: english ? 'Retreats & events' : 'Encuentros', children: [] },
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
