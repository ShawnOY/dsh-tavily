# DSH keyless / alternative web-search plugins — registry evidence report

Method: for each package, `npm view` metadata + the registry `readme` field, plus last-month
downloads from `api.npmjs.org`. Claims were additionally checked against the **published
tarball contents** (extracted to `/tmp/dshtars/x/<pkg>`) — provider ids, `ctx.web` registration,
locale dictionaries and tool registrations are quoted from shipped code, not from README prose.
Anything not confirmed by README or shipped code is marked **unverified**.

All 10 packages exist on the registry (HTTP 200). Download window: `2026-08-23` → `2026-09-21`.

---

## 1. `@tonydua/dsh-web-search-exa` — v0.1.4

- **Backends:** Exa only, two paths — keyed REST `POST https://api.exa.ai/search`, or anonymous
  hosted MCP `https://mcp.exa.ai/mcp` (`tools/call web_search_exa`, JSON-RPC 2.0).
  Code confirms `DEFAULT_PROVIDER_ID = "exa"`, `DEFAULT_BASE_URL = "https://api.exa.ai"`,
  `DEFAULT_MCP_URL = "https://mcp.exa.ai/mcp"`.
- **Keyless mechanism:** anonymous vendor MCP. "Exa 官方提供的免认证公共 MCP，有限流" — Exa's
  documented unauthenticated public MCP. Sends header `x-exa-source: dsh-anything`, no credential.
  Setting `EXA_API_KEY`/`apiKey` auto-upgrades to REST. **Caveat admitted:** anonymous use is
  rate-limited; HTTP 429 → `WEB_PROVIDER_ERROR` with a prompt to configure a key.
- **`ctx.web`:** yes — registers a `WebSearchProvider`; id `exa` (configurable via `providerId`).
  Bundle patch only `insert`s the row; selection is automatic when no key is present (the official
  DeepSeek provider reports unavailable), otherwise explicit `searchProvider: exa`.
- **Extra tools:** none.
- **Fan-out/fallback:** no fan-out. Two-path degradation only (anonymous MCP ↔ keyed REST).
- **Failure semantics:** visible — 429 surfaces `WEB_PROVIDER_ERROR` naming the key remedy. No
  cooldown, circuit breaker or retry described.
- **Settings UI / i18n:** **no editable UI card in this version.** The plugin registers a
  server-side `web-search-exa` settings namespace via `ctx.settings.installSection`, but no client
  card binds it; README states the Settings UI only renders fixed namespaces. No `client` export in
  `package.json` (verified). Config lives in `cordis.patch.yml` / env vars. A client card is on the
  roadmap. Docs ship EN + ZH (`README.md`, `README.zh.md`, `README.i18n.yaml`); no UI localization.
- **Install:** `dsh plugin --profile web add @tonydua/dsh-web-search-exa`; ships
  `dsh.bundle.patch`. Peer deps `@deepseek-ai/cordis ^4.0.2`, `dsh-web`/`dsh-settings`/
  `dsh-launch-environment ^0.1.2-rc.1`; `engines.node >=18`; MIT; no build script (prebuilt `lib/`).
  README warns a profile must resolve `@deepseek-ai/dsh-tools` to one physical instance.
- **Downloads (last month):** 827
- Source: https://www.npmjs.com/package/@tonydua/dsh-web-search-exa

## 2. `@hy-sde-org/dsh-web-search-public` — v0.1.6-alpha.2

- **Backends (fan-out):** five public engines, `startpage`, `duckduckgo`, `ecosia`, `google`,
  `mojeek`. Google/Ecosia/Mojeek are "browser-backed" with fetch→browser escalation via
  `ctx.browser.fetchPageHtml` (`@hy-sde-org/dsh-browser`) when a bot wall is detected (Cloudflare
  challenge, Mojeek ALTCHA PoW, Google `/sorry`). Without the browser service they stay fetch-only.
- **Keyless mechanism:** anonymous HTML scraping of public engines, ported from oh-my-pi. README
  admits queries should be **treated as public**, that fan-out is **amplification** (up to 5
  anonymous scrapes per query), and that Startpage/Ecosia/Google "frequently serve bot checks".
- **`ctx.web`:** yes — `PublicSearchProvider`, provider id `public`; bundle patch sets
  `web.config.searchProvider: public`. Keyed `deepseek-official` route is left registered.
  Explicitly mounts **no fetch provider** (`tool-web` keeps `fetch: false`) to deny SSRF surface.
- **Extra tools:** none.
- **Fan-out / merging / deadlines:** yes — parallel race, dedup by normalized URL, **cross-engine
  consensus ranking** (engine count → best rank → engine order). Soft deadline 5 s (default),
  hard 30 s, per-engine `timeoutMs` 30 s. Retries (default 1, exponential backoff), per-engine
  circuit breaker (`engineBackoffMs` 5 min, doubling to 1 h) and an aggregate fast-fail
  `failureCooldownMs` (5 min).
