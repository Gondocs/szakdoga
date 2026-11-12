/**
 * Közös színek és elrendezés a törzsadat-listákhoz (befogadóhelyek,
 * települések, …). A komponensek a RecordCard.tsx-ben vannak; ez a fájl csak
 * konstansokat ad, hogy a Vite gyors frissítése működjön.
 */
export const INK = '#1d1718';
export const INK_MUTED = '#4a3f40';
export const MUTED = '#6b5e5f';
export const FAINT = '#8a7d7e';
export const LINE = '#e3dddc';
export const DIVIDER = '#ece7e6';
export const WARNING_TEXT = '#8a4b08';
export const SUCCESS_TEXT = '#1d6b3a';

/** Soronként egy elemet mutató lista (a sorok: RecordCard). */
export const recordListSx = {
  display: 'flex',
  flexDirection: 'column',
  gap: 1.5,
} as const;

/**
 * A sor részleteinek oszlopai (számok · 1. szakasz · 2. szakasz). Rögzített
 * arányok, hogy minden sorban azonos helyre kerüljenek; keskeny kijelzőn
 * egymás alá rendeződnek.
 */
export const recordDetailsColumns = {
  xs: '1fr',
  md: '300px minmax(0, 1fr) minmax(0, 1fr)',
} as const;

/** A kártyán/soron lévő külön kattintható elemek (telefon, link) a teljes sorra feszített gomb fölé kerülnek. */
export const aboveCardSx = { position: 'relative', zIndex: 1 } as const;

export const controlSx = {
  '& .MuiOutlinedInput-root': { height: 48, bgcolor: 'background.paper', borderRadius: '8px' },
  '& .MuiOutlinedInput-notchedOutline': { borderColor: LINE },
} as const;
