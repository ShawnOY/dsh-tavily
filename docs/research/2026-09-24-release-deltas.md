# Release deltas — 2026-09-24

Method: registry metadata via `curl https://registry.npmjs.org/<pkg>` (npm's cache dir is root-owned
here), both tarballs per delta package downloaded from the registry's `dist.tarball` URL, extracted
with `tar -xzf`, compared with `diff -ru`; every behavioural claim below is cited to a **file + line
number inside the shipped tarball** (`<pkg>@<ver>/package/…`). Last-month downloads via
`https://api.npmjs.org/downloads/point/last-month/<pkg>` (window **2026-08-23 → 2026-09-21**).
Anything I could not confirm from the tarball is marked **unverified**.

---

## 1. `@tonydua/dsh-web-search-exa` — 0.1.4 (2026-09-09) → 0.1.5 (2026-09-23), **827** downloads

What changed (all in `lib/index.js`, `package.json`, and the READMEs; `cordis.patch.yml` is byte-identical):

- **New circuit breaker on the keyless (anonymous-MCP) path.** 3 consecutive *transient* failures
  (429, 5xx, network-level failure, unparseable body) open a 5-minute breaker during which
  `available()` returns `false`; any successful search closes it (`lib/index.js:205,215,249-273,350-368`).
  A 4xx other than 429 deliberately does **not** trip it (`lib/index.js:278-280,458`).
- **New error classification for the keyless channel.** Anonymous 429 now throws
  `ExaRateLimitError` with code **`WEB_RATE_LIMITED`** (0.1.4 threw `WEB_PROVIDER_ERROR`) and a message
  that names `EXA_API_KEY` and explains the keyless channel is shared/throttled
  (`lib/index.js:231-236,456`). Transient failures are a new `ExaTransientError`
  (`WEB_PROVIDER_ERROR`) class that feeds the breaker (`lib/index.js:217-222,453,457,465,467`).
- **Settings registration is now generation-gated.** `installSettingsSection` probes
  `typeof settings.installSection === "function"` and does nothing on hosts without it (DSH
  0.1.7-alpha.1+ replaced `SettingsProvider.installSection` with `SettingsForms`); 0.1.4 called the
  method unconditionally and would have thrown a `TypeError` on that host
  (`lib/index.js:530-537,549-558`; README "What differs across versions" §1).
- **`provider.id` is now a per-operation getter** instead of a value frozen at construction, so a live
  Settings edit to `providerId` is reflected in the reported id (`lib/index.js:337-339`).
- **Rebuild + metadata.** `lib/` is now built with tsdown (0.1.4 shipped a hand-kept bundle; the
  `lib/types/index.d.ts` location is replaced by `lib/index.d.ts`), the `types` field moved
  (`package.json:30`), and many internals are now exported (`lib/index.js:560`).
- **Peer ranges rewritten.** 0.1.4 pinned `^0.1.2-rc.1` (which npm's semver cannot match against most
  published prereleases); 0.1.5 uses an enumerated list
  `>=0.1.2-alpha.2 || >=0.1.3-alpha.2 || >=0.1.4-0 || >=0.1.5-alpha.1 || >=0.1.6-alpha.1 || >=0.1.7-alpha.1 || >=0.1.8`
  for `dsh-web` / `dsh-settings` / `dsh-launch-environment`, cordis widened to `>=4.0.2`, and
  `dsh-settings` is now `peerDependenciesMeta` **optional** (`package.json:59-69`). `engines.node`
  raised from `>=18` to `>=22.19.0` (`package.json:82-84`). New scripts `build` (tsdown), `typecheck`,
  `pretest`, `prepublishOnly`, `compat` (`package.json:50-58`).
- **README** (en + zh) gains a 14-version verified compatibility matrix, a "why the peer range looks
  like that" section (npm-vs-pnpm prerelease matching, measured "1 / 14 vs 14 / 14" install table), a
  "Degradation and failover" section documenting the breaker and the `WEB_PROVIDER_AMBIGUOUS`
  trade-off of pinning vs auto-selection, GitHub-Release / `github:` install routes, and build-from-source
  notes. The 429 wording changes from `WEB_PROVIDER_ERROR` to `WEB_RATE_LIMITED` in both languages.