- **Failure semantics:** partial failure is **silently absorbed** (results from responders).
  Only if every engine fails → `WEB_PROVIDER_ERROR` listing `id: <reason>; …`; rate-limited
  aggregate → `public search engines are rate limited (…); retry in about Ns`. `available()` is
  always true while ≥1 engine is configured. Caller abort → `WEB_ABORTED`.
- **Settings UI / i18n:** no `client` export (verified) → no settings card; config via plugin row
  `config:` or `ctx.plugin(...)`. README is English only; no localization claimed.
- **Install:** `dsh plugin --profile web add @hy-sde-org/dsh-web-search-public`. Source installs
  must use `pnpm pack` (a `github:` dep has no built output). Peer deps `@deepseek-ai/cordis
  ^4.0.2`, `dsh-web`/`dsh-invariants ^0.1.6-alpha.2`; **Node >= 22.19**; MIT. Build = `tsc`.
  README warns: if the harness already mounts `web-search-public` as the shipped default, adding it
  again fails at boot ("duplicate loader entry id").
- **Downloads (last month):** 807
- Source: https://www.npmjs.com/package/@hy-sde-org/dsh-web-search-public

## 3. `@gitawego/dsh-web-search` — v0.1.0

- **Backends (chained):** (1) "opencode Go" — model-native Anthropic `web_search_20250305` at
  `https://opencode.ai/zen/go/v1`, used only when a credential is configured; (2) Parallel free MCP
  `https://search.parallel.ai/mcp`; (3) Exa free MCP `https://mcp.exa.ai/mcp`. The three URLs were
  confirmed in the shipped `lib/config.js` / `lib/client.js`.
- **Keyless mechanism:** anonymous vendor MCP endpoints (Parallel, then Exa). README claims it works
  without any key and returns richer snippets than the stock opencode-Go result.
- **`ctx.web`:** yes — `PROVIDER_ID = 'opencode-enhanced'` (confirmed in `lib/provider.js`).
  Bundle patch only inserts the row; selection is manual (`web.searchProvider:
  opencode-enhanced`) or via `DSH_WEB_SEARCH_PROVIDER`.
- **Extra tools:** none.
- **Fan-out / fallback:** sequential **chained fallback** Go → Parallel → Exa. No fan-out, no
  consensus ranking, no deadlines documented.
- **Failure semantics:** README claims "transparent chained fallback" but states no error codes,
  cooldown or user-visible notice; the exact model-visible failure text is **unverified**.
- **Settings UI / i18n:** yes — `client` export + `dsh.client` manifest targeting the `web`
  platform, injecting `dsh-client-locale` / `ui-settings` / `ui-slots`. `lib/client.js` registers
  `ctx.locale.register(NS, { en, zh })` and injects a `settings.section` — **English + Chinese**.
  Settings namespace `web-search-enhanced` (`go`, `free` sections).
- **Install:** `dsh plugin` / add to `dsh.profile.bundles`. Peer deps `@deepseek-ai/cordis
  ^4.0.1`, `dsh-credentials`/`dsh-settings`/`dsh-web ^0.1.0-rc.6`, `schemastery ^3.18.1`;
  `dsh-host-webserver` optional. `engines.node >=20`. MIT. **Has `"prepare": "npm run build"`**,
  so install compiles host (`tsc`) + client (`tsc` + `scripts/build-client.mjs`). No `repository`
  field published (repo URL not declared — **unverified**).
- **Downloads (last month):** 27
- Source: https://www.npmjs.com/package/@gitawego/dsh-web-search

## 4. `dsh-web-search-ddg` — v0.2.0

- **Backends (ordered, first success wins):** (1) **Bing HTML** via plain `fetch` with cookie
  seeding (parses `<li class="b_algo">`, unwraps `/ck/a?…&u=a1<base64url>` links); (2) **DuckDuckGo
  HTML** `https://html.duckduckgo.com/html/?q=…` via a **local headless Chromium browser**
  (`--headless --dump-dom --virtual-time-budget`), parsing result links and `uddg` redirect params.
- **Keyless mechanism:** HTML scraping of Bing + local headless-browser scraping of DuckDuckGo.
  Requires a local Chrome/Edge/Chromium (auto-detected on macOS/Linux, overridable via
  `chromePath`); DuckDuckGo needs it, Bing does not. README admits: Bing results degrade without
  cookies (it seeds the homepage once per session), headless UA is overridden to a normal desktop
  Chrome UA because DDG blocks `HeadlessChrome`, and engines rate-limit aggressive IPs.
- **`ctx.web`:** yes — `ctx.web.registerSearchProvider`, `PROVIDER_ID = 'ddg-browser'` (confirmed
  in `index.js`). **Ships no `cordis.patch.yml`** (verified) — the README instructs manual
  `pnpm add` plus hand-editing the profile patch. The stock `deepseek-official` provider stays
  registered; switching back is one line.
