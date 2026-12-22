# `dsh-web-tavily` — factual profile

Date: 2026-09-24 · Package: `dsh-web-tavily` v0.4.2 (2026-09-16) · 470 downloads last month
(2026-08-23 → 2026-09-21, `https://api.npmjs.org/downloads/point/last-month/dsh-web-tavily`).

Scope and method: the full registry document (`curl -s https://registry.npmjs.org/dsh-web-tavily`),
the published 0.4.2 / 0.4.1 / 0.4.0 tarballs (extracted to `package/` below; line numbers cite the
0.4.2 shipped tree), a `diff -ru` of consecutive versions, and one fetch of the GitHub repository
landing page. Every behavioral claim cites `file:line` in the shipped tarball; items that could not
be confirmed are marked **unverified**. Companion reports: `tavily-providers-a.md` (the other five
Tavily plugins), `tavily-pool-and-tool-providers-b.md`.

---

## 1. Identity

- Repo: https://github.com/VviLliAm-qwq/dsh-web-tavily (public; landing page fetched 2026-09-24,
  one-line description matches the npm description). npm: https://www.npmjs.com/package/dsh-web-tavily
- Maintainer: `vvilliam_qwq` `<woshishihaoyu123@163.com>` (registry `maintainers`). 0.4.0 was published
  by the maintainer directly; 0.4.1 and 0.4.2 by **GitHub Actions via OIDC trusted publishing**
  (`_npmUser: GitHub Actions / npm-oidc-no-reply@github.com`, registry metadata).
- README header: "Built for [dsh-TUI](https://github.com/ccch1mneyyy/dsh-TUI)" (`README.md:7`) — this
  is a dsh-TUI-profile plugin, unlike the web-profile ones in `tavily-providers-a.md`.
- **Downloads last month: 470** — the lowest of the six Tavily plugins in this research set (next
  lowest: `dsh-tavily-search` 350; highest: `dsh-web-search-tavily` 696).
- **Publish history** (registry `time`): package created 2026-09-13T13:29:13Z;
  - `0.4.0` — 2026-09-13T13:29:13Z (gitHead `bec05086`)
  - `0.4.1` — 2026-09-13T14:10:07Z (~41 min later; gitHead `d3532778`)
  - `0.4.2` — 2026-09-16T10:58:19Z (gitHead `db2c2883`, current `latest`)
  - `0.3.0` was **never published** (`CHANGELOG.md:33-34`).
- **Lineage (from its own changelog):** the codebase was originally named `dsh-web-search-tavily`
  (0.3.0), renamed to `dsh-tavily-search` because "the npm name `dsh-web-search-tavily` is taken by an
  unrelated package" (`CHANGELOG.md:42-48`), then to `dsh-web-tavily` for 0.4.0 because
  `dsh-tavily-search` "turned out to be taken on npm as well (`ouones`, v0.1.2)" — along with
  `dsh-tavily-provider`, `dsh-search-tavily`, `dsh-tavily`, `dsh-tavily-web-search` (`CHANGELOG.md:27-34`).
  So this is a **separate codebase from `cnChenKai/dsh-web-search-tavily`**, not a fork of it, and the
  name-collision confusion with that package is real and acknowledged by the author.
- **README claims** (`README.md:9-21`): registers the `tavily` search provider on the web seam so
  `web_search` hits `POST https://api.tavily.com/search`; it "does **not** replace the `web_search`
  tool itself"; "DeepSeek's native search (`web-search-deepseek`) stays available as a fallback you
  can switch to" (by setting `web.searchProvider` back to `deepseek-official`); the key is resolved
  per operation (literal `apiKey` → credentials service → launch environment) and "the provider
  never stores a key". Also claims a proxy-compatible `http-trusted` fetch provider (`README.md:144-175`)
  and a bilingual settings card (`README.md:117-120`). The npm `readme` field is the **English**
  `README.md`; a Chinese `README.zh.md` ships alongside (registry document, both files in the
  10-file tarball).
