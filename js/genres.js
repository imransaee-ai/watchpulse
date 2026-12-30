// TMDB genre ids are stable. Tags give one taste vocabulary across series,
// movies and IMDb genre names.

export const TV_GENRES = { 10759: 'Action & Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 10762: 'Kids', 9648: 'Mystery', 10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk', 10768: 'War & Politics', 37: 'Western' };
export const MOVIE_GENRES = { 28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western' };

const ID_TAGS = {
  10759: ['action', 'adventure'], 10765: ['scifi', 'fantasy'], 10768: ['war'], 10762: ['kids'], 10763: ['news'], 10764: ['reality'], 10766: ['soap'], 10767: ['talk'],
  28: ['action'], 12: ['adventure'], 16: ['animation'], 35: ['comedy'], 80: ['crime'], 99: ['documentary'], 18: ['drama'], 10751: ['family'], 14: ['fantasy'], 36: ['history'], 27: ['horror'], 10402: ['music'], 9648: ['mystery'], 10749: ['romance'], 878: ['scifi'], 10770: ['tvmovie'], 53: ['thriller'], 10752: ['war'], 37: ['western'],
};

const IMDB_TAGS = {
  'action': ['action'], 'adventure': ['adventure'], 'animation': ['animation'], 'biography': ['history'], 'comedy': ['comedy'], 'crime': ['crime'], 'documentary': ['documentary'], 'drama': ['drama'], 'family': ['family'], 'fantasy': ['fantasy'], 'film-noir': ['crime'], 'game-show': ['reality'], 'history': ['history'], 'horror': ['horror'], 'music': ['music'], 'musical': ['music'], 'mystery': ['mystery'], 'news': ['news'], 'reality-tv': ['reality'], 'romance': ['romance'], 'sci-fi': ['scifi'], 'sport': ['sport'], 'talk-show': ['talk'], 'thriller': ['thriller'], 'war': ['war'], 'western': ['western'],
};

export function tagsFromIds(ids = []) {
  const s = new Set();
  for (const id of ids) for (const t of ID_TAGS[id] || []) s.add(t);
  return [...s];
}

export function tagsFromImdb(genres = '') {
  const s = new Set();
  for (const g of String(genres).split(',')) for (const t of IMDB_TAGS[g.trim().toLowerCase()] || []) s.add(t);
  return [...s];
}

export function genreNames(type, ids = []) {
  const map = type === 'tv' ? TV_GENRES : MOVIE_GENRES;
  return ids.map((i) => map[i]).filter(Boolean);
}

export const TAG_LABEL = { scifi: 'Sci-fi', fantasy: 'Fantasy', mystery: 'Mystery', thriller: 'Thriller', horror: 'Horror', action: 'Action', adventure: 'Adventure', crime: 'Crime', drama: 'Drama', comedy: 'Comedy', animation: 'Animation', documentary: 'Documentary', family: 'Family', war: 'War', history: 'History', romance: 'Romance', reality: 'Reality', kids: 'Kids', western: 'Western', music: 'Music', sport: 'Sport', news: 'News', soap: 'Soap', talk: 'Talk', tvmovie: 'TV movie' };

// Explore defaults taken from the brief: sci-fi, time travel, mystery,
// supernatural, survival, thriller and horror; pure drama pushed down.
export const DISCOVER_GENRES = { tv: [10765, 9648, 10759], movie: [878, 9648, 53, 27, 28] };
export const DISCOVER_WITHOUT = { tv: [10764, 10766, 10767, 10763, 10762, 99], movie: [99, 10402, 10751, 10749] };

// Theme chips resolved to TMDB keyword ids at first use.
export const THEMES = [
  // Genre themes: TMDB genre ids per mode; keywords where TMDB has no genre (TV horror, for example).
  { id: 'action', label: 'Action', g: { tv: [10759], movie: [28] } },
  { id: 'scifi', label: 'Sci-fi', g: { tv: [10765], movie: [878] } },
  { id: 'fantasy', label: 'Fantasy', g: { movie: [14] }, q: ['magic', 'fantasy world', 'sword and sorcery'] },
  { id: 'horror', label: 'Horror', g: { movie: [27] }, q: ['horror', 'supernatural horror'] },
  { id: 'thriller', label: 'Thriller', g: { movie: [53] }, q: ['psychological thriller', 'thriller'] },
  { id: 'mystery', label: 'Mystery', g: { tv: [9648], movie: [9648] } },
  { id: 'crime', label: 'Crime', g: { tv: [80], movie: [80] } },
  { id: 'comedy', label: 'Comedy', g: { tv: [35], movie: [35] } },
  { id: 'anime', label: 'Anime', q: ['anime'] },
  { id: 'war', label: 'War', g: { tv: [10768], movie: [10752] } },
  // Keyword themes, resolved to TMDB keyword ids at first use.
  { id: 'timetravel', label: 'Time travel', q: ['time travel'] },
  { id: 'timeloop', label: 'Time loops', q: ['time loop'] },
  { id: 'parallel', label: 'Parallel worlds', q: ['parallel world', 'alternate reality', 'alternate timeline'] },
  { id: 'supernatural', label: 'Supernatural', q: ['supernatural'] },
  { id: 'survival', label: 'Survival', q: ['survival', 'post-apocalyptic future'] },
  { id: 'apocalypse', label: 'Apocalypse', q: ['apocalypse', 'end of the world', 'post-apocalyptic future'] },
  { id: 'dystopia', label: 'Dystopia', q: ['dystopia'] },
  { id: 'aliens', label: 'Aliens', q: ['alien', 'alien invasion'] },
  { id: 'creatures', label: 'Creatures', q: ['monster', 'creature'] },
  { id: 'zombies', label: 'Zombies', q: ['zombie'] },
  { id: 'vampires', label: 'Vampires', q: ['vampire'] },
  { id: 'superhero', label: 'Superheroes', q: ['superhero'] },
  { id: 'conspiracy', label: 'Conspiracy', q: ['conspiracy'] },
  { id: 'experiment', label: 'Secret experiments', q: ['experiment', 'secret organization'] },
  { id: 'spy', label: 'Spies', q: ['spy', 'espionage'] },
  { id: 'heist', label: 'Heists', q: ['heist'] },
  { id: 'revenge', label: 'Revenge', q: ['revenge'] },
  { id: 'martialarts', label: 'Martial arts', q: ['martial arts'] },
  { id: 'isekai', label: 'Isekai', q: ['isekai'] },
  { id: 'smalltown', label: 'Trapped towns', q: ['small town', 'mysterious town'] },
];

// Which themes a title has, from its TMDB genres and keywords.
export function themesOf(it) {
  const kw = (it.kw || []).map((k) => String(k).toLowerCase());
  const gs = it.genres || [];
  return THEMES.filter((t) => (t.g?.[it.type] || []).some((g) => gs.includes(g)) || (t.q || []).some((q) => kw.includes(q))).map((t) => t.id);
}
export const themeLabel = (id) => THEMES.find((t) => t.id === id)?.label || id;

