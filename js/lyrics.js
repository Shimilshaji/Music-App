/**
 * Lyrics for the current song, shown in English letters.
 * Source: LRCLIB (https://lrclib.net), a free community lyrics database.
 */

// Indian script blocks share one layout, so a single table (offset from block start) covers them.
const BLOCKS = [0x0900, 0x0B80, 0x0C00, 0x0C80, 0x0D00]; // Devanagari, Tamil, Telugu, Kannada, Malayalam
const table = (start, list) => Object.fromEntries(list.split(' ').map((v, i) => [start + i, v === '.' ? '' : v]));
const VOWELS = table(0x05, 'a aa i ee u oo ru lu e e e ai o o o au');
const CONSONANTS = table(0x15, 'k kh g gh ng ch chh j jh nj t th d dh n th thh d dh n n p ph b bh m y r r l l zh v sh sh s h');
const SIGNS = table(0x3E, 'aa i ee u oo ru ru e e e ai o o o au');
const CHILLU = { 'ൺ': 'n', 'ൻ': 'n', 'ർ': 'r', 'ൽ': 'l', 'ൾ': 'l', 'ൿ': 'k' };

export function romanize(text) {
  let out = '';
  let pending = false; // a consonant still waiting for its vowel
  let base = 0;
  const flush = (atWordEnd) => {
    if (pending && !(atWordEnd && base === 0x0900)) out += 'a'; // Hindi drops the final "a"
    pending = false;
  };
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    const block = BLOCKS.find((b) => code >= b && code < b + 0x80);
    if (CHILLU[ch]) { flush(false); out += CHILLU[ch]; continue; }
    if (block === undefined) {
      if (code === 0x200C || code === 0x200D) continue;
      flush(true);
      out += ch;
      continue;
    }
    base = block;
    const o = code - block;
    if (o in CONSONANTS) { flush(false); out += CONSONANTS[o]; pending = true; }
    else if (o in SIGNS) { out += SIGNS[o]; pending = false; }
    else if (o === 0x57) { out += 'au'; pending = false; }
    else if (o === 0x4D) { pending = false; }
    else if (o in VOWELS) { flush(false); out += VOWELS[o]; }
    else if (o === 0x01 || o === 0x02) { flush(false); out += block === 0x0D00 ? 'm' : 'n'; }
    else if (o === 0x03) { flush(false); out += 'h'; }
  }
  flush(true);
  return out;
}

const NOISE = /\b(official|video|audio|lyrics?|lyrical|full|song|hd|4k|8k|music|jukebox|promo|teaser|remix|from)\b|[([{][^)\]}]*[)\]}]/gi;
const norm = (s) => romanize(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// "Neela Nilave - 8K Video | RDX | Singer" -> song "Neela Nilave", movie "RDX"
export function parseSongTitle(title) {
  const parts = String(title || '').split(/\s*(?:\||-|–|:)\s*/)
    .map((p) => p.replace(NOISE, ' ').replace(/["'#]/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return { song: parts[0] || '', extra: parts[1] || '' };
}

// Letters we can show: English, or an Indian script that romanize() converts.
const FOREIGN = /(?![\p{Script=Latin}\u0900-\u0D7F])\p{L}/gu;
const readable = (text) => (String(text).match(FOREIGN) || []).length < 20;

export async function findLyrics(title) {
  const { song, extra } = parseSongTitle(title);
  const wanted = norm(song);
  if (wanted.length < 3) return null;
  for (const q of [`${song} ${extra}`.trim(), song]) {
    const res = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ q })}`);
    if (!res.ok) throw new Error(`Lyrics service error (${res.status})`);
    const hits = (await res.json()).filter((h) => {
      const name = ` ${norm(h.trackName)} `;
      const text = h.plainLyrics || h.syncedLyrics;
      return text && readable(text) && name.includes(` ${wanted} `);
    });
    // Prefer lyrics already typed in English letters, then timed ones.
    const score = (h) => (/[\u0900-\u0D7F]/.test(h.plainLyrics || h.syncedLyrics) ? 0 : 2) + (h.syncedLyrics ? 1 : 0);
    hits.sort((a, b) => score(b) - score(a));
    if (hits.length) return hits[0];
  }
  return null;
}

export function parseSynced(lrc) {
  return String(lrc || '').split('\n').map((line) => {
    const m = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    return m ? { time: Number(m[1]) * 60 + Number(m[2]), text: m[3] } : null;
  }).filter(Boolean);
}

let box = null;
let shownFor = '';
let lines = [];
let lrcDuration = 0;
let active = -1;

function message(text) {
  const p = document.createElement('p');
  p.className = 'lyrics-note';
  p.textContent = text;
  box.replaceChildren(p);
}

export async function showLyrics(track) {
  box = document.getElementById('lyrics-body');
  const card = document.getElementById('drawer-lyrics');
  if (!box || !card) return;
  card.hidden = !track || track.isLive || !['youtube', 'online'].includes(track.source);
  if (card.hidden) { shownFor = ''; lines = []; return; }
  const key = `${track.id}|${track.title}`;
  if (key === shownFor) return;
  shownFor = key;
  lines = [];
  active = -1;
  box.scrollTop = 0;
  message('Lyrics are coming together');
  try {
    const hit = await findLyrics(track.title);
    if (key !== shownFor) return; // the song changed while loading
    if (!hit) { message('Lyrics not available for this song.'); return; }
    const synced = parseSynced(hit.syncedLyrics);
    const rows = synced.length ? synced : String(hit.plainLyrics).split('\n').map((text) => ({ text }));
    lrcDuration = hit.duration || 0;
    box.replaceChildren(...rows.map((row) => {
      const p = document.createElement('p');
      p.className = 'lyrics-line';
      p.textContent = romanize(row.text) || '♪';
      return p;
    }));
    lines = synced;
  } catch (_) {
    if (key === shownFor) { shownFor = ''; message('Could not load lyrics right now.'); }
  }
}

// Highlight the current line, only when the lyric timing fits this recording.
export function syncLyrics(current, duration) {
  if (!lines.length || !duration || Math.abs(duration - lrcDuration) > 6) return;
  let i = -1;
  while (i + 1 < lines.length && lines[i + 1].time <= current) i++;
  if (i === active) return;
  box.children[active]?.classList.remove('is-active');
  active = i;
  const el = box.children[i];
  if (!el) return;
  el.classList.add('is-active');
  box.scrollTop = el.offsetTop - box.clientHeight / 2;
}