- **Extra tools:** none. Measured in code: no fetch provider, no tool registration.
- **Fan-out / fallback:** no fan-out. Sequential engine fallback (`engines` default
  `["bing","duckduckgo"]`), first success wins; only when **all** fail does it error.
- **Failure semantics:** visible — aggregate error `ddg-browser: all search engines failed (…)`
  lists each engine's last error with a troubleshooting table (rate-limited IP, anomaly/challenge
  page, unparsable page, browser hang). README explicitly states DSH selection is a single explicit
  ID and "**绝不是优先级链**…设计上就没有静默回退" / "绝不静默降级" (no silent degradation).
  Per-attempt `timeoutMs` 20000; two attempts per search; keep `2 × timeoutMs` under `tool-web`'s
  60 s `searchTimeoutMs`.
- **Settings UI / i18n:** no `client` export → no settings card; YAML only. UI i18n: none.
  The published README is Chinese (with `README.zh.md` also present; `README.md` carries an
  "English | 中文" link header, but the registry `readme` field is the Chinese text).
- **Install:** `pnpm add dsh-web-search-ddg` in the profile dir, then edit
  `cordis.patch.yml` (README notes a patch **replaces** the target row's whole config).
  **Zero dependencies and zero peerDependencies** (verified) — Node built-ins only, no
  Playwright/Puppeteer download. `engines.node >=18`; MIT; test script only, no build step.
- **Downloads (last month):** 462
- Source: https://www.npmjs.com/package/dsh-web-search-ddg

## 5. `dsh-web-search-duckduckgo` — v0.1.0

- **Backend:** DuckDuckGo only — the public HTML results page
  (`DUCKDUCKGO_DEFAULT_BASE_URL = 'https://html.duckduckgo.com'`, `/html/` appended), not Instant
  Answer. Confirmed in `index.mjs`.
- **Keyless mechanism:** plain HTML scraping of DDG's public results page. README: "No API key or
  Settings credential is required." No rate-limit/ToS caveat is stated in the README.
- **`ctx.web`:** yes — `inject = ['web']`, `DUCKDUCKGO_PROVIDER_ID = 'duckduckgo'`, registers via
  the seam. Bundle patch sets `web.config.searchProvider: duckduckgo` **and**
  `fetchProvider: http` (the stock HTTP fetch row) and inserts the plugin row.
- **Extra tools:** none of its own (the patch re-pins the stock `http` fetch provider).
- **Fan-out / fallback:** none — single engine. Any fallback is **unverified** (none claimed).
- **Failure semantics:** typed and visible in code (not documented in README): transport failure,
  non-2xx and unparsable body → `WebError(..., 'WEB_PROVIDER_ERROR')`; abort → `WEB_ABORTED`.
  No cooldown or retry logic found.
- **Settings UI / i18n:** no `client` export → no settings card. Config is a single `baseURL`
  field. No localization.
- **Install:** `dsh plugin --profile web add dsh-web-search-duckduckgo@latest`; ships
  `dsh.bundle.patch`. README explicitly says there are **no native build scripts**, so
  `pnpm approve-builds` is not needed. **Zero dependencies**; peers `@deepseek-ai/cordis ^4.0.2`,
  `dsh-web ^0.1.2-rc.1`, `schemastery ^3.18.1`; `engines.node >=20`; MIT. No scripts at all.
- **Downloads (last month):** 34
- Source: https://www.npmjs.com/package/dsh-web-search-duckduckgo

## 6. `@djdowbnac/dsh-web-search-local` — v1.1.3

- **Backends:** the `web` provider has three settings — `auto` (default) = built-in in-process
  metasearch fanning out to **DuckDuckGo + Bing + Wikipedia** in parallel, then merge/dedup/rank;
  `duckduckgo` = DDG only (`https://html.duckduckgo.com/html/`, ad rows filtered); `searxng` =
  the same built-in metasearch (name kept for 0.1.x compatibility — **it is not a SearXNG
  instance**). A separate `local` provider does BM25 full-text search over a local corpus
  (`bun:sqlite` FTS5 on Bun, pure-JS JSON on Node); Wikipedia is hardcoded to
  `https://en.wikipedia.org/w/api.php` (English only, per code).
- **Keyless mechanism:** no account/key; built-in in-process metasearch — "No instance, no URL, no
  setup". README admits Google is not scraped ("its CAPTCHAs are fragile"), that rate limits and
  anti-bot walls depend on IP reputation, and that DDG can serve a challenge/anomaly page under
  heavy abuse (recorded as a typed `challenge` failure).
- **`ctx.web`:** yes — registers two search providers (`web`, `local`) **and one fetch provider**
  (`local`), confirmed by `registerSearchProvider` / `registerFetchProvider` in `lib/index.js`.
  Bundle patch pins `searchProvider: web` + `fetchProvider: local`. README warns pinning is
  **mandatory**: the stock `deepseek-official` is permanently available, so without pinning the
  seam raises `WEB_PROVIDER_AMBIGUOUS`.
- **Extra tools:** the `local` **fetch provider** — `web_fetch` retrieves the http(s) URLs search
  returns and can also read `file://` paths from disk (per the bundle patch comments).
- **Fan-out / merging:** yes for `auto` — parallel fan-out to 3 upstreams with merge, dedup, rank.
  No consensus-score/weights, deadlines or retry policy are documented.
- **Failure semantics:** a walled upstream "just drops out" and the healthy upstreams' merged
  results are still served (silent degradation of a single upstream). `WEB_PROVIDER_ERROR` with
  per-upstream detail only when every non-optional upstream fails. `publishedAt` only on Wikipedia
  hits; local results use file mtime. No cooldown documented.
- **Settings UI / i18n:** yes — `client` export + `dsh.client` manifest injecting
  `dsh-client-locale` / `ui-slots` / `ui-settings` / `api-remotes`. `lib/client.js` calls
  `ctx.locale.register(LOCAL_LOCALE, { en, zh })` → **English + Chinese**. Settings section
  `web-search-local` persisted to `$DSH_HOME/settings.yaml` (hot-reloaded); UI card appears only
  when the deployment renders third-party cards, YAML otherwise.
- **Install:** `dsh plugin --profile web add @djdowbnac/dsh-web-search-local` (one step; forwards to
  `pnpm add`; pnpm must be on PATH). **Build is Bun-based** (`bun build`), and the test script is
  `bun test`; `prepare` is **absent**, so the published artifact is prebuilt and no install-time
  build runs. Peers `@deepseek-ai/cordis ^4.0.2`, `dsh-web`/`dsh-agent`/`dsh-session`/
  `dsh-settings`/`dsh-credentials`/`dsh-launch-environment ^0.1.2-rc.1`; **no `engines` field**;
  MIT; no `repository` field published (**unverified**).
- **Downloads (last month):** 586
- Source: https://www.npmjs.com/package/@djdowbnac/dsh-web-search-local

## 7. `@softspark/dsh-web-search-searxng` — v1.0.0

- **Backend:** a SearXNG instance, `GET <baseURL>/search?format=json`, id `searxng` (confirmed in
  `lib/provider.js`, which also confirms the 2 MiB response cap).
- **Keyless mechanism:** self-hosted (or third-party-operated) SearXNG — no vendor API key, no
  account. README is unusually candid: "Pointing `baseURL` at a public SearXNG moves the trust from
  a vendor you have an account with to a stranger you do not — which is a different bargain, not a
  strictly better one. Run your own instance if the queries matter." Requires the instance to
  enable JSON output (`search.formats: [html, json]`); without it SearXNG answers HTML with HTTP 200
  and the provider raises a **named error** instead of reading "no results".
- **`ctx.web`:** yes — `SEARXNG_PROVIDER_ID = 'searxng'`; bundle patch has both an `insert` row and
  a `patch` row setting `web.config.searchProvider: searxng`. README stresses both are needed —
  registering alone changes nothing because a configured-but-registered id always wins.
- **Extra tools:** none.
- **Fan-out / fallback:** none — one outbound `GET` per search, to the configured `baseURL` and
  nowhere else. No fallback by design: "a fallback would make 'which engine answered this'
  unanswerable."
- **Failure semantics:** visible. Four distinct messages for unreachable instance / non-2xx /
  timeout / HTML answer, **none containing the query**. An id registered but unavailable fails as
  `WEB_PROVIDER_CONFIGURED_UNAVAILABLE` rather than silently falling back. `available()` makes no
  network call (checks only that an absolute http(s) base URL is set). `timeoutMs` default 15000
  (1000–120000). Results deduped by URL; optional fields omitted, never invented; redirects refused.
- **Settings UI / i18n:** no `client` export and no `dsh.client` manifest (verified) → no settings
  card; YAML `config:` only. README English; no localization claimed.
- **Install:** `dsh plugin add @softspark/dsh-web-search-searxng`; ships `dsh.bundle.patch`.
  Peer deps are **exact-pinned**: `@deepseek-ai/cordis 4.0.2`, `dsh-web "0.1.1-rc.2 || 0.1.2-rc.1"`;
  `schemastery 3.18.2` (regular dep); **Node >= 22.19**; **Apache-2.0** (not MIT, unique in this
  set); build = `tsc`. Rich script set (`verify:version`, `validate:kb`, `audit:sarif`,
  `package:check`) but no `prepare`/`prepack`.
- **Downloads (last month):** 197
- Source: https://www.npmjs.com/package/@softspark/dsh-web-search-searxng

## 8. `@sheep233_/dsh-web-search-free` — v0.3.1

- **Backends:** Parallel Web Search MCP `https://search.parallel.ai/mcp` (default,
  provider id `parallel-free`) and Exa MCP `https://mcp.exa.ai/mcp` (fallback, `exa-free`).
  Both ids and URLs confirmed in `lib/index.js` / `lib/core.js`. README describes them as the same
  free MCP endpoints OpenCode's built-in `websearch` tool uses.
- **Keyless mechanism:** anonymous vendor MCP, no key, "不扣任何余额". Optional `EXA_API_KEY`
  raises the Exa anonymous quota. README security section states `web_search` requests go only to
  `search.parallel.ai` / `mcp.exa.ai`; no data collection, no listening socket for the DSH plugin.
- **`ctx.web`:** yes — registers **both** providers via
  `ctx.web.registerSearchProvider` (confirmed: two `registerSearchProvider` calls). Its bundle
  patch deliberately **empties the `web` row config (`config: {}`)** to un-pin
  `searchProvider: deepseek-official`, letting the runtime fall back to
  `DSH_WEB_SEARCH_PROVIDER`, which the settings toggle maintains. Actual selection is the
  single-value `web.config.searchProvider`.
- **Extra tools (outside DSH):** ships a standalone **MCP server** (`lib/mcp-server.js`, bin
  `dsh-web-search-mcp`) exposing a `web_search` tool over **stdio + HTTP/SSE** for Claude Code /
  Codex / any MCP client — explicitly "不依赖 DSH". This is not a DSH tool registration.
- **Fan-out / fallback:** no fan-out. The two providers are both registered, but the toggle selects
  one via `searchProvider`; Parallel default / Exa standby. No automatic in-search fallback chain
  is described.
- **Failure semantics:** README documents none. Shipped `lib/core.js` throws plain `Error`s naming
  the backend and HTTP status (e.g. `Parallel search API error (HTTP n)`, `Exa search returned no
  tool result`) — **no `WEB_*` error codes in the core**. Model-visible degradation behavior is
  **unverified**.
- **Settings UI / i18n:** yes — `client` export + `dsh.client` manifest injecting
  `dsh-client-runtime` / `ui-slots` / `ui-settings`. Card lives at Settings → 插件设置 → 可配置 →
  **免费网页搜索**; it is an `enabled` switch plus backend radio, and on change it **rewrites
  `~/.dsh/profiles/web/cordis.patch.yml`** (bounded by `# >>> web-search-free` /
  `# <<< web-search-free` markers) — confirmed by `syncProviderSearch` in `lib/index.js`.
  Requires a **restart** to take effect. **i18n: none** — `lib/client.js` has **no
  `ctx.locale.register`** and its UI strings are hardcoded Simplified Chinese (58 Chinese-character
  runs, no locale/i18n markers). Docs ship zh + en (`README.md`, `README.en.md`).
- **Install:** `dsh plugin --profile web add @sheep233_/dsh-web-search-free`, **plus** manually
  adding the package name to the profile's `dsh.profile.bundles` (README warns that having it in
  `node_modules` alone is not enough, and that a browser refresh + restart is needed for the card).
  Build = `bash scripts/build.sh`; no `prepare`, so install does not build. Peers use wide ranges
  `@deepseek-ai/cordis >=4.0.0-rc <5`, `dsh-settings`/`dsh-web >=0.1.1-rc <2`,
  `schemastery >=3.0.0 <4`; **no `engines` field**; MIT.
