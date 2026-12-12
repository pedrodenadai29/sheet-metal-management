# Gestão de Chapas

**Classificação:** sistema interno · **Visibilidade:** pública · **Branch principal:** `main`

## Visão geral

Aplicação web para registrar e acompanhar solicitações de novos códigos de chapas, consultar chapas e bobinas, apoiar a gestão de consumo e manter histórico das tratativas.

## Funcionalidades

- Registro e acompanhamento de solicitações de novos códigos de chapas.
- Consulta e gestão de chapas e bobinas.
- Fluxos de decisão e atualização de status.
- Consulta de solicitações e área administrativa.
- Gestão de usuários, notificações e modelos de e-mail.
- Importação de dados de consumo e consulta por fábrica.
- Indicadores, históricos, filtros e exportações.
- Sessão com encerramento por inatividade configurado para 30 minutos.

## Tecnologias e arquitetura

Frontend em HTML5, CSS3 e JavaScript. Integrações identificadas com Supabase/PostgreSQL, EmailJS, SheetJS/XLSX, Chart.js e API HTTP externa sob `/api/*`. O backend que implementa os endpoints principais não está presente nesta pasta; o inicializador genérico pode servir arquivos estáticos, mas não substitui o backend.

## Configuração e execução

Copie `config.example.js` para `config.js` e configure somente URL/chaves públicas autorizadas do Supabase e EmailJS. Configure RLS e permissões no banco. Nunca use `service_role` no frontend. Configure também o backend corporativo que atende `/api/*`.

No Windows, `iniciar-servidor-facchini-multissistemas.bat` pode iniciar o servidor estático. A execução isolada não implementa os endpoints.

## Banco de dados

`dados_supabase/` contém scripts de schema e índices e evidências visuais de configuração. Exportações de linhas e planilhas operacionais foram excluídas por conterem dados corporativos. Consulte `dados_supabase/README.md` e `docs/DATA_EXCLUSIONS.md`.

## Dados, segurança e limitações

O repositório é público. Não versione dados operacionais, planilhas, credenciais, chaves ou exportações. A autenticação e as operações principais dependem do backend externo; valide RLS, permissões e endpoints no ambiente autorizado antes do uso. `config.js`, dados operacionais, planilhas, credenciais e exportações não devem ser versionados. A autenticação e as operações principais dependem do backend externo; validar RLS, permissões e endpoints no ambiente autorizado antes do uso.

## Estrutura principal

- `index.html`, `style.css`, `script.js`: frontend.
- `layout_emailjs_*.html`: modelos de notificação.
- `config.example.js`: modelo sem credenciais.
- `dados_supabase/schema/` e `dados_supabase/indexes/`: estrutura do banco.
- `PROJECT_CONTEXT.md` e `CHANGELOG.md`: arquitetura e histórico.