- Ships a new-style plugin manifest `dsh-plugin.json` (`manifestVersion: "0.15"`,
  `id: com.dsh-tui.dsh-web-tavily`, `facets.host.entry: lib/index.js`, `apiVersion: v1alpha1`) —
  none of the other five packages in this research set ships such a manifest. Whether the current
  DSH engine reads this manifest format is **unverified** (not tested against an installed DSH).

## 2. `ctx.web` registration

- **Two providers on `ctx.web`** — the only package in this research set that registers a **fetch**
  provider as well as a search provider:
  - `ctx.web.registerSearchProvider(new TavilySearchProvider(...))`, provider id `tavily`
    (`lib/index.js:50`, `:254`, `:396`).
  - `ctx.web.registerFetchProvider(new TrustedHttpFetchProvider(TRUSTED_FETCH_LIMITS, resolveProxyFriendly))`,
    provider id `http-trusted` (`lib/index.js:86`, `:240-242`, `:397`). `TrustedHttpFetchProvider`
    subclasses the official `HttpFetchProvider` from `@deepseek-ai/dsh-web-fetch-http` and overrides
    only the destination precheck (`lib/index.js:240-242`).
- `inject = ["web"]` (`lib/index.js:48`); the settings seam is injected lazily
  (`ctx.inject(["settings"], …)`, `lib/index.js:382`).
- **No model-facing tool is registered** — no tool-registration call exists anywhere in the tarball
  (source search for tool registration in `lib/`: only the two `register*Provider` calls above).
- **`cordis.patch.yml` does NOT pin `web.searchProvider` and does NOT disable the built-in
  DeepSeek provider.** The whole patch is a comment plus one row:
  ```yaml
  - insert:
      - id: dsh-web-tavily
        name: 'dsh-web-tavily'
  ```
  (full file, `cordis.patch.yml`, 3 lines). It only mounts the plugin. Making Tavily the active
  backend is the **user's** job: the README instructs editing
  `~/.dsh/profiles/dsh-tui/cordis.patch.yml` to override the `web` row with
  `searchProvider: tavily` and `fetchProvider: http-trusted` (`README.md:71-98`). Same posture as
  `dsh-plugin-web-search-tavily` and `dsh-tavily-search` (no auto-selection), unlike `dsh-tavily` /
  `dsh-web-search-tavily` / `dsh-tavily-provider` whose patches select `tavily`.
- Registration is wrapped in `try/catch` so a refusing seam logs a `diag` line instead of killing
  the boot (`lib/index.js:395-402`); there is an import-time diagnostic breadcrumb
  (`lib/index.js:37-42`).
