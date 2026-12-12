# Artefatos Supabase — Gestão de Chapas

Esta pasta contém scripts de definição de estrutura e evidências visuais de configuração.

## Estrutura incluída

- schema/: criação/definição de tabelas.
- indexes/: índices SQL e capturas de configuração.
- extensions/, functions/, policies/, publications/, storage/, triggers/: evidências visuais da configuração do projeto.

## Dados excluídos

Os arquivos *_rows.sql contêm linhas de dados e foram excluídos. As planilhas de carteira, histórico e o arquivo ODS também foram excluídos por conterem dados operacionais. A estrutura do banco permanece documentada sem replicar registros reais.

Antes de executar scripts em outro projeto Supabase, revisar dependências, ordem de execução, RLS, triggers, funções e permissões.