- **Downloads (last month):** 628
- Source: https://www.npmjs.com/package/@sheep233_/dsh-web-search-free

## 9. `dsh-web-search-strategy` — v1.2.1

- **Backends:** backend ids `tavily` (from `dsh-web-search-tavily-pool`, multi-key pool, needs a
  Tavily key), `bing-cn` / `bing-intl` (from `dsh-web-search-bing`, **no key**), `deepseek-official`
  (built into this package, needs `DEEPSEEK_API_KEY`, billed ~¥0.03/search), and `brightdata`
  (Bright Data SERP API) — mentioned in code comments but **not referenced in README's dependency
  table**; its peer dep `dsh-web-search-brightdata ^1.0.0` is declared. Default chain
  `[tavily, bing-cn, bing-intl]`.
- **Keyless mechanism:** the free leg is `bing-cn`/`bing-intl` from the sibling `dsh-web-search-bing`
  package (HTML/endpoint scraping; that package was **not** inspected here). No keyless mechanism is
  implemented in this package itself — it is an orchestrator. README states
  `deepseek-official` is "deliberately not in the default chain so failover never silently spends
  money".
- **`ctx.web`:** yes — registers a composite provider `PROVIDER_ID = 'strategy'`
  (`providerId` config, default `"strategy"`). **Ships no `cordis.patch.yml`** (verified); install
  is manual YAML or the bundled `install.sh` that copies files into
  `~/.dsh/profiles/node_modules/` and appends the row + `searchProvider: strategy`.
