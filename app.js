import * as nuvem from './nuvem.js?v=9';
import * as hardcover from './hardcover.js?v=9';

/* ============================================================
 * Minha Estante — séries, filmes e livros
 * Séries e filmes: dados do IMDb via OMDb API (pelo ID "tt…").
 * Livros: Hardcover, quando conectada; senão, Open Library (sem chave).
 * Lista salva na nuvem (Firebase/Firestore) quando você entra com
 * o Google; sem login, fica no localStorage do navegador.
 * ============================================================ */

const CHAVE_DADOS = 'estante.itens.v1';
const CHAVE_OMDB = 'estante.omdbKey';

/* Cada página do menu. "lista" de um item: assistido (concluído),
 * andamento ou quero. O valor "assistido" vale também para livros lidos. */
const SECOES = {
  series: {
    tipo: 'serie', nome: 'Séries', fonte: 'omdb', omdbType: 'series',
    busca: 'Busque uma série no IMDb…',
    abas: { assistido: '✅ Assistidas', andamento: '▶️ Em andamento', quero: '⏳ Quero assistir' },
    botoes: { assistido: '✅ Já assisti', andamento: '▶️ Estou assistindo', quero: '⏳ Quero assistir' },
    vazio: { assistido: 'Nenhuma série assistida ainda.', andamento: 'Nenhuma série em andamento.', quero: 'Nenhuma série na lista de desejos.' },
  },
  filmes: {
    tipo: 'filme', nome: 'Filmes', fonte: 'omdb', omdbType: 'movie',
    busca: 'Busque um filme no IMDb…',
    abas: { assistido: '✅ Assistidos', andamento: '▶️ Em andamento', quero: '⏳ Quero assistir' },
    botoes: { assistido: '✅ Já assisti', andamento: '▶️ Estou assistindo', quero: '⏳ Quero assistir' },
    vazio: { assistido: 'Nenhum filme assistido ainda.', andamento: 'Nenhum filme em andamento.', quero: 'Nenhum filme na lista de desejos.' },
  },
  livros: {
    tipo: 'livro', nome: 'Livros', fonte: 'livros',
    busca: 'Busque um livro pelo título ou autor…',
    abas: { assistido: '✅ Lidos', andamento: '📖 Em andamento', quero: '⏳ Quero ler' },
    botoes: { assistido: '✅ Já li', andamento: '📖 Estou lendo', quero: '⏳ Quero ler' },
    vazio: { assistido: 'Nenhum livro lido ainda.', andamento: 'Nenhum livro em andamento.', quero: 'Nenhum livro na lista de desejos.' },
  },
};
const LISTAS = ['assistido', 'andamento', 'quero'];

let itens = carregar();
let secaoAtual = 'series';
let abaAtual = 'assistido';
let usuario = null; // usuário do Google logado (ou null = modo local)
let ultimosResultados = [];
let numeroBusca = 0; // descarta respostas de buscas antigas

/* ---------- utilidades ---------- */
const $ = (sel) => document.querySelector(sel);
const secao = () => SECOES[secaoAtual];

function hojeISO() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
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

function linkDoItem(item) {
  if (item.link) return item.link;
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

/* Salva a lista. Logado: grava na nuvem só os itens alterados (ids).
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
  [$('#omdb-key')].forEach((o) => { o.value = chaveOmdb(); });
  atualizarAvisoChave();
  if (sincronizar && usuario) nuvem.salvarPreferencias({ omdbKey: chaveOmdb() });
}

function atualizarAvisoChave() {}

function abrirConfiguracoes() {
  const m = $('#modal-config');
  if (!m.open) m.showModal();
  if (!chaveOmdb()) $('#omdb-key').focus();
}

/* ---------- OMDb (dados do IMDb) ---------- */
async function buscarOmdb(termo, tipoOmdb) {
  const key = chaveOmdb();
  const resp = await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&type=${tipoOmdb}&s=${encodeURIComponent(termo)}`);
  const json = await resp.json();
  if (json.Response === 'False') {
    if (/api key/i.test(json.Error || '')) throw new Error('chave');
    return [];
  }
  return json.Search.map((r) => ({
    imdbId: r.imdbID,
    titulo: r.Title,
    ano: r.Year,
    tipo: r.Type === 'series' ? 'serie' : 'filme',
    poster: r.Poster && r.Poster !== 'N/A' ? r.Poster : '',
    elenco: '',
  }));
}

async function detalhesOmdb(imdbId) {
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

/* ---------- Open Library (livros) ---------- */
async function buscarOpenLibrary(termo) {
  const campos = 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median';
  const resp = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(termo)}&limit=20&fields=${campos}`);
  if (!resp.ok) throw new Error(`Open Library respondeu ${resp.status}`);
  const json = await resp.json();
  return (json.docs || []).map((d) => ({
    imdbId: 'ol-' + d.key.replace('/works/', ''),
    titulo: d.title,
    ano: d.first_publish_year ? String(d.first_publish_year) : '',
    tipo: 'livro',
    poster: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '',
    elenco: (d.author_name || []).slice(0, 3).join(', '),
    link: `https://openlibrary.org${d.key}`,
    paginas: d.number_of_pages_median || '',
  }));
}

