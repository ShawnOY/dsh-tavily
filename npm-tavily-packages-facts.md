# npm Tavily-in-DSH packages — verified facts

Method: registry metadata via `https://registry.npmjs.org/<pkg>` (npm's own cache dir is root-owned here,
so all data was pulled with `curl`), last-month downloads via
`https://api.npmjs.org/downloads/point/last-month/<pkg>` (window **2026-08-23 → 2026-09-21**), and all
behavioural claims cross-checked against the **published tarball source**, not just READMEs.
Everything below is stated in the README *and/or* present in the shipped code; anything I could not
confirm is marked **unverified**.

## Shared context (verified in the DSH checkout)

- `ctx.web` keeps two registries: `ctx.web.registerSearchProvider(provider)` and
  `ctx.web.registerFetchProvider(provider)`. The built-in model tool `web_search` resolves a provider at
  call time from the `web` row's `searchProvider` id, otherwise by auto-selection when exactly one
  provider is usable.
- Therefore there are two distinct ways a plugin can "replace" the built-in backend:
  **(a)** register a provider + have the bundle patch pin `web.searchProvider: <id>`, or
  **(b)** register a provider and leave selection to auto-selection (only safe if the built-in
  `web-search-deepseek` provider is absent/disabled or the runtime field is overridden).
- A package with `dsh.bundle.patch` in `package.json` ships a `cordis.patch.yml` that DSH applies when the
  package is listed in the profile's `dsh.profile.bundles`. A package **without** that field (two of the
  eleven) requires the user to hand-edit the profile patch or run the bundled installer.

---

## 1. `dsh-tavily-pool` — 0.3.0, modified 2026-09-21, **454** downloads

- **ctx.web:** **yes, both seams.** `ctx.web.registerSearchProvider` (`index.js:146`) **and**
  `ctx.web.registerFetchProvider` (`index.js:152`). `cordis.patch.yml` pins
  `web.searchProvider: tavily` *and* `web.fetchProvider: tavily` (the patch file itself warns that an
  id-targeted `config:` replaces the whole object, so both fields must be written together).
  No model-visible tools of its own.
- **Keyless:** **no.** `docs/usage.md` states verbatim: *"This plugin does not support keyless mode — a
  keyless call cannot be attributed to your account, so it cannot be accounted for and no balance can be
  shown."* Keys are entered only through the panel; the plugin reads neither env vars nor the DSH
  credentials service.
- **Multi-key pool:** yes. Strategies `balance` (default) and `manual`. Balance policy = remaining
  credits descending, ties broken by least-recently-used; `unlimited` ranks first, `unknown` last
  (`lib/scheduler.js`). Failover to the next key on failure; cooldown honours upstream `Retry-After`;
  keys in cooldown are hard-excluded, and when *all* are cooling the scheduler waits (within the call
  budget) for the earliest expiry. `432`/`433` take a key out of rotation until `/usage` confirms a
  positive balance. Permanent key death is decided by inspecting the **response body**, explicitly
  "never status-code-only".
- **Balance/usage inspection:** official `GET /usage` (credits = limit − used), refreshed on use, plus a
  14-day call-history chart (per-key, endpoint, outcome, duration, `request_id`). Sliding-window
  reservation keeps it under Tavily's 10-per-10-minutes `/usage` limit. No background tasks; no
  locally-computed number is ever displayed as a credit figure.
- **Failure surfacing:** failover between keys is silent, but exhaustion throws a `WebError` carrying
  machine code, upstream status and `request_id`, plus per-key classification and an explicit
  "what to do next" line (`lib/attempts.js`). The card shows per-key state, last error, last used and a
  fallback-target credential status (`fallback`/`fallbackConfigured`/`fallbackMissing`/`fallbackInvalid`
  strings exist in the client dictionaries).
- **Settings card:** yes — `settings.plugin.item`, i.e. **Settings → Plugins → dsh-tavily-pool**.
  Exposes: search takeover toggle, fetch takeover toggle (default off), fetch depth, fetch format,
  scheduling policy (balance/manual), search depth, max results, topic, `includeAnswer`, full key-pool
  management (single add, batch paste, batch delete, rename, mask, enable/disable, reorder, connectivity
  test, refresh balance) and call history. Saved setting changes take effect immediately
  (`searchToggleHint`: "改动保存后立即生效，无需重启"); a DSH **restart is required after install**.
- **i18n:** **zh + en** client dictionaries (`lib/client.js`, `DICTIONARIES = { zh, en }`); docs come as
  `README.md` (English) + `README.zh-CN.md`.
- **Install:** `dsh plugin add dsh-tavily-pool`, or `github:stormbuf/dsh-tavily-pool[#tag]`. Pure ESM, no
  build step; `files` whitelist also applies to git installs. Peers are pinned to one DSH line:
  `@deepseek-ai/dsh-web` / `dsh-settings` / `dsh-credentials` / `dsh-web-fetch-http` /
  `dsh-web-search-deepseek` / `dsh-launch-environment` all `>=0.1.5-rc.2 <0.1.6`, `cordis >=4.0.2 <5`,
  `engines.node ^22.19.0 || >=24`. README states **tested on DSH `0.1.5-rc.2`**.
- **URL:** https://www.npmjs.com/package/dsh-tavily-pool · https://github.com/stormbuf/dsh-tavily-pool

## 2. `dsh-tavily-web-search` — 0.7.0, modified 2026-09-22, **256** downloads