- **Extra tools:** none found. Registers an admin remote service `strategyAdmin` (used by its own
  settings panel), not a model-facing tool.
- **Fan-out / fallback:** yes, both selectable — **fallback** (try in chain order, slide to next on
  failure) or **parallel** (`allSettled` across all backends, URL-normalized dedup + round-robin
  interleave merge). No consensus scoring beyond interleaving; no deadlines documented.
- **Failure semantics:** visible — a single dead backend does not break the chain (fallback skips
  it, parallel collects the rest); only when **all** fail does it error. Results are annotated with
  the route actually taken (`fallback · via tavily`, `parallel · tavily+bing-cn`), so degradation
  is observable to the model. No cooldown documented.
- **Settings UI / i18n:** yes — `client` export and `lib/client.js` injecting a `settings.section`
  (Settings → **搜索策略**): strategy segmented control, backend chain reorder/add/remove, and a
  "测试当前链" button running a real search per backend showing latency/count. Saves hot-apply and
  persist to `~/.dsh/.dsh-web-search-strategy.json`. **i18n: none** — no `ctx.locale.register` in
  the client bundle; UI strings are hardcoded Simplified Chinese (36 Chinese-character runs).
  README is Chinese only.
- **Install:** `pnpm add dsh-web-search-strategy dsh-web-search-tavily-pool dsh-web-search-bing`
  from `~/.dsh/profiles/web`, then append YAML rows; alternatively `install.sh` (which hard-requires
  the sibling packages' `lib/index.js` to already be installed under
  `~/.dsh/profiles/node_modules/`). **No npm scripts at all** (no build/prepare/test), prebuilt
  `lib/` only. Peers: `@deepseek-ai/cordis ^4.0.1` (optional), `dsh-web ^0.1.0-rc.7` (optional),
  `schemastery ^3.18.1` (optional), plus **non-optional** `dsh-web-search-bing ^1.1.0`,
  `dsh-web-search-brightdata ^1.0.0`, `dsh-web-search-tavily-pool ^1.3.0`; no `engines`; MIT.
