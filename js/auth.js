/** "Sign in with Google" screen. Google handles the password; the app never sees it. */
import { FIREBASE_CONFIG } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/11.10.0';
// Google does not allow this sign-in inside an Android WebView, so the APK skips it for now.
const inApk = 'SonaroNative' in window || /; wv\)/.test(navigator.userAgent);

if (FIREBASE_CONFIG && !inApk) start().catch(() => { /* offline or blocked: let the app open */ });

async function start() {
  const [{ initializeApp }, auth] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
  ]);
  const session = auth.getAuth(initializeApp(FIREBASE_CONFIG));

  const screen = document.createElement('div');
  screen.className = 'login-screen';
  screen.hidden = true;
  screen.innerHTML = `
    <img src="assets/sonaro-logo.png" alt="" width="84" height="84" />
    <h1>Sonaro</h1>
    <p>Sign in to start listening</p>
    <button type="button" class="login-google">Sign in with Google</button>
    <p class="login-note">Your name and email address are saved so the app's owner can see who uses Sonaro.</p>
    <p class="login-error" role="alert"></p>`;
  document.body.appendChild(screen);

  const error = screen.querySelector('.login-error');
  screen.querySelector('.login-google').addEventListener('click', async () => {
    error.textContent = '';
    try {
      await auth.signInWithPopup(session, new auth.GoogleAuthProvider());
    } catch (err) {
      if (err?.code !== 'auth/popup-closed-by-user') error.textContent = 'Could not sign in. Please try again.';
    }
  });

  // Signed-in account and sign out, at the end of Settings
  const out = document.createElement('button');
  out.type = 'button';
  out.addEventListener('click', () => auth.signOut(session));
  document.querySelector('.settings-list')?.appendChild(out);

  auth.onAuthStateChanged(session, (user) => {
    screen.hidden = Boolean(user);
    out.hidden = !user;
    out.textContent = user ? `Sign out (${user.email})` : '';
  });
}
