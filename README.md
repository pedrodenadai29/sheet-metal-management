# Gestão de Chapas

Aplicação web para registrar e acompanhar solicitações de novos códigos de chapas, consultar chapas e bobinas, apoiar a gestão de consumo e manter histórico das tratativas.

## Funcionalidades identificadas

- Registro e acompanhamento de solicitações de novos códigos de chapas.
- Consulta e gestão de chapas e bobinas.
- Fluxos de decisão e atualização de status das solicitações.
- Consulta pública de solicitações e área administrativa.
- Gestão de usuários e notificações.
- Anexos e modelos de e-mail para eventos do processo.
- Importação de dados de consumo e consulta por fábrica.
- Indicadores, históricos, filtros e exportações.
- Sessão com encerramento por inatividade configurado para 30 minutos.

## Arquitetura e dependências

O repositório contém o frontend e artefatos de estrutura do Supabase. O JavaScript também consome endpoints HTTP /api/* para autenticação, solicitações, chapas, bobinas, usuários e consumo.

**O backend que implementa esses endpoints não está presente nesta pasta.** O BAT incluído é um inicializador genérico: quando não encontra portal_server.py, inicia apenas python -m http.server. Portanto, a interface pode ser servida estaticamente, mas os fluxos que dependem de /api/* exigem o backend corporativo correspondente.

## Tecnologias

- HTML5, CSS3 e JavaScript.
- Supabase JS / PostgreSQL para operações de dados específicas.
- EmailJS para notificações.
- SheetJS/XLSX para importação e exportação de planilhas.
- Chart.js para indicadores.
- API HTTP externa para autenticação e operações principais.

## Configuração

1. Copie config.example.js para config.js.
2. Configure SUPABASE_URL, SUPABASE_KEY e EMAILJS_PUBLIC_KEY.
3. Utilize somente chaves públicas/publishable no frontend; nunca use service_role.
4. Configure RLS, autenticação e permissões no Supabase.
5. Configure o backend corporativo que atende os endpoints /api/*.

A configuração local config.js é ignorada pelo Git.

## Banco de dados

A pasta dados_supabase/ contém scripts de schema e índices, além de registros visuais de configuração. Os arquivos de exportação de linhas e planilhas operacionais foram mantidos fora do repositório por conterem dados corporativos.

Consulte dados_supabase/README.md e docs/DATA_EXCLUSIONS.md.

## Execução local

Em Windows, iniciar-servidor-facchini-multissistemas.bat pode iniciar o servidor estático. Para validar os fluxos completos, é necessário conectar o backend/API correspondente. O servidor estático isolado não implementa os endpoints.

## Estrutura

- index.html, style.css, script.js: frontend.
- layout_emailjs_*.html: modelos de notificação.
- config.example.js: configuração de exemplo sem credenciais.
- dados_supabase/schema/: definição de tabelas.
- dados_supabase/indexes/: índices.
- dados_supabase/: evidências visuais de configuração do banco.

Consulte PROJECT_CONTEXT.md e CHANGELOG.md.
