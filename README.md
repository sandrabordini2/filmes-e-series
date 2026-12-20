# 🎬 Minha Estante de Filmes e Séries

Site para organizar os filmes e séries que você **já assistiu** e os que **quer assistir**, com dados do IMDb.

## Funcionalidades

- **Busca com dados do IMDb**: digite o nome (de preferência o título original ou em inglês) e veja pôster, ano e tipo.
- **Duas listas**: ✅ Assistidos e ⏳ Quero assistir (dá para mover um título de uma para a outra).
- **Avaliação de 1 a 5 estrelas** e **breve resumo** para os assistidos (clicar de novo na mesma estrela apaga a nota).
- **Data em que foi adicionado**, preenchida automaticamente e editável.
- Filtros por tipo (filme/série), texto, e ordenação por data, título ou avaliação.
- Link direto para a página do título no IMDb.
- Backup: exportar e importar a lista em JSON.

## De onde vêm os dados

O IMDb não oferece uma API pública gratuita, e a busca interna do imdb.com não aceita chamadas de outros sites. Por isso o site usa a **OMDb API**, que entrega os dados do IMDb pelo ID do título (`tt…`): título, ano, pôster, sinopse, gênero, duração, temporadas e nota do IMDb. Cada título tem link direto para a página dele no imdb.com.

Na primeira vez, peça uma chave gratuita em <https://www.omdbapi.com/apikey.aspx> (plano FREE, até 1.000 consultas por dia), ative pelo link do e-mail e cole no quadro amarelo do site. A chave fica salva só no seu navegador.

A lista fica salva no `localStorage` do navegador. Use o backup em JSON para levar a lista para outro navegador ou computador.

## Como usar

É um site estático (HTML, CSS e JavaScript, sem instalação):

- **Localmente**: abra o arquivo `index.html` no navegador.
- **Online grátis (GitHub Pages)**: em *Settings → Pages*, escolha *Deploy from a branch*, branch `main`, pasta `/ (root)`. O site fica em `https://<seu-usuario>.github.io/<repositorio>/`. No plano gratuito do GitHub, o Pages exige que o repositório seja público.