What did **not** change:

- **Registration surface is unchanged: one search provider, no fetch provider, no model tools.**
  `apply()` still calls only `ctx.web.registerSearchProvider` (`lib/index.js:557`); `inject = ["web"]`
  (`lib/index.js:518`); the header comment re-asserts the provider "owns no model-facing tool".
- **Keyless behaviour unchanged.** No key → anonymous JSON-RPC 2.0 `tools/call` to
  `https://mcp.exa.ai/mcp`, tool `web_search_exa`, zero credentials, attribution only via
  `x-exa-source: dsh-anything` (`lib/index.js:24,32,38,425-477`). Key present → REST
  `POST https://api.exa.ai/search` with `Authorization: Bearer` (`lib/index.js:20,369-419`).
  Path selection is per search, so a key appearing/vanishing in Settings switches paths without restart
  (`lib/index.js:305-310,355-368`).
- **Settings fields unchanged** — namespace `web-search-exa` (`lib/index.js:50`), schema:
  `providerId` (default `exa`), `apiKey` (secret), `apiKeyEnv` (default `EXA_API_KEY`), `baseURL`,
  `apiURL` (legacy), `mcpURL`, `searchType` (auto/keyword/neural), `numResults`,
  `highlightsPerResult` (default 1) (`lib/index.js:481-514`). **Still no client card**: the tarball
  ships no client half, and the README FAQ still says the settings namespace is server-side only and a
  UI card is "planned for a later version" (zh README FAQ, unchanged between versions).
- **i18n unchanged**: no `ctx.locale.register` (no client at all); bilingual READMEs tracked by
  `README.i18n.yaml` blob hashes (only the hashes changed in 0.1.5).
- **Snippet mapping is functionally unchanged.** 0.1.5 `lib/index.js:190`
  (`parsed.highlights?.find(non-empty) ?? parsed.text.slice(0, 500)`) is the same rule as 0.1.4
  `lib/index.js:206-207`; only the inlining of the 500-char cap differs.
- **No multi-key pool, no `/usage` inspection, no retry/cooldown machinery** — single
  `apiKey`/`EXA_API_KEY` resolution (`lib/index.js:83-97`); the breaker is the only new resilience
  layer and it is keyless-path-only (the keyed REST path never touches the breaker,
  `lib/index.js:359-368`).
- **`cordis.patch.yml` byte-identical**: inserts row `id: web-search-exa` with
  `config: { apiKeyEnv: EXA_API_KEY }` and does **not** pin `web.searchProvider` — with no key the
  official DeepSeek provider is unavailable, so the seam auto-selects Exa (zero-config claim unchanged).

README claims vs code:

- The "Degradation and failover" section matches the code exactly (threshold 3 / 5 min / 4xx excluded /
  429 → `WEB_RATE_LIMITED` / keyed REST ignores the breaker / pinned selection yields
  `WEB_PROVIDER_CONFIGURED_UNAVAILABLE` while the seam is up).
- "Every published dsh version from 0.1.2-alpha.2 to 0.1.7-alpha.1 is verified … end to end on
  0.1.5-rc.2 with a real `dsh --profile headless` task" and the "14/14 npm installs" table are CI claims
  I could not re-run: **unverified**.

---

## 2. `dsh-web-search-multi` — 0.2.2 (2026-09-23 06:50) → 0.2.3 (2026-09-23 07:14), **587** downloads

What changed — exactly **5 files** differ (`diff -rq`): `CHANGELOG.md`, `README.md`, `README.zh.md`,
`lib/client.js`, `package.json` (version line only). The whole host half is byte-identical.

