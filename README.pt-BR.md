# Gestão de Chapas

![JavaScript](https://img.shields.io/badge/JavaScript-16324F?style=flat-square) ![Supabase](https://img.shields.io/badge/Supabase-096B66?style=flat-square) ![EmailJS](https://img.shields.io/badge/EmailJS-365B89?style=flat-square) ![XLSX](https://img.shields.io/badge/XLSX-635084?style=flat-square)

**Demonstração:** Prévia local do frontend; o backend completo não está publicado.

[English](README.md) · [GitHub Actions](https://github.com/pedrodenadai29/sheet-metal-management/actions)

Sistema interno de apoio ao registro e acompanhamento de solicitações de novos códigos de chapas, consulta de chapas e bobinas, gestão de consumo e histórico das tratativas. Este repositório contém o frontend e documentação de apoio; não distribui o backend corporativo completo.

## Demonstração visual

![Opções de solicitação de código de chapa e acesso à gerência](docs/demo-preview.jpg)

Prévia local da tela de entrada. O solicitante pode iniciar um pedido de código de chapa. O acesso à gerência exige autenticação. Nenhum e-mail foi enviado.

## Exemplo ilustrativo

Solicitações duplicadas podem surgir quando a busca considera só parte da especificação. Cruze os filtros técnicos antes de encaminhar o pedido de cadastro.

| Situação | Como interpretar |
| --- | --- |
| Mesmo material e mesma bitola | Confira também a largura e os demais atributos do registro encontrado. |
| Largura diferente da solicitada | Refine a consulta e verifique o histórico de solicitações antes de abrir outra. |

## É preciso solicitar um novo código de chapa?

1. Consulte chapas e bobinas existentes antes de abrir uma solicitação. Confira a especificação do material e o consumo na unidade de interesse.
2. Se não encontrar um cadastro compatível, registre a solicitação e acompanhe a decisão administrativa pelo histórico de situações.
3. Consulte o histórico para distinguir a solicitação do código já criado. A comunicação por e-mail depende das integrações configuradas no ambiente de uso.

## Fluxo de trabalho

```mermaid
flowchart TD
    A["Consulta"] --> B["Chapas e bobinas"]
    B --> C["Consumo por unidade"]
    A --> D["Solicitação"]
    D --> E["Decisão"]
    E --> F["Histórico"]
```

**Para explorar o código** · [index.html](index.html)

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

HTML5, CSS3 e JavaScript, com integrações identificadas com Supabase/PostgreSQL, EmailJS, SheetJS/XLSX, Chart.js e API HTTP externa sob `/api/*`. O backend que implementa os endpoints principais não está presente neste repositório.

## Configuração e execução

### Prévia local do frontend

No Windows, o inicializador [iniciar-servidor-facchini-multissistemas.bat](iniciar-servidor-facchini-multissistemas.bat) pode iniciar o servidor HTTP estático. Esse servidor entrega os arquivos da interface, mas **não implementa a API, a autenticação nem as operações de negócio do backend**. A prévia não equivale a um ambiente operacional completo.

### Ambiente integrado

1. Copie [config.example.js](config.example.js) para `config.js`.
2. Configure somente a URL e as chaves públicas autorizadas do Supabase e do EmailJS.
3. Configure RLS e permissões no banco.
4. Disponibilize o backend corporativo autorizado que atende `/api/*` e valide as integrações antes de utilizar o sistema.

## Banco de dados

`dados_supabase/` contém scripts de schema e índices e evidências visuais de configuração. Exportações de linhas e planilhas operacionais foram excluídas por conterem dados corporativos. Consulte `dados_supabase/README.md` e `docs/DATA_EXCLUSIONS.md`.

## Dados, segurança e limitações

O repositório é público. Não versione `config.js`, dados operacionais, planilhas, credenciais, chaves privadas ou exportações; nunca utilize `service_role` no frontend. A autenticação e as operações principais dependem do backend externo. Valide RLS, permissões e endpoints no ambiente autorizado antes do uso.

## Estrutura principal

- `index.html`, `style.css`, `script.js`: frontend.
- `layout_emailjs_codigo_criado.html`, `layout_emailjs_codigo_solicitado.html` e `layout_emailj_novo_status.html`: modelos de notificação.
- `config.example.js`: modelo de configuração.
- `dados_supabase/schema/` e `dados_supabase/indexes/`: estrutura do banco.
- [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) e [CHANGELOG.md](CHANGELOG.md): arquitetura e histórico.
