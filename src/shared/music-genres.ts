export const MUSIC_GENRES = {
  forro: "Forró",
  axe: "Axé",
  samba: "Samba",
  sertanejo: "Sertanejo",
  mpb: "MPB (Música Popular Brasileira)",
  "bossa-nova": "Bossa Nova",
  funk: "Funk",
  reggae: "Reggae",
  country: "Country",
  blues: "Blues",
} as const;

export type MusicGenre = keyof typeof MUSIC_GENRES;

export function normalizeMusicGenreText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchesMusicGenre(value: string, genre: MusicGenre): boolean {
  const words = ` ${normalizeMusicGenreText(value)} `;
  if (genre === "mpb") return / mpb | musica popular brasileira /.test(words);
  if (genre === "axe") return / axe /.test(words);
  return words.includes(` ${genre.replace("-", " ")} `);
}
