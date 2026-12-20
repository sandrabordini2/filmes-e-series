import * as nuvem from './nuvem.js';

/* ============================================================
 * Minha Estante — filmes e séries assistidos e para assistir
 * Dados de títulos: IMDb, via OMDb API (busca e detalhes pelo ID "tt…").
 * Lista salva na nuvem (Firebase/Firestore) quando você entra com
 * o Google; sem login, fica no localStorage do navegador.
 * ============================================================ */

const CHAVE_DADOS = 'estante.itens.v1';
const CHAVE_OMDB = 'estante.omdbKey';

const TIPOS_FILME = new Set(['movie', 'tvMovie', 'short', 'video', 'tvSpecial', 'tvShort']);
const TIPOS_SERIE = new Set(['tvSeries', 'tvMiniSeries']);

let itens = carregar();
let abaAtual = 'assistido';

/* ---------- utilidades ---------- */
const $ = (sel) => document.querySelector(sel);

function hojeISO() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

function formatarData(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

function posterMenor(url, largura = 300) {
  if (!url) return '';
  // Imagens do IMDb aceitam parâmetros de redimensionamento depois de "._V1_"
  return url.replace(/\._V1_.*\.(jpg|png)$/i, `._V1_UX${largura}_.$1`);
}

/* ID do título no IMDb. Normalmente é o próprio imdbId; temporadas de
 * antologias (ex.: Monster) usam um id próprio e guardam o do IMDb em imdbRef. */
function refImdb(item) {
  if (item.imdbRef) return item.imdbRef;
  return /^tt\d+$/.test(item.imdbId) ? item.imdbId : '';
}

function linkImdb(item) {
  const ref = refImdb(item);
  return ref
    ? `https://www.imdb.com/title/${encodeURIComponent(ref)}/`
    : `https://www.imdb.com/find/?q=${encodeURIComponent(item.titulo)}`;
}

function carregar() {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE_DADOS) || '[]');
    return Array.isArray(dados) ? dados : [];
  } catch {
    return [];
  }
}

let usuario = null; // usuário do Google logado (ou null = modo local)

/* Salva a lista. Logado: grava na nuvem só os títulos alterados (ids).
 * Sem login: grava a lista inteira no navegador. */
function salvar(...ids) {
  if (usuario) {
    ids.forEach((id) => {
      const it = itens.find((i) => i.imdbId === id);
      if (it) nuvem.salvarItem(it);
    });
  } else {
    localStorage.setItem(CHAVE_DADOS, JSON.stringify(itens));
  }
  atualizarContadores();
}

function chaveOmdb() {
  return (localStorage.getItem(CHAVE_OMDB) || '').trim();
}

function definirChaveOmdb(valor, sincronizar = true) {
  localStorage.setItem(CHAVE_OMDB, (valor || '').trim());
  [$('#omdb-key'), $('#omdb-key-topo')].forEach((o) => { o.value = chaveOmdb(); });
  $('#aviso-chave').hidden = !!chaveOmdb();
  if (sincronizar && usuario) nuvem.salvarPreferencias({ omdbKey: chaveOmdb() });
}

/* ---------- Busca: OMDb API (dados do IMDb, pelo ID "tt…") ---------- */
async function buscarOmdb(termo) {
  const key = chaveOmdb();
  if (!key) throw new Error('sem chave OMDb');
  const resp = await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&s=${encodeURIComponent(termo)}`);
  const json = await resp.json();
  if (json.Response === 'False') {
    if (/api key/i.test(json.Error || '')) throw new Error('chave');
    return [];
  }
  return json.Search
    .filter((r) => r.Type === 'movie' || r.Type === 'series')
    .map((r) => ({
      imdbId: r.imdbID,
      titulo: r.Title,
      ano: r.Year,
      tipo: r.Type === 'series' ? 'serie' : 'filme',
      poster: r.Poster && r.Poster !== 'N/A' ? r.Poster : '',
      elenco: '',
    }));
}

/* Detalhes extras do IMDb via OMDb (sinopse, gênero, nota, duração) */
async function buscarDetalhes(imdbId) {
  const key = chaveOmdb();
  if (!key) return null;
  try {
    const resp = await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&i=${encodeURIComponent(imdbId)}&plot=short`);
    const j = await resp.json();
    if (j.Response === 'False') return null;
    const v = (x) => (x && x !== 'N/A' ? x : '');
    return {
      genero: v(j.Genre),
      notaImdb: v(j.imdbRating),
      duracao: v(j.Runtime),
      sinopse: v(j.Plot),
      diretor: v(j.Director),
      temporadas: v(j.totalSeasons),
      _poster: v(j.Poster),
      _ano: v(j.Year),
      _elenco: v(j.Actors),
    };
  } catch {
    return null;
  }
}

/* ---------- resultados da busca ---------- */
function renderResultados(lista) {
  const cont = $('#resultados');
  cont.innerHTML = '';
  lista.forEach((r) => {
    const card = document.createElement('div');
    card.className = 'resultado';

    if (r.poster) {
      const img = document.createElement('img');
      img.src = posterMenor(r.poster, 300);
      img.alt = `Pôster de ${r.titulo}`;
      img.loading = 'lazy';
      card.appendChild(img);
    } else {
      const sp = document.createElement('div');
      sp.className = 'sem-poster';
      sp.textContent = '🎞️';
      card.appendChild(sp);
    }

    const corpo = document.createElement('div');
    corpo.className = 'corpo';
    const h = document.createElement('h4');
    h.textContent = r.titulo;
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = [r.tipo === 'serie' ? 'Série' : 'Filme', r.ano].filter(Boolean).join(' · ');
    corpo.append(h, meta);

    const existente = itens.find((i) => i.imdbId === r.imdbId);
    const botoes = document.createElement('div');
    botoes.className = 'botoes';
    if (existente) {
      const aviso = document.createElement('span');
      aviso.className = 'ja-na-lista';
      aviso.textContent = existente.lista === 'assistido' ? '✓ Já está em Assistidos' : '✓ Já está em Quero assistir';
      botoes.appendChild(aviso);
    } else {
      const b1 = document.createElement('button');
      b1.className = 'primario';
      b1.textContent = '✅ Já assisti';
      b1.addEventListener('click', () => adicionar(r, 'assistido'));
      const b2 = document.createElement('button');
      b2.textContent = '⏳ Quero assistir';
      b2.addEventListener('click', () => adicionar(r, 'quero'));
      botoes.append(b1, b2);
    }
    corpo.appendChild(botoes);
    card.appendChild(corpo);
    cont.appendChild(card);
  });
}

let ultimosResultados = [];

async function aoBuscar(ev) {
  ev.preventDefault();
  const termo = $('#campo-busca').value.trim();
  if (!termo) return;
  const status = $('#status-busca');
  status.textContent = 'Buscando no IMDb…';
  $('#resultados').innerHTML = '';
  try {
    if (!chaveOmdb()) {
      status.textContent = 'Cole sua chave gratuita da OMDb no quadro acima para buscar no IMDb.';
      $('#aviso-chave').hidden = false;
      return;
    }
    const res = await buscarOmdb(termo);
    ultimosResultados = res;
    status.textContent = res.length ? `${res.length} resultado(s) para “${termo}”` : `Nada encontrado para “${termo}”.`;
    renderResultados(res);
  } catch (e) {
    console.error(e);
    status.textContent = e.message === 'chave'
      ? 'A chave da OMDb não foi aceita. Confira se ela foi ativada pelo link do e-mail.'
      : 'Não foi possível buscar agora. Verifique sua conexão e tente de novo.';
  }
}