- **Downloads (last month):** 212
- Source: https://www.npmjs.com/package/dsh-web-search-strategy

## 10. `dsh-web-search-multi` — v0.2.2

- **Backends:** one selected at a time — `searxng` (self-hosted instance, JSON output required),
  `wikipedia` (Wikimedia public API `https://<lang>.wikipedia.org/w/api.php`, **keyless, and the
  shipped default**), `tavily`, `brave` (Brave Search API), `gemini` (Gemini + Google Search
  grounding, optional URL Context when the query contains a full http(s) URL). Provider id
  `configurable-search` (confirmed in `lib/index.js`).
- **Keyless mechanism:** default Wikipedia needs no credential; SearXNG is self-hosted (repo ships a
  loopback-only `deploy/searxng/compose.yml` with JSON enabled). The README warns not to expose
  that Compose config publicly, and that **the plugin never installs or starts SearXNG**. Paid
  backends: Tavily (monthly free allowance then paid), Brave (monthly credit), Gemini (Google AI
  Pro Cloud credits require activating the benefit **and** enabling Cloud Billing; prepaid accounts
  may need ≥$10 balance). README also warns that **SuperGrok membership does not include xAI API
  balance**, so the plugin will not treat a Grok login as an API credential.
- **`ctx.web`:** yes — `PROVIDER_ID = 'configurable-search'`; bundle patch sets
  `web.config.searchProvider: configurable-search` and defaults the plugin config to
  `provider: wikipedia` + `wikipedia.language: en` (verified in the shipped `cordis.patch.yml`).
  The README stresses it deliberately routes each query to exactly one selected backend.
- **Extra tools:** none — README states "插件只实现搜索，不会开启任意 URL 抓取" (search only, no
  arbitrary URL fetching). The `web_fetch` mention in `lib/client.js` is only the toggle's hint text
  saying `web_fetch` and Grok Build search are unaffected by the per-conversation search toggle.
  It does add a **per-conversation 联网搜索 on/off toggle** in the composer toolbar, backed by
  `lib/search-toggle.js`, which hides `web_search` from the model for that conversation.
- **Fan-out / fallback:** **none by design** — "插件只把查询发送给选中的提供方，不会隐式回退或
  同时请求多个来源" (no implicit fallback, no simultaneous multi-source requests). The README
  contrasts this explicitly with fan-out/failover plugins. All providers support a top-level
  `requestTimeoutMs` (1000–55000, default 25000, deliberately shorter than the harness tool timeout).
- **Failure semantics:** visible — provider errors are surfaced, and the settings card's
  **测试配置** button runs a real `DeepSeek` query with the current form draft, showing latency /
  result count / first title on success and the provider's returned error on failure. Missing-key
  failure behavior is covered by tests. No cooldown or circuit breaker.
- **Settings UI / i18n:** yes — `client` export + `dsh.client` manifest injecting
  `dsh-client-locale` / `ui-conversation` / `ui-renderer` / `ui-session` / `ui-settings-plugins`.
  Card is **设置 → 插件 → 插件配置 → 多源网页搜索** (distinct from the built-in 网页搜索 card);
  it selects any of the five providers, edits parameters, saves Brave/Tavily/Gemini keys through DSH
  credentials (**never into settings**), and only reads configured/writable status. `lib/client.js`
  registers `ctx.locale.register(LOCALE_NAMESPACE, { zh, en })` with Simplified Chinese as the
  key-set source of truth → **Chinese + English**. Zod/`zh-CN` strings found there are the
  SearXNG language *field hint*, not additional locales. README ships zh + en
  (`README.md`, `README.zh.md`).
