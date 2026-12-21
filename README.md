# Sheet Metal Management

![JavaScript](https://img.shields.io/badge/JavaScript-16324F?style=flat-square) ![Supabase](https://img.shields.io/badge/Supabase-096B66?style=flat-square) ![EmailJS](https://img.shields.io/badge/EmailJS-365B89?style=flat-square) ![XLSX](https://img.shields.io/badge/XLSX-635084?style=flat-square)

[Português (Brasil)](README.pt-BR.md) · [Automated checks](https://github.com/pedrodenadai29/sheet-metal-management/actions) · [Visual portfolio](https://github.com/pedrodenadai29/pedrodenadai29/blob/main/docs/portfolio-previews.md)

## Overview

Frontend for managing sheet-metal and coil records, new-code requests, consumption lookup and request history. The public repository does not distribute the complete operational backend.

## Visual demonstration

![Sheet code request and management access options](docs/demo-preview.jpg)

Local preview of the role selection screen. Requesters can start a sheet code request. Management access requires authentication. No email was sent.

## Worked example

Partial specifications can lead to duplicate requests. Combine technical filters before submitting a new record.

| Scenario | How to read it |
| --- | --- |
| Same material and gauge | Compare width and the remaining attributes of the matching record. |
| Different width | Refine the search and review earlier requests before opening another one. |

## Is a new sheet code needed?

1. Search existing sheet and coil records before opening a request. Check the material specification and consumption at the relevant plant.
2. If no record matches, submit a request and follow the administrative decision through the status history.
3. Use the history to distinguish a requested code from one already created. Email delivery depends on the integrations configured in the operating environment.

## Workflow

```mermaid
flowchart TD
    A["Lookup"] --> B["Sheets and coils"]
    B --> C["Site consumption"]
    A --> D["Request"]
    D --> E["Decision"]
    E --> F["History"]
```

**Explore the code** · [index.html](index.html)

## Features

- New sheet-code requests, status decisions and sheet/coil lookup.
- Administrative workflow, users, notifications and email templates.
- Consumption imports and plant-based consultation; indicators, filters, history and exports.
- Session inactivity expiry configured for 30 minutes.

## Technology stack

HTML, CSS, JavaScript, Supabase/PostgreSQL, EmailJS, SheetJS/XLSX, Chart.js and external HTTP API under `/api/*`.

## Installation and usage

For the frontend preview on Windows, run `iniciar-servidor-facchini-multissistemas.bat`. This static server does not implement the API, authentication or operational backend.

For an authorized integrated environment, copy `config.example.js` to `config.js`, configure public service keys and URLs, validate RLS and permissions, and provide the authorized backend implementing `/api/*`.

## Data, security and limitations

Frontend-only preview is not operational acceptance testing. Keep operational exports, local configuration and private keys outside Git; never use a service-role key in the browser. The primary business operations depend on an external backend. Validate effective API access, RLS and permissions before operational use.

## Project documentation

[Project context](PROJECT_CONTEXT.md) · [Changelog](CHANGELOG.md) · [Database documentation](dados_supabase/README.md) · [Data exclusions](docs/DATA_EXCLUSIONS.md) · [Security](SECURITY.md)