- **ctx.web:** **yes.** Registers a `WebSearchProvider` with id `tavily` via
  `ctx.web.registerSearchProvider` (`lib/index.js:284`); `cordis.patch.yml` moves
  `web.searchProvider` from `deepseek-official` to `tavily` and inserts row `web-search-tavily`. Model
  tool `web_search` itself is untouched. No tools of its own.
- **Keyless:** **no.** With an empty/all-disabled pool the provider throws
  `Tavily 搜索没有已启用且已配置的 API Key；请在"设置 → Tavily 搜索"中添加一个`.
- **Multi-key pool:** yes — add / rename / replace / enable / disable / delete keys; search **round-robins
  among enabled and configured keys**; disabled keys are excluded from search. Per-key **"查询用量"**
  calls Tavily's official `GET /usage` and renders used/total plus a progress bar (e.g. `79 / 1000 积分`);
  disabled keys can still be queried.
- **Failure surfacing:** timeouts are merged with the caller's cancellation signal and reported as a
  Chinese error; an exhausted pool throws `WebError` naming the failed keys. **No `ctx.logger` /
  `console` calls exist in the host half (verified by grep)** — so no log warning and no tool-output
  notice: **unverified** whether any exhaustion notice reaches the model beyond the thrown error.
- **Settings card:** yes — `settings.section` slot, labelled **Tavily 搜索** (section id
  `tavily-search`). Fields: endpoint, `searchDepth` (`basic`/`advanced`), `maxResults`, and the API-key
  pool (add / replace / delete / rename / enable / query usage / refresh all). On DSH 0.1.7 the plugin's
  own `Config` **is** the settings surface (row id = namespace) and only `.volatile()` fields render;
  every action reads live values, so **changes need no restart and no plugin re-mount**
  (`ctx.settings.configure({ auto: false }, …)` avoids a duplicate auto-generated page).
- **i18n:** **zh + en** UI dictionaries (`src/client/locales.ts`; English is checked complete against the
  Chinese key set). Host-side errors/prompts are **Chinese-only**; README is Chinese.
- **Install:** requires a build: `npm install && npm run build` (tsdown → `lib/client.js`) then `npm pack`;
  install the tgz into the profile with pnpm and **add the package to `dsh.profile.bundles`** (otherwise its
  `cordis.patch.yml` is not applied). A 0.6.x → 0.7.0 key-pool migration step moves the old
  `$DSH_HOME/settings.yaml` section into the profile patch. Peers pinned to **DSH 0.1.7-alpha.1**
  (`dsh-web` / `dsh-settings` / `dsh-credentials` / `dsh-host-webserver` `^0.1.7-alpha.1`,
  `cordis ^4.0.3`); host dependency `@deepseek-ai/schemastery ^3.18.3`. **Restart required after
  install.**
- **URL:** https://www.npmjs.com/package/dsh-tavily-web-search (no `repository` field published)

## 3. `@yuuz12/dsh-tavily` — 0.1.0, modified 2026-08-31, **137** downloads

- **ctx.web:** **yes.** Registers provider id `dsh-tavily` through the public
  `ctx.web.registerSearchProvider()`, then takes over routing by **redefining the instance field
  `web.searchProviderId` as a reversible accessor** (`index.js:715-740`): it returns `dsh-tavily` when the
  toggle is on and keys exist, otherwise transparently returns the baseline; external writes become the
  new baseline and unload restores the original property descriptor. No tools of its own.
- **Keyless:** **no Tavily keyless.** Default config is `enabled: false`; with the toggle off — or with no
  keys — the accessor passes through the baseline, i.e. the **official search provider runs instead**
  (a silent fallback, documented).
- **Multi-key pool:** yes. Default strategy `balance`: more remaining credits first, unlimited plans
  first, never-refreshed keys last as a fallback, **ties round-robin by request count**; alternative
  `manual` order. Failover: any key error → next key; all fail → error to the model. Cooldowns:
  401/403 and 432/433 → 5 minutes, 429 → 30 seconds; cooling keys sink to the bottom but still
  participate in failover. Per-key stats (calls, success/fail, credits consumed, last error, latency)
  persist to `<profile>/dsh-tavily.json`; a button refreshes real balances from Tavily's official
  `/usage`. Success credits from `usage.credits` are added to the cached used count immediately.
- **Failure surfacing:** all-keys-failed surfaces an error to the model; the plugin logs via
  `ctx.logger` (`log('warn', …)` / `log('info', …)`). The card shows per-key status line and last error.
  Documented caveat: if a future runtime stops honouring the field override, `WEB_PROVIDER_AMBIGUOUS`
  can appear and the workaround is to toggle off back to official search.
- **Settings card:** yes — `settings.plugin.item` (Settings → Plugins → Plugin configuration), card
  "Tavily 网页搜索". Fields: replace-official toggle (with status line), multi-key strategy
  (balance/manual), search depth (`basic`/`advanced`/`fast`/`ultra-fast`), max results 1–20,
  category/topic (`general`/`news`/`finance`), `include_answer`, and the key pool (add, refresh all
  usage, test button which costs 1 credit). The toggle is hot — "关闭后立即回落到官方搜索，无需重启";
  **install requires a DSH restart**. Switch lives in the global settings document (shared across
  profiles); the key pool is per-profile.
- **i18n:** **zh + en** (`ctx.locale.register('dsh-tavily', { zh, en })`); `README.md` (Chinese) +
  `README.en.md`.
- **Notable extras:** self-guard for its `/dsh-tavily/*` routes: if `dsh-webui-auth` is detected it
  requires a valid `dsh_wua_session` cookie (JSONL session replay), otherwise routes stay open on a
  loopback-only deployment. Masks keys as `tvly-…xxxx`.