- **Install:** `dsh plugin --profile web add dsh-web-search-multi@0.2.2` (v0.2.2 requires DSH
  `0.1.5-rc.2`; v0.2.0 targets `0.1.1-rc.2` and is incompatible with the newer settings API).
  GitHub-source installs may hit pnpm's build-blocking prompt — approve `allowBuilds` and retry.
  Peer deps are **exact-pinned** to `0.1.5-rc.2` across 16 `@deepseek-ai/*` packages
  (`dsh-web`, `dsh-tools`, `dsh-settings`, `dsh-client-*`, `dsh-host-webserver`, …) plus
  `react ^18.2.0`; also `@deepseek-ai/schemastery ^3.18.2` as a regular dep.
  `engines.node "^22.19 || >=24"`; MIT. **Has `prepare` + `prepack`** (`npm run check` →
  typecheck + vitest + `tsc` + `tsdown`), so install-time builds can be triggered.
- **Downloads (last month):** 587
- Source: https://www.npmjs.com/package/dsh-web-search-multi

---

## Summary table

| package | backends | keyless mechanism | registers into `ctx.web`? | extra tools | fallback/degradation visible? | settings card | i18n | last-month downloads |
|---|---|---|---|---|---|---|---|---|
| `@tonydua/dsh-web-search-exa` | Exa REST + **Exa anonymous MCP** | anonymous vendor MCP (`mcp.exa.ai/mcp`), auto-upgrades to REST with key; 429 rate-limited | yes (id `exa`, `providerId` configurable) | none | yes — 429 → `WEB_PROVIDER_ERROR` + "configure a key" | **no** (server-side namespace only; card on roadmap) | none (docs EN/ZH) | 827 |
| `@hy-sde-org/dsh-web-search-public` | Startpage, DuckDuckGo, Ecosia, Google, Mojeek (fan-out) | anonymous HTML scraping + optional `ctx.browser.fetchPageHtml` escalation for bot walls | yes (id `public`; patch sets `searchProvider: public`) | none (explicitly **no** fetch provider, `fetch: false`) | yes — absorbed unless **all** engines fail; then `WEB_PROVIDER_ERROR` w/ per-engine reasons + `retry in about Ns`; cooldowns & circuit breakers | no | none | 807 |
| `@gitawego/dsh-web-search` | opencode Go → **Parallel MCP** → **Exa MCP** (chain) | anonymous vendor MCP (Parallel, Exa) | yes (id `opencode-enhanced`) | none | claimed "transparent chained fallback"; error codes/notices **unverified** | **yes** (`settings.section`) | **EN + ZH** (`locale.register {en, zh}`) | 27 |
| `dsh-web-search-ddg` | Bing HTML (fetch) → DuckDuckGo HTML (local headless Chrome) | HTML scraping; DDG needs a local Chromium browser | yes (id `ddg-browser`; **no patch file** — manual YAML) | none | yes — never silently degrades; all-fail aggregate lists each engine's reason | no | none | 462 |
| `dsh-web-search-duckduckgo` | DuckDuckGo HTML only | public HTML scrape (`html.duckduckgo.com/html/`) | yes (id `duckduckgo`; patch pins it + `fetchProvider: http`) | none (re-pins stock http fetch) | typed `WEB_PROVIDER_ERROR` / `WEB_ABORTED` in code; **not documented** | no | none | 34 |
| `@djdowbnac/dsh-web-search-local` | in-process metasearch: DuckDuckGo + Bing + Wikipedia (+ local BM25 corpus) | keyless metasearch, **no external instance/URL**; Google deliberately not scraped | yes — 2 search providers (`web`, `local`) + **1 fetch provider** | **yes** — `local` fetch provider: `web_fetch` for http(s) **and `file://`** | partially — a walled upstream silently drops out; `WEB_PROVIDER_ERROR` only if all non-optional fail | **yes** (`web-search-local`, hot-reloaded) | **EN + ZH** (`locale.register {en, zh}`) | 586 |
| `@softspark/dsh-web-search-searxng` | self-hosted SearXNG (`format=json`) | self-hosted/third-party instance, no account; README candid about trust shift | yes (id `searxng`; patch row re-selects it) | none | yes — 4 distinct error messages, no fallback by design, `WEB_PROVIDER_CONFIGURED_UNAVAILABLE` | no | none | 197 |
| `@sheep233_/dsh-web-search-free` | **Parallel MCP** (default) + **Exa MCP** (standby) | anonymous vendor MCP; optional `EXA_API_KEY` raises quota | yes — registers **both** providers (`parallel-free`, `exa-free`); patch un-pins `searchProvider` | **MCP server** for Claude Code/Codex (stdio + HTTP/SSE) — outside DSH | **unverified** — README silent; core throws plain `Error`, no `WEB_*` codes | **yes** (免费网页搜索; rewrites profile patch) | none — hardcoded ZH UI | 628 |
| `dsh-web-search-strategy` | `tavily` (key pool), `bing-cn`/`bing-intl` (keyless), `deepseek-official` (billed); `brightdata` in code | free leg = sibling `dsh-web-search-bing` (not in this package) | yes (id `strategy`; **no patch file** — manual/`install.sh`) | none (admin service `strategyAdmin` only) | yes — route annotated in results (`fallback · via tavily`); errors only if all backends fail | **yes** (`settings.section` 搜索策略) | none — hardcoded ZH UI | 212 |
| `dsh-web-search-multi` | one of: SearXNG, **Wikipedia (default)**, Tavily, Brave, Gemini | Wikipedia public API keyless; SearXNG self-hosted (Compose included, not auto-started) | yes (id `configurable-search`; patch defaults to `wikipedia/en`) | none — search only; adds a per-conversation search on/off toggle | **no fallback by design** (single backend); errors + **测试配置** button surface provider errors | **yes** (多源网页搜索) | **ZH + EN** (`locale.register {zh, en}`) | 587 |