- **Composer toolbar toggle replaced by a two-part pill.** 0.2.2 had one button labelled
  "Web Search · On/Off" (zh "联网搜索 · 开/关") that flipped state; 0.2.3 renders a
  `role="group"` pill with an **Off** button (left) and an **On** button (right) that each write an
  explicit value (`lib/client.js:360-393`, styles at `:250-271`; `change(next)` with a no-op guard
  `if (enabled === next) return` at `:329-345`). CHANGELOG: "Replace the single Web Search toggle with
  explicit Off and On pill buttons."
- **New/changed locale keys.** `toggle.label`, `toggle.enabled`, `toggle.disabled` are new;
  `toggle.on`/`toggle.off` shrink from "Web Search · On"/"联网搜索 · 开" to "On"/"开" (and zh
  "Off"/"关"); `toggle.loading`/`toggle.retry` drop the "Web Search ·" prefix (`lib/client.js:12-19` zh,
  `:72-79` en).
- **Error state reworked.** While the per-conversation state fails to load, 0.2.3 renders a single
  retry pill (previously the one button showed a loading label plus an inline "!" error span)
  (`lib/client.js:346-359`).
- **README (en/zh)** updated to describe the two-part pill; no behavioural claims changed.

What did **not** change (verified by diff + reading 0.2.3):

- **Provider registration:** still one `WebSearchProvider` with stable id `configurable-search`,
  registered via `ctx.effect(() => ctx.web.registerSearchProvider(provider))` (`lib/index.js:20,130-135`);
  `inject = ['web', 'credentials', 'agents', 'tools', 'systemPrompt']` (`lib/index.js:36`).
- **Engine list unchanged:** `provider: searxng | brave | tavily | gemini | wikipedia`, default
  **wikipedia** (keyless, no service needed) (`lib/index.js:61-69`); per-engine schemas unchanged —
  Tavily `searchDepth` basic/advanced/fast/ultra-fast + `topic` general/news/finance
  (`lib/index.js:49-53`), SearXNG `SEARXNG_BASE_URL` env fallback (`lib/index.js:77-95`), Gemini model
  default `gemini-3.5-flash-lite` (`lib/index.js:28,54-57`), `requestTimeoutMs` 1000–55000
  (`lib/index.js:63`).
- **Settings API surface unchanged:** `settings.installSection` namespace `web-search-multi`
  (`lib/index.js:32,136-148`); browser card in the `settings.plugin.item` slot keyed `web-search-multi`
  (`lib/client.js:297-301`); same-origin bridge routes `/web-search-multi/settings` (GET/PUT with a real
  one-result **test probe** and `credentials.set` on write, `lib/index.js:149-200`,
  `lib/settings-route.js:4-6`) and `/web-search-multi/toggle` (`lib/settings-route.js:5`).
- **Per-conversation switch semantics unchanged:** default on, persisted in settings namespace
  `web-search-multi-conversations` as `disabledSessions{}` (`lib/search-toggle.js:5,10-15`); Off removes
  `web_search` from the agent's tools (`tools.restrict({ deny: ['web_search'] })`) **and** strips the
  `tool:web_search` system-prompt section, plus a `tools.guard` that blocks direct calls
  (`lib/search-toggle.js:29-50`, `lib/index.js:215-217`); `web_fetch` is untouched.
- **The 16 exact-pinned peer deps are unchanged.** `package.json:92-111` (0.2.3): 16 `@deepseek-ai/*`
  packages pinned exactly to `0.1.5-rc.2` (dsh-agent, dsh-credentials, dsh-client-locale,
  dsh-client-ui-conversation/renderer/session/settings-plugins/slots, dsh-host-webserver,
  dsh-invariants, dsh-launch-environment, dsh-session, dsh-settings, dsh-system-prompt, dsh-tools,
  dsh-web), plus `@deepseek-ai/cordis ^4.0.2` and `react ^18.2.0`; `engines.node ^22.19 || >=24`
  (`:44-46`); sole runtime dependency `@deepseek-ai/schemastery ^3.18.2` (`:89-91`). The 0.2.3
  `package.json` diff is the version string only.
- **Locale unchanged** beyond the toggle keys: still **zh + en** dictionaries registered by the client
  under its own namespace (`lib/client.js:293-296`).
