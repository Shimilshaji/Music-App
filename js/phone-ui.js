/** Phone interface extras: bottom tabs, "Listen Now" heading and the full-screen player backdrop. */
const drawer = document.getElementById('queue-drawer');
const art = document.getElementById('player-art');
const icon = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TABS = [
  ['home', 'Play', '<path d="M7 4.5v15l12-7.5z"/>'],
  ['discover', 'Explore', '<circle cx="12" cy="12" r="10"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>'],
  ['liked', 'Library', '<path d="M4 4v16M10 4v16M15 5l5 14"/>'],
  ['search', 'Search', '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'],
];

const bar = document.createElement('nav');
bar.className = 'tab-bar';
bar.setAttribute('aria-label', 'Tabs');
bar.innerHTML = TABS.map(([id, label, d], i) => `<button type="button" class="tab-btn ${i ? '' : 'is-active'}" data-tab="${id}">${icon(d)}<span>${label}</span></button>`).join('');
document.body.appendChild(bar);

bar.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tab]');
  if (!btn) return;
  const id = btn.dataset.tab;
  bar.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
  document.body.classList.toggle('show-search', id === 'discover');
  document.querySelector(`.sidebar [data-nav="${id === 'search' ? 'youtube' : id}"]`)?.click();
  if (id === 'search') setTimeout(() => document.querySelector('#yt-search-input')?.focus(), 50);
});

function sync() {
  document.body.classList.toggle('player-open', !drawer.hidden);
  if (art.src) drawer.style.setProperty('--art', `url("${art.src.replace(/"/g, '%22')}")`);
}
new MutationObserver(sync).observe(drawer, { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(sync).observe(art, { attributes: true, attributeFilter: ['src'] });
sync();

const main = document.getElementById('main-content');
const retitle = () => {
  const h = main.querySelector('.greeting-title');
  if (h && h.textContent !== 'Listen Now' && window.matchMedia('(max-width: 820px)').matches) h.textContent = 'Listen Now';
};
new MutationObserver(retitle).observe(main, { childList: true });
retitle();

// ---------------------------------------------------------------------------
// Full-screen player: large artwork, one lyric line, volume and a bottom row
// ---------------------------------------------------------------------------
const nowBox = document.getElementById('drawer-now-playing');
const lyricsBody = document.getElementById('lyrics-body');
const lyricsCard = document.getElementById('drawer-lyrics');
const playerBar = document.querySelector('.player-bar');
const fill = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const lyricLine = document.createElement('button');
lyricLine.type = 'button';
lyricLine.className = 'np-lyric-line';
nowBox.after(lyricLine);
lyricLine.addEventListener('click', () => drawer.classList.toggle('lyrics-mode'));

function updateLyricLine() {
  lyricLine.hidden = lyricsCard.hidden;
  const note = lyricsBody.querySelector('.lyrics-note');
  const current = lyricsBody.querySelector('.lyrics-line.is-active');
  const text = drawer.classList.contains('lyrics-mode') ? 'Hide lyrics'
    : note ? note.textContent : current ? current.textContent : 'Show lyrics';
  if (lyricLine.textContent !== text) lyricLine.textContent = text;
}
for (const [node, options] of [[lyricsBody, { childList: true, subtree: true, attributes: true }],
  [lyricsCard, { attributes: true, attributeFilter: ['hidden'] }], [drawer, { attributes: true, attributeFilter: ['class'] }]]) {
  new MutationObserver(updateLyricLine).observe(node, options);
}
updateLyricLine();

// Each new song redraws the details, so add the "more" button and the sharper picture again
function dressNowPlaying() {
  const row = nowBox.querySelector('.np-meta-row');
  if (!row || row.querySelector('.np-more')) return;
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'icon-btn np-more';
  more.setAttribute('aria-label', 'More options');
  more.innerHTML = fill('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>');
  more.addEventListener('click', () => drawer.classList.toggle('show-actions'));
  row.appendChild(more);

  const hero = nowBox.querySelector('.np-hero-art');
  const small = hero?.getAttribute('src') || '';
  const video = small.match(/i\.ytimg\.com\/vi\/([^/]+)\//);
  if (!video) return;
  hero.classList.add('is-video');
  const sharp = new Image();
  // YouTube answers with a tiny grey picture when there is no large one
  sharp.onload = () => { if (sharp.naturalWidth > 320 && hero.isConnected) hero.src = sharp.src; };
  sharp.src = `https://i.ytimg.com/vi/${video[1]}/maxresdefault.jpg`;
}
new MutationObserver(dressNowPlaying).observe(nowBox, { childList: true });
dressNowPlaying();

const volume = document.getElementById('volume-slider');
const extra = document.createElement('div');
extra.className = 'np-extra';
extra.innerHTML = `
  <label class="np-volume">${fill('<polygon points="11 5 6 9 3 9 3 15 6 15 11 19"/>')}
    <input type="range" min="0" max="100" aria-label="Volume" />
    ${fill('<polygon points="11 5 6 9 3 9 3 15 6 15 11 19"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>')}</label>
  <div class="np-dock">
    <button type="button" data-dock="shuffle-btn" aria-label="Shuffle">${fill('<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>')}</button>
    <button type="button" data-dock="repeat-btn" aria-label="Repeat">${fill('<path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"/>')}</button>
    <button type="button" data-dock="autoplay" aria-label="Keep playing similar songs">${fill('<path d="M12 12c-2-2.7-4-4-6-4a4 4 0 0 0 0 8c2 0 4-1.3 6-4zm0 0c2 2.7 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.3-6 4z"/>')}</button>
    <button type="button" data-dock="queue" aria-label="Queue">${fill('<path d="M3 6h13M3 12h9M3 18h6M17 18V9l4 2"/><circle cx="15" cy="18" r="2"/>')}</button>
  </div>`;
playerBar.appendChild(extra);

const range = extra.querySelector('input');
range.addEventListener('input', () => { volume.value = range.value; volume.dispatchEvent(new Event('input', { bubbles: true })); });

const autoplayOn = () => localStorage.getItem('sonaro_autoplay') !== 'off';
function syncDock() {
  range.value = volume.value;
  for (const b of extra.querySelectorAll('[data-dock]')) {
    const id = b.dataset.dock;
    const on = id === 'autoplay' ? autoplayOn() : document.getElementById(id)?.getAttribute('aria-pressed') === 'true';
    b.classList.toggle('is-on', on);
  }
}
extra.querySelector('.np-dock').addEventListener('click', (e) => {
  const id = e.target.closest('[data-dock]')?.dataset.dock;
  if (!id) return;
  if (id === 'autoplay') localStorage.setItem('sonaro_autoplay', autoplayOn() ? 'off' : 'on');
  else if (id === 'queue') { drawer.classList.remove('lyrics-mode'); document.querySelector('[data-drawer-tab="queue"]').click(); }
  else document.getElementById(id).click();
  syncDock();
});
for (const id of ['shuffle-btn', 'repeat-btn']) {
  new MutationObserver(syncDock).observe(document.getElementById(id), { attributes: true, attributeFilter: ['aria-pressed'] });
}
new MutationObserver(() => {
  syncDock();
  if (drawer.hidden) drawer.classList.remove('lyrics-mode', 'show-actions');
}).observe(drawer, { attributes: true, attributeFilter: ['hidden'] });
syncDock();