### Cross-cutting observations (all verified from shipped code)

- **All 10 register a `WebSearchProvider` into `ctx.web`.** None patches the built-in
  `web_search` tool itself; the stock `deepseek-official` provider typically stays registered and is
  replaced by pointing `web.config.searchProvider` at the new id.
- **Only 2 of 10 ship `web_fetch`-capable extra tooling:** `@djdowbnac/dsh-web-search-local`
  (a `local` *fetch provider*, adding `file://` reads) and `@sheep233_/dsh-web-search-free`
  (a separate MCP server for non-DSH clients). `@hy-sde-org/dsh-web-search-public` deliberately
  refuses a fetch provider to keep SSRF surface closed.
- **Locale-aware settings UI is the exception, not the rule:** only `@gitawego/dsh-web-search`,
  `@djdowbnac/dsh-web-search-local` and `dsh-web-search-multi` call `ctx.locale.register` with both
  `en` and `zh`. `@sheep233_/dsh-web-search-free` and `dsh-web-search-strategy` ship settings cards
  with **hardcoded Simplified Chinese strings and no locale registration**.
- **Install-time build risk:** `@gitawego/dsh-web-search` (`prepare`), `dsh-web-search-multi`
  (`prepare` + `prepack`) run builds on install. `@djdowbnac/dsh-web-search-local` builds with
  **Bun** (and tests with `bun test`) but has no `prepare`, so published `lib/` is used as-is.
  `dsh-web-search-strategy` has **no scripts at all**. `dsh-web-search-ddg` and
  `dsh-web-search-duckduckgo` are zero-dependency, single-file, no-build.
- **Peer-dependency pinning varies sharply:** `dsh-web-search-multi` pins 16 `@deepseek-ai/*`
  peers to exactly `0.1.5-rc.2` (+ `react ^18.2.0`); `@softspark/dsh-web-search-searxng` pins
  `cordis 4.0.2` and a `||` range for `dsh-web`. These will conflict with other DSH release lines.
- **License outlier:** `@softspark/dsh-web-search-searxng` is **Apache-2.0**; all others are MIT.
- **`engines.node` spread:** `>=18` (exa, ddg) · `>=20` (gitawego, duckduckgo) · `>=22.19`
  (public, searxng) · `^22.19 || >=24` (multi) · **absent** (local, free, strategy).
- **Legal/ToS caveats actually admitted:** anonymous rate limits (exa, free, public), "treat queries
  as public" + 5× amplification per query (public), IP-reputation/anti-bot walls and challenge pages
  (public, ddg, local), a public SearXNG operator is "a stranger you do not trust" (searxng),
  and "do not expose this Compose config publicly" (multi). No package claims to have a vendor's
  permission to scrape; none cites a ToS grant.

### Not verified

- `@gitawego/dsh-web-search`: failure message text / error codes; GitHub repo URL is absent from
  the published `package.json`.
- `@djdowbnac/dsh-web-search-local`: no `repository` field published; exact merge/rank algorithm
  beyond "merge, dedup, rank"; no retry/deadline policy documented.
- `@sheep233_/dsh-web-search-free`: model-visible failure/degradation behavior (README silent, code
  uses plain `Error` rather than `WEB_*` codes).
- `dsh-web-search-strategy`: the `brightdata` backend's actual behavior and whether it is reachable
  from the settings panel (README's backend table omits it); the sibling `dsh-web-search-bing`
  package was not inspected, so its scraping method and ToS posture are unverified.
- `dsh-web-search-duckduckgo`: any fallback behavior (none claimed).
- Whether any of these has been adopted as a shipped DSH default — `@hy-sde-org/dsh-web-search-public`
  hints "a recent release adopted this package as the shipped default", but that was not
  independently confirmed here.