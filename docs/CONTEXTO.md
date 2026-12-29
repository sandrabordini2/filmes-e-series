# Minha Estante: memória do projeto

_Atualizado em 29/12/2026. Resumo de tudo o que foi feito, para continuar o trabalho em uma nova conversa._

## O que é

Site pessoal para organizar **séries, filmes e livros**: o que já vi ou li, o que está em andamento e o que quero ver ou ler. Cada item concluído tem avaliação de 1 a 5 estrelas e um breve resumo. A data em que foi adicionado aparece em cada item e pode ser editada.

- **Site no ar:** https://sandrabordini2.github.io/filmes-e-series/
- **Código:** https://github.com/sandrabordini2/filmes-e-series (branch `main`, público)
- **Publicação:** GitHub Pages, branch `main`, pasta raiz. Cada push na `main` vai ao ar em 1 a 2 minutos.

## Tecnologias

- HTML5, CSS3 puro e JavaScript com ES Modules. Sem framework e sem etapa de build.
- Firebase JS SDK 13.5.1, carregado do CDN `www.gstatic.com/firebasejs/13.5.1/`, para Authentication (login com Google) e Firestore.
- APIs: **OMDb** (dados do IMDb para séries e filmes, exige chave) **Hardcover** (livros, GraphQL, com conexão da conta por OAuth) e **Open Library** (livros, sem chave, usada como reserva).

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `index.html` | Estrutura: menu, busca, abas, lista, janela de Configurações (`<dialog id="modal-config">`) e o modelo de cartão (`<template id="tpl-item">`) |
| `style.css` | Visual escuro com amarelo IMDb (`--destaque: #f5c518`), responsivo |
| `app.js` | Toda a lógica: páginas, buscas, listas, estrelas, resumo, datas, backup e sincronização |
| `nuvem.js` | Login com Google e leitura e gravação no Firestore |
| `hardcover.js` | Conexão com a Hardcover (OAuth com PKCE), busca e detalhes de livros. O `CLIENT_ID` público fica aqui |
| `firebase-config.js` | Configuração pública do projeto Firebase |
| `README.md` | Documentação e regras do Firestore |

**Cache:** `index.html` carrega `style.css?v=8` e `app.js?v=8`, e `app.js` importa `./nuvem.js?v=8` e `./hardcover.js?v=8`. Ao mudar qualquer um desses arquivos, aumente o número em todos esses lugares. Sem isso, o navegador pode juntar arquivos novos com antigos e o site quebra.

## Como funciona

- **Menu no topo**, com endereço próprio para cada página: `#series`, `#filmes` e `#livros`. A configuração de cada página está no objeto `SECOES` em `app.js`.
- **Três abas em cada página**, guardadas no campo `lista` de cada item:
  - `assistido`: Assistidos, ou Lidos nos livros. Só aqui aparecem as estrelas e o resumo.
  - `andamento`: Em andamento.
  - `quero`: Quero assistir, ou Quero ler.
  - Cada cartão tem um seletor "Status" para trocar de aba.
- **Busca:** séries usam a OMDb com `type=series` e filmes com `type=movie`. Livros usam a Hardcover quando a conta está conectada. Sem conexão, ou se ela falhar ou não achar nada, usam `openlibrary.org/search.json`; nesse caso, a sinopse e os assuntos vêm de `/works/OL…W.json`. Quando o campo de busca fica vazio, os resultados somem.
- **Chave da OMDb:** fica no `localStorage` (`estante.omdbKey`) e, com login, também em `usuarios/{uid}` no Firestore. Ela é editada no link **⚙️ Configurações** do rodapé, que abre a janela com a chave e o backup. Essa janela abre sozinha se você buscar uma série ou filme sem chave. **A chave não fica no código**, porque o repositório é público.
- **Hardcover:** a busca faz duas consultas em `https://api.hardcover.app/v1/graphql`: `search` (devolve os ids) e `books` (devolve os dados). A conexão é feita em ⚙️ Configurações, com escopo `read:catalog` (só leitura do catálogo). Os tokens ficam só no `localStorage` (`estante.hardcover`), nunca no código, no Firestore ou no backup; por isso, é preciso conectar em cada navegador. O acesso dura 1 semana e é renovado sozinho. Com `CLIENT_ID` vazio, a parte da Hardcover fica escondida.
- **Livro repetido:** a busca compara também título e autor, porque o mesmo livro tem ids diferentes na Hardcover e na Open Library.
- **Backup:** exportar e importar arquivos JSON. Na importação, o site completa pôster, ano, elenco e detalhes dos itens que vierem sem `detalhes`.

### Modelo de um item

```json
{
  "imdbId": "tt0108757",
  "titulo": "ER",
  "ano": "1994–2009",
  "tipo": "serie",
  "poster": "https://…",
  "elenco": "Anthony Edwards, …",
  "lista": "assistido",
  "dataAdicionado": "2026-12-01",
  "nota": 4,
  "resumo": "",
  "detalhes": { "genero": "", "notaImdb": "", "duracao": "", "sinopse": "", "diretor": "", "temporadas": "" }
}
```

- `tipo` pode ser `serie`, `filme` ou `livro`.
- Nos livros, `imdbId` é `hc-…` (Hardcover) ou `ol-OL…W` (Open Library), `detalhes.notaHardcover` guarda a nota média da Hardcover, `elenco` guarda os autores, e os campos `link` e `paginas` são preenchidos.
- Temporadas de séries antológicas usam um id próprio e guardam o id do IMDb em `imdbRef`. Exemplo: `tt13207736-ed-gein` com `imdbRef: "tt13207736"`, que é a série Monster.
- Um item sem IMDb (ex.: `manual-personas`) leva a uma busca no IMDb em vez da página do título.

## Firebase

- **Projeto:** `filmes-e-series-24ff3`, no plano gratuito Spark.
- **Authentication:** provedor Google ativo, com domínio autorizado `sandrabordini2.github.io`.
- **Firestore:** `usuarios/{uid}` guarda as preferências (`omdbKey`). `usuarios/{uid}/itens/{imdbId}` guarda cada item.
- **Regras** (cada pessoa só lê e edita a própria lista):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /usuarios/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

- **Sem login**, a lista fica só no `localStorage` (`estante.itens.v1`). No primeiro login, os itens locais são enviados para a nuvem e apagados do navegador.
- As gravações na nuvem são agrupadas a cada 700 ms (função `salvarItem` em `nuvem.js`) para não gravar a cada tecla do resumo.

## Decisões tomadas

- **OMDb em vez da busca interna do IMDb:** o IMDb não tem API pública gratuita, e a busca interna dele (`v3.sg.media-imdb.com`) não aceita chamadas de outros sites.
- **Firebase em vez de Supabase:** no plano gratuito, o Supabase pausa o projeto depois de uma semana sem uso.
- **Open Library em vez de Google Books:** o Google Books sem chave recusou as buscas por excesso de uso (erro 429). Se faltarem livros brasileiros, dá para trocar para o Google Books com uma chave do projeto Firebase.

- **Hardcover por OAuth, e não por token colado no site:** a documentação da Hardcover diz para nunca pedir que alguém cole o token pessoal em um site e não permite consultas com ele no navegador. O caminho indicado para sites sem servidor é o OAuth de "Single-page app". O ID do app é público e pode ficar no código.

## Dados já carregados

- Arquivo `series-assistidas-2026.json`, nesta mesma pasta: 51 séries assistidas em 2026, com nota e data no dia 1º de cada mês. A importação pela janela de Configurações é feita por você, com login.
- Escolhas feitas nesse arquivo:
  - **Personas:** não foi encontrada no IMDb.
  - **Monster:** Ed Gein e Lizzie Borden viraram dois itens.
  - **Versões escolhidas:** Little House on the Prairie de 2026, The Lady de 2025 e Carrie de 2026.

## Histórico (commits na `main`)

1. Site para organizar filmes e séries assistidos
2. Salvar a lista na nuvem com Firebase (login com Google)
3. Ligar ao projeto Firebase
4. Completar pôster e detalhes do IMDb ao importar backup; suportar temporadas de antologias
5. Menu com Séries, Filmes e Livros, livros via Open Library e lista Em andamento
6. Mover chave da OMDb e backup para uma janela de Configurações
7. Evitar que o navegador use arquivos antigos em cache
8. Limpar resultados quando o campo de busca é esvaziado
9. Buscar livros na Hardcover, com a Open Library como reserva

## Pendências e ideias

- **Ativar a Hardcover:** cadastrar o app em https://hardcover.app/account/developer-apps/new (tipo Single-page app, retorno `https://sandrabordini2.github.io/filmes-e-series/`, escopo `read:catalog`), colocar o Client ID em `CLIENT_ID` no `hardcover.js`, aumentar o `?v=` e testar com a conta real. Até aqui, os testes usaram respostas simuladas.
- Confirmar que o login com Google e a gravação no Firestore funcionam depois que o Firestore foi criado em 20/12.
- Confirmar que a importação das 51 séries funcionou.
- Possível troca da Open Library pelo Google Books, se faltarem livros.
- Para trabalhar no código, o Claude precisa de acesso ao repositório pelo app do Claude no GitHub. Esse acesso já foi dado.