/* ---------- lista ---------- */
async function adicionar(r, lista) {
  if (itens.some((i) => i.imdbId === r.imdbId)) return;
  const novo = {
    imdbId: r.imdbId,
    titulo: r.titulo,
    ano: r.ano,
    tipo: r.tipo,
    poster: r.poster,
    elenco: r.elenco,
    lista,
    dataAdicionado: hojeISO(),
    nota: 0,
    resumo: '',
    detalhes: null,
  };
  itens.unshift(novo);
  salvar(novo.imdbId);
  abrirAba(lista);
  renderResultados(ultimosResultados);

  const det = await buscarDetalhes(r.imdbId);
  if (det) {
    aplicarDetalhes(novo, det);
    salvar(novo.imdbId);
    renderLista();
  }
}

function atualizarItem(imdbId, mudancas) {
  const it = itens.find((i) => i.imdbId === imdbId);
  if (!it) return;
  Object.assign(it, mudancas);
  salvar(imdbId);
}

function remover(imdbId) {
  const it = itens.find((i) => i.imdbId === imdbId);
  if (!it) return;
  itens = itens.filter((i) => i.imdbId !== imdbId);
  if (usuario) nuvem.apagarItem(imdbId);
  salvar();
  renderLista();
  renderResultados(ultimosResultados);
}

function mover(imdbId) {
  const it = itens.find((i) => i.imdbId === imdbId);
  if (!it) return;
  it.lista = it.lista === 'assistido' ? 'quero' : 'assistido';
  salvar(imdbId);
  renderLista();
  renderResultados(ultimosResultados);
}

function montarEstrelas(cont, item) {
  cont.innerHTML = '';
  for (let n = 1; n <= 5; n++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'estrela' + (n <= item.nota ? ' cheia' : '');
    b.textContent = '★';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(n === item.nota));
    b.setAttribute('aria-label', `${n} estrela${n > 1 ? 's' : ''}`);
    b.title = `${n} de 5`;
    b.addEventListener('click', () => {
      // clicar de novo na mesma estrela limpa a avaliação
      item.nota = item.nota === n ? 0 : n;
      atualizarItem(item.imdbId, { nota: item.nota });
      montarEstrelas(cont, item);
    });
    cont.appendChild(b);
  }
}

function renderLista() {
  const cont = $('#lista');
  cont.innerHTML = '';
  const tipo = $('#filtro-tipo').value;
  const ordem = $('#ordem').value;
  const texto = $('#filtro-texto').value.trim().toLowerCase();

  let vis = itens.filter((i) => i.lista === abaAtual);
  if (tipo !== 'todos') vis = vis.filter((i) => i.tipo === tipo);
  if (texto) vis = vis.filter((i) => (i.titulo + ' ' + (i.resumo || '')).toLowerCase().includes(texto));

  vis.sort((a, b) => {
    switch (ordem) {
      case 'data-asc': return (a.dataAdicionado || '').localeCompare(b.dataAdicionado || '');
      case 'titulo': return a.titulo.localeCompare(b.titulo, 'pt-BR');
      case 'nota': return (b.nota || 0) - (a.nota || 0);
      default: return (b.dataAdicionado || '').localeCompare(a.dataAdicionado || '');
    }
  });

  if (!vis.length) {
    const p = document.createElement('p');
    p.className = 'vazio';
    p.textContent = abaAtual === 'assistido'
      ? 'Nenhum título assistido ainda. Use a busca acima para adicionar.'
      : 'Sua lista de “quero assistir” está vazia. Busque algo acima!';
    cont.appendChild(p);
    return;
  }

  const tpl = $('#tpl-item');
  vis.forEach((item) => {
    const el = tpl.content.firstElementChild.cloneNode(true);
    const img = el.querySelector('.poster');
    if (item.poster) {
      img.src = posterMenor(item.poster, 220);
      img.alt = `Pôster de ${item.titulo}`;
    } else {
      img.removeAttribute('src');
      img.alt = '';
    }

    const a = el.querySelector('.titulo a');
    a.textContent = item.titulo;
    a.href = linkImdb(item);

    const d = item.detalhes || {};
    el.querySelector('.meta').textContent = [
      item.tipo === 'serie' ? 'Série' : 'Filme',
      item.ano,
      d.genero,
      d.duracao,
      d.temporadas ? `${d.temporadas} temporada(s)` : '',
      d.notaImdb ? `IMDb ⭐ ${d.notaImdb}` : '',
    ].filter(Boolean).join(' · ');
    el.querySelector('.detalhes').textContent = d.sinopse || item.elenco || '';

    const campoData = el.querySelector('.campo-data');
    campoData.value = item.dataAdicionado || '';
    campoData.addEventListener('change', () => {
      atualizarItem(item.imdbId, { dataAdicionado: campoData.value });
      if (ordem.startsWith('data')) renderLista();
    });

    const avaliacao = el.querySelector('.avaliacao');
    const resumo = el.querySelector('.resumo');
    if (item.lista === 'assistido') {
      montarEstrelas(el.querySelector('.estrelas'), item);
      const ta = el.querySelector('.campo-resumo');
      ta.value = item.resumo || '';
      ta.addEventListener('input', () => atualizarItem(item.imdbId, { resumo: ta.value }));
    } else {
      avaliacao.remove();
      resumo.remove();
    }

    const bMover = el.querySelector('.btn-mover');
    bMover.textContent = item.lista === 'assistido' ? '⏳ Mover para Quero assistir' : '✅ Marcar como assistido';
    bMover.addEventListener('click', () => mover(item.imdbId));
    el.querySelector('.btn-remover').addEventListener('click', () => remover(item.imdbId));

    cont.appendChild(el);
  });
}

function atualizarContadores() {
  $('#cont-assistido').textContent = itens.filter((i) => i.lista === 'assistido').length;
  $('#cont-quero').textContent = itens.filter((i) => i.lista === 'quero').length;
}

function abrirAba(lista) {
  abaAtual = lista;
  document.querySelectorAll('.aba').forEach((b) => b.classList.toggle('ativa', b.dataset.lista === lista));
  const optNota = $('#ordem').querySelector('option[value="nota"]');
  optNota.hidden = lista !== 'assistido';
  if (lista !== 'assistido' && $('#ordem').value === 'nota') $('#ordem').value = 'data-desc';
  renderLista();
}

/* Guarda os detalhes do IMDb e completa pôster, ano e elenco que faltarem */
function aplicarDetalhes(item, det) {
  const { _poster, _ano, _elenco, ...resto } = det;
  item.detalhes = resto;
  if (!item.poster && _poster) item.poster = _poster;
  if (!item.ano && _ano) item.ano = _ano;
  if (!item.elenco && _elenco) item.elenco = _elenco;
}

/* ---------- detalhes pendentes (quando a chave OMDb é colocada depois) ---------- */
async function completarDetalhes() {
  if (!chaveOmdb()) return;
  const pendentes = itens.filter((i) => !i.detalhes);
  for (const it of pendentes) {
    const ref = refImdb(it);
    if (!ref) continue;
    const det = await buscarDetalhes(ref);
    if (det) { aplicarDetalhes(it, det); salvar(it.imdbId); }
  }
  if (pendentes.length) renderLista();
}