async function detalhesLivro(item) {
  if (item.imdbId.startsWith('hc-')) return hardcover.detalhes(item);
  const chave = item.imdbId.replace(/^ol-/, '');
  if (!/^OL\d+W$/.test(chave)) return null;
  try {
    const resp = await fetch(`https://openlibrary.org/works/${chave}.json`);
    if (!resp.ok) return null;
    const j = await resp.json();
    let sinopse = typeof j.description === 'string' ? j.description : (j.description && j.description.value) || '';
    sinopse = sinopse.split(/\r?\n\r?\n|-{5,}/)[0].trim();
    if (sinopse.length > 400) sinopse = sinopse.slice(0, 400).replace(/\s+\S*$/, '') + '…';
    return {
      genero: (j.subjects || []).slice(0, 3).join(', '),
      sinopse,
      paginas: item.paginas ? String(item.paginas) : '',
    };
  } catch {
    return null;
  }
}

/* Busca na Hardcover quando ela está conectada. Se ela falhar ou não achar
 * nada, usa a Open Library, para a página Livros nunca ficar sem busca. */
async function buscarLivros(termo) {
  let aviso = '';
  if (hardcover.conectado()) {
    try {
      const res = await hardcover.buscar(termo);
      if (res.length) return { res, fonte: 'Hardcover', aviso };
      aviso = 'A Hardcover não encontrou esse livro.';
    } catch (e) {
      console.error(e);
      aviso = e.message === 'sessao' ? 'A conexão com a Hardcover expirou. Conecte de novo em ⚙️ Configurações.'
        : e.message === 'limite' ? 'O limite de consultas da Hardcover foi atingido por enquanto.'
          : 'A Hardcover não respondeu agora.';
      atualizarHardcover();
    }
  }
  return { res: await buscarOpenLibrary(termo), fonte: 'Open Library', aviso };
}

async function buscarDetalhes(item) {
  if (item.tipo === 'livro') return detalhesLivro(item);
  const ref = refImdb(item);
  return ref ? detalhesOmdb(ref) : null;
}

/* Guarda os detalhes e completa pôster, ano e elenco que faltarem */
function aplicarDetalhes(item, det) {
  const { _poster, _ano, _elenco, ...resto } = det;
  item.detalhes = resto;
  if (!item.poster && _poster) item.poster = _poster;
  if (!item.ano && _ano) item.ano = _ano;
  if (!item.elenco && _elenco) item.elenco = _elenco;
}

/* Procura na lista o mesmo título. Nos livros, compara também título e autor,
 * porque o mesmo livro tem ids diferentes na Hardcover e na Open Library. */
function acharNaLista(r) {
  const igual = itens.find((i) => i.imdbId === r.imdbId);
  if (igual || r.tipo !== 'livro') return igual;
  const chave = (l) => {
    const n = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const autor = n((l.elenco || '').split(',')[0]);
    return autor && `${n(l.titulo)}|${autor}`;
  };
  const k = chave(r);
  return k ? itens.find((i) => i.tipo === 'livro' && chave(i) === k) : undefined;
}