- Bundle patch unchanged: `web` row pinned to `searchProvider: configurable-search` + insert row
  `web-search-multi` with `provider: wikipedia` / `wikipedia.language: en` (`cordis.patch.yml`).

---

## 3. `dsh-search-enhance` — 0.1.10 (2026-09-23), **700** downloads (full report)

Package: `dsh-search-enhance` 0.1.10 (repository `umineko987/dsh-search-enhance`; previously published
under the scoped name `@kkkneko/dsh-search-enhance` — the 0.1.9 README carried a migration note for it
that 0.1.10 **removed**, which is the only code-relevant diff between 0.1.9 and 0.1.10: version bump +
that README/README.zh note deletion, `diff -rq` over both tarballs). Description
(`package.json:4`): "Bounded search, documentation, extraction, progressively disclosed site
mapping/research planning, and read-only diagnostics for DeepSeek Harness".

- **What it is: a model-tools package, not a search provider.** `grep` over the whole shipped `lib/`
  finds **no** `ctx.web.registerSearchProvider`, `registerFetchProvider`, or `ctx.web` usage at all;
  `inject = ['agents', 'credentials', 'settings', 'storageDomain', 'systemPrompt', 'tools']`
  (`lib/index.js:22`). It never touches `web.searchProvider` and the bundle patch (`cordis.patch.yml`)
  is a single insert row `id: search-enhance`. The built-in `web_search` is handled a different way
  (see next bullet).
- **Tools — 13 defined, 5 resident, 8 deferred.** Registered directly: `docs_search`, `web_extract`,
  `search_tools`, `search_call` (`lib/index.js:137-160`) plus a per-agent `web_search` **shadow**
  installed by `AgentToolDisclosureManager` (`lib/index.js:161`, `lib/tool-discovery/manager.js:37-45`):
  DSH's registry says "Scoped registrations shadow globals" (`@deepseek-ai/dsh-tools/lib/index.js:2564,2768`
  in the harness checkout), and the manager shadows only **when** the agent already sees a `web_search`
  — i.e. on a standard web profile the model's `web_search` silently becomes this plugin's
  Grok-backed implementation; on a profile without a `web_search` tool the plugin adds none.
  Resident set (matches README "five tools"): `web_search` (`lib/tools/web-search.js:150`, params
  `query` + optional `profile`/`depth`), `docs_search` (`lib/tools/docs-search.js:200`),
  `web_extract` (`lib/tools/web-extract.js:171`, params `url` + required `provider` + `format`),
  `search_tools` (`lib/tools/search-tools.js:194`), `search_call` (`lib/tools/search-call.js:308`).
  Deferred, disclosed only via `search_tools`→`search_call` in 5 capability groups
  (`lib/tool-discovery/capabilities.js:1-37`): `context7` → `context7_resolve_library_id`,
  `context7_query_docs`, `context7_get_library_docs`, `context7_get_cached_doc_raw`
  (`lib/tools/context7.js:885,904,923,942`); `sources` → `search_sources`
  (`lib/tools/search-sources.js:100`, paginates the private `source_ref` records); `site_map` →
  `web_map` (`lib/tools/web-map.js:195`); `planning` → `research_plan` (`lib/tools/research-plan.js:28`);
  `diagnostics` → `search_diagnostics` (`lib/tools/search-diagnostics.js:131`). Two system-prompt
  guidance sections are registered (`search-enhance:tool-discovery` order 121,
  `search-enhance:evidence-discipline` order 122, `lib/prompt/tool-discovery.js:21-29`).
  Disclosure mode `progressive` (default, new capability active next model step) vs `all`
  (`lib/config.js:13,212-214`).
