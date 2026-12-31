/** Sonaro admin: user counts, the user list, blocking, and one announcement. Firestore rules allow only the owner. */
import { FIREBASE_CONFIG } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/11.10.0';
const $ = (id) => document.getElementById(id);
const el = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
const when = (stamp) => (stamp?.toDate ? stamp.toDate().toLocaleString() : '—');

function tally(users, field) {
  const count = new Map();
  users.flatMap((u) => u[field] || []).forEach((v) => count.set(v, (count.get(v) || 0) + 1));
  return [...count].sort((a, b) => b[1] - a[1]);
}

export function renderPower(off) {
  $('power-state').textContent = off ? 'The app is OFF for everyone.' : 'The app is ON.';
  $('power').textContent = off ? 'Turn app ON' : 'Turn app OFF';
  $('power').className = off ? '' : 'danger';
}

export function render(users, blocked, onToggle) {
  const since = (days) => users.filter((u) => u.lastSeen?.toDate && Date.now() - u.lastSeen.toDate() < days * 864e5).length;
  $('stats').replaceChildren(...[['Users', users.length], ['Active in 24 hours', since(1)], ['Active in 7 days', since(7)], ['Blocked', blocked.size]]
    .map(([label, value]) => { const card = el('div', '', 'card'); card.append(el('strong', String(value)), el('span', label)); return card; }));

  for (const [id, field] of [['languages', 'languages'], ['categories', 'categories']]) {
    const rows = tally(users, field);
    $(id).replaceChildren(...(rows.length ? rows.map(([name, n]) => el('li', `${name}: ${n}`)) : [el('li', 'No choices yet')]));
  }

  const q = $('find').value.trim().toLowerCase();
  const shown = users
    .filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q))
    .sort((a, b) => (b.lastSeen?.seconds || 0) - (a.lastSeen?.seconds || 0));
  $('users').replaceChildren(...shown.map((u) => {
    const row = el('li', '', 'user');
    const info = el('div');
    info.append(
      el('strong', u.name || u.email),
      el('span', u.email),
      el('small', `Last used ${when(u.lastSeen)} · opened ${u.opens || 0} times · ${(u.languages || []).join(', ') || 'no language'}`),
    );
    const button = el('button', blocked.has(u.id) ? 'Unblock' : 'Block');
    button.type = 'button';
    button.addEventListener('click', () => onToggle(u, blocked.has(u.id)));
    row.append(info, button);
    return row;
  }));
}

async function start() {
  const [{ initializeApp }, auth, db] = await Promise.all(['app', 'auth', 'firestore'].map((m) => import(`${SDK}/firebase-${m}.js`)));
  const app = initializeApp(FIREBASE_CONFIG);
  const session = auth.getAuth(app);
  const store = db.getFirestore(app);
  let users = [];
  let blocked = new Set();
  let off = false;

  const draw = () => render(users, blocked, async (u, isBlocked) => {
    if (!isBlocked && !confirm(`Block ${u.email}?`)) return;
    const ref = db.doc(store, 'blocked', u.id);
    await (isBlocked ? db.deleteDoc(ref) : db.setDoc(ref, { email: u.email, at: db.serverTimestamp() }));
    await load();
  });

  async function load() {
    const [people, stopped, settings] = await Promise.all([
      db.getDocs(db.collection(store, 'users')),
      db.getDocs(db.collection(store, 'blocked')),
      db.getDoc(db.doc(store, 'app', 'settings')),
    ]);
    users = people.docs.map((d) => ({ id: d.id, ...d.data() }));
    blocked = new Set(stopped.docs.map((d) => d.id));
    $('announcement').value = settings.data()?.announcement || '';
    $('off-message').value = settings.data()?.offMessage || '';
    off = Boolean(settings.data()?.off);
    checkBuild(Number(settings.data()?.updateVersion) || 0);
    renderPower(off);
    $('panel').hidden = false;
    draw();
  }

  $('signin').addEventListener('click', () => auth.signInWithPopup(session, new auth.GoogleAuthProvider()).catch(() => { $('status').textContent = 'Could not sign in.'; }));
  $('signout').addEventListener('click', () => auth.signOut(session));
  $('refresh').addEventListener('click', () => load());
  $('find').addEventListener('input', draw);
  $('power').addEventListener('click', async () => {
    if (!off && !confirm('Turn the app OFF for everyone?')) return;
    await db.setDoc(db.doc(store, 'app', 'settings'), { off: !off, offMessage: $('off-message').value.trim() }, { merge: true });
    off = !off;
    renderPower(off);
  });

  // The newest APK published by the build, announced to users only when the owner asks
  let latest = 0;
  async function checkBuild(announced) {
    let text = 'No build has been published yet.';
    try {
      const res = await fetch('https://api.github.com/repos/Shimilshaji/Music-App/releases/latest');
      latest = res.ok ? Number(String((await res.json()).tag_name).replace(/^v/, '')) || 0 : 0;
    } catch (_) {
      latest = 0;
      text = 'Could not check the latest build.';
    }
    if (latest) text = latest > announced ? `Version 1.${latest} is ready. Users have not been told yet.` : `Users have been told about version 1.${latest}.`;
    $('update-status').textContent = text;
    $('send-update').disabled = !(latest > announced);
  }
  $('send-update').addEventListener('click', async () => {
    if (!confirm(`Ask everyone with the Android app to update to 1.${latest}?`)) return;
    await db.setDoc(db.doc(store, 'app', 'settings'), { updateVersion: latest }, { merge: true });
    await checkBuild(latest);
  });
  $('publish').addEventListener('click', async () => {
    await db.setDoc(db.doc(store, 'app', 'settings'), { announcement: $('announcement').value.trim() }, { merge: true });
    $('status').textContent = 'Announcement saved.';
  });

  auth.onAuthStateChanged(session, async (user) => {
    $('signin').hidden = Boolean(user);
    $('signout').hidden = !user;
    $('panel').hidden = true;
    $('status').textContent = '';
    if (!user) return;
    try {
      await load();
    } catch (_) {
      $('status').textContent = `${user.email} is not the owner account, so nothing can be shown.`;
    }
  });
}

if (FIREBASE_CONFIG) start().catch(() => { $('status').textContent = 'Could not load. Check the connection and reload.'; });