- **Install:** no dependencies, **no `peerDependencies` at all**, no build step (plain ESM + prebuilt
  client bundle). `npx @deepseek-ai/dsh plugin --profile web add github:<user>/dsh-tavily` or a tgz;
  bundle patch only inserts the row (no `searchProvider` write — routing happens at runtime).
- **URL:** https://www.npmjs.com/package/@yuuz12/dsh-tavily · https://github.com/Yuuz12/dsh-tavily

## 4. `@arcaneorion/dsh-tavily-web` — 0.1.2, modified 2026-09-15, **79** downloads

- **ctx.web:** **partial — by design.** It registers itself as the **fetch provider**
  (`ctx.web.registerFetchProvider`, id `dsh-curl-fetch`) and registers **two model-visible tools**
  (`tavily_search`, `web_fetch`). It **deliberately does not register a search provider**: the README says
  a second usable search provider beside the shipped DeepSeek one would make `web.search()` ambiguous.
  So the built-in `web_search` stays DeepSeek-backed.
- **Keyless:** `tavily_search` **no** (key needed from the credentials pool); `web_fetch` **yes** — it
  runs `curl` through the shell seam and needs no key at all.
- **Multi-key pool:** yes, addressed **by credential reference name**, defaults to the whole family
  `TAVILY_API_KEY`, `TAVILY_API_KEY_2` … `TAVILY_API_KEY_8` (the credentials seam has no enumeration, so
  the roster is declared in the schema). Behaviour: HTTP 200 → clear backoff and advance the cursor
  (rotation spreads); 401 → permanent death, skipped for the rest of the process; 403/429/432 → backoff
  `cooldownSeconds` (default **900 s**); 400/5xx/transport failure → **thrown immediately without burning
  the pool**; after all healthy keys fail, backed-off keys get one last fallback round. Per-entry FNV-1a
  fingerprint detects "same reference, new key value" and clears the backoff at once. Credentials are
  resolved per operation, so a corrected key needs no restart.
- **Failure surfacing:** all-keys-failed error lists each key with its reason, e.g.
  `tavily search: all 8 key(s) in the pool failed` followed by `HTTP 432 — This request exceeds your
  plan's set usage limit. (retry after …)` / `not configured` per key. Startup logs
  `(key pool: N ref(s), cooldown 900s)`. No notice is appended to successful results.
- **Settings card:** **none.** Configuration is only the user-layer
  `~/.dsh/profiles/<profile>/cordis.patch.yml` (`keyRefs`, `apiKeys`, `cooldownSeconds`) plus
  `~/.dsh/.credentials.yaml`. Host plugins are not hot-reloaded → **restart required**.
- **i18n:** **none** (no client half at all). Runtime messages are English; README is Chinese.
- **Install:** `dsh plugin --profile web add @arcaneorion/dsh-tavily-web`, then restart. Host-only bundle;
  `files` whitelist publishes only `src/`, `cordis.patch.yml`, `README.md` (tests are not published).
  `main` is `src/tavily-web.ts` — a TypeScript source entry with **no build step**. Peers are pinned
  **exactly** to DSH `0.1.1-rc.2` (`@deepseek-ai/dsh-web@0.1.1-rc.2`, `dsh-shell@0.1.1-rc.2`,
  `dsh-tools >=0.1.1-rc.2`, `cordis ^4.0.2`, `schemastery ^3.18.2`); the README states you must
  re-validate before widening the pins.
- **URL:** https://github.com/ArcaneOrion/dsh-tavily-web

## 5. `dsh-tavily-firecrawl` — 0.2.0, modified 2026-09-11, **286** downloads

- **ctx.web:** **yes, both.** `ctx.web.registerSearchProvider` (Tavily) + `ctx.web.registerFetchProvider`
  (Firecrawl) in `lib/index.js:142,156`. The patch pins `web.searchProvider: tavily`,
  `web.fetchProvider: firecrawl` **and disables the built-in `web-search-deepseek` row** — so there is no
  official DeepSeek search fallback at all. No tools of its own.
- **Keyless:** **no.** Keys resolve from `config.apiKeys` → `config.apiKey` → `*_API_KEYS` env →
  `*_API_KEY` env (`TAVILY_API_KEY(S)`, `FIRECRAWL_API_KEY(S)`, comma/semicolon/whitespace separated).
  No usable key → error containing `has no usable API key`.
- **Multi-key pool:** yes, **round-robin** (not always the first key; concurrent queries inside one
  `web_search` land on different keys). 401 → key permanently removed for the process; 429 → 60 s
  cooldown (`rateLimitCooldownMs`); 402/403/432/433 → cooled and **exponentially backed off from 30 min
  to a 24 h cap** (`quotaCooldownMs` / `quotaCooldownMaxMs`); 5xx → next key, without recording a fault
  against it; 400-class → immediate error, remaining keys stay unused. `maxAttempts` (default = key
  count) caps tries per call. Cooldowns live in memory and are cleared by a restart. **No `/usage`
  balance inspection.**
- **Failure surfacing:** failover between keys is silent; when every key is unusable the error **names
  each key's state and its expected recovery time** rather than failing silently. Search cost: `basic`
  1 credit / `advanced` 2 — default is `basic`.
- **Settings card:** **none.** Config lives in the patch row's `config:` block or env vars. Credentials
  are read once at plugin load, so **changing keys/config requires a dsh restart** (the 0.2.0 changelog
  explicitly corrects an earlier "no restart needed" claim). Also ships an optional `standard-web` agent
  preset (needed on older dsh where the shipped preset has `fetch: false`).
