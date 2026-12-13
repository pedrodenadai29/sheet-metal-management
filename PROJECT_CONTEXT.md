# PROJECT_CONTEXT — Gestão de Chapas

## Baseline

- Fonte: pasta facchini-solicitacao-de-chapas do Google Drive.
- Repositório: pedrodenadai29/solicitacao-de-chapas.
- Frontend HTML/CSS/JavaScript com integrações Supabase, EmailJS e API HTTP externa.

## Finalidade

Gerenciar solicitações de novos códigos de chapas, consultas de chapas e bobinas, histórico e dados de consumo.

## Arquitetura

- index.html: interface, carregamento de bibliotecas e inicialização de EmailJS.
- script.js: autenticação via API, gestão de sessão, solicitações, chapas, bobinas, usuários, consumo, anexos, notificações e relatórios.
- style.css: layout e responsividade.
- config.js: configuração local do Supabase/EmailJS; não versionar.
- config.example.js: modelo de configuração.
- dados_supabase/schema/: estruturas SQL de tabelas.
- dados_supabase/indexes/: índices.
- dados_supabase/: evidências visuais de extensões, funções, policies, publications, storage e triggers.

## Integrações identificadas

- API HTTP sob /api/*, incluindo autenticação, chapas, bobinas, solicitações, usuários e consumo.
- Supabase JS para operações específicas de dados de consumo.
- EmailJS para notificações.
- SheetJS/XLSX e Chart.js para planilhas e indicadores.

## Dependência externa

O backend responsável pelos endpoints /api/* não está incluído na pasta do projeto. O inicializador genérico executa portal_server.py apenas se esse arquivo existir; nesta baseline, a ausência do arquivo faz o BAT iniciar http.server estático. O frontend isolado não representa uma instalação completa.

## Segurança e dados

- A configuração local deve permanecer ignorada pelo Git.
- Não inserir chaves privadas ou service_role no frontend.
- RLS e permissões do Supabase devem ser validadas no projeto de destino.
- Exportações SQL com linhas, planilhas de carteira/histórico e bases ODS foram excluídas do repositório por conterem dados operacionais.
- A autenticação e autorização dos endpoints precisam ser aplicadas no backend, não apenas no frontend.

## Revisão pública de 2026-12-13

A versão atual usa exemplos sintéticos e configuração local nos pontos alterados; relatórios operacionais removidos conforme as limitações documentadas no README.md. SECURITY.md descreve o canal de relato. Os commits antigos não foram reescritos.