- **Keyless vs key: no keyless *search*; keyless *extraction* routes exist.** Primary search is a
  **Grok-compatible Search API** — default `baseUrl https://api.x.ai/v1`, credential ref
  `SEARCH_API_KEY` (`lib/config.js:145-152,41-47`); a missing/empty key is a hard
  `credential_missing` `ProviderError` (`lib/providers/search-api.js:242-263`). Official endpoints get
  native search adapters: xAI `grok-*` → Responses API with `web_search` + `x_search` tools, OpenRouter
  `x-ai/grok-*` → `openrouter:web_search` `engine: native` (`lib/providers/search-api-request.js:113-122`),
  with "native search unconfirmed" warnings when the API reports no completed search
  (`lib/orchestration/orchestrator.js:497-502`). Supplementary search providers — Exa, Tavily,
  Firecrawl — are all **off by default** and each needs its own key
  (`EXA_API_KEY`/`TAVILY_API_KEY`/`FIRECRAWL_API_KEY`, `lib/config.js:178-183,41-47`); unconfigured
  selected providers surface as `provider_not_configured` warnings. **Keyless parts:** the `web_extract`
  routes `direct` (plain bounded Node HTTP(S), no JS/cookies/login, `lib/providers/direct-fetch.js:33-46`)
  and `smart_direct` (same local fetch with browser-like fixed negotiation headers,
  `lib/providers/smart-direct-transport.js`) need **no credentials at all**; `tavily_extract` and
  `firecrawl_scrape` need keys. `research_plan` is fully offline (no network at all,
  `lib/tools/research-plan.js:28-29`); `web_map` needs `TAVILY_API_KEY` (Tavily `/map` API,
  `lib/providers/tavily-map.js`); Context7 needs `CONTEXT7_API_KEY`.
- **Multi-key/pool: none.** One `credentialRef` per provider (config `lib/config.js:131-135`); no
  rotation, no per-key cooldown, no `/usage` anywhere (grep confirms — the only `usage` hits are the
  Grok responses-API `usage.server_tool_use` parse, `lib/search/parse.js:757-758`, and the
  research-plan `usage_boundary` prose field).
- **Usage inspection:** no balance/usage endpoint. Closest is `search_diagnostics`: read-only **masked**
  capability/config status; `show` is network-free, `test` runs bounded fixed health probes (Grok
  model-list, Context7 resolve, Exa/Tavily/Firecrawl search probes; "API keys are never parameters or
  output", `lib/tools/search-diagnostics.js:131-132`, probes wired at `lib/index.js:74-84`).
- **Settings card:** yes — client injects into the `settings.plugin.item` slot keyed `search-enhance`
  under locale namespace `settings.search-enhance` (`client/client.js:1521-1530`), i.e.
  **Settings → Plugins → Plugin configuration** (README "Quick start" step 3). Editable fields are the
  `WEB_EDITABLE_PATHS` list (`client/client.js:34-122`): `defaultProfile`, `defaultDepth`,
  `toolTimeoutMs`, `toolDiscovery.mode`; `supplementalSearch.{exa,tavily,firecrawl}` +
  `maxSourcesPerProvider`; `webExtract.{tavily,firecrawl,smartDirect,direct}.enabled`;
  `searchApi.{baseUrl,protocol,model,thinkingLevel,credentialRef,timeoutMs}`; and
  `providers.{context7,exa,tavily,firecrawl}.{baseUrl,credentialRef,timeoutMs}`. Writes go through a
  same-origin **loopback-fenced** bridge: GET/PATCH `/dsh-search-enhance/config` (revision-based
  conflict detection) and PUT/DELETE `/dsh-search-enhance/credentials` (write-only credential storage;
  refuses forwarding headers, requires loopback + same-origin, `lib/web-config/host.js:299-317,500-511`);
  the host bridge is optional — it no-ops when no `webServer` service is present
  (`lib/web-config/host.js:609-641`). **`applies: 'restart'`** (`lib/index.js:25`) — saved settings
  take effect only after a DSH restart.
- **Error handling / retry / timeout:** per-provider retry policy in config
  (`maxAttempts` 3, `baseDelayMs` 1s, multiplier 2, `maxDelayMs` 10s, `maxTotalDelayMs` 20s, jitter 0.2,
  `lib/config.js:162-169`) with exponential backoff + symmetric jitter and **Retry-After honoured**
  (delta-seconds or HTTP-date, `lib/provider-runtime/retry.js:29-44,46-71,78+`); per-tool timeout
  `toolTimeoutMs` default **180 000 ms** (`lib/config.js:161`). Failures are typed `ProviderError`s
  (`credential_missing`, `invalid_response`, `timeout`, `budget_exceeded`, `retryable` flag,
  `lib/provider-runtime/errors.js`); the orchestrator never turns a cancel into partial success
  (`lib/orchestration/orchestrator.js:287-340`). If the main (Grok) search fails but supplemental
  providers returned sources, the result is `state: 'partial'` with the fixed Chinese sentence
  "主搜索失败，仅返回补充来源。" and a `main_search_failed` warning
  (`lib/orchestration/orchestrator.js:5,472-496`). All outputs are byte-budgeted: per-profile/depth
  budgets for answer chars / visible sources / model text (`lib/config.js:48-79`), canonical output
  capped by `canonicalOutputMaxBytes` with binary-search truncation + `canonical_output_truncated`
  warnings (`lib/orchestration/orchestrator.js:83-158`), and a `search_sources` pagination store with
  retention caps (`lib/config.js:184-201`, `lib/source-storage/`).
- **i18n:** client registers **zh + en** dictionaries (`client/client.js:1361,1439,1521-1525`); READMEs
  English + 简体中文. Host-side runtime strings are mixed: the partial-answer sentence is Chinese,
  error codes/warnings are English machine tokens.
- **Install/build:** `dsh plugin --profile web add dsh-search-enhance` (README:32-36); "Supports only
  DSH `0.1.5-rc.2` … pinned to this exact release" (README:30). Requires a build (`prepare` =
  `tsc + tsdown + client tsc`, `package.json:84-100`) but the tarball ships prebuilt `lib/` +
  `client/`. Runtime deps: `@deepseek-ai/dsh-util-values@0.1.5-rc.2`, `defuddle@0.18.1`,
  `linkedom@0.18.12`, `wreq-js@2.3.1`, `zod ^4.4.3` (`package.json:142-148`). **No `engines` field.**