/* ---------- resultados da busca ---------- */
function renderResultados(lista) {
  const cont = $('#resultados');
  cont.innerHTML = '';
  const s = secao();
  lista.forEach((r) => {
    const card = document.createElement('div');
    card.className = 'resultado';

    if (r.poster) {
      const img = document.createElement('img');
      img.src = posterMenor(r.poster, 300);
      img.alt = `Capa de ${r.titulo}`;
      img.loading = 'lazy';
      card.appendChild(img);
    } else {
      const sp = document.createElement('div');
      sp.className = 'sem-poster';
      sp.textContent = r.tipo === 'livro' ? '📚' : '🎞️';
      card.appendChild(sp);
    }

    const corpo = document.createElement('div');
    corpo.className = 'corpo';
    const h = document.createElement('h4');
    h.textContent = r.titulo;
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = [r.elenco && r.tipo === 'livro' ? r.elenco : '', r.ano].filter(Boolean).join(' · ');
    corpo.append(h, meta);

    const existente = acharNaLista(r);
    const botoes = document.createElement('div');
    botoes.className = 'botoes';
    if (existente) {
      const aviso = document.createElement('span');
      aviso.className = 'ja-na-lista';
      const sx = SECOES[secaoDoTipo(existente.tipo)] || s;
      aviso.textContent = `✓ Já está em ${sx.abas[existente.lista].replace(/^\S+\s/, '')}`;
      botoes.appendChild(aviso);
    } else {
      LISTAS.forEach((lst, i) => {
        const b = document.createElement('button');
        if (i === 0) b.className = 'primario';
        b.textContent = s.botoes[lst];
        b.addEventListener('click', () => adicionar(r, lst));
        botoes.appendChild(b);
      });
    }
    corpo.appendChild(botoes);
    card.appendChild(corpo);
    cont.appendChild(card);
  });
}

function secaoDoTipo(tipo) {
  return Object.keys(SECOES).find((k) => SECOES[k].tipo === tipo);
}

async function aoBuscar(ev) {
  ev.preventDefault();
  const termo = $('#campo-busca').value.trim();
  if (!termo) return;
  const s = secao();
  const status = $('#status-busca');
  const minhaBusca = ++numeroBusca;
  $('#resultados').innerHTML = '';
  try {
    let res;
    let origem = '';
    let aviso = '';
    if (s.fonte === 'omdb') {
      if (!chaveOmdb()) {
        status.textContent = 'Para buscar no IMDb, cole sua chave gratuita da OMDb em ⚙️ Configurações, no fim da página.';
        abrirConfiguracoes();
        return;
      }
      status.textContent = 'Buscando no IMDb…';
      res = await buscarOmdb(termo, s.omdbType);
    } else {
      status.textContent = 'Buscando livros…';
      const livros = await buscarLivros(termo);
      res = livros.res;
      origem = ` na ${livros.fonte}`;
      aviso = livros.aviso ? `${livros.aviso} ` : '';
    }
    // outra busca começou, ou a página mudou, enquanto esta carregava
    if (minhaBusca !== numeroBusca) return;
    ultimosResultados = res;
    status.textContent = aviso + (res.length ? `${res.length} resultado(s) para “${termo}”${origem}` : `Nada encontrado para “${termo}”${origem}.`);
    renderResultados(res);
  } catch (e) {
    console.error(e);
    if (minhaBusca !== numeroBusca) return;
    status.textContent = e.message === 'chave'
      ? 'A chave da OMDb não foi aceita. Confira se ela foi ativada pelo link do e-mail.'
      : 'Não foi possível buscar agora. Verifique sua conexão e tente de novo.';
  }
}

/* ---------- lista ---------- */
async function adicionar(r, lista) {
  if (acharNaLista(r)) return;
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
    detalhes: r.detalhes || null,
  };
  if (r.link) novo.link = r.link;
  if (r.paginas) novo.paginas = r.paginas;
  itens.unshift(novo);
  salvar(novo.imdbId);
  abrirAba(lista);
  renderResultados(ultimosResultados);

  if (novo.detalhes) return; // a Hardcover já traz tudo na busca
  const det = await buscarDetalhes(novo);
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
  itens = itens.filter((i) => i.imdbId !== imdbId);
  if (usuario) nuvem.apagarItem(imdbId);
  salvar();
  renderLista();
  renderResultados(ultimosResultados);
}

function mudarLista(imdbId, lista) {
  atualizarItem(imdbId, { lista });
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

function textoMeta(item) {
  const d = item.detalhes || {};
  if (item.tipo === 'livro') {
    return [
      'Livro',
      item.elenco,
      item.ano,
      d.genero,
      d.paginas ? `${d.paginas} páginas` : '',
      d.notaHardcover ? `Hardcover ⭐ ${d.notaHardcover}` : '',
    ].filter(Boolean).join(' · ');
  }
  return [
    item.tipo === 'serie' ? 'Série' : 'Filme',
    item.ano,
    d.genero,
    d.duracao,
    d.temporadas ? `${d.temporadas} temporada(s)` : '',
    d.notaImdb ? `IMDb ⭐ ${d.notaImdb}` : '',
  ].filter(Boolean).join(' · ');
}

function renderLista() {
  const cont = $('#lista');
  cont.innerHTML = '';
  const s = secao();
  const ordem = $('#ordem').value;
  const texto = $('#filtro-texto').value.trim().toLowerCase();

  let vis = itens.filter((i) => i.tipo === s.tipo && i.lista === abaAtual);
  if (texto) vis = vis.filter((i) => (i.titulo + ' ' + (i.elenco || '') + ' ' + (i.resumo || '')).toLowerCase().includes(texto));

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
    p.textContent = `${s.vazio[abaAtual]} Use a busca acima para adicionar.`;
    cont.appendChild(p);
    return;
  }

  const tpl = $('#tpl-item');
  vis.forEach((item) => {
    const el = tpl.content.firstElementChild.cloneNode(true);
    const img = el.querySelector('.poster');
    if (item.poster) {
      img.src = posterMenor(item.poster, 220);
      img.alt = `Capa de ${item.titulo}`;
    } else {
      img.removeAttribute('src');
      img.alt = '';
    }

    const a = el.querySelector('.titulo a');
    a.textContent = item.titulo;
    a.href = linkDoItem(item);

    const d = item.detalhes || {};
    el.querySelector('.meta').textContent = textoMeta(item);
    el.querySelector('.detalhes').textContent = d.sinopse || (item.tipo === 'livro' ? '' : item.elenco) || '';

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

    const sel = el.querySelector('.campo-status');
    LISTAS.forEach((lst) => {
      const o = document.createElement('option');
      o.value = lst;
      o.textContent = s.abas[lst];
      sel.appendChild(o);
    });
    sel.value = item.lista;
    sel.addEventListener('change', () => mudarLista(item.imdbId, sel.value));
    el.querySelector('.btn-remover').addEventListener('click', () => remover(item.imdbId));

    cont.appendChild(el);
  });
}

function atualizarContadores() {
  const t = secao().tipo;
  LISTAS.forEach((lst) => {
    $(`#cont-${lst}`).textContent = itens.filter((i) => i.tipo === t && i.lista === lst).length;
  });
  Object.keys(SECOES).forEach((k) => {
    const el = document.querySelector(`.menu a[data-secao="${k}"] .contador`);
    if (el) el.textContent = itens.filter((i) => i.tipo === SECOES[k].tipo).length;
  });
}

function abrirAba(lista) {
  abaAtual = lista;
  document.querySelectorAll('.aba').forEach((b) => {
    const ativa = b.dataset.lista === lista;
    b.classList.toggle('ativa', ativa);
    b.setAttribute('aria-selected', String(ativa));
  });
  const optNota = $('#ordem').querySelector('option[value="nota"]');
  optNota.hidden = lista !== 'assistido';
  if (lista !== 'assistido' && $('#ordem').value === 'nota') $('#ordem').value = 'data-desc';
  renderLista();
}

/* ---------- menu (páginas Séries, Filmes e Livros) ---------- */
function abrirSecao(nome) {
  if (!SECOES[nome]) nome = 'series';
  const mudou = nome !== secaoAtual;
  secaoAtual = nome;
  const s = secao();
  document.querySelectorAll('.menu a').forEach((a) => {
    const ativa = a.dataset.secao === nome;
    a.classList.toggle('ativa', ativa);
    if (ativa) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.title = `${s.nome} · Minha Estante`;
  $('#campo-busca').placeholder = s.busca;
  $('#campo-busca').setAttribute('aria-label', s.busca);
  LISTAS.forEach((lst) => {
    $(`.aba[data-lista="${lst}"] .rotulo-aba`).textContent = s.abas[lst];
  });
  if (mudou) {
    numeroBusca++;
    ultimosResultados = [];
    $('#resultados').innerHTML = '';
    $('#status-busca').textContent = '';
    $('#campo-busca').value = '';
    $('#filtro-texto').value = '';
  }
  atualizarAvisoChave();
  atualizarContadores();
  abrirAba(mudou ? 'assistido' : abaAtual);
}

function secaoDaUrl() {
  return (location.hash || '').replace('#', '') || 'series';
}

/* ---------- detalhes pendentes (ex.: itens importados) ---------- */
async function completarDetalhes() {
  const pendentes = itens.filter((i) => !i.detalhes && (i.tipo === 'livro' || chaveOmdb()));
  for (const it of pendentes) {
    const det = await buscarDetalhes(it);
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
        tipo: ['serie', 'filme', 'livro'].includes(d.tipo) ? d.tipo : 'filme',
        lista: LISTAS.includes(d.lista) ? d.lista : 'assistido',
        nota: Math.max(0, Math.min(5, Number(d.nota) || 0)),
      }));
      itens = [...porId.values()];
      salvar(...validos.map((d) => d.imdbId));
      renderLista();
      completarDetalhes();
      alert(`${validos.length} item(ns) importado(s).`);
    } catch {
      alert('Não foi possível ler esse arquivo de backup.');
    }
    ev.target.value = '';
  };
  leitor.readAsText(arq);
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

      mostrarAviso(novos.length ? `☁️ ${novos.length} item(ns) deste navegador foram enviados para a nuvem.` : '');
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

/* ---------- Hardcover (conexão) ---------- */
function atualizarHardcover() {
  const ligada = hardcover.conectado();
  $('#config-hardcover').hidden = !hardcover.configurado();
  $('#fonte-hardcover').hidden = !hardcover.configurado();
  $('#hardcover-estado').textContent = ligada ? '✅ Conectada neste navegador.' : 'Não conectada: a busca de livros usa a Open Library.';
  $('#btn-hardcover').textContent = ligada ? 'Desconectar' : 'Conectar à Hardcover';
}

async function iniciarHardcover() {
  atualizarHardcover();
  $('#btn-hardcover').addEventListener('click', async () => {
    if (hardcover.conectado()) {
      await hardcover.desconectar();
      atualizarHardcover();
    } else {
      await hardcover.conectar();
    }
  });
  const volta = await hardcover.concluirConexao();
  if (!volta) return;
  abrirSecao('livros');
  atualizarHardcover();
  $('#status-busca').textContent = {
    ok: '✅ Hardcover conectada. Já pode buscar seus livros.',
    recusado: 'A conexão com a Hardcover foi cancelada. A busca continua pela Open Library.',
    erro: 'Não foi possível conectar à Hardcover. Tente de novo em ⚙️ Configurações.',
  }[volta];
  if (volta === 'ok') completarDetalhes();
}

/* ---------- início ---------- */
function iniciar() {
  $('#form-busca').addEventListener('submit', aoBuscar);
  // Campo de busca vazio: some com os resultados
  $('#campo-busca').addEventListener('input', () => {
    if ($('#campo-busca').value.trim()) return;
    numeroBusca++;
    ultimosResultados = [];
    $('#resultados').innerHTML = '';
    $('#status-busca').textContent = '';
  });
  document.querySelectorAll('.aba').forEach((b) => b.addEventListener('click', () => abrirAba(b.dataset.lista)));
  $('#ordem').addEventListener('change', renderLista);
  $('#filtro-texto').addEventListener('input', renderLista);
  window.addEventListener('hashchange', () => abrirSecao(secaoDaUrl()));

  [$('#omdb-key')].forEach((c) => {
    c.addEventListener('change', () => {
      definirChaveOmdb(c.value);
      completarDetalhes();
    });
  });

  $('#btn-config').addEventListener('click', abrirConfiguracoes);
  $('#modal-config').addEventListener('close', () => {
    // garante que a chave digitada seja salva mesmo sem sair do campo
    if ($('#omdb-key').value.trim() !== chaveOmdb()) {
      definirChaveOmdb($('#omdb-key').value);
      completarDetalhes();
    }
  });
  $('#btn-exportar').addEventListener('click', exportar);
  $('#input-importar').addEventListener('change', importar);

  secaoAtual = '';
  definirChaveOmdbInicial();
  abrirSecao(secaoDaUrl());
  completarDetalhes();
  iniciarConta();
  iniciarHardcover();
}

function definirChaveOmdbInicial() {
  [$('#omdb-key')].forEach((o) => { o.value = chaveOmdb(); });
}

iniciar();
