// Hardcover (livros): conexão por OAuth com PKCE e consultas à API GraphQL.
// Documentação: https://docs.hardcover.app/api/oauth/getting-started-spa/
//
// O CLIENT_ID é público, como a configuração do Firebase, e pode ficar no
// código. Os tokens da conta ficam só no localStorage deste navegador: não
// vão para o repositório, nem para o Firestore, nem para o backup.
export const CLIENT_ID = '606a0a85-9c47-4ef3-ab2a-6979f61f5104';

const AUTORIZAR = 'https://hardcover.app/oauth2/authorize';
const API = 'https://api.hardcover.app';
const ESCOPO = 'read:catalog'; // só leitura do catálogo de livros
const CHAVE_SESSAO = 'estante.hardcover';
const CHAVE_PEDIDO = 'estante.hardcover.pedido';

export function configurado() {
  return !!CLIENT_ID;
}

function lerSessao() {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE_SESSAO) || 'null');
    return s && s.acesso ? s : null;
  } catch {
    return null;
  }
}

export function conectado() {
  return configurado() && !!lerSessao();
}

/* Endereço de retorno: precisa ser igual ao cadastrado na Hardcover */
function enderecoRetorno() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

/* ---------- conexão (OAuth + PKCE) ---------- */
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function aleatorio(n) {
  return base64url(crypto.getRandomValues(new Uint8Array(n)));
}

/* Leva à página da Hardcover para autorizar o site */
export async function conectar() {
  const estado = aleatorio(18);
  const verificador = aleatorio(32);
  const resumo = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador));
  sessionStorage.setItem(CHAVE_PEDIDO, JSON.stringify({ estado, verificador }));
  location.assign(`${AUTORIZAR}?${new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: enderecoRetorno(),
    state: estado,
    code_challenge: base64url(new Uint8Array(resumo)),
    code_challenge_method: 'S256',
    scope: ESCOPO,
  })}`);
}

/* Na volta da Hardcover, troca o código pelos tokens.
 * Devolve null (não é uma volta), 'ok', 'recusado' ou 'erro'. */
export async function concluirConexao() {
  const p = new URLSearchParams(location.search);
  let pedido = null;
  try { pedido = JSON.parse(sessionStorage.getItem(CHAVE_PEDIDO) || 'null'); } catch { /* ignora */ }
  if (!p.has('state') || !(p.has('code') || p.has('error'))) return null;
  sessionStorage.removeItem(CHAVE_PEDIDO);
  // tira o código do endereço e volta para a página Livros
  history.replaceState(null, '', `${location.pathname}#livros`);
  if (!pedido || pedido.estado !== p.get('state')) return 'erro';
  if (p.has('iss') && p.get('iss') !== API) return 'erro';
  if (p.has('error')) return p.get('error') === 'access_denied' ? 'recusado' : 'erro';
  try {
    await pedirTokens({
      grant_type: 'authorization_code',
      code: p.get('code'),
      redirect_uri: enderecoRetorno(),
      code_verifier: pedido.verificador,
    });
    return 'ok';
  } catch (e) {
    console.error('Erro ao conectar à Hardcover', e);
    return 'erro';
  }
}

async function pedirTokens(dados) {
  const resp = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    body: new URLSearchParams({ ...dados, client_id: CLIENT_ID }),
  });
  if (!resp.ok) {
    const erro = new Error(`Hardcover respondeu ${resp.status}`);
    erro.recusado = resp.status === 400 || resp.status === 401;
    throw erro;
  }
  const j = await resp.json();
  if (!j.access_token) throw new Error('Hardcover não devolveu o token');
  localStorage.setItem(CHAVE_SESSAO, JSON.stringify({
    acesso: j.access_token,
    renovacao: j.refresh_token || dados.refresh_token || '',
    expira: Date.now() + (Number(j.expires_in) || 3600) * 1000,
  }));
  return j.access_token;
}

/* Renova o acesso. Cada token de renovação só vale uma vez, então a trava
 * impede que duas abas (ou duas buscas) usem o mesmo. */
async function renovar(acessoAntigo) {
  const tarefa = async () => {
    const s = lerSessao();
    if (!s) throw new Error('sessao');
    if (s.acesso !== acessoAntigo) return s.acesso; // outra aba já renovou
    try {
      if (!s.renovacao) throw Object.assign(new Error('sem renovação'), { recusado: true });
      return await pedirTokens({ grant_type: 'refresh_token', refresh_token: s.renovacao });
    } catch (e) {
      if (!e.recusado) throw e; // falha passageira: mantém a conexão
      localStorage.removeItem(CHAVE_SESSAO);
      throw new Error('sessao');
    }
  };
  return navigator.locks ? navigator.locks.request(CHAVE_SESSAO, tarefa) : tarefa();
}

