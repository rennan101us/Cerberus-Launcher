import {
  normalizeMusicGenreText,
  type MusicGenre,
} from "../../../shared/music-genres.js";

// Supplement catalogues that group Brazilian styles under a single genre.
const artistsByGenre: Partial<Record<MusicGenre, string[]>> = {
  forro: [
    "Luiz Gonzaga",
    "Dominguinhos",
    "Jackson do Pandeiro",
    "Trio Nordestino",
    "Falamansa",
    "Mastruz com Leite",
    "Limão com Mel",
    "Calcinha Preta",
    "Aviões do Forró",
    "Wesley Safadão",
    "Xand Avião",
    "Dorgival Dantas",
    "Elba Ramalho",
    "Alceu Valença",
    "Flávio José",
  ],
  axe: [
    "Ivete Sangalo",
    "Daniela Mercury",
    "Banda Eva",
    "Chiclete com Banana",
    "Asa de Águia",
    "Claudia Leitte",
    "Babado Novo",
    "Olodum",
    "Margareth Menezes",
    "Bell Marques",
    "Durval Lelys",
    "Ara Ketu",
  ],
  samba: [
    "Cartola",
    "Nelson Cavaquinho",
    "Paulinho da Viola",
    "Martinho da Vila",
    "Clara Nunes",
    "Beth Carvalho",
    "Alcione",
    "Zeca Pagodinho",
    "Dona Ivone Lara",
    "Jorge Aragão",
    "Fundo de Quintal",
    "Arlindo Cruz",
    "Noel Rosa",
    "Adoniran Barbosa",
    "Bezerra da Silva",
  ],
  sertanejo: [
    "Chitãozinho & Xororó",
    "Zezé Di Camargo & Luciano",
    "Leandro & Leonardo",
    "Bruno & Marrone",
    "Jorge & Mateus",
    "Henrique & Juliano",
    "Maiara & Maraisa",
    "Marília Mendonça",
    "Gusttavo Lima",
    "Luan Santana",
    "Simone Mendes",
    "Matheus & Kauan",
    "Zé Neto & Cristiano",
    "Guilherme & Benuto",
    "Victor & Leo",
    "Milionário & José Rico",
  ],
  mpb: [
    "Chico Buarque",
    "Caetano Veloso",
    "Gilberto Gil",
    "Gal Costa",
    "Elis Regina",
    "Milton Nascimento",
    "Maria Bethânia",
    "Djavan",
    "Ney Matogrosso",
    "Marisa Monte",
    "Adriana Calcanhotto",
    "Jorge Ben Jor",
    "Belchior",
    "Nara Leão",
    "Toquinho",
    "João Gilberto",
    "Tom Jobim",
  ],
  "bossa-nova": [
    "João Gilberto",
    "Tom Jobim",
    "Antonio Carlos Jobim",
    "Vinicius de Moraes",
    "Nara Leão",
    "Carlos Lyra",
    "Roberto Menescal",
    "Astrud Gilberto",
    "João Donato",
    "Baden Powell",
    "Toquinho",
    "Sérgio Mendes",
  ],
  funk: [
    "Anitta",
    "Ludmilla",
    "MC Marcinho",
    "MC Sapão",
    "Tati Quebra Barraco",
    "Bonde do Tigrão",
    "MC Carol",
    "Valesca Popozuda",
    "MC Cabelinho",
    "MC Hariel",
    "MC Ryan SP",
    "MC Kevin",
    "MC Livinho",
    "MC Fioti",
    "Dennis DJ",
    "Kevin O Chris",
    "James Brown",
    "Parliament",
    "Funkadelic",
  ],
};

const artistKey = (name: string) =>
  normalizeMusicGenreText(
    name.replace(/\s+-\s+Topic$/i, "").replace(/&/g, " e ")
  );

const genresByArtist = new Map<string, MusicGenre[]>();
for (const [genre, artists] of Object.entries(artistsByGenre)) {
  for (const artist of artists) {
    const key = artistKey(artist);
    const genres = genresByArtist.get(key) ?? [];
    genres.push(genre as MusicGenre);
    genresByArtist.set(key, genres);
  }
}

export function lookupKnownArtistGenres(artist: string): MusicGenre[] {
  return genresByArtist.get(artistKey(artist)) ?? [];
}
