// Integração com o Firebase: login com Google e lista no Firestore.
// Estrutura: usuarios/{uid}            → preferências (chave OMDb)
//            usuarios/{uid}/itens/{tt} → cada filme ou série
import { firebaseConfig } from './firebase-config.js';

const VERSAO = '13.5.1';
const CDN = `https://www.gstatic.com/firebasejs/${VERSAO}`;

let fb = null; // { auth, db, mod }
let uid = null;
const pendentes = new Map(); // gravações agrupadas (ex.: digitação do resumo)

export function configurado() {
  return !!(firebaseConfig && firebaseConfig.apiKey);
}

async function carregarSdk() {
  if (fb) return fb;
  const [app, auth, fs] = await Promise.all([
    import(`${CDN}/firebase-app.js`),
    import(`${CDN}/firebase-auth.js`),
    import(`${CDN}/firebase-firestore.js`),
  ]);
  const a = app.initializeApp(firebaseConfig);
  fb = { auth: auth.getAuth(a), db: fs.getFirestore(a), authMod: auth, fs };
  return fb;
}

export async function aoMudarUsuario(cb) {
  const { auth, authMod } = await carregarSdk();
  authMod.onAuthStateChanged(auth, (u) => {
    uid = u ? u.uid : null;
    cb(u);
  });
}

export async function entrar() {
  const { auth, authMod } = await carregarSdk();
  const prov = new authMod.GoogleAuthProvider();
  prov.setCustomParameters({ prompt: 'select_account' });
  await authMod.signInWithPopup(auth, prov);
}

export async function sair() {
  await descarregar();
  const { auth, authMod } = await carregarSdk();
  await authMod.signOut(auth);
}

function refItens() {
  return fb.fs.collection(fb.db, 'usuarios', uid, 'itens');
}

function limpar(item) {
  // Firestore não aceita "undefined"
  return JSON.parse(JSON.stringify(item));
}

export async function carregarItens() {
  const snap = await fb.fs.getDocs(refItens());
  return snap.docs.map((d) => d.data());
}

export function salvarItem(item) {
  if (!uid) return;
  const id = item.imdbId;
  clearTimeout(pendentes.get(id)?.t);
  const t = setTimeout(() => gravar(id), 700);
  pendentes.set(id, { t, item });
}

async function gravar(id) {
  const p = pendentes.get(id);
  if (!p) return;
  pendentes.delete(id);
  try {
    await fb.fs.setDoc(fb.fs.doc(refItens(), id), limpar(p.item));
  } catch (e) {
    console.error('Erro ao salvar na nuvem', e);
  }
}

async function descarregar() {
  const ids = [...pendentes.keys()];
  ids.forEach((id) => clearTimeout(pendentes.get(id).t));
  await Promise.all(ids.map(gravar));
}
window.addEventListener('pagehide', () => { descarregar(); });

export async function salvarVarios(lista) {
  for (let i = 0; i < lista.length; i += 400) {
    const lote = fb.fs.writeBatch(fb.db);
    lista.slice(i, i + 400).forEach((it) => lote.set(fb.fs.doc(refItens(), it.imdbId), limpar(it)));
    await lote.commit();
  }
}

export async function apagarItem(id) {
  if (!uid) return;
  clearTimeout(pendentes.get(id)?.t);
  pendentes.delete(id);
  try {
    await fb.fs.deleteDoc(fb.fs.doc(refItens(), id));
  } catch (e) {
    console.error('Erro ao apagar na nuvem', e);
  }
}

export async function carregarPreferencias() {
  const snap = await fb.fs.getDoc(fb.fs.doc(fb.db, 'usuarios', uid));
  return snap.exists() ? snap.data() : {};
}

export async function salvarPreferencias(dados) {
  if (!uid) return;
  try {
    await fb.fs.setDoc(fb.fs.doc(fb.db, 'usuarios', uid), dados, { merge: true });
  } catch (e) {
    console.error('Erro ao salvar preferências', e);
  }
}
