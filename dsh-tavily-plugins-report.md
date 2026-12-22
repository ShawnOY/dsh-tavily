# Tavily-backed DSH web-search plugins — factual report

Scope: the five npm packages below. Every claim is grounded in the published npm tarball (extracted to
`src/<pkg>/`) and/or the registry README. Last-month downloads from
`https://api.npmjs.org/downloads/point/last-month/<pkg>` (window 2026-08-23 → 2026-09-21).

Method: `npm view` (with `npm_config_cache` redirected into the workspace, because `~/.npm/_cacache`
is root-owned in this environment), full registry docs, `npm pack` tarballs, plus one live probe of
Tavily's keyless endpoint.

**Live verification of keyless (affects packages 1–3):** a real `POST https://api.tavily.com/search`
with only `x-tavily-access-mode: keyless` (no key) returned HTTP 200 with populated `results[]`.
The same request with **no** auth header returned `HTTP 401
{"detail":{"error":"Unauthorized: missing or invalid API key."}}`, as did a bogus `Bearer` key.
So the keyless header is real and required, not documentation fiction.

---

## 1. `dsh-tavily` — v0.3.1 (2026-08-17)

- Repo: https://github.com/SZMY-haruhi/dsh-tavily · npm: https://www.npmjs.com/package/dsh-tavily
- Downloads last month: **682**

**1. ctx.web registration.** Yes — `ctx.web.registerSearchProvider(...)` with provider id `tavily`
(`src/dsh-tavily/lib/index.js:15`, `:259`). `cordis.patch.yml` also sets `searchProvider: tavily` on the
`web` row, so the built-in `web_search` backend is replaced. No model-facing tool is registered (no
tool-registration call exists anywhere in the package).

**2. Keyless.** Yes. `tavilyHeaders()` sends `authorization: Bearer <key>` when a key exists, otherwise
`x-tavily-access-mode: keyless` (`lib/index.js:81-89`). Keyless is **not** the default for the plugin as a
whole: the switch (credential ref `TAVILY_SEARCH_ENABLED`) is **off by default**, and when off the provider
delegates internally to the official `DeepSeekSearchProvider` (`lib/index.js:227-230`, `:246-257`). Turning
the switch on with no key yields keyless. README behavior table confirms: off(default)→official DeepSeek;
on+no key→Tavily keyless; on+key→Tavily account.

**3. Key tier / failure.** Key via credentials store or launch env under `TAVILY_API_KEY`, or a literal
`apiKey` config. On non-2xx `searchTavily` throws `WebError` code `WEB_PROVIDER_ERROR`
(`lib/index.js:201-204`); **no automatic tier or provider fallback on failure** — only the explicit
user switch selects DeepSeek. Errors surface to the caller (tool output); nothing is silent. **No retry
logic and no cooldown** (no `cooldown` token exists anywhere in any of the five packages).

**4. Settings card.** Yes — a real Settings → Plugins → Plugin configuration card. Server side:
`ctx.settings.register("web-search-tavily", Config)` (`lib/index.js:244`). Client bundle registers the
keyed slot `settings.plugin.item` with `key: "web-search-tavily"`, `locale: "web-search-tavily"`
(`lib/client.js:503-508`). The card exposes: **enable toggle, API key (password) + Clear key, Test
connection, Save/Discard**. The remaining Config fields (`apiKeyEnv`, `baseURL`, `allowCustomBaseURL`,
`maxResults`, `searchTimeoutMs`, `lib/index.js:25-32`) are config-file only. Changelog notes 0.3.1 fixed a
load failure caused by `settings.plugin.item` requiring `key` (not `id`/`order`).

**5. i18n.** Yes — `ctx.locale.register("web-search-tavily", { en, zh })` (`lib/client.js:497`); English +
Simplified Chinese dictionaries (`:436-495`). README is Chinese (`README.md`) with an English
`README.en.md`; the npm `readme` field is the Chinese one.

**6. Install.** `dsh plugin --profile web add dsh-tavily`. Ships prebuilt `lib/`; **no build script and no
install scripts at all** (`package.json` has no `scripts`); git install needs no `allowBuilds`. Declares
`dsh.bundle.patch: ./cordis.patch.yml` and `dsh.client` (inject list + `platform: web`). Peer pins:
`@deepseek-ai/cordis ^4.0.1`, `dsh-web ^0.1.0-rc.6`, `dsh-web-search-deepseek ^0.1.0-rc.6`,
`dsh-credentials ^0.1.0-rc.6`, `dsh-launch-environment ^0.1.0-rc.6`. No `engines`.

**7. Multi-key pool.** None. No pool, rotation, or usage-inspection feature.

**8. Extras vs a plain single-key provider.** Settings toggle that reverts to official DeepSeek without
uninstalling; a real connection-test endpoint `POST /api/tavily-probe` (server-side, `lib/index.js:270-300`,
runs one `max_results: 1` search, returns `{ok, mode}`); official-host lock (`baseURL` must be
`https://api.tavily.com` unless `allowCustomBaseURL: true`); drops results with no `url`; snippets capped at
800 chars; 30 s timeout merged with the caller signal; key stored in the credentials plane rather than the
settings file.

---

## 2. `dsh-web-search-tavily` — v0.2.2 (2026-08-16)

- Repo: https://github.com/cnChenKai/dsh-web-search-tavily · npm: https://www.npmjs.com/package/dsh-web-search-tavily
- Downloads last month: **696**

**1. ctx.web registration.** Yes — `ctx.web.registerSearchProvider(...)`, provider id `tavily`
(`src/dsh-web-search-tavily/lib/index.js:17`, `:191`), `inject = ["web"]`. `cordis.patch.yml` sets
`searchProvider: tavily`, so it replaces the built-in `web_search` backend. No model-facing tools.

**2. Keyless.** Yes, and it is the **default zero-setup path**. `if (apiKey !== void 0) headers["authorization"]
= "Bearer " + apiKey; else headers["x-tavily-access-mode"] = "keyless";` (`lib/index.js:116-117`). There is no
enable toggle and `available()` unconditionally returns `true` (`:102-105`), so with no key configured you
simply get keyless. README: "**Keyless mode** — no API key needed at all". The header is documented as
official: `https://docs.tavily.com/documentation/keyless` (`lib/index.js:10`).

**3. Key tier / failure.** Key may come from literal config `apiKey`, the credentials store, or
`$TAVILY_API_KEY`; resolved fresh on every search (`lib/index.js:153-167`). Failure throws `WebError`
`WEB_PROVIDER_ERROR` / `WEB_ABORTED` (`:136-151`); **no fallback of any kind** — the package does not even
import a DeepSeek provider. **No retries, no cooldown.** Not silent: the error propagates to the caller.

**4. Settings card.** **No.** There is no `dsh.client` field, no client bundle, and `apply()` never
registers a settings namespace (only `dsh-tavily` and `dsh-tavily-provider` do). Configuration is via the
profile's `cordis.patch.yml`; the exported schemastery `Config` (`lib/index.js:25-44`) covers `apiKey`,
`apiKeyEnv`, `baseURL`, `allowCustomBaseURL`, `searchDepth`, `maxResults`, `includeAnswer`,
`chunksPerSource`, `searchTimeoutMs`.

**5. i18n.** No user-visible strings exist (no client bundle), so no runtime localization. Docs ship English
(`README.md`) + Chinese (`README.zh.md`); the npm `readme` field is the Chinese one.

**6. Install.** `dsh plugin --profile web add dsh-web-search-tavily`. Prebuilt `lib/`; only script is
`test: vitest run` — **no build step, no install hooks**. `engines.node >= 22`. Declares
`dsh.bundle.patch`. Peer pins are the loosest of the five: `dsh-credentials ^0.0.1-rc.1`,
`dsh-launch-environment ^0.0.1-rc.3`, `dsh-web ^0.0.1-rc.1`, `@deepseek-ai/schemastery ^3.18.1`.

**7. Multi-key pool.** None.

**8. Extras.** Keyless-by-default with no toggle at all; defaults follow Tavily's agent guide
(`search_depth: basic`, `include_answer: false`, `max_results: 5`, `chunks_per_source: 3`); official-host
lock; 30 s timeout via `AbortSignal.any`; user-agent `deepseek-harness/0.2.1`; maps Tavily `answer` to
result `content` only when opted in. No UI surface whatsoever.

---

## 3. `dsh-tavily-provider` — v0.5.1 (2026-09-12)

- Repo: https://github.com/roojay/dsh-tavily-provider · npm: https://www.npmjs.com/package/dsh-tavily-provider
- Downloads last month: **498**
- Declared a fork of `SZMY-haruhi/dsh-tavily`, independently maintained by `roojay` under the new name from
  0.4.0. README warns: uninstall the original `dsh-tavily` first, or two providers claim id `tavily`.

**1. ctx.web registration.** Yes — provider id `tavily` (`src/dsh-tavily-provider/src/index.js:16`, `:124`).
`cordis.patch.yml` sets `searchProvider: tavily`. With the switch off, the provider delegates to a DeepSeek
fallback built in-process (`src/index.js:52-69`, `:82-85`). No model-facing tools.

**2. Keyless.** Yes — `...(apiKey ? { authorization: 'Bearer ' + apiKey } : { 'x-tavily-access-mode':
'keyless' })` (`src/tavily.js:182`). It is the behavior when the switch is **on** and no key resolves. The
switch (presence of credential ref `TAVILY_SEARCH_ENABLED`) is **off by default** → official DeepSeek.

**3. Key tier / failure.** Key via `TAVILY_API_KEY` credential ref, a custom `apiKeyEnv`, or a literal
`apiKey` (literal wins and is read-only in the card). **No silent fallback** — README states plainly:
"Disabling Tavily selects the official DeepSeek provider; Tavily failures do not silently switch to
DeepSeek." Failures are classified and surfaced: `TAVILY_INVALID_KEY` (401/403), `TAVILY_QUOTA_EXCEEDED`
(432/433 or quota text), `TAVILY_RATE_LIMITED` (429), `TAVILY_NETWORK_ERROR`, `WEB_PROVIDER_TIMEOUT`,
`TAVILY_BUSY`, `TAVILY_INVALID_RESPONSE`, `TAVILY_INVALID_QUERY` (`src/tavily.js:141-158`, `:240-251`).
**Retries:** HTTP 429/502/503/504 up to `maxRetries` (default 1, range 0–2), honoring `Retry-After` /
`retry_after_seconds`, with each wait capped at 2000 ms; quota failures are never retried
(`src/tavily.js:186-209`). **No cooldown** — retry backoff only, no persistent cooldown state.

**4. Settings card.** Yes, and the most capable. Server: `ctx.settings.installSection(ctx,
TAVILY_SETTINGS_NAMESPACE /* "web-search-tavily" */, Config, config, …)` (`src/index.js:112-116`). Client
registers the keyed `settings.plugin.item` slot (`src/client.js:521-528`). Card controls: **enable switch,
search depth `<select>` (basic / fast / ultra-fast / advanced), API key password + Clear key, Test
connection, Save/Discard** (`src/client.js:404-494`). The other Config fields are config-file only:
`apiKeyEnv`, `baseURL`, `allowCustomBaseURL`, `maxResults`, `chunksPerSource`, `snippetChars`, `maxRetries`,
`searchTimeoutMs` (`src/index.js:21-32`). The card also handles read-only key sources, partial-save
failures, and a "key reference changed" conflict state.

**5. i18n.** Yes — `locale.register("web-search-tavily", dictionaries)` with `zh` and `en` dictionaries
(`src/client.js:13-93`, `:504-506`). README ships `README.md` + `README.en.md` (both English) and
`README.zh.md` (Chinese); the npm `readme` field is the Chinese one.

**6. Install.** `dsh plugin --profile web add dsh-tavily-provider@0.5.1`. **`src/` is the shipped
implementation and runs directly — no build step**; scripts are `test`, `test:live`, `test:browser`,
`check:package`, `pack` (no `build`, no install hooks). `engines.node >= 22`. Declares
`dsh.bundle.patch` + `dsh.client`. Peer pins are **exact** `0.1.5-rc.2` for eleven `@deepseek-ai` packages
(`dsh-web`, `dsh-credentials`, `dsh-settings`, `dsh-client-locale`, `dsh-client-connection`,
`dsh-client-ui-settings`, `dsh-client-ui-settings-plugins`, `dsh-api-remotes`, `dsh-launch-environment`,
`dsh-web-search-deepseek`, …), plus `cordis ^4.0.2`, `schemastery ^3.18.2`. README notes pnpm
`minimumReleaseAgeExclude` may be needed for a fresh release.

**7. Multi-key pool.** None. No pool, rotation, or usage-inspection feature.

**8. Extras vs a plain single-key provider.** Concurrency limiter — 4 active / 32 queued, shared by searches
and probes, `TAVILY_BUSY` when the queue is full, cancellation removes queued work (`src/tavily.js:213-238`);
strict input validation (query 1–1500 chars, key ≤512 printable-ASCII chars, baseURL HTTPS with no
credentials/query/fragment); 1 MiB bounded response body with streaming abort; URL dedup that ignores
fragments and common tracking params (`utm_*`, `gclid`, `fbclid`, `msclkid`, `_gl`) while preserving
functional params and HTTP/HTTPS distinction; snippet trimming at Tavily's `" [...] "` chunk boundary;
secret redaction in upstream error text; `redirect: 'error'`; probe endpoint `POST /api/tavily-probe` via
`connection.fetch` with a 4 KiB/5 s bound; headless operation without a browser connection; live + browser
smoke tests; docs `docs/COMPATIBILITY.md`, `docs/REGRESSION.md`; OIDC/provenance publishing.

---

## 4. `dsh-plugin-web-search-tavily` — v0.1.2 (2026-08-15)

- Repo: https://github.com/coderdailyone/dsh-plugin-web-search-tavily · npm: https://www.npmjs.com/package/dsh-plugin-web-search-tavily
- Downloads last month: **640**

**1. ctx.web registration.** Yes — `ctx.web.registerSearchProvider(...)`, provider id `tavily`
(`src/dsh-plugin-web-search-tavily/src/provider.ts:19`, `src/index.ts:62-70`), `inject = ['web']`. **However
its `cordis.patch.yml` does not set `searchProvider`** — it only inserts the `web-search-tavily` row, and the
comment says provider *selection* stays with the deployment. So it does **not** automatically replace the
built-in `web_search` backend: you must pin `searchProvider: tavily` on the `web` row or set
`$DSH_WEB_SEARCH_PROVIDER=tavily`, unless it is the only usable provider (then selection is automatic).
No model-facing tools.

**2. Keyless.** **No.** The request always carries `authorization: Bearer <key>`
(`src/provider.ts:107-115`). The key is `config.apiKey ?? process.env.TAVILY_API_KEY ?? ''`
(`src/index.ts:64`) and `available()` returns `false` when it is empty (`src/provider.ts:96-100`) —
README: "Empty makes the provider registered-but-unavailable." Note: the word "keyless" in this package's
README (line 81, "keyless: loopback double asserts wire shape") describes **its own no-key unit tests using
a loopback HTTP double**, not Tavily keyless mode. Do not read it as keyless support.

**3. Key tier / failure.** A key is required; there is no tier to fall back to. Cancellation is `WebError`
`WEB_ABORTED`; all other failures (transport, non-2xx, unprocessable body) are `WEB_PROVIDER_ERROR` with the
richest available detail and a preserved `cause` chain (`src/provider.ts:125-157`). README is explicit:
"**No retry policy.** A transient Tavily failure surfaces as one `WEB_PROVIDER_ERROR`". No fallback, no
cooldown.

**4. Settings card.** **No.** No settings registration, no client bundle, no `dsh.client` field.
Configuration is by patching the `web-search-tavily` row in the profile's `cordis.patch.yml`; the README
notes a patch replaces the whole `config` value, so retained fields must be restated.

**5. i18n.** No user-visible strings (no client bundle). Docs ship English (`README.md`) + Chinese
(`README.zh.md`); npm `readme` is the Chinese one.

**6. Install.** `dsh plugin --profile web add dsh-plugin-web-search-tavily`. **This is the only package with
a real build step**: `build: tsc`, `prepublishOnly: npm run build && npm run test`; it ships prebuilt `lib/`
(+ `.d.ts`, source maps) *and* `src/`. No install/postinstall hooks. `engines.node: ^22.19.0 || >=24.0.0`.
Declares `dsh.bundle.patch`. Peer pins: `cordis ^4.0.1`, `@deepseek-ai/dsh-web` **exactly `0.0.1-rc.1`**,
`schemastery ^3.18.1` — the exact pin to a much older `dsh-web` pre-release is likely incompatible with a
current (0.1.5-rc.2) DSH.

**7. Multi-key pool.** None.

**8. Extras.** `topic` vertical (`general` | `news`) which also fills `publishedAt` — **unique to this
package among the five**; a `numResults` default; entries without a non-blank `content` are dropped rather
than given invented snippets; Tavily's `answer` is mapped to result `content` (`includeAnswer` defaults to
`true`); `available()` is a cheap local check that never touches the network; an explicit "Known Limitations"
section (no `include_domains` / `exclude_domains` / `days`, no retries); loopback-double tests asserting the
exact wire shape and a live smoke test that last passed against the real API at v0.1.1 (2026-08).

---

## 5. `dsh-tavily-search` — v0.1.2 (2026-08-14)

- Repo: https://github.com/ouones/dsh-tavily-search · npm: https://www.npmjs.com/package/dsh-tavily-search
- Downloads last month: **350**

**1. ctx.web registration.** Yes — `ctx.web.registerSearchProvider(...)` with provider id **`tavily-official`**
(`src/dsh-tavily-search/lib/index.js:18`, `:236`), `inject = ["web"]`. Its `cordis.patch.yml` does **not** set
`searchProvider`, so it does not automatically replace the built-in backend; the README instructs the user to
patch the `web` row with `searchProvider: tavily-official` and disable `web-search-deepseek`. No model-facing
tool is registered.
  - **README-vs-source discrepancy:** the README says it "provides a `web-search-tavily` web search tool"
    ("工具名为 web-search-tavily") and that after restarting you can use an `include:web-search-tavily` tool.
    The source registers **only** a search provider; there is no tool-registration call in the package.
    `web-search-tavily` is the cordis plugin `name` / bundle row id, not a model-facing tool. Treat the
    README's tool claim as inaccurate.

**2. Keyless.** **No.** Always `authorization: Bearer ${apiKey}` (`lib/index.js:92`), and `apiKey()` throws
`WebError` code `WEB_PROVIDER_CREDENTIAL_MISSING` when no key resolves (`lib/index.js:140`). Note a subtlety:
`available()` returns `(options.apiKey?.length ?? 0) > 0 || options.resolveApiKey !== void 0`
(`lib/index.js:71-74`) and `resolveApiKey` is always defined, so `available()` is effectively always `true`
even with no key — the missing-credential failure only appears at search time.

**3. Key tier / failure.** Key via the DSH credentials store, the launch environment, or a literal `apiKey`
config. Failure throws `WebError` `WEB_PROVIDER_ERROR` (transport/non-2xx/unprocessable body) or
`WEB_PROVIDER_CREDENTIAL_MISSING` (`lib/index.js:100-141`). No fallback provider, **no retries, no cooldown,
and no built-in timeout** (only the caller's `signal` is forwarded — there is no `AbortSignal.timeout`
anywhere in the file).

**4. Settings card.** **Partial / no dedicated card.** `apply()` calls
`installSettingsSection(ctx, settingsNamespace("web-search-tavily"), Config, config, …)`
(`lib/index.js:230-235`), i.e. it registers a server-side settings section under namespace
`web-search-tavily`. But the package ships **no client bundle and no `dsh.client` field**, so there is no
custom card. Whether DSH's generic Plugin configuration UI renders such a section is **unverified**.
  - **Compatibility finding (verified):** `installSettingsSection` and `settingsNamespace` are imported from
    `@deepseek-ai/dsh-settings`. Inspecting tarballs: **dsh-settings@0.1.0-rc.6 exports them**
    (`lib/index.js:638`), but **dsh-settings@0.1.5-rc.2 no longer does** (its only exports are
    `SettingsConflictError`, `SettingsProvider`, `SettingsProvider as default`, `redactSecrets`; a
    whole-tree search of the installed 0.1.5-rc.2 DSH found neither identifier). Because the package declares
    peer `@deepseek-ai/dsh-settings: ^0.1.0-rc.6` — a range that 0.1.5-rc.2 satisfies — this import would
    **fail at plugin load on a current 0.1.5-rc.2 install**. This is the most concrete breakage found among
    the five.

**5. i18n.** No user-visible strings (no client bundle), so no runtime localization. README is Chinese only
(`README.md`, no English variant); npm `readme` is that Chinese file.

**6. Install.** `dsh plugin --profile web add dsh-tavily-search`. Prebuilt `lib/`; **no scripts at all**
(no build, no install hooks). `engines.node >= 18`, though the README itself says DSH requires Node 22.19+.
Declares `dsh.bundle.patch`. Peer pins: `dsh-credentials ^0.1.0-rc.6`, `dsh-launch-environment ^0.1.0-rc.6`,
`dsh-settings ^0.1.0-rc.6`, `dsh-web ^0.1.0-rc.6`. README notes an `ERR_PNPM_IGNORED_BUILDS` /
`allowBuilds` possibility on first install.

**7. Multi-key pool.** None.

**8. Extras.** URL dedup across results; maps Tavily's `answer` to result `content` with `includeAnswer`
defaulting to `true`; a `TAVILY_SEARCH_BASE_URL` environment fallback for `baseURL`; explicit
zero-LLM-token positioning versus the official DeepSeek search (which spends model tokens per search);
a detailed credential-missing error message; README FAQ for `WEB_PROVIDER_CREDENTIAL_MISSING`. It lacks the
timeout, retry, limiter, and dedup-by-tracking-param hardening of `dsh-tavily-provider`.

---

## Summary table

| package | registers into `ctx.web`? | keyless support | fallback visible? | settings card | i18n | extras | last-month downloads |
|---|---|---|---|---|---|---|---|
| `dsh-tavily` (0.3.1) | Yes — provider id `tavily`; patch selects it (replaces built-in) | Yes, `x-tavily-access-mode: keyless`; but switch **off by default**, so keyless only when switch on + no key | DeepSeek fallback exists **only** via explicit switch (not on failure); Tavily failures throw `WEB_PROVIDER_ERROR` — not silent | Yes — toggle, API key + clear, Test connection, Save/Discard | Yes — `en` + `zh` via `locale.register("web-search-tavily")` | Probe endpoint `/api/tavily-probe`; official-host lock; credentials-plane storage; 0.3.1 slot-key fix | 682 |
| `dsh-web-search-tavily` (0.2.2) | Yes — provider id `tavily`; patch selects it (replaces built-in) | **Yes, and it is the default**; `x-tavily-access-mode: keyless`, always available | No fallback at all (no DeepSeek import); failures throw — not silent | **No** | No runtime strings; docs EN + ZH | Keyless-by-default with no toggle; Tavily-agent-guide defaults; official-host lock | 696 |
| `dsh-tavily-provider` (0.5.1) | Yes — provider id `tavily`; patch selects it; toggle-off delegates to DeepSeek in-process | Yes, `x-tavily-access-mode: keyless` when switch on + no key; switch **off by default** | DeepSeek fallback **only** via explicit switch; README: "Tavily failures do not silently switch"; rich error taxonomy | Yes — toggle, depth select (basic/fast/ultra-fast/advanced), API key + clear, Test connection, Save/Discard | Yes — `en` + `zh` | Concurrency limiter 4/32; Retry-After retries (`maxRetries` ≤2); 1 MiB body bound; URL dedup w/ tracking-param stripping; secret redaction; headless-safe | 498 |
| `dsh-plugin-web-search-tavily` (0.1.2) | Yes — provider id `tavily`, but **patch does not select it** (needs `searchProvider` pin or sole provider) | **No** — always `Bearer`; empty key ⇒ registered-but-unavailable (README "keyless" refers to its no-key loopback tests) | No fallback; **no retry policy**; failures surface as `WEB_ABORTED` / `WEB_PROVIDER_ERROR` | **No** | No runtime strings; docs EN + ZH | **`topic` vertical (general/news)** — unique; drops snippet-less entries; `includeAnswer` default true; cheap local `available()`; build step (tsc) | 640 |
| `dsh-tavily-search` (0.1.2) | Yes — provider id **`tavily-official`**, but **patch does not select it** (manual `searchProvider` patch documented) | **No** — always `Bearer`; throws `WEB_PROVIDER_CREDENTIAL_MISSING`; `available()` still returns true | No fallback, **no retries, no timeout**; failures surface as `WEB_PROVIDER_ERROR` / `WEB_PROVIDER_CREDENTIAL_MISSING` | Server-side settings section only (`installSettingsSection`, ns `web-search-tavily`); **no client card** — generic-UI rendering **unverified** | No runtime strings; README **Chinese only** | URL dedup; `includeAnswer` default true; `TAVILY_SEARCH_BASE_URL` env; zero-LLM-token framing | 350 |

### Cross-cutting notes

- **No package implements a multi-key pool, key rotation, or usage inspection.** No `cooldown` state exists
  in any of the five (verified by source search).
- **No package registers a separate model-facing tool.** All five only call `ctx.web.registerSearchProvider`;
  the model-facing `web_search` schema belongs to `@deepseek-ai/dsh-tool-web`.
- **Provider id collision:** `dsh-tavily` and `dsh-tavily-provider` both use `tavily` (fork relationship —
  README says uninstall the original first). `dsh-web-search-tavily` and `dsh-plugin-web-search-tavily` also
  use `tavily`. Only `dsh-tavily-search` uses a distinct id (`tavily-official`).
- **Only two packages ship a settings card** (`dsh-tavily`, `dsh-tavily-provider`), and both use the settings
  namespace `web-search-tavily` and a locale namespace of the same name.
- **Unverified items** are flagged inline: whether DSH's generic plugin-configuration UI renders
  `dsh-tavily-search`'s settings section; and the precise DSH version at which `installSettingsSection` /
  `settingsNamespace` were removed from `@deepseek-ai/dsh-settings` (verified present in 0.1.0-rc.6, absent in
  0.1.5-rc.2).