/* ---------- backup ---------- */
function exportar() {
  const blob = new Blob([JSON.stringify(itens, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `minha-estante-${hojeISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function importar(ev) {
  const arq = ev.target.files[0];
  if (!arq) return;
  const leitor = new FileReader();
  leitor.onload = () => {
    try {
      const dados = JSON.parse(leitor.result);
      if (!Array.isArray(dados)) throw new Error('formato inválido');
      const validos = dados.filter((d) => d && typeof d.imdbId === 'string' && typeof d.titulo === 'string');
      // mescla: itens importados substituem os de mesmo ID
      const porId = new Map(itens.map((i) => [i.imdbId, i]));
      validos.forEach((d) => porId.set(d.imdbId, {
        ...d,
        lista: d.lista === 'quero' ? 'quero' : 'assistido',
        nota: Math.max(0, Math.min(5, Number(d.nota) || 0)),
      }));
      itens = [...porId.values()];
      salvar(...validos.map((d) => d.imdbId));
      renderLista();
      completarDetalhes();
      alert(`${validos.length} título(s) importado(s).`);
    } catch {
      alert('Não foi possível ler esse arquivo de backup.');
    }
    ev.target.value = '';
  };
  leitor.readAsText(arq);
}

/* ---------- início ---------- */
function iniciar() {
  $('#form-busca').addEventListener('submit', aoBuscar);
  document.querySelectorAll('.aba').forEach((b) => b.addEventListener('click', () => abrirAba(b.dataset.lista)));
  $('#filtro-tipo').addEventListener('change', renderLista);
  $('#ordem').addEventListener('change', renderLista);
  $('#filtro-texto').addEventListener('input', renderLista);

  [$('#omdb-key'), $('#omdb-key-topo')].forEach((c) => {
    c.addEventListener('change', () => {
      definirChaveOmdb(c.value);
      completarDetalhes();
    });
  });
  definirChaveOmdb(chaveOmdb(), false);

  $('#btn-exportar').addEventListener('click', exportar);
  $('#input-importar').addEventListener('change', importar);

  atualizarContadores();
  abrirAba('assistido');
  completarDetalhes();
  iniciarConta();
}

/* ---------- conta Google + nuvem ---------- */
function mostrarAviso(texto) {
  const el = $('#aviso-nuvem');
  el.textContent = texto;
  el.hidden = !texto;
}

function iniciarConta() {
  const caixa = $('#conta');
  if (!nuvem.configurado()) {
    caixa.hidden = true;
    return;
  }
  caixa.hidden = false;
  $('#btn-entrar').addEventListener('click', async () => {
    try { await nuvem.entrar(); } catch (e) {
      console.error(e);
      mostrarAviso('Não foi possível entrar com o Google. Tente de novo.');
    }
  });
  $('#btn-sair').addEventListener('click', () => nuvem.sair());

  nuvem.aoMudarUsuario(async (u) => {
    $('#btn-entrar').hidden = !!u;
    $('#usuario').hidden = !u;
    if (!u) {
      usuario = null;
      itens = carregar();
      mostrarAviso('Sem login, a lista fica só neste navegador. Entre com o Google para salvar na nuvem.');
      atualizarContadores();
      renderLista();
      renderResultados(ultimosResultados);
      return;
    }
    $('#nome-usuario').textContent = u.displayName || u.email || 'Conta conectada';
    mostrarAviso('Carregando sua lista da nuvem…');
    try {
      const [daNuvem, prefs] = await Promise.all([nuvem.carregarItens(), nuvem.carregarPreferencias()]);
      usuario = u;

      // Envia para a nuvem o que estava só neste navegador (uma única vez)
      const locais = carregar();
      const ids = new Set(daNuvem.map((i) => i.imdbId));
      const novos = locais.filter((i) => !ids.has(i.imdbId));
      if (novos.length) await nuvem.salvarVarios(novos);
      localStorage.removeItem(CHAVE_DADOS);
      itens = [...daNuvem, ...novos];

      if (prefs.omdbKey && !chaveOmdb()) definirChaveOmdb(prefs.omdbKey, false);
      else if (chaveOmdb() && prefs.omdbKey !== chaveOmdb()) nuvem.salvarPreferencias({ omdbKey: chaveOmdb() });

      mostrarAviso(novos.length ? `☁️ ${novos.length} título(s) deste navegador foram enviados para a nuvem.` : '');
      if (novos.length) setTimeout(() => mostrarAviso(''), 6000);
      atualizarContadores();
      renderLista();
      renderResultados(ultimosResultados);
      completarDetalhes();
    } catch (e) {
      console.error(e);
      usuario = null;
      mostrarAviso('Não foi possível acessar a nuvem. Confira as regras do Firestore e tente de novo.');
    }
  });
}

iniciar();
