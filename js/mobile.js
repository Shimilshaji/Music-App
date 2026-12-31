/** Phone behaviour: the Now Playing screen opens full size when a song is tapped. */
const phone = window.matchMedia('(max-width: 820px)');
const drawer = document.getElementById('queue-drawer');
const toggle = document.getElementById('queue-toggle-btn');

function setOpen(open) {
  drawer.hidden = !open;
  toggle.setAttribute('aria-pressed', String(open));
  toggle.classList.toggle('is-active', open);
  if (open) drawer.querySelectorAll('.drawer-tab-body').forEach((b) => { b.scrollTop = 0; });
}

function openPlayer() {
  if (!drawer.hidden) return;
  history.pushState({ player: true }, ''); // so the Android back button closes it
  setOpen(true);
}

if (phone.matches) setOpen(false);

document.addEventListener('click', (e) => {
  if (!phone.matches) return;
  const control = e.target.closest('button, a, input');
  if (e.target.closest('.player-track') && (!control || control.id === 'open-fullscreen-btn')) {
    e.stopPropagation();
    openPlayer();
  } else if (e.target.closest('[data-track-id]') && (!control || control.hasAttribute('data-play-id'))) {
    setTimeout(openPlayer, 0);
  }
}, true);

window.addEventListener('popstate', () => { if (phone.matches) setOpen(false); });
