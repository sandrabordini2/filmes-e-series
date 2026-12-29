# 🎬 Minha Estante

Site para organizar **séries, filmes e livros**: o que você já viu ou leu, o que está **em andamento** e o que **quer ver ou ler**. Séries e filmes usam dados do IMDb; livros usam a Hardcover ou a Open Library.

## Funcionalidades

- **Busca com dados do IMDb**: digite o nome (de preferência o título original ou em inglês) e veja pôster, ano e tipo.
- **Menu com três páginas**: 📺 Séries, 🎬 Filmes e 📚 Livros (endereços `#series`, `#filmes` e `#livros`).
- **Três listas em cada página**: Assistidos/Lidos, Em andamento e Quero assistir/ler. O status de cada item pode ser trocado a qualquer momento.
- **Livros pela Hardcover** (<https://hardcover.app>), quando a conta está conectada em ⚙️ Configurações: capa, autor, ano, páginas, gêneros, sinopse e nota. A conexão é por OAuth, só de leitura, e fica só no navegador. Para ativar, cadastre um app do tipo *Single-page app* em <https://hardcover.app/account/developer-apps/new> e coloque o ID (público) em `CLIENT_ID`, no `hardcover.js`.
- **Livros pela Open Library** (sem Hardcover, ou quando ela falha ou não acha o livro) (<https://openlibrary.org>): gratuita, sem chave, com capa, autor, ano, páginas, assuntos e sinopse.
- **Avaliação de 1 a 5 estrelas** e **breve resumo** para os assistidos (clicar de novo na mesma estrela apaga a nota).
- **Data em que foi adicionado**, preenchida automaticamente e editável.
- Filtros por tipo (filme/série), texto, e ordenação por data, título ou avaliação.
- Link direto para a página do título no IMDb.
- Backup: exportar e importar a lista em JSON.

## De onde vêm os dados

O IMDb não oferece uma API pública gratuita, e a busca interna do imdb.com não aceita chamadas de outros sites. Por isso o site usa a **OMDb API**, que entrega os dados do IMDb pelo ID do título (`tt…`): título, ano, pôster, sinopse, gênero, duração, temporadas e nota do IMDb. Cada título tem link direto para a página dele no imdb.com.

Na primeira vez, peça uma chave gratuita em <https://www.omdbapi.com/apikey.aspx> (plano FREE, até 1.000 consultas por dia), ative pelo link do e-mail e cole em ⚙️ Configurações, no fim da página. A chave fica salva só no seu navegador.

## Onde a lista fica salva

- **Com login do Google**: na nuvem, no Firebase (Firestore), em `usuarios/{seu-id}/itens`. A mesma lista aparece em qualquer navegador ou aparelho. Na primeira vez que você entra, os títulos que estavam só no navegador são enviados para a nuvem.
- **Sem login** (ou se `firebase-config.js` estiver vazio): no `localStorage` do navegador.

### Configurar o Firebase

1. Crie um projeto em <https://console.firebase.google.com>.
2. *Authentication* → ative o provedor **Google** e, em *Configurações → Domínios autorizados*, adicione o domínio do site (ex.: `sandrabordini2.github.io`).
3. *Firestore Database* → crie o banco em modo produção e publique estas regras, que deixam cada pessoa ver e editar só a própria lista:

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

4. *Configurações do projeto → Seus apps → Web*: copie o `firebaseConfig` para o arquivo `firebase-config.js`.

## Como usar

É um site estático (HTML, CSS e JavaScript), publicado no GitHub Pages: em *Settings → Pages*, *Deploy from a branch*, branch `main`, pasta `/ (root)`.

Para rodar no computador, use um servidor local (por causa dos módulos JavaScript, abrir o `index.html` direto com dois cliques não funciona), por exemplo: `python3 -m http.server` e abra <http://localhost:8000>.