- **i18n:** **none** (no client half). Runtime messages Chinese; README Chinese.
- **Install:** `dsh plugin --profile web add dsh-tavily-firecrawl`, `github:skillre/dsh-tavily-firecrawl#v0.2.0`,
  a local tgz, an idempotent `./install.sh` (copies the bundle into the profile `vendor/`, symlinks
  `node_modules`, merges the wiring patch between markers, optionally installs the preset; `uninstall.sh`
  reverses it), or a `--patch` overlay. No build step (pure ESM). Peers are declared as `*`
  (`cordis`, `dsh-launch-environment`, `dsh-web`, `schemastery`); `engines.node >= 20`; 45 offline
  unit/integration tests.
- **URL:** https://github.com/skillre/dsh-tavily-firecrawl

## 6. `@pymodel/dsh-tavily` — 0.3.0, modified 2026-08-23, **500** downloads

- **ctx.web:** **yes**, and its patch writes `web.searchProvider: tavily` plus inserts row
  `web-search-tavily`. Provider id `tavily`. Note the provider is **always** the registered one; when the
  toggle is off it delegates internally to the official `DeepSeekSearchProvider`
  (`lib/index.js:244`, `return options.deepseek.search(request, signal)`), so the patched
  `searchProvider` write never needs undoing. **Plus** a second inserted row mounts
  `@deepseek-ai/dsh-mcp-client` (serverName `tavily`) exposing MCP tools
  `mcp__tavily__tavily-search`, `tavily-extract`, `tavily-crawl`, `tavily-map`.
- **Keyless:** **YES — the only package in this set with a documented, implemented keyless mode.**
  - Server search provider: when no key resolves, it sends the header `x-tavily-access-mode: keyless`
    (`lib/index.js:101`).
  - MCP bridge: when `TAVILY_API_KEY` is absent, the row sends `X-Tavily-Access-Mode: keyless`
    (verified in the shipped `cordis.patch.yml` `!!js` header expression); keyless covers
    `tavily-search` and `tavily-extract`, while `crawl`/`map` still require a key. Keyed mode uses
    `Authorization: Bearer`.
  - **Keyless is not the plugin's default state:** the toggle defaults to **off** (= official DeepSeek).
    Keyless is what you get when you turn the toggle **on** and leave the key field blank; the card
    advertises this ("On: Tavily (works without a key)", mode badge "Tavily · keyless", hint "Leave blank
    to use Tavily keyless").
- **Multi-key pool:** **no.** A single optional key plus a single enable ref, both on the credentials
  plane (`TAVILY_API_KEY`, `TAVILY_SEARCH_ENABLED`); key and toggle in `$DSH_HOME/.credentials.yaml`,
  not the settings file. No rotation, cooldown or failover (nothing to fail over to).
- **Failure surfacing:** provider failures surface as `WebError`; keyless mode is Tavily's own
  rate-limited free access, so upstream throttling appears as an upstream error. No cooldown/notice
  machinery exists.
- **Settings card:** yes — `settings.plugin.item`, keyed `web-search-tavily`, surfaced as
  **Settings → Plugins → Plugin settings → Tavily web search**. Fields: enable toggle (off = official
  DeepSeek), API key (write-only, with show/hide reveal, autocomplete/spellcheck off),
  `searchDepth` (`basic`/`advanced`/`fast`) and `autoParameters` (explicit values win). A **Test
  connection** button (bottom-left) runs one real Tavily search with `max_results: 1` — keyless if no key,
  1 credit if a key is saved — via the `/api/tavily-probe` route. Header mode badge with status dot, ARIA
  polite live-region announcements, button spinners, `prefers-reduced-motion` support.
- **i18n:** **English only.** The client registers `ctx.locale.register("web-search-tavily", { en })` —
  a single `en` dictionary (the changelog states "English-only localisation").
- **Install:** `dsh plugin --profile web add @pymodel/dsh-tavily` (npm, recommended) or
  `github:pymodel/dsh-research-plugins#path:packages/dsh-tavily`. Prebuilt `lib/`, no build script, and a
  git install does not need `allowBuilds`. Peers `^0.1.0-rc.6` (`dsh-web`, `dsh-web-search-deepseek`,
  `dsh-credentials`, `dsh-launch-environment`, `cordis ^4.0.1`); runtime dependency `schemastery ^3.18.1`.
  A key placed in `.env` needs a `dsh web` restart (MCP rows resolve before credentials materialize);
  the settings-card key path does not.
- **URL:** https://github.com/pymodel/dsh-research-plugins

## 7. `@moguiyu/dsh-tavily` — 0.3.1, modified 2026-09-18, **2110** downloads (highest here)

- **ctx.web:** **NO — explicitly and by design.** It registers **no** `ctx.web` provider and never
  rewrites `web.searchProvider`; "the built-in `web_search` keeps its native provider and schema"
  (README + `src/index.js:25`, `src/backend.js:5`, `src/tools.js:9` all assert this). Instead it adds its
  own model-visible tools: `tavily_search`, `tavily_extract`, `tavily_map`, `tavily_crawl`.
- **Keyless:** **no.** Keys come from the `TAVILY_API_KEYS` credential (per call); no key → tool error.
- **Multi-key pool:** yes. Rotation is **round-robin with failover on HTTP 401/429**
  (`src/tools.js:106`); the card offers a strategy selector with three values: `rotate` (default,
  "Use keys in turn; on HTTP 401/429 the next key is tried automatically"), `low-usage-first`,
  `high-usage-first` — the last two reorder keys by current Tavily usage, fetched from
  `https://api.tavily.com/usage` (`src/backend.js:59`) with a cache. The card shows a key list plus a
  usage gauge (percent / `planUsage`).
- **Failure surfacing:** 401/429 rotate to the next key automatically; the host half logs through
  `ctx.logger.warn` / `ctx.logger.info` (4 warns in `src/tools.js`). The usage route returns per-key rows
  as `{ ok: true, masked, usage, planUsage, planLimit, currentPlan }` or `{ ok: false, masked, error }`.
  Whether anything is surfaced in the tool output itself: **unverified**.
- **Settings card:** yes, but on the **Plugins page**: it registers into the `plugins.bundle.config` slot
  keyed `@moguiyu/dsh-tavily`, and **requires DSH `0.1.6-alpha.2` or newer** — the release that retired
  `settings.plugin.item` and moved plugin configuration off the Settings page; on older lines the tools and
  routes work but there is simply no card. Exposes: key list (add / replace / remove / reveal / save),
  usage gauge with reload, and the strategy selector. Keys that come from the launch environment are
  **read-only** in the card and require unsetting the env var + a dsh **restart**; keys managed through the
  card are saved via HTTP routes (`/api/tavily-usage`, `/api/tavily-manager`). There is **no tool-level
  on/off switch** — composing the plugin registers the tools; the Plugins page's own bundle toggle is the
  only switch.
- **i18n:** **none.** No locale registration; card/tool strings are hardcoded **English**.
- **Install:** bundle patch inserts row `dsh-tavily`. Build script `node scripts/build-client.mjs`
  (prebuilt `lib/client.js` is published; host half is plain ESM). `dsh.compatibility.dshReleases` maps
  rc.8 / 0.1.2-alpha.2 / 0.1.5-alpha.2 / 0.1.5-rc.1 / 0.1.5-rc.2 / 0.1.6-alpha.1 / 0.1.6-alpha.2 to
  "compatible"; peer ranges for `dsh-tools` and `dsh-home-paths` span rc.7 → 0.1.6-0. Since 0.3.0 the two
  former packages (`@moguiyu/dsh-tool-tavily-search`, `@moguiyu/dsh-tavily-backend`) are folded in and
  **deprecated** — the README blames dependency-range drift between them for a past tool-level switch bug.
- **URL:** https://github.com/moguiyu/dsh-tavily

## 8. `@zzy001/dsh-web-search-tavily` — 0.3.0, modified 2026-08-21, **142** downloads

- **ctx.web:** **yes.** Registers a `WebSearchProvider` with id `tavily` (`lib/index.js:476`) and its patch
  moves `web.searchProvider` from `deepseek-official` to `tavily`. The built-in `web-search-deepseek`
  package **stays registered** (its own settings card keeps working) but is never selected. No tools of
  its own.
- **Keyless:** **no.** An empty pool / no resolvable credential → error pointing at the
  `web-search-tavily` settings.
- **Multi-key pool:** yes. Roster entries are `id` + optional `apiKeyEnv` (an **env var name**), with the
  actual secrets in a top-level `apiKeys{}` dict; precedence `apiKeys{}` inline > `apiKeyEnv`. Rotation
  takes the next usable key, skipping keys in cooldown or without a credential; **HTTP 429 → that key
  enters cooldown (`cooldownMs`, default 60000) and the next key takes over**; roster `sync()` preserves
  cooldowns/stats for surviving ids.
- **Failure surfacing:** quota rejection is logged as
  `key '<id>' quota rejection (…); cooling <N>ms and rotating` via `ctx.logger.warn`; exhaustion throws
  `WebError("Tavily search exhausted N key(s): …")`; all-cooling throws
  `"Tavily search: no eligible key (all keys are cooling down)"`; no resolvable credential throws an error
  naming the settings to fix. Errors carry key **ids only**, never secret values. Three layers of defence
  against the common mistake of pasting a `tvly-…` literal into `apiKeyEnv`: live red validation in the
  card, a startup config-diagnostic log line, and an error message pointing at the CLI.
- **Settings card:** yes — `settings.plugin.item`, card "Tavily 搜索". Fields: API Keys pool (id,
  `apiKeyEnv` with live validation, write-only secret input where blank keeps the current value),
  `searchDepth`, `topic`, `timeRange`, `includeDomains` / `excludeDomains`, `includeAnswer`,
  `maxResults` (1–20), `cooldownMs`, `baseURL`. Changes are written to `$DSH_HOME/settings.yaml` and
  **take effect hot with no restart**; the bundle's base layer seeds one key `main` from the
  `TAVILY_API_KEY` env var so it works with zero UI configuration. **Install requires restart** (and
  possibly two starts — see the allowlist patch).
- **i18n:** **none.** No locale registration; the card is hardcoded **Chinese**; README Chinese.
- **Install:** `prepare` runs `tsdown` + `bin/build-client.mjs`; publishes prebuilt `lib/` plus a `bin`
  CLI (`dsh-web-search-tavily status|apply|restore`) that applies a **guarded, idempotent allowlist patch**
  to the installed `@deepseek-ai/dsh-host-apiproxy` — only on DSH `0.1.0-rc.6`, auto-`skipped-version` on
  rc.7+ where the allowlist was removed. Four install routes documented (local dir via pnpm link, npm,
  GitHub with `allowBuilds`, tarball). Peers pinned to `^0.1.0-rc.8` (incl. `react ^18.2.0`), runtime dep
  `schemastery ^3.18.1`, `engines.node >= 20`. Also ships a `dev.cordis.yml` `--patch` overlay for a
  card-less quick trial.
- **URL:** https://github.com/zzy-cl/dsh-web-search-tavily

## 9. `@dgeable/dsh-web-search-tavily` — 0.1.0, modified 2026-08-22, **76** downloads

- **ctx.web:** **yes.** `ctx.web.registerSearchProvider` with provider id `tavily`
  (`lib/index.js:153`). No tools of its own.
- **Keyless:** **no.** `available()` returns `apiKey.length > 0 && …` — a non-empty key is mandatory; the
  key comes from `config.apiKey` or falls back to `launchEnvironmentOf(ctx).get("TAVILY_API_KEY")`. Empty
  → provider unavailable. README states "为空则 provider 不可用".
- **Multi-key pool:** **no.** One `apiKey`; no rotation, no cooldown, no `/usage`.
- **Failure surfacing:** throws `WebError`; the message prefers Tavily's `detail` text when present
  (handles both string `detail` and `detail.message` / `detail.error`); aborts become `WEB_ABORTED`.
  No logging calls found. No notice appended to results.
- **Settings card:** **none.** Configuration is the profile `cordis.patch.yml` —
  `- id: web` / `config: searchProvider: tavily` plus `- id: web-search-tavily` / `config: apiKey: …` —
  or `TAVILY_API_KEY` in the launch environment. Restart DSH to apply.
- **i18n:** **none.** Runtime messages English; README Chinese.
- **Install:** documented as a 3-step manual flow. **Notable: `package.json` has no `dsh` field and the
  tarball contains no `cordis.patch.yml`**, so there is no bundle patch — the user must hand-add both
  patch rows. Peers `^0.1.0-rc.8` (dsh-web, dsh-launch-environment, dsh-invariants, cordis ^4.0.1,
  schemastery ^3.18.1); `engines.node >= 22.19`; no build scripts (prebuilt `lib/` + `.d.ts`).
  Positioned as a fix for `web_search` returning `Insufficient Balance` on the DeepSeek platform.
- **URL:** https://www.npmjs.com/package/@dgeable/dsh-web-search-tavily (no `repository` field published)

## 10. `dsh-web-search-tavily-pool` — 1.3.1, modified 2026-09-14, **197** downloads

- **ctx.web:** **yes.** `ctx.web.registerSearchProvider(provider)` with provider id `tavily`
  (`lib/index.js:355`). **No `dsh.bundle` field and no `cordis.patch.yml` in the tarball** — the profile
  patch must be added by hand or by the shipped `install.sh`, which appends the insert row
  `id: web-search-tavily` **and** `- id: web / config: searchProvider: tavily`. No model-visible tools;
  the admin surface is a `TypertRemoteService` gateway (`lib/typert.host.js`, strict zod-v4 codecs) plus
  the client panel.
- **Keyless:** **no.** With no keys it throws
  `tavily: no API keys configured — store TAVILY_API_KEYS (comma-separated enables rotation) or TAVILY_API_KEY in ~/.dsh/.credentials.yaml`.
  Keys are inherited on first start from `~/.dsh/.credentials.yaml` (`TAVILY_API_KEYS`, comma/space
  separated, or single `TAVILY_API_KEY`); afterwards the pool state lives in
  `~/.dsh/.dsh-web-search-tavily.json` (including disabled flags) and is mirrored back to the credentials
  file with 600 permissions. Deleting the JSON reverts to pure credentials mode.
- **Multi-key pool:** yes. Round-robin via a cursor; cooldowns: `432/433` (plan quota) → **30 min**,
  `429` → **1 min**, other retryable errors → **5 min**; retryable set
  `401|402|403|408|429|432|433|500|502|503|504`. Disabled ("停用") keys stay in the pool but out of
  rotation, ready to be re-enabled when a monthly quota resets; a **重置冷却** button clears every live
  cooldown; per-key `测试` (real search probe) / disable / delete / add-one-at-a-time. Keys are resolved and
  masked host-side only (`tvly-xxxx…xxxx` reaches the browser).
- **Failure surfacing:** rotation is silent apart from `console.log`; when nothing is usable it throws
  `tavily: no active key (N configured, M disabled, rest cooling down); last error: …` or
  `tavily: every configured key failed; last error: …`. The panel lists each key with status
  `active | cooling | disabled` and `cooldownSecondsLeft`, so cooldowns are visible in the UI.
- **Settings card:** yes — `settings.section` panel, **Settings → Tavily Keys**, with the nav entry and the
  pool manager (per-row 测试 / 停用·启用 / 删除, single-add input, 重置冷却). **Hot**: "保存即热生效，无需重启";
  the profile patch step needs a `dsh web` restart.
- **i18n:** **none.** No locale registration; panel strings hardcoded **Chinese**; README Chinese.
- **Install:** `pnpm add dsh-web-search-tavily-pool` inside `~/.dsh/profiles/web` plus the manual patch
  block, **or** `./install.sh [profile]` (copies `package.json` + `lib/{index,client,typert.host}.js` into
  `~/.dsh/profiles/node_modules/<pkg>`, appends both patch blocks idempotently), or a no-pnpm manual copy.
  Peers `^0.1.0-rc.7` (`dsh-web`, `dsh-credentials`), `cordis ^4.0.1`, `schemastery ^3.18.1`; no build
  step. README cross-references the same author's `dsh-web-search-strategy` (fallback/parallel
  orchestration) and keyless `dsh-web-search-bing` as companions.
