export const socialWidth = 1200;
export const socialHeight = 630;

export const socialPhotos = {
  '/media/photography/circulo-de-integracion.webp': {
    name: 'integration-circle',
    crop: { left: 0, top: 530, width: 1200, height: 630 },
  },
  '/media/photography/pausa-de-presencia.jpg': { name: 'presence-practice', position: 'attention' },
  '/media/photography/escritura-en-el-diario.webp': { name: 'integration-journal', position: 'centre' },
  '/media/photography/meditacion-en-las-dunas.webp': { name: 'meditation', position: 'centre' },
  '/media/photography/encuentro-entre-los-arboles.webp': { name: 'retreats', position: 'centre' },
  '/media/photography/mountains-el-nucleo.jpg': { name: 'cordoba-landscape', position: 'centre' },
  '/media/retreat/caminata-en-el-campo.webp': { name: 'team', position: 'centre' },
};

export const socialPhotoPath = name => '/og/photos/' + name + '.jpg';
export const retreatCoverPath = (locale, slug) => '/og/' + locale + '/' + slug + '.jpg';

const englishCalendar = new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

export const englishRetreatDates = (start, end) =>
  englishCalendar.formatRange(new Date(start), new Date(end)).replace(/[\u2009\u202f]/g, ' ');
