# DSH plugin ecosystem — new-entrant sweep

**Date:** 2026-09-24

**Method:** npm registry search API (`/-/v1/search`, size=50) with 7 queries — `dsh tavily`, `dsh web-search`, `dsh web search`, `dsh search`, `tavily dsh`, `dsh plugin search`, `dsh fetch` (50 hits each; 193 unique names after dedupe) — plus direct registry name probes (204/404 checks) for `dsh-web-search`, `dsh-tavily-search-*` variants, `dsh-web-search-gemini`, `dsh-web-search-brave`, `dsh-web-search-serper`, `dsh-search`, `dsh-tavily-keyless`, `dsh-web-search-keyless`, `dsh-tavily-multi` and similar patterns, plus 3 additions supplied by parent-agent steering. The 39-package tracked list and all official `@deepseek-ai/*` packages were excluded. For every new candidate: registry metadata (latest version, publish dates, last-month downloads) and the latest tarball were downloaded; `package.json`, `cordis.patch.yml`, `dsh.bundle.patch`, and the main entry file were inspected.

**Headline findings:**
- **61 new DSH web-search/Tavily/fetch packages** found (55 search providers, 5 fetch/HTTP-related, 1 collection package, plus UI/manager plugins listed with the packages they serve).
- **`dsh-tavily-keyless` was published as v0.1.0 on 2026-09-22 and UNPUBLISHED the same day** (registry `time.unpublished` at 2026-09-22T10:08). The name is currently free; there is no live competitor under it.
- The space is crowded with **keyless/free multi-engine bundles** (`dsh-free-search` 19,175 dl/mo, `@liustack/modsearch` 38,159 dl/mo, `@240xu/dsh-websearch` 2,822 dl/mo) and with **Tavily provider re-releases** under many scopes.
- `dsh-web-tavily` (0.4.2) appeared in results but is **covered elsewhere** (another agent's scope) and is excluded from the new-packages list below.

## New packages found

<!-- BATCH:tier1 -->

<!-- BATCH:tier2 -->

<!-- BATCH:tier3 -->

<!-- BATCH:tier4 -->

<!-- BATCH:tier5 -->

## Special case: `dsh-tavily-keyless` (published, then unpublished)

- **npm**: v0.1.0 published 2026-09-22T09:56Z; unpublished 2026-09-22T10:08Z (registry `time.unpublished` lists 0.1.0; `versions` is now empty; no dist-tags; last-month downloads: 0).
- The name `dsh-tavily-keyless` is **not currently taken** on npm.
- No tarball is downloadable (404), so contents are **unverified**.
- Relevance: the name is exactly the keyless-first Tavily niche; someone tried to publish it (or test the name) two days before this sweep and pulled it within ~12 minutes.

## Not new (tracked, verified still present — no action needed)

Tracked packages observed in this sweep's search results or confirmed present via direct registry probe on 2026-09-24:

| Package | Latest (at sweep) | Last published | Observed via |
| --- | --- | --- | --- |
| dsh-tavily | 0.3.1 | 2026-08-17 | search results |
| dsh-web-search-tavily | 0.2.2 | 2026-08-16 | search results |
| dsh-tavily-provider | 0.5.1 | 2026-09-12 | search results |
| dsh-plugin-web-search-tavily | 0.1.2 | 2026-08-15 | search results |
| dsh-tavily-search | 0.1.2 | 2026-08-14 | search results |
| @pymodel/dsh-tavily | 0.3.0 | 2026-08-23 | search results |
| dsh-tavily-pool | 0.3.0 | 2026-09-21 | search results |
| dsh-tavily-web-search | 0.7.0 | 2026-09-22 | search results |
| @yuuz12/dsh-tavily | 0.1.0 | 2026-08-31 | search results |
| @zzy001/dsh-web-search-tavily | 0.3.0 | — (probe 200) | direct probe |
| dsh-web-search-tavily-pool | 1.3.1 | 2026-09-14 | search results |
| dsh-tavily-firecrawl | 0.2.0 | 2026-09-11 | search results |
| @arcaneorion/dsh-tavily-web | 0.1.2 | 2026-09-15 | search results |
| @moguiyu/dsh-tavily | 0.3.1 | 2026-09-18 | search results |
| @moguiyu/dsh-tavily-backend | 0.2.7 | — (probe 200) | direct probe |
| @moguiyu/dsh-tool-tavily-search | 0.2.8 | — (probe 200) | direct probe |
| @frost_with_snow/dsh-tavily-search | 1.0.0 | 2026-08-16 | search results |
| @dgeable/dsh-web-search-tavily | 0.1.0 | 2026-08-22 | search results |
| @tonydua/dsh-web-search-exa | 0.1.5 | 2026-09-23 | search results |
| @hy-sde-org/dsh-web-search-public | 0.1.6-alpha.2 | 2026-09-20 | search results |
| dsh-web-search-ddg | 0.2.0 | 2026-08-26 | search results |
| dsh-web-search-duckduckgo | 0.1.0 | — (probe 200) | direct probe |
| @djdowbnac/dsh-web-search-local | 1.1.3 | — (probe 200) | direct probe |
| @softspark/dsh-web-search-searxng | 1.0.0 | — (probe 200) | direct probe |
| @sheep233_/dsh-web-search-free | 0.3.1 | 2026-08-29 | search results |
| dsh-web-search-multi | 0.2.3 | 2026-09-23 | search results |
| dshsearch-multi | 1.0.4 | 2026-08-22 | search results |
| dsh-web-search-strategy | 1.2.1 | — (probe 200) | direct probe |
| dsh-web-search-brightdata | 1.0.2 | — (probe 200) | direct probe |
| dsh-search-enhance | 0.1.10 | 2026-09-23 | search results |
| @ai4gensteam/dsh-web-search | 0.3.2 | 2026-08-23 | search results |
| dsh-web-search-routerai | 1.0.1 | — (probe 200) | direct probe |
| @mini-z/dsh-search-providers | 0.2.1 | 2026-09-06 | search results |
| @mikasomaka/dsh-web-search | 0.1.3 | — (probe 200) | direct probe |
| @gitawego/dsh-web-search | 0.1.0 | — (probe 200) | direct probe |
| dsh-web-search-bing | 1.1.1 | — (probe 200) | direct probe |

Two tracked names are currently **absent from the registry (404)** on 2026-09-24:
- `dsh-web-search-mcp` — 404 (unpublished or removed; was tracked).
- `dsh-web-fetch-http` (unscoped) — 404; only the official scoped `@deepseek-ai/dsh-web-fetch-http` (v0.0.1-rc.5) is present.

`dsh-web-tavily` 0.4.2 also appears in search results; excluded from the new list here (covered by another agent).