- **URL:** https://github.com/jooey/dsh-web-search-tavily-pool

## 11. `@frost_with_snow/dsh-tavily-search` — 1.0.0, modified 2026-08-16, **99** downloads

- **ctx.web:** **yes** — `ctx.web.registerSearchProvider({ id: 'tavily', … })` (`tavily-search.js:171`),
  **plus** a separate model-visible tool `tavily_status` registered through `ctx.tools.register` when
  available. **Important:** the shipped `cordis.patch.yml` contains only the insert row for
  `@frost_with_snow/dsh-tavily-search` — it does **not** set `web.searchProvider: tavily`. Replacement of
  the built-in backend therefore depends on the user's own profile patch or on auto-selection, which the
  README does not mention (**unverified** whether the built-in backend is replaced out of the box).
- **Keyless:** **no.** `available()` returns `keys.length > 0`; keys are collected from `TAVILY_API_KEY`
  (comma-separated multi-key), `TAVILY_API_KEY_4` … `TAVILY_API_KEY_20`, and an optional `~/.tavily-keys`
  file (one per line, `#` comments), de-duplicated.
- **Multi-key pool:** yes, but **credit-counting based rather than balance/cooldown based**. A
  module-level cursor rotates keys; local usage persists to `~/.tavily-usage.json` keyed by a weak hash
  (`last 8 chars + first char` of the key), 1 credit per successful search, auto-reset on month change;
  a key is skipped once its local count reaches `1000 − TAVILY_THRESHOLD` (default threshold **50**). On
  HTTP 429/403 it additionally queries the remote `/usage` endpoint and logs the reading, then moves to
  the next key. There is **no time-based cooldown and no persistent "exhausted" marking**.
