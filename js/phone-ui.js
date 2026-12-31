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
