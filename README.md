# Sheet Metal Management

[Português (Brasil)](README.pt-BR.md) · [Automated checks](https://github.com/pedrodenadai29/sheet-metal-management/actions) · [Visual portfolio](https://github.com/pedrodenadai29/pedrodenadai29/blob/main/docs/portfolio-previews.md)

## Overview

Frontend for managing sheet-metal and coil records, new-code requests, consumption lookup and request history. The public repository does not distribute the complete operational backend.

## Is a new sheet code needed?

1. Search existing sheet and coil records before opening a request. Check the material specification and consumption at the relevant plant.
2. If no record matches, submit a request and follow the administrative decision through the status history.
3. Use the history to distinguish a requested code from one already created. Email delivery depends on the integrations configured in the operating environment.

**Explore the code** · [index.html](index.html)

## Features

- New sheet-code requests, status decisions and sheet/coil lookup.
- Administrative workflow, users, notifications and email templates.
- Consumption imports and plant-based consultation; indicators, filters, history and exports.
- Session inactivity expiry configured for 30 minutes.

## Visual demonstration

The complete workflow requires the external backend. No verified standalone screenshot is included; the public demo must not connect to real corporate records.

## Technology stack

HTML, CSS, JavaScript, Supabase/PostgreSQL, EmailJS, SheetJS/XLSX, Chart.js and external HTTP API under `/api/*`.

## Installation and usage

For the frontend preview on Windows, run `iniciar-servidor-facchini-multissistemas.bat`. This static server does not implement the API, authentication or operational backend.

For an authorized integrated environment, copy `config.example.js` to `config.js`, configure public service keys and URLs, validate RLS and permissions, and provide the authorized backend implementing `/api/*`.

## Data, security and limitations

Frontend-only preview is not operational acceptance testing. Keep operational exports, local configuration and private keys outside Git; never use a service-role key in the browser. The primary business operations depend on an external backend. Validate effective API access, RLS and permissions before operational use.

## Project documentation

[Project context](PROJECT_CONTEXT.md) · [Changelog](CHANGELOG.md) · [Database documentation](dados_supabase/README.md) · [Data exclusions](docs/DATA_EXCLUSIONS.md) · [Security](SECURITY.md)

For configuration details and limitations in Portuguese, see [README.pt-BR.md](README.pt-BR.md).
