export type SiteLocale = 'es' | 'en';

export function urlLocale(pathname: string): SiteLocale | undefined {
  const locale = pathname.split('/')[1];
  return locale === 'es' || locale === 'en' ? locale : undefined;
}

export function unlocalizedPath(pathname: string) {
  return urlLocale(pathname) ? pathname.slice(3) || '/' : pathname;
}

export function browserLocale(acceptLanguage: string | null): SiteLocale {
  const choices = (acceptLanguage ?? '').split(',').map(entry => {
    const [tag, ...parameters] = entry.trim().toLowerCase().split(';');
    const quality = parameters.find(param => param.trim().startsWith('q='));
    return { language: tag.split('-')[0], weight: quality ? Number(quality.trim().slice(2)) : 1 };
  }).filter(({ weight }) => weight > 0 && weight <= 1).sort((a, b) => b.weight - a.weight);

  return choices.find(({ language }) => language === 'en' || language === 'es')?.language === 'es'
    ? 'es' : 'en';
}
