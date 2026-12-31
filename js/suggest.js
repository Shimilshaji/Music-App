/**
 * Song suggestions while typing in the Search box. They come from Apple's free iTunes directory,
 * so typing costs none of the YouTube search limit; only picking a suggestion searches YouTube.
 */
const OTHER_LANGS = ['Malayalam', 'Tamil', 'Hindi', 'Telugu', 'Kannada', 'Bollywood', 'Tollywood', 'Punjabi', 'Bengali', 'Marathi', 'Bhojpuri'];
const cache = new Map();
let timer;

const language = () => {
  try { return JSON.parse(localStorage.getItem('sonora_player_state_v1'))?.language || 'Malayalam'; } catch (_) { return 'Malayalam'; }
};

const startsAWord = (text, q) => ` ${text.toLowerCase().replace(/[("\-]/g, ' ')}`.includes(` ${q}`);

async function directory(term) {
  const url = `https://itunes.apple.com/search?media=music&entity=song&country=IN&limit=60&term=${encodeURIComponent(term)}`;
  const res = await fetch(url);
  return res.ok ? (await res.json()).results || [] : [];
}

async function suggestions(q, lang) {
  const key = `${lang}|${q}`;
  if (cache.has(key)) return cache.get(key);
  const wanted = lang === 'All' ? '' : lang;
  const lists = await Promise.all((wanted ? [`${q} ${wanted}`, q] : [q]).map(directory));
  const seen = new Set();
  const found = lists.flat()
    // drop songs filed under a different language
    .filter((s) => !wanted || s.primaryGenreName === wanted || !OTHER_LANGS.includes(s.primaryGenreName))
    .map((s) => {
      const title = s.trackName.replace(/\s*[([](from|From)[^)\]]*[)\]]/, '').trim();
      const movie = (s.trackName.match(/[Ff]rom\s+"([^"]+)"/)?.[1] || s.collectionName || '')
        .replace(/\s*[([].*$/, '').replace(/\s*- (Single|EP)$/, '').trim();
      // the chosen language first, then titles that begin with the text, then movie matches
      const rank = (s.primaryGenreName === wanted ? 0 : 4) + (title.toLowerCase().startsWith(q) ? 0 : startsAWord(movie, q) ? 1 : 2);
      return { title, movie, art: s.artworkUrl60, rank, matches: startsAWord(title, q) || startsAWord(movie, q) };
    })
    .filter((s) => s.matches && !seen.has(s.title.toLowerCase()) && seen.add(s.title.toLowerCase()))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 8);
  cache.set(key, found);
  return found;
}

function show(input, found) {
  document.querySelector('.suggest-list')?.remove();
  const form = input.closest('form');
  if (!found.length || !form) return;
  const list = document.createElement('ul');
  list.className = 'suggest-list';
  for (const s of found) {
    const button = document.createElement('button');
    button.type = 'button';
    const art = document.createElement('img');
    art.src = s.art || '';
    art.alt = '';
    const title = document.createElement('strong');
    title.textContent = s.title;
    const movie = document.createElement('small');
    movie.textContent = s.movie;
    const text = document.createElement('span');
    text.append(title, movie);
    button.append(art, text);
    button.addEventListener('click', () => {
      input.value = `${s.title} ${s.movie === s.title ? '' : s.movie}`.trim();
      list.remove();
      form.requestSubmit();
    });
    const item = document.createElement('li');
    item.appendChild(button);
    list.appendChild(item);
  }
  form.after(list);
}

document.addEventListener('input', (e) => {
  const input = e.target;
  if (input.id !== 'yt-search-input') return;
  clearTimeout(timer);
  const q = input.value.trim().toLowerCase();
  if (!q) { show(input, []); return; }
  // wait for a pause in typing: the directory allows only a limited number of requests a minute
  timer = setTimeout(async () => {
    const found = await suggestions(q, language()).catch(() => []);
    if (input.isConnected && input.value.trim().toLowerCase() === q) show(input, found);
  }, 450);
});

document.addEventListener('submit', () => { clearTimeout(timer); document.querySelector('.suggest-list')?.remove(); }, true);