- **Peer deps (17):** 14 `@deepseek-ai/*` pinned **exactly** to `0.1.5-rc.2` (6 of them optional via
  `peerDependenciesMeta`: client-locale, client-ui-primitives/renderer/settings-plugins/slots,
  host-webserver), plus `@deepseek-ai/cordis ^4.0.1`, `@deepseek-ai/schemastery ^3.18.1`,
  `react ^18.2.0` (optional) (`package.json:114-141`).
- **npm metadata:** version 0.1.10 published 2026-09-23T05:20Z (lineage 0.1.0 2026-08-17 → 0.1.7
  2026-08-19 → 0.1.9 2026-09-20 → 0.1.10 2026-09-23; 0.1.8 was never published); **700** downloads
  last month (2026-08-23 → 2026-09-21).
- **Gap-list verification (`docs/missing-features.md` G16 "抽取、站點地圖、研究規劃"):** all three
  confirmed, with these actual capabilities:
  - 抽取 **extract** = `web_extract` — exactly one user-enabled route per call (`tavily_extract`,
    `firecrawl_scrape`, `smart_direct`, `direct`), **no automatic fallback between providers**
    (`lib/tools/web-extract.js:171-172`, `lib/web-extract/orchestrator.js`); extraction providers are
    enabled by default (`lib/config.js:263-264,273-274,296-297`).
  - 站點地圖 **site map** = `web_map` — Tavily `/map` only (not generic crawling), bounded:
    `max_depth` 1–5 (default 1), `max_breadth` ≤500 (default 10), `limit` ≤500 (default 30)
    (`lib/tools/schemas.js:477-503`, `lib/config.js:18-22`).
  - 研究規劃 **research planning** = `research_plan` — one-shot **offline** plan generator (sub-queries
    ≤6, known URLs ≤10, `lib/config.js:24-25`); explicitly "does not search, fetch, or verify claims"
    (`lib/tools/research-plan.js:28-29`).