/** Records who uses the app, and applies what the owner sets in the admin page. */
const SDK = 'https://www.gstatic.com/firebasejs/11.10.0';

const saved = (key) => {
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (_) { return {}; }
};

export async function syncUser(app, user, signOut) {
  const db = await import(`${SDK}/firebase-firestore.js`);
  const store = db.getFirestore(app);

  const blocked = await db.getDoc(db.doc(store, 'blocked', user.uid));
  if (blocked.exists()) {
    alert('Your access to Sonaro has been turned off by the owner.');
    signOut();
    return;
  }

  const ref = db.doc(store, 'users', user.uid);
  const first = !(await db.getDoc(ref)).exists();
  const taste = saved('sonaro_taste_v1');
  await db.setDoc(ref, {
    name: user.displayName || '',
    email: user.email,
    photo: user.photoURL || '',
    languages: taste.langs || [],
    categories: taste.moods || [],
    lastSeen: db.serverTimestamp(),
    opens: db.increment(1),
    ...(first ? { firstSeen: db.serverTimestamp() } : {}),
  }, { merge: true });

}

/** Follows the owner's settings live: the on/off switch and the announcement. No sign-in needed. */
export async function watchSettings(app) {
  const db = await import(`${SDK}/firebase-firestore.js`);
  let shown = '';
  db.onSnapshot(db.doc(db.getFirestore(app), 'app', 'settings'), (snap) => {
    const { off = false, offMessage = '', announcement = '', updateVersion = 0 } = snap.data() || {};
    showUpdate(updateVersion);
    showOffScreen(off, offMessage);
    if (announcement !== shown) {
      shown = announcement;
      if (announcement) showAnnouncement(announcement);
      else document.querySelector('.announcement')?.remove();
    }
  }, () => {}); // unreadable settings leave the app running
}

function showOffScreen(off, message) {
  document.querySelector('.off-screen')?.remove();
  document.body.classList.toggle('app-off', off);
  if (!off) return;
  window.dispatchEvent(new Event('sonaro:off'));
  const screen = document.createElement('div');
  screen.className = 'off-screen';
  screen.setAttribute('role', 'alert');
  const title = document.createElement('h1');
  title.textContent = 'Sonaro is unavailable';
  const text = document.createElement('p');
  text.textContent = message || 'Please check back later.';
  screen.append(title, text);
  document.body.appendChild(screen);
}

function showAnnouncement(message) {
  document.querySelector('.announcement')?.remove();
  const box = document.createElement('div');
  box.className = 'announcement';
  box.setAttribute('role', 'status');
  const text = document.createElement('p');
  text.textContent = message;
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'OK';
  close.addEventListener('click', () => box.remove());
  box.append(text, close);
  document.body.appendChild(box);
}

// Where every new build is published. Fixed here so the database cannot point users elsewhere.
const APK_URL = 'https://github.com/Shimilshaji/Music-App/releases/latest/download/Sonaro.apk';

/** In the Android app only: offers the download when the owner announces a newer version. */
function showUpdate(latest) {
  document.querySelector('.update-notice')?.remove();
  const native = window.SonaroNative;
  if (!native || !(latest > (native.version?.() || 0))) return;
  native.notifyUpdate?.(latest); // a phone notification, once for each version
  const box = document.createElement('div');
  box.className = 'announcement update-notice';
  box.setAttribute('role', 'status');
  const text = document.createElement('p');
  text.textContent = 'A new version of Sonaro is ready. Download it, then tap the file to install.';
  const get = document.createElement('button');
  get.type = 'button';
  get.textContent = 'Update';
  get.addEventListener('click', () => { window.location.href = APK_URL; });
  box.append(text, get);
  document.body.appendChild(box);
}