export async function desconectar() {
  const s = lerSessao();
  localStorage.removeItem(CHAVE_SESSAO);
  if (!s) return;
  try {
    await fetch(`${API}/oauth2/revoke`, {
      method: 'POST',
      body: new URLSearchParams({ token: s.acesso, token_type_hint: 'access_token', client_id: CLIENT_ID }),
    });
  } catch (e) {
    console.error('Erro ao revogar o acesso na Hardcover', e);
  }
}

/* ---------- API GraphQL ---------- */
async function consultar(query, variables) {
  const s = lerSessao();
  if (!s) throw new Error('sessao');
  const enviar = (token) => fetch(`${API}/v1/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  let token = s.acesso;
  if (Date.now() > s.expira - 60000) token = await renovar(token);
  let resp = await enviar(token);
  if (resp.status === 401) resp = await enviar(await renovar(token));
  if (resp.status === 429) throw new Error('limite');
  if (!resp.ok) throw new Error(`Hardcover respondeu ${resp.status}`);
  const j = await resp.json();
  if (j.errors && j.errors.length) throw new Error(`Hardcover: ${j.errors[0].message}`);
  return j.data;
}

const CAMPOS = `id slug title description pages release_year rating cached_tags
  image { url }
  contributions { contribution author { name } }`;

function encurtar(texto, max = 400) {
  const t = String(texto || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') + '…' : t;
}

function converter(b) {
  const creditos = (b.contributions || []).filter((c) => c.author && c.author.name);
  // sem papel definido (ou "Author") é autor; o resto é tradutor, ilustrador etc.
  const autores = creditos.filter((c) => !c.contribution || /^author$/i.test(c.contribution));
  const nomes = [...new Set((autores.length ? autores : creditos).map((c) => c.author.name))];
  const generos = (b.cached_tags && Array.isArray(b.cached_tags.Genre) ? b.cached_tags.Genre : [])
    .map((g) => (typeof g === 'string' ? g : g && g.tag)).filter(Boolean);
  const nota = Number(b.rating);
  return {
    imdbId: `hc-${b.id}`,
    titulo: b.title || 'Sem título',
    ano: b.release_year ? String(b.release_year) : '',
    tipo: 'livro',
    poster: (b.image && b.image.url) || '',
    elenco: nomes.slice(0, 3).join(', '),
    link: b.slug ? `https://hardcover.app/books/${encodeURIComponent(b.slug)}` : 'https://hardcover.app',
    paginas: b.pages || '',
    detalhes: {
      genero: generos.slice(0, 3).join(', '),
      sinopse: encurtar(b.description),
      paginas: b.pages ? String(b.pages) : '',
      notaHardcover: nota > 0 ? nota.toFixed(1).replace('.', ',') : '',
    },
  };
}

async function livrosPorId(ids) {
  const d = await consultar(`query Livros($ids: [Int!]!) { books(where: { id: { _in: $ids } }) { ${CAMPOS} } }`, { ids });
  return (d.books || []).map(converter);
}

export async function buscar(termo) {
  const d = await consultar(
    'query Busca($termo: String!) { search(query: $termo, query_type: "Book", per_page: 20, page: 1) { ids } }',
    { termo },
  );
  const ids = ((d.search && d.search.ids) || []).map(Number).filter(Number.isInteger);
  if (!ids.length) return [];
  // a segunda consulta não garante a ordem; mantém a de relevância da busca
  const porId = new Map((await livrosPorId(ids)).map((l) => [l.imdbId, l]));
  return ids.map((id) => porId.get(`hc-${id}`)).filter(Boolean);
}

/* Detalhes de um livro já salvo (ex.: importado de um backup) */
export async function detalhes(item) {
  const id = Number(item.imdbId.replace(/^hc-/, ''));
  if (!conectado() || !Number.isInteger(id)) return null;
  try {
    const [l] = await livrosPorId([id]);
    return l ? { ...l.detalhes, _poster: l.poster, _ano: l.ano, _elenco: l.elenco } : null;
  } catch (e) {
    console.error(e);
    return null;
  }
}