- The settings section is registered with `settings.installSection(ctx, "dsh-web-tavily", Config,
  config, { setSource, onChange })` (`lib/index.js:382-389`); `setSource` is captured so the
  provider re-resolves options from the latest source on every search
  (`lib/index.js:381`, `:376`'s `() => resolveOptions(ctx, current())`). Whether the settings plane
  actually invokes `setSource` on save is **unverified** (no live test).
- `http-trusted` details: accepts public IPv4 unicast **plus** the Clash-style fake-IP range
  `198.18.0.0/15` (`lib/index.js:181-190`), drops **all** IPv6 answers, rejects every other
  non-public IPv4 (loopback, RFC1918, link-local, CGNAT, multicast, reserved) with
  `WEB_BLOCKED_URL` (`lib/index.js:217-235`); limits mirror the official provider: 5 MiB response,
  100k chars, 30 s timeout, 5 redirects (`lib/index.js:88-94`). The README is explicit that this
  moves the SSRF boundary to "trust the local proxy's DNS decision" and is "intended for a
  single-user machine with a trusted self-hosted proxy" (`README.md:158-162`).

## 3. Keyless

**No. There is no Tavily keyless support in any published version.**

- Every search request sends `authorization: Bearer ${apiKey}` — unconditionally
  (`lib/index.js:282`). A case-insensitive grep for `keyless` / `x-tavily-access-mode` across the
  full 0.4.2, 0.4.1 and 0.4.0 tarballs returns **zero matches**.
- When no key resolves, the provider throws `WebError` `WEB_PROVIDER_CREDENTIAL_MISSING` with a
  message directing the user to `refs:` in `~/.dsh/.credentials.yaml`, the launching environment, or
  a literal `apiKey` (`lib/index.js:341`).
- README step 1 is "**Get a Tavily account and an API key.**" (`README.md:51-55`). There is no
  switch, no mode, no header that would send a keyless request. This is a hard requirement, not a
  default.

## 4. Key handling

- **Resolution order, per operation** (`lib/index.js:330-342`, `:356-366`): literal
  `config.apiKey` (schema role `secret`, `lib/index.js:99`) → credentials service via
  `credentialRef(config.apiKeyEnv)` (default ref `TAVILY_API_KEY`, `lib/index.js:54`, `:357`) →
  launch environment (`launchEnvironmentOf(ctx).get(apiKeyEnv)`, `lib/index.js:364-365`).
- **No key is retained**: "the provider holds no credential value" (`lib/index.js:5-8`); each search
  re-resolves from a fresh options snapshot (`lib/index.js:260-262`, `:324-329`).
- **No multi-key, no pool, no rotation, no usage inspection.** No `/usage` call, no array of keys,
  no rotation logic anywhere in the tarball (source search).
- `baseURL` resolution: `config.baseURL ?? $TAVILY_BASE_URL ?? https://api.tavily.com`
  (`lib/index.js:368`, `:52-56`). **No official-host lock** — the only check is
  `URL.canParse(baseURL)` inside `available()` (`lib/index.js:258`); any origin (even non-HTTPS) is
  accepted, unlike the host-locked `dsh-tavily` / `dsh-web-search-tavily` / `dsh-tavily-provider`.
- `available()` is effectively always true when `baseURL` parses, because `resolveApiKey` is always
  defined by `resolveOptions` (`lib/index.js:256-259`, `:361`) — a missing key surfaces only at
  search time as `WEB_PROVIDER_CREDENTIAL_MISSING`. Same subtlety as `dsh-tavily-search`.

## 5. Settings card

**Yes — but it is a TUI-side card, not the web `settings.plugin.item` slot.**

- The card is a `tuiSettingsSections` section registered through the optional TUI seam
  (`ctx.get('tuiSettingsSections', false)` → `sections.register(SETTINGS_SECTION)`,
  `lib/settings-card.js:127-134`), with a probe/retry loop: 400 ms × 30 attempts (~12 s) because the
  first tick is refused with "requires a live Cordis activation context" (`lib/settings-card.js:18-22`,
  `:146-167`). The section namespace is `dsh-web-tavily` (`lib/settings-card.js:16`), the same one
  `installSection` registers (`lib/index.js:58`) — **not** the `web-search-tavily` namespace the
  other card-bearing plugins use.
- **No `dsh.client` field** in `package.json`, **no client bundle** (no `lib/client.js`), and **no
  `settings.plugin.item`** registration. Whether the Web GUI's generic plugin-configuration UI
  renders this TUI section is **unverified**.
- **Card fields** (`lib/settings-card.js:35-110`): `apiKeyEnv` (text), `baseURL` (text),
  `searchDepth` (select `basic`/`advanced`), `topic` (select `general`/`news`), `includeAnswer`
  (boolean), `maxResults` (number) — every field has an English + Chinese label, hint and (for
  selects) per-option translations.
- **`apiKey` is deliberately absent from the card**: "a literal secret in a settings document is the
  one thing this plugin tells users not to do — the key belongs in the credentials store"
  (`lib/settings-card.js:24-30`). Consequently the card has **no API-key field, no Clear key, no
  Test-connection button, and no enable toggle** — in contrast to `dsh-tavily` / `dsh-tavily-provider`
  (both of which expose key + test-connection + toggle).
- Card vs file-only: every field on the card is also in the `Config` schema (`lib/index.js:98-106`),
  so nothing is card-exclusive; the only file/credentials-only control is `apiKey` itself.

## 6. i18n

- **No `ctx.locale.register`** — a grep for `locale` across the whole 0.4.2 tarball returns zero
  matches. There is no runtime locale namespace at all.
- Bilingual support exists **only as inline `descriptions` / `hintDescriptions` on the TUI settings
  card** (zh + en, `lib/settings-card.js:34`, `:39-44`, `:50-55`, …), plus the bilingual section
  title `Web search (Tavily)` / `联网搜索（Tavily）` (`lib/settings-card.js:33-34`).
- Docs ship English (`README.md`) + Chinese (`README.zh.md`); the npm `readme` field is the English
  one. No zh-Hant (Traditional Chinese) anywhere.

## 7. Error handling / resilience

- **Typed error codes** (all `WebError` from `@deepseek-ai/dsh-web`):
  - `WEB_ABORTED` — caller/cancellation abort (`lib/index.js:110-117`), with the caller's
    `signal.reason` preserved as `cause`.
  - `WEB_PROVIDER_ERROR` — transport failure (`lib/index.js:292`), non-2xx (`lib/index.js:294-303`,
    message includes the used endpoint and a pointer to Settings/`TAVILY_BASE_URL`), unprocessable
    body (`lib/index.js:321`), invalid `searchDepth`/`topic` (`lib/index.js:345-347`), credential
    resolution failure (`lib/index.js:338`), DNS with no usable address (`lib/index.js:223`, `:233`).
  - `WEB_BLOCKED_URL` — non-public destination in `http-trusted` preflight (`lib/index.js:229`).
  - `WEB_PROVIDER_CREDENTIAL_MISSING` — no key (`lib/index.js:341`).
  - No `TAVILY_*`-specific taxonomy (no `TAVILY_INVALID_KEY` / `TAVILY_QUOTA_EXCEEDED` etc. as in
    `dsh-tavily-provider`); a non-2xx body is mined for a human message via `parseErrorDetail`,
    which handles string / `error` / `error.message` / `detail` / `detail.error` / `message` shapes
    (`lib/index.js:163-172`) — but the code is always `WEB_PROVIDER_ERROR`.
- **Retries: none. Backoff: none. Cooldown: none.** A single failed `fetch` is the single failure
  (source search for `retry`/`backoff`/`cooldown` in `lib/`: no matches).
- **Timeout on the search path: none of its own.** The search `fetch` only forwards the caller's
  `signal` (`lib/index.js:288`); there is no `AbortSignal.timeout` in `search()`. The 30 s timeout
  exists only in the `http-trusted` fetch provider's inherited limits (`lib/index.js:91`).
- **Response size limits: none on the search path.** `response.json()` is read unbounded
  (`lib/index.js:305`). The 5 MiB / 100k-char caps apply only to `web_fetch` via `http-trusted`
  (`lib/index.js:88-94`).
- `redirect: "error"` on search requests (`lib/index.js:280`) — redirects fail as
  `WEB_PROVIDER_ERROR` rather than being followed (documented in the class header,
  `lib/index.js:246-249`).
- **Snippet truncation: none.** `flattenInline` only collapses newlines so a snippet can't break the
  markdown list (`lib/index.js:159-161`); there is no character cap (contrast: `dsh-tavily` caps at
  800 chars) and **no URL dedup / tracking-param stripping** (contrast: `dsh-tavily-provider`).
- Result mapping: `results[] → sources[]` with `url` (entries without a non-empty `url` are dropped,
  `lib/index.js:306-307`), `title`, `content → snippet`, `published_date → publishedAt`; Tavily's
  top-level `answer` becomes the optional `content` when `includeAnswer` is on (`lib/index.js:314-317`).
- `max_results` is clamped: `min(request.maxResults ?? config.maxResults (default 10), 20)`
  (`lib/index.js:77-80`, `:267-268`).
- Request body: `query`, `max_results`, `search_depth`, `topic`, `include_answer`
  (`lib/index.js:269-275`); defaults `basic` / `general` / `true` / `10` (`lib/index.js:102-105`,
  `:369-372`).
- Abort plumbing is careful: `abortable()` keeps observing an uncooperative async credential
  resolution after abort so a late rejection can't become unhandled (`lib/index.js:122-143`);
  `raceWithSignal()` races the non-cancellable OS DNS lookup against cancellation
  (`lib/index.js:144-157`).
- **Resilience/observability extras (unusual in this set):** bounded lifecycle log
  `~/.dsh-tui/dsh-web-tavily.log` (128 KiB cap, trimmed to newest half; host `ctx.logger` when
  available; silent under `node --test`; parent dir created on demand — fixed in 0.4.2)
  (`lib/diag.js:19-22`, `:34-39`, `:49-63`); import-time, `apply`, settings- and provider-registration
  breadcrumbs (`lib/index.js:37-42`, `:377`, `:389`, `:398-402`).

## 8. Install / build

- **Prebuilt, zero scripts.** `package.json` has **no `scripts` at all** — no build step, no
  install/postinstall hooks. Ships `lib/` (ESM; `type: module`, `main: lib/index.js`); `files: [lib,
  dsh-plugin.json, cordis.patch.yml, README.md, README.zh.md, CHANGELOG.md, LICENSE]`
  (`package.json`).
- **`dsh.bundle.patch: "./cordis.patch.yml"`** (`package.json`, `dsh.bundle`); plus the new-style
  `dsh-plugin.json` manifest (see §1). **No `dsh.client` injection** (no `dsh.client` field, no
  client bundle).
- **Dependencies:** `ipaddr.js ^2.5.0` — **only since 0.4.2**. 0.4.0/0.4.1 imported `ipaddr.js`
  without declaring it, working only by hoisting from `@deepseek-ai/dsh-web-fetch-http` (a
  module-scope import, so a closure without it would fail the whole plugin tree)
  (`CHANGELOG.md:9`; verified: 0.4.0/0.4.1 `package.json` have no `dependencies`).
- **Peer deps (0.4.2):** `@deepseek-ai/cordis ^4.0.2`, `@deepseek-ai/schemastery ^3.18.2`, and
  `@deepseek-ai/{dsh-web, dsh-web-fetch-http, dsh-credentials, dsh-launch-environment, dsh-settings}`
  all at `^0.1.2-rc.1 || ^0.1.5-rc.1`. **`engines.node: "^22.19 || >=24"**.
  - 0.4.2 widened the five `@deepseek-ai` ranges from `^0.1.2-rc.1` to `^0.1.2-rc.1 || ^0.1.5-rc.1`
    because, per the changelog, `^0.1.2-rc.1` **cannot match `0.1.5-rc.1`** under semver prerelease
    rules ("a future engine prerelease line needs its own clause") — i.e. against the current
    `0.1.5-rc.x` DSH line the range was previously only satisfied by a warning under
    `autoInstallPeers: false`, and would be an install error under strict peer enforcement
    (`CHANGELOG.md:12`).
- Install path per README: `dsh plugin --profile dsh-tui add dsh-web-tavily` (npm-published), then
  **`/restart` before editing the patch**, then the manual `web`-row override (§2) — with an explicit
  0.4.2 warning that saving `cordis.patch.yml` **hot-reloads the running session**
  (`patchReload: live`), so patching before the plugin is loaded leaves `web_search` / `web_fetch`
  failing with `WEB_PROVIDER_CONFIGURED_MISSING` until restart (`README.md:66-98`, `CHANGELOG.md:16`).

## 9. Version deltas (tarball diffs)

- **0.4.0 (2026-09-13)** — first published version; the codebase had just been renamed from
  `dsh-tavily-search` (itself a rename of the unpublished 0.3.0 `dsh-web-search-tavily`) to the free
  name `dsh-web-tavily`; settings namespace, bundle row, module name, log file all follow
  (`CHANGELOG.md:24-37`). Install was still manual (copy into `~/.dsh/profiles/dsh-tui/node_modules/`
  + append to `dsh.profile.bundles`, `CHANGELOG.md:20-22` context / 0.4.0 README).
- **0.4.1 (2026-09-13, +41 min)** — **documentation only, no code change**: npm-based install steps
  replace the manual copy, CI badges in both READMEs, OIDC trusted-publishing release notes
  (`CHANGELOG.md:20-22`; diff confirms only CHANGELOG/READMEs/version bumps changed). Published via
  GitHub Actions OIDC (first machine publish).
- **0.4.2 (2026-09-16)** — four code fixes + docs:
  1. `ipaddr.js` declared as a real dependency (`package.json` `dependencies`; was a phantom import).
  2. `USER_AGENT` now read from `package.json` at load time via `createRequire` (was the stale
     literal `"dsh-web-tavily/0.4.0"` in 0.4.1, `lib/index.js:59-76` in 0.4.2; `CHANGELOG.md:10`).
  3. `diag()` creates `~/.dsh-tui/` before appending (`lib/diag.js:37`; `CHANGELOG.md:11`).
  4. Peer ranges widened to `^0.1.2-rc.1 || ^0.1.5-rc.1` (`package.json`; `CHANGELOG.md:12`).
  5. Docs: hot-reload warning for `cordis.patch.yml`, key-as-step-1, corrected documented
     key-resolution order (literal first — the 0.4.0/0.4.1 READMEs had it backwards,
     `CHANGELOG.md:16-18`).

  Net effect across the three published versions: **no feature additions at all** — 0.4.1 is docs,
  0.4.2 is bug-fixes. The shipped feature set (search provider + `http-trusted` + TUI card + diag
  log) was all present at 0.4.0.

## 10. Overlap / conflict

- **Provider id `tavily` collision — now five packages.** This package registers search provider id
  `tavily` (`lib/index.js:50`), the same id as `dsh-tavily`, `dsh-web-search-tavily`,
  `dsh-tavily-provider` and `dsh-plugin-web-search-tavily` (only `dsh-tavily-search` differs, with
  `tavily-official`). With two of them installed, both register a provider under `tavily` on the
  same seam; the `dsh-tavily-provider` README warns "uninstall the original `dsh-tavily` first, or
  two providers claim id `tavily`". How the seam resolves duplicate ids (registration conflict vs
  last-registered wins) is **unverified** — no live test was run.
- **Fetch provider id `http-trusted`** — unique in this research set; no other known package
  registers a fetch provider, so no observed collision, but any other plugin using that id would
  collide the same way (**unverified** against the full plugin ecosystem).
- **Settings namespace `dsh-web-tavily`** — unique (the other two card-bearing plugins use
  `web-search-tavily`), so no settings-storage collision, but it also means the user has to know the
  package-specific key when editing `~/.dsh/settings.yaml`.
- **Name confusion with `dsh-web-search-tavily`** (cnChenKai, v0.2.2): the author's changelog calls
  that package "unrelated", and this codebase's own 0.3.0 did previously occupy that name on npm —
  so a user searching "dsh-web-search-tavily" and a user searching "dsh-web-tavily" may land on two
  different projects with overlapping purpose, one of which (cnChenKai's) is keyless-by-default and
  this one is key-required. The 0.4.0 changelog shows the author is aware of the crowded name space
  (`CHANGELOG.md:27-34`).
- **Profile scope:** it targets the `dsh-tui` profile (`README.md:61-63`), so it competes mainly in
  TUI environments; the other five are documented for the `web` profile. Whether it also loads in a
  `web` profile is **unverified** (it is a plain `ctx.web` plugin, so likely yes — but the README and
  patch examples are TUI-only).

---

## Competitive read

- **Keyless: no — a hard key requirement** (always `Bearer`, zero `x-tavily-access-mode` in any
  version); our keyless-first positioning is fully uncontested by this package, which even makes
  "get an API key" install step 1.
- **No pool, no rotation, no `/usage`, no retries, no search-side timeout or response cap** —
  architecturally the thinnest keyed provider of the six; its resilience story is error codes +
  logging, not recovery.
- **Card: TUI-only** (`tuiSettingsSections`), bilingual, no key field / no test-connection / no
  toggle, no `locale.register`, no `dsh.client` — a different (lighter) mechanism than the web
  `settings.plugin.item` cards of `dsh-tavily` / `dsh-tavily-provider`.
- **Its real differentiators are peripheral**: the `http-trusted` fake-IP-proxy fetch provider
  (unique in the set), a `dsh-plugin.json` 0.15 manifest, a lifecycle log, and hot-reload-safe
  install docs — plus a manual (user-edited-patch) switch back to DeepSeek, not an in-plugin
  fallback.
- **Close competitor? Moderate.** Lowest adoption (470 DL), newest and smallest codebase, no
  keyless, no fallback, no hardening — but it is actively maintained (3 releases in 3 days, OIDC
  publishing) and its proxy-fetch feature targets exactly the single-user TUI users our provider
  also targets.