- **Failure surfacing:** per-key failures go to `console.warn` (`key ...xxxx 失败: …`) — log only, not
  surfaced in the tool output; when the loop runs out it throws
  `Error("[dsh-tavily-search] 所有 key 均不可用")`. No HTTP routes, no panel.
- **Settings card:** **none.** Configuration is environment variables only (`TAVILY_API_KEY` with
  commas, `TAVILY_THRESHOLD`, `~/.tavily-keys`). Whether a restart is needed to pick up changes is not
  stated: **unverified** (env vars are read inside `collectKeys()` at registration, so a restart is
  implied).
- **i18n:** **none.** Source strings and console output are Chinese; README Chinese. The package
  description itself calls it a **"personal plugin"**.
- **Install:** `npm install -g @frost_with_snow/dsh-tavily-search` or
  `npx dsh plugin add link:C:\path\to\dsh-tavily-search`. Bundle patch inserts the row only; **no
  `peerDependencies` declared at all**; no build step; source is CommonJS (`require`) with `type` unset.
- **URL:** https://www.npmjs.com/package/@frost_with_snow/dsh-tavily-search (no `repository` field published)

---

## Summary table

Downloads = last-month count, window 2026-08-23 → 2026-09-21. "Fallback visible" = is a failed / cooled /
exhausted key surfaced to the user or model rather than silently degrading.

| Package | Registers into `ctx.web`? | Keyless? | Multi-key pool? | Fallback visible? | Settings card | i18n | Notable extras | DL/mo |
|---|---|---|---|---|---|---|---|---|
| `dsh-tavily-pool` 0.3.0 | **search + fetch**, patch pins both | **No** (docs say so explicitly) | Yes — balance-aware (default) / manual, `Retry-After` cooldown, 432/433 out until `/usage` recovers | Yes — classified `WebError` + advice; card stats/history | Yes `settings.plugin.item`; hot, restart on install | zh + en | official `/usage` balance, 14-day call-history chart, batch key paste, fetch takeover toggle | **454** |
| `dsh-tavily-web-search` 0.7.0 | **search**, patch pins | No | Yes — round-robin over enabled keys, 429 cooldown | Partial — Chinese `WebError` on exhaustion; **no logger/card status** | Yes `settings.section` "Tavily 搜索"; hot (volatile Config) | zh + en (host errors zh-only) | per-key `GET /usage` with progress bar; key values in credentials service (never in config file) | **256** |
| `@yuuz12/dsh-tavily` 0.1.0 | **search**, runtime `searchProviderId` accessor override | No (falls back to official when off/keyless) | Yes — balance-first, tie round-robin, 5 min / 30 s cooldowns, failover | Yes — error to model + `ctx.logger` warnings + card last-error | Yes `settings.plugin.item`; toggle hot, install restart | zh + en | reversible accessor with unload restore; optional `dsh-webui-auth` session guard; per-profile data file | **137** |
| `@arcaneorion/dsh-tavily-web` 0.1.2 | **fetch provider only** + own tools; search deliberately NOT registered | tavily_search no; **web_fetch yes (curl)** | Yes — 8 default refs, cooldown 900 s, 401 permanent, last-round retry, key fingerprint | Yes — error lists every key's reason; startup log line | **None** (patch/credentials only); restart to load | none (English errors, Chinese README) | keyless `web_fetch`; peers pinned exactly to DSH 0.1.1-rc.2; `main` is a `.ts` source entry | **79** |
| `dsh-tavily-firecrawl` 0.2.0 | **search + fetch**, patch pins both and disables `web-search-deepseek` | No | Yes — round-robin, 401 permanent, 429 60 s, quota exponential 30 min→24 h, `maxAttempts` | Yes — names each key's state and recovery time | **None** (patch/env only); restart required for changes | none (Chinese) | optional `standard-web` preset; `install.sh`/`uninstall.sh`; peers declared `*` | **286** |
| `@pymodel/dsh-tavily` 0.3.0 | **search** (patch pins; delegates to official when off) + **MCP tools** | **YES — only keyless package.** Not the boot default (toggle off = official); turn on, leave key blank | No — single optional key on credentials plane | Errors surfaced; no cooldown/notice machinery | Yes `settings.plugin.item`; toggle/key hot, `.env` key needs restart | **English only** (`{ en }`) | Tavily MCP bridge (keyless search/extract, keyed crawl/map); Test-connection probe route; a11y live regions | **500** |
| `@moguiyu/dsh-tavily` 0.3.1 | **NO — never touches `ctx.web` or `web.searchProvider`** | No | Yes — round-robin + 401/429 failover; strategies rotate / low-usage-first / high-usage-first | Partial — `ctx.logger.warn` + per-key usage rows; tool-output notice **unverified** | Yes, **Plugins page** `plugins.bundle.config`; needs DSH ≥ 0.1.6-alpha.2; env keys read-only + restart | none (hardcoded English) | 4 own tools (`tavily_search/extract/map/crawl`); `/usage` gauge; no tool-level switch; absorbed 2 deprecated packages | **2110** |
| `@zzy001/dsh-web-search-tavily` 0.3.0 | **search**, patch pins | No | Yes — round-robin, 429 cooldown (default 60 s), roster sync keeps cooldowns | Yes — `ctx.logger.warn` on cooling + structured `WebError`; ids only, no secrets | Yes `settings.plugin.item`; hot, install restart (allowlist patch) | none (hardcoded Chinese) | guarded `dsh-host-apiproxy` allowlist patch (rc.6 only) + `status/apply/restore` CLI; triple defence against key-in-env-field mistake | **142** |
| `@dgeable/dsh-web-search-tavily` 0.1.0 | **search** | No — `available()` requires a key | No — single `apiKey` | Errors surfaced (`WebError`, Tavily `detail` text preferred) | **None** (manual patch + restart) | none (English errors, Chinese README) | **No `dsh` field / no `cordis.patch.yml`** → both patch rows hand-written; positioned against `Insufficient Balance` | **76** |
| `dsh-web-search-tavily-pool` 1.3.1 | **search** (register) — **no bundle patch**, patch added by README or `install.sh` | No | Yes — round-robin, 432/433 30 min, 429 1 min, other 5 min, disable≠delete, 重置冷却 | Yes — error with last error + panel status/cooldownSecondsLeft; `console.log` rotation | Yes `settings.section` "Tavily Keys"; hot, install restart | none (hardcoded Chinese) | `TypertRemoteService` admin gateway; credentials file mirrored/600 perms; per-key real-search probe | **197** |
| `@frost_with_snow/dsh-tavily-search` 1.0.0 | **search** (+ own `tavily_status` tool) — but **patch does not set `searchProvider`** | No | Yes — local credit counting + threshold (default 50), remote `/usage` on 429/403, monthly reset | Partial — `console.warn` per key failure, final `Error("…所有 key 均不可用")` | **None** (env vars only); restart **unverified** | none (Chinese) | `~/.tavily-usage.json` local persistence + `~/.tavily-keys` file; no peers declared; self-described "personal plugin" | **99** |

### Cross-cutting observations (all verified)

- **Keyless is rare and only one package does it:** `@pymodel/dsh-tavily` (server provider sends
  `x-tavily-access-mode: keyless`; MCP row sends `X-Tavily-Access-Mode: keyless`). `dsh-tavily-pool`
  explicitly documents refusing keyless because it cannot attribute or account for it. No package makes
  keyless the *default* operating mode: `@pymodel` ships with its Tavily toggle off (official DeepSeek).
- **Two different meanings of "replace":** seven packages pin `web.searchProvider` via a bundle patch
  (`dsh-tavily-pool`, `dsh-tavily-web-search`, `@yuuz12`, `dsh-tavily-firecrawl`, `@pymodel`, `@zzy001`,
  plus `dsh-tavily-firecrawl` also disabling the built-in row). Two register the provider but leave
  selection to the user/auto-selection (`@dgeable` needs a hand-written patch; `@frost_with_snow` has no
  `searchProvider` write at all). One intentionally never touches the seam (`@moguiyu`). One registers
  only a fetch provider (`@arcaneorion`).
- **Failure visibility is consistently error-based, not notice-based.** No package in this set appends a
  "degraded/fallback" notice to returned search results (grep found no such string in any result mapper);
  degradation is communicated by throwing (with per-key detail) and/or by logger output and the settings
  card. Key-to-key failover itself is silent everywhere.
- **Only 4 of 11 register a locale namespace** (`dsh-tavily-pool`, `dsh-tavily-web-search`, `@yuuz12`
  with zh+en; `@pymodel` with `en` only). The rest hardcode one language in their UI source
  (`@zzy001`, `dsh-web-search-tavily-pool` Chinese; `@moguiyu` English) or ship no client at all
  (`@arcaneorion`, `dsh-tavily-firecrawl`, `@dgeable`, `@frost_with_snow`).
- **Install friction ranks roughly:** bundle-patch + prebuilt (most of them) < needs a build
  (`dsh-tavily-web-search`, `@zzy001`'s `prepare`) < installer script
  (`dsh-tavily-firecrawl`, `dsh-web-search-tavily-pool`) < fully manual patch (`@dgeable`).
