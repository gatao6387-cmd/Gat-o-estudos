# Atualização — Conteúdo programático interativo

Esta atualização integra ao Gatao Estudos o campo exclusivo de PDF do edital, a extração pelo Gemini, o botão no cartão do projeto e o pop-up com marcações e barras de progresso.

## O que foi alterado no aplicativo

- `index.html`: adiciona o campo exclusivo **Conteúdo programático (PDF)** na criação/edição do projeto e o botão **Conteúdo programático** no menu de cada cartão.
- `syllabus-ui.js`: faz o upload do PDF para o bucket privado `editais`, chama a Edge Function, abre o pop-up e salva as marcações no Supabase.
- `sw.js`: atualiza a versão do service worker para forçar a atualização dos arquivos do aplicativo.
- `supabase/functions/extract-syllabus/index.ts`: versão revisada da Edge Function de extração com Gemini.
- `supabase/sql/20261222_save_project_syllabus.sql`: cria uma função SQL transacional para gravar a estrutura do edital sem deixar disciplinas/assuntos parcialmente gravados se ocorrer um erro.

## Etapa 1 — Executar o SQL no Supabase

1. Abra o projeto Supabase do Gatao Estudos.
2. Entre em **SQL Editor** e crie uma consulta nova.
3. Abra o arquivo `supabase/sql/20261222_save_project_syllabus.sql`.
4. Copie todo o conteúdo e execute uma única vez.
5. A consulta cria a função `public.save_project_syllabus` e um auxiliar privado. Ela não apaga tabelas nem registros atuais.

A Edge Function revisada depende dessa função SQL. Portanto, execute esta etapa antes de publicar a Edge Function.

## Etapa 2 — Conferir o Secret do Gemini

Em **Edge Functions → Secrets**, confirme que existe:

- Nome: `GEMINI_API_KEY`
- Valor: a chave gerada no Google AI Studio.

Não coloque a chave no GitHub, no `index.html`, no `syllabus-ui.js` ou neste pacote.

## Etapa 3 — Atualizar a Edge Function

1. No Supabase, abra **Edge Functions → extract-syllabus**.
2. Substitua o código pelo conteúdo de `supabase/functions/extract-syllabus/index.ts`.
3. Salve e faça o deploy da função.

O nome da função deve continuar exatamente `extract-syllabus`.

## Etapa 4 — Publicar os arquivos do aplicativo

Envie para a raiz do repositório GitHub os arquivos atualizados:

- `index.html`
- `syllabus-ui.js`
- `sw.js`

Mantenha os demais arquivos do aplicativo. A pasta `supabase/` e este documento servem como referência para configurar o backend; o GitHub Pages não publica nem implanta Edge Functions automaticamente.

## Etapa 5 — Teste recomendado

1. Entre no Gatao Estudos.
2. Abra **Projetos** e crie um projeto de teste ou edite um existente.
3. No campo **Conteúdo programático (PDF)**, envie um edital PDF de até 20 MB.
4. Aguarde o envio e a análise.
5. No cartão do projeto, abra **Ver mais → Conteúdo programático**.
6. Confira disciplinas, assuntos e subtópicos com o PDF original.
7. Marque e desmarque alguns itens.
8. Feche e abra novamente o pop-up e confirme que as marcações continuam salvas.

## Observações importantes

- Se um novo edital for enviado para um projeto que já possui conteúdo programático, o aplicativo pede confirmação porque a substituição reinicia as marcações anteriores.
- A extração por IA deve ser conferida com o PDF original. Se o Gemini detectar ambiguidade ou baixa legibilidade, o pop-up exibirá um aviso de conferência.
- A função SQL grava a nova estrutura em uma única transação. Se houver falha durante a gravação, a versão anterior do conteúdo programático permanece preservada.
- O bucket `editais` permanece privado e o caminho do arquivo é limitado à pasta do usuário autenticado.
