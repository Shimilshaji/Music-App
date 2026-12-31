/** "Sign in with Google" screen. Google handles the password; the app never sees it. */
import { FIREBASE_CONFIG } from './firebase-config.js';
import { syncUser, watchSettings } from './cloud.js';

const SDK = 'https://www.gstatic.com/firebasejs/11.10.0';
// Google does not allow its popup inside an Android WebView, so the APK signs in natively.
// APKs older than 1.2 cannot, and skip the login.
const native = window.SonaroNative;
const nativeLogin = typeof native?.signIn === 'function';
const inApk = 'SonaroNative' in window || /; wv\)/.test(navigator.userAgent);

if (FIREBASE_CONFIG) start().catch(() => { /* offline or blocked: let the app open */ });

async function start() {
  const [{ initializeApp }, auth] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
  ]);
  const app = initializeApp(FIREBASE_CONFIG);
  watchSettings(app).catch(() => {});
  if (inApk && !nativeLogin) return;
  const session = auth.getAuth(app);
  const signOut = () => { native?.signOut?.(); return auth.signOut(session); };

  const screen = document.createElement('div');
  screen.className = 'login-screen';
  screen.hidden = true;
  screen.innerHTML = `
    <img src="assets/sonaro-logo.png" alt="" width="84" height="84" />
    <h1>Sonaro</h1>
    <p>Sign in to start listening</p>
    <button type="button" class="login-google">Sign in with Google</button>
    <p class="login-note">Your name, email address, photo, chosen languages and categories, and when you use the app are saved so the app's owner can see who uses Sonaro.</p>
    <p class="login-error" role="alert"></p>`;
  document.body.appendChild(screen);

  const error = screen.querySelector('.login-error');
  screen.querySelector('.login-google').addEventListener('click', async () => {
    error.textContent = '';
    if (nativeLogin) { native.signIn(); return; }
    try {
      await auth.signInWithPopup(session, new auth.GoogleAuthProvider());
    } catch (err) {
      if (err?.code !== 'auth/popup-closed-by-user') error.textContent = 'Could not sign in. Please try again.';
    }
  });

  // The APK calls this after the Android account chooser closes
  window.sonaroGoogle = async (idToken, code) => {
    if (!idToken) {
      // 10: this APK's signing key is not registered, so do not lock people out
      if (code === 10) screen.hidden = true;
      else if (code !== 12501) error.textContent = `Could not sign in (code ${code}).`;
      return;
    }
    try {
      await auth.signInWithCredential(session, auth.GoogleAuthProvider.credential(idToken));
    } catch (_) {
      error.textContent = 'Could not sign in. Please try again.';
    }
  };

  // Signed-in account and sign out, at the end of Settings
  const out = document.createElement('button');
  out.type = 'button';
  out.addEventListener('click', signOut);
  document.querySelector('.settings-list')?.appendChild(out);

  auth.onAuthStateChanged(session, (user) => {
    showProfile(user, signOut);
    screen.hidden = Boolean(user);
    out.hidden = !user;
    out.textContent = user ? `Sign out (${user.email})` : '';
    // If the database is unreachable the music still works
    if (user) syncUser(app, user, signOut).catch(() => {});
  });
}

/** Puts the signed-in Google photo (or first letter) and name in the header profile icon. */
function showProfile(user, signOut) {
  const pill = document.querySelector('.profile-pill');
  if (!pill) return;
  const avatar = pill.querySelector('.profile-avatar');
  const label = pill.querySelector('.profile-label');
  const name = user?.displayName || user?.email || '';

  pill.title = user ? `${name} (${user.email})` : 'Not signed in';
  if (label) label.textContent = user ? name.split(' ')[0] : 'Free';
  avatar.textContent = user ? name.charAt(0).toUpperCase() : 'S';

  // Tapping the icon shows who is signed in
  document.querySelector('.profile-card')?.remove();
  pill.style.cursor = user ? 'pointer' : '';
  pill.tabIndex = user ? 0 : -1;
  pill.onclick = user ? () => toggleProfileCard(user, signOut) : null;
  pill.onkeydown = (e) => { if (e.key === 'Enter') pill.click(); };

  if (!user?.photoURL) return;

  const photo = new Image();
  photo.alt = '';
  photo.referrerPolicy = 'no-referrer'; // Google refuses some photo requests that send a referrer
  photo.onload = () => avatar.replaceChildren(photo); // on failure the letter stays
  photo.src = user.photoURL;
}

function toggleProfileCard(user, signOut) {
  const open = document.querySelector('.profile-card');
  if (open) { open.remove(); return; }

  const card = document.createElement('div');
  card.className = 'profile-card';
  card.innerHTML = `
    <div class="profile-card-box" role="dialog" aria-label="Your account">
      <span class="profile-avatar profile-card-photo" aria-hidden="true"></span>
      <strong></strong>
      <small></small>
      <dl class="profile-card-taste"></dl>
      <button type="button">Sign out</button>
    </div>`;
  // Text and photo are set as nodes, never as HTML, because they come from the account
  card.querySelector('.profile-card-photo').append(
    ...[...document.querySelector('.profile-pill .profile-avatar').childNodes].map((n) => n.cloneNode()));
  const photo = card.querySelector('.profile-card-photo');
  if (!photo.querySelector('img')) photo.textContent = (user.displayName || user.email).charAt(0).toUpperCase();
  card.querySelector('strong').textContent = user.displayName || '';
  card.querySelector('small').textContent = user.email || '';
  // The languages and categories picked on this phone at first launch
  let taste = {};
  try { taste = JSON.parse(localStorage.getItem('sonaro_taste_v1')) || {}; } catch (_) {}
  for (const [title, values] of [['Languages', taste.langs], ['Categories', taste.moods]]) {
    const term = document.createElement('dt');
    term.textContent = title;
    const detail = document.createElement('dd');
    detail.textContent = values?.length ? values.join(', ') : 'Not selected';
    card.querySelector('dl').append(term, detail);
  }
  card.querySelector('button').addEventListener('click', () => { card.remove(); signOut(); });
  card.addEventListener('click', (e) => { if (e.target === card) card.remove(); });
  document.body.appendChild(card);
}
