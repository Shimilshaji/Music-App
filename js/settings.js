/** Settings list, opened from the menu. Each row uses the button that already does the job. */
const modal = document.getElementById('settings-modal');

document.getElementById('settings-btn').addEventListener('click', () => {
  document.getElementById('sidebar-close-btn')?.click();
  modal.hidden = false;
});

modal.addEventListener('click', (e) => {
  const row = e.target.closest('[data-open]');
  if (row || e.target === modal || e.target.closest('[data-settings-close]')) modal.hidden = true;
  if (row) document.getElementById(row.dataset.open)?.click();
});
