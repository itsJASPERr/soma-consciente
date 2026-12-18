export type RetreatReel = {
  id: string;
  title: string;
  caption: string;
  hasCaptions?: boolean;
};

export const januaryRetreatReel: RetreatReel = {
  id: 'retiro-soma-enero-2027',
  title: 'Video del retiro SOMA de enero',
  caption: 'Un recorrido por Casa Sabia y su entorno con una invitación al retiro de enero.',
  hasCaptions: true,
};

export const bodyInMotionReel: RetreatReel = {
  id: 'cuerpo-en-movimiento',
  title: 'Cuerpo en movimiento',
  caption: 'Movimiento al aire libre y una ronda compartida.',
};

export const retreatReels: [RetreatReel, ...RetreatReel[]] = [
  bodyInMotionReel,
  {
    id: 'caballos-y-fogon',
    title: 'Caballos y fogón',
    caption: 'Momentos con los caballos y un fogón entre los árboles.',
  },
  {
    id: 'casa-sabia',
    title: 'Casa Sabia y su entorno',
    caption: 'La casa, el paisaje y los caballos de Huerta Grande.',
  },
];
