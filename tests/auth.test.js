const path = require('path');
const fs = require('fs');
const APP = require('path').resolve(__dirname,'..');
const ts = require(path.join(APP, 'node_modules/typescript'));

const disk = new Map();
class FakeFile {
  constructor(dir, name) { this.uri = `${dir.uri}/${name}`; }
  get exists() { return disk.has(this.uri); }
  async text() { return disk.get(this.uri); }
  create() { disk.set(this.uri, ''); }
  async write(s) { await new Promise((r) => setTimeout(r, Math.random() * 5)); disk.set(this.uri, s); }
  async move(dest) { disk.set(dest.uri, disk.get(this.uri)); disk.delete(this.uri); }
}
class FirebaseError extends Error { constructor(code) { super(code); this.code = code; } }
let persistenceArg = null;
const mocks = {
  'expo-file-system': { File: FakeFile, Paths: { document: { uri: 'file:///docs' } } },
  'firebase/auth': { getReactNativePersistence: (s) => { persistenceArg = s; return { type: 'LOCAL' }; } },
  'firebase/app': { FirebaseError },
  react: { useEffect() {}, useSyncExternalStore: (s, g) => g() },
};
function load(rel, extraMocks = {}) {
  const file = path.join(APP, rel);
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = { exports: {} };
  const req = (id) => extraMocks[id] ?? mocks[id] ?? require(id);
  new Function('require', 'module', 'exports', 'process', out)(req, m, m.exports, { env: {} });
  return m.exports;
}
let fails = 0;
const check = (l, ok, x = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${l}${x ? '  ' + x : ''}`); };

(async () => {
  // ---- storage adapter ----
  let p = load('src/lib/auth-persistence.ts');
  const s = p.fileStorage;
  check('missing key -> null', (await s.getItem('a')) === null);
  // Fire many concurrent writes like Firebase may do
  await Promise.all([s.setItem('a', '1'), s.setItem('b', '2'), s.setItem('__sak', '1'), s.removeItem('__sak'), s.setItem('a', '3')]);
  check('concurrent writes all applied in order', (await s.getItem('a')) === '3' && (await s.getItem('b')) === '2' && (await s.getItem('__sak')) === null);
  check('temp file cleaned up', !disk.has('file:///docs/firebase-auth-session.tmp.json'));
  // "Reopen the app": fresh module, same disk
  p = load('src/lib/auth-persistence.ts');
  check('session survives restart', (await p.fileStorage.getItem('a')) === '3' && (await p.fileStorage.getItem('b')) === '2');
  await p.fileStorage.removeItem('a');
  p = load('src/lib/auth-persistence.ts');
  check('removal survives restart (sign-out stays signed out)', (await p.fileStorage.getItem('a')) === null);
  disk.set('file:///docs/firebase-auth-session.json', '{oops');
  p = load('src/lib/auth-persistence.ts');
  check('corrupt file -> treated as signed out, no crash', (await p.fileStorage.getItem('b')) === null);
  p.getAuthPersistence();
  check('adapter is what Firebase receives', persistenceArg === p.fileStorage);

  // ---- validation & messages (auth.ts, with firebase.ts mocked as not configured) ----
  const a = load('src/lib/auth.ts', { '@/lib/firebase': { getFirebaseAuth: () => null, isFirebaseConfigured: false } });
  check('unconfigured -> not_configured state', a.useAuth().status === 'not_configured');
  check('email required', a.validateEmail('  ') === 'Enter your email address.');
  check('email format', a.validateEmail('bob@') !== null && a.validateEmail(' a@b.co ') === null);
  check('password min length', a.validateNewPassword('1234567') !== null && a.validateNewPassword('12345678') === null);
  check('confirm must match', a.validateConfirm('abcdefgh', 'abcdefgx') === 'Passwords don’t match.' && a.validateConfirm('x', 'x') === null);
  check('wrong password message', a.authErrorMessage(new FirebaseError('auth/invalid-credential')).startsWith('That email and password'));
  check('email in use message', a.authErrorMessage(new FirebaseError('auth/email-already-in-use')).includes('already exists'));
  check('network message', a.authErrorMessage(new FirebaseError('auth/network-request-failed')).includes('internet'));
  check('unknown code shown', a.authErrorMessage(new FirebaseError('auth/weird')).includes('auth/weird'));
  let msg = '';
  try { await a.signIn('a@b.co', 'x'); } catch (e) { msg = a.authErrorMessage(e); }
  check('actions without config give a clear message', msg.includes('isn’t set up'), msg);

  // ---- firebase.ts reports missing env names ----
  const f = load('src/lib/firebase.ts', { 'firebase/app': {}, '@/lib/auth-persistence': {} });
  check('lists all 6 missing variables', f.missingFirebaseEnv.length === 6 && f.isFirebaseConfigured === false && f.getFirebaseAuth() === null, f.missingFirebaseEnv.join(','));

  // ---- contrast ----
  const hex = (h) => [0, 2, 4].map((i) => parseInt(h.slice(1 + i, 3 + i), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = (h) => { const [r, g, b] = hex(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (x, y) => { const [m, n] = [L(x), L(y)].sort((u, v) => v - u); return (m + 0.05) / (n + 0.05); };
  for (const [l, fg, bg] of [
    ['L error on errorBg', '#A12A1E', '#FCE9E5'], ['L error on card', '#A12A1E', '#FFFFFF'], ['L error on background', '#A12A1E', '#FBF7EF'],
    ['L success on successBg', '#1E5B37', '#E4F2E8'], ['L brand link on background', '#1F4D33', '#FBF7EF'], ['L placeholder on card', '#55645A', '#FFFFFF'],
    ['D error on errorBg', '#FFB4A8', '#3A1E1A'], ['D error on background', '#FFB4A8', '#111712'], ['D error on card', '#FFB4A8', '#1A231D'],
    ['D success on successBg', '#A8E0BC', '#17301F'], ['D placeholder on card', '#B4C0B7', '#1A231D'],
  ]) { const r = ratio(fg, bg); check(`contrast ${l} ${r.toFixed(2)}:1`, r >= 4.5); }

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
})();
