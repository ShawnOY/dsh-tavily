# 測試連線按鈕（G22）實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 `@0x427567/dsh-tavily` 的設定卡片上加一個「測試連線」按鈕，分別回報 keyless 與 key 兩層（或選用中的內建後端）是否可用。

**Architecture:** 探針邏輯長在 `TavilySearchProvider` 上（複用既有的 `attempt()`，所以測的就是生產路徑）；host 端用 `ctx.inject(['connection'], …)` 取 `connection` 服務，以 `connection.fetch.register` 把 `POST /api/dsh-tavily/probe` 掛在既有的 `/api` 橋上，因此繼承 Host/Origin fence 與瀏覽器認證。client 端在卡片 footer 加按鈕、footer 上方加結果列，文案進三本字典。

**Tech Stack:** 純 ESM JavaScript（無建置步驟）、Node `^22.19 || >=24`、`@deepseek-ai/schemastery`、Fetch API、React（client half 以 `window.__ModuleLoader__.load` 預建）。

**Spec:** `docs/superpowers/specs/2026-09-23-connection-probe-design.md`

## Global Constraints

- 執行環境：Node `^22.19 || >=24`；測試指令 `npm test`（`node test/provider.test.mjs && node test/client.test.mjs`）。
- 套件必須維持**無建置步驟**：`index.js`、`client.js`、`cordis.patch.yml` 就是出貨內容；`package.json` 的 `files` 白名單不得增加。
- **不得新增任何相依或 peer 依賴**：`connection` 服務是透過 `ctx.inject` 取得，不是 `import`。
- 既有 114 項斷言（provider 76 + client 38）必須維持全綠。
- 所有使用者可見文案必須同時存在於三本字典：`en`、`zh`（簡中）、`zh-Hant`（繁中）。
- CSS 只可使用本檔已用過的 design token：`--dsw-alias-border-l2`、`--dsw-alias-bg-layer-3`、`--dsw-alias-label-primary`、`--dsw-alias-label-secondary`、`--dsw-alias-label-tertiary`、`--dsw-alias-label-error`、`--dsw-alias-brand-primary`。**不得發明 token**（例如 `-success`）；因此規格裡的綠／黃／紅以 `-primary`／`-secondary`／`-error` 實作。
- 路由路徑固定 `'/api/dsh-tavily/probe'`，method 固定 `['POST']`，`requestBody` 固定 `'buffered'`。
- 路由只接受 `provider`、`mode`、`keylessCooldownMinutes` 三個鍵；`baseURL`、`apiKey`、`apiKeyEnv` 一律不接受。
- 逾時常數 `PROBE_TIMEOUT_MS = 12000`；body 上限 `PROBE_BODY_LIMIT = 2048`。
- 提交訊息使用英文 Conventional Commits。

---

### Task 1: 探針報告引擎（`TavilySearchProvider.probe`）

**Files:**
- Modify: `index.js`（常數區、`attempt()` 回傳值、`TavilySearchProvider`、新增 `probeTier`/`withinDeadline`/`probeShippedBackend`、`shippedBackendOptions`）
- Test: `test/provider.test.mjs`（新增第 15 節，把現行第 15 節 live 測試往後移）

**Interfaces:**
- Consumes: 既有的 `attempt(options, request, signal, apiKey)`、`apiKey(options, signal)`、`enterKeylessCooldown(options, error)`、`cooldownMinutes(ms)`、`resolveOptions(ctx, config)`（回傳值已含 `ctx`）、`credentialResolver(ctx, ref)`、`DeepSeekSearchProvider`。
- Produces:
  - `TavilySearchProvider.prototype.probe(overrides, signal) -> Promise<ProbeReport>`
  - `ProbeReport = { ok: boolean, backend: 'tavily' | 'deepseek-official', primary: 'keyless' | 'key' | 'deepseek-official', rows: ProbeRow[], cooldown?: { started?: true, minutes?: number, active?: true, remainingMinutes?: number } }`
  - `ProbeRow = { tier: 'keyless' | 'key' | 'deepseek-official', state: 'ok'|'refused'|'missing'|'skipped'|'error', reason?: 'mode'|'cooldown', code?: string, status?: number, durationMs?: number, detail?: string }`
  - 模組常數 `PROBE_PATH`、`PROBE_BODY_LIMIT`、`PROBE_TIMEOUT_MS`、`PROBE_QUERY`、`MODE_VALUES`
  - `shippedBackendOptions(ctx) -> object`

- [ ] **Step 1: 寫失敗的測試**

在 `test/provider.test.mjs` 既有的第 14 節之後、live 測試之前插入（並把 live 那一節的編號 `15.` 改成 `16.`）：

```js
console.log('15. the connection probe reports each credential tier');
// keyless-first, both tiers healthy
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
let report = await provider({ key: 'tvly-k' }).probe({});
check('two rows', report.rows.length === 2, `(got ${report.rows.length})`);
check('keyless row is ok', report.rows[0].state === 'ok', `(got ${report.rows[0].state})`);
check('key row is ok', report.rows[1].state === 'ok', `(got ${report.rows[1].state})`);
check('overall ok', report.ok === true);
check('primary is keyless', report.primary === 'keyless', `(got ${report.primary})`);
check('probe asks for one result', seen.every((request) => request.body.max_results === 1));
check('no cooldown was started', report.cooldown === undefined);

// keyless refused -> key works: the fallback is visible and the cooldown starts
reset();
queue = [() => refused429(), () => new Response(okBody(1), { status: 200 })];
report = await provider({ key: 'tvly-k', config: { keylessCooldownMinutes: 7 } }).probe({});
check('keyless refused', report.rows[0].state === 'refused' && report.rows[0].code === 'rate_limited', `(got ${JSON.stringify(report.rows[0])})`);
check('keyless row carries the status', report.rows[0].status === 429, `(got ${report.rows[0].status})`);
check('key ok', report.rows[1].state === 'ok');
check('overall not ok', report.ok === false);
check('cooldown started with the draft minutes', report.cooldown?.started === true && report.cooldown?.minutes === 7, `(got ${JSON.stringify(report.cooldown)})`);
check('the refusal was logged', logs.length === 1, `(got ${logs.length})`);

// a 200 body that is prose, not a result set, is a refusal too
reset();
queue = [
	() => new Response(JSON.stringify({ detail: 'keyless budget exhausted' }), { status: 200 }),
	() => new Response(okBody(1), { status: 200 })
];
report = await provider({ key: 'tvly-k' }).probe({});
check('prose body counts as refused', report.rows[0].state === 'refused' && report.rows[0].code === 'no_results', `(got ${JSON.stringify(report.rows[0])})`);

// keyless-only never spends a keyed request
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
report = await provider({ key: 'tvly-k', config: { mode: 'keyless-only' } }).probe({});
check('keyless-only makes one request', seen.length === 1, `(got ${seen.length})`);
check('the key row is skipped by mode', report.rows[1].state === 'skipped' && report.rows[1].reason === 'mode', `(got ${JSON.stringify(report.rows[1])})`);
check('primary is keyless and ok', report.primary === 'keyless' && report.ok === true);

// key-only with no key: nothing is requested at all
reset();
report = await provider({ config: { mode: 'key-only' } }).probe({});
check('key-only makes no request', seen.length === 0, `(got ${seen.length})`);
check('the keyless row is skipped by mode', report.rows[0].state === 'skipped' && report.rows[0].reason === 'mode');
check('the key row is missing', report.rows[1].state === 'missing', `(got ${JSON.stringify(report.rows[1])})`);
check('overall not ok', report.ok === false);
check('primary is key', report.primary === 'key', `(got ${report.primary})`);

// an invalid key is distinguished from a rate limit
reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response('nope', { status: 401 })];
report = await provider({ key: 'tvly-bad' }).probe({});
check('a rejected key reads invalid_key', report.rows[1].state === 'refused' && report.rows[1].code === 'invalid_key', `(got ${JSON.stringify(report.rows[1])})`);

// the draft override decides which backend is probed
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
report = await provider({ key: 'tvly-k', config: { provider: 'deepseek-official' } }).probe({ provider: 'tavily' });
check('the draft provider wins', report.backend === 'tavily' && seen[0].url.includes('api.tavily.com'), `(got ${report.backend} ${seen[0]?.url})`);

// an active cooldown is reported instead of being re-hit
reset();
const cooled = provider({ key: 'tvly-k' });
queue = [() => refused429(), () => new Response(okBody(1), { status: 200 })];
await cooled.probe({});
reset();
queue = [() => new Response(okBody(1), { status: 200 })];
report = await cooled.probe({});
check('the keyless row is skipped while cooling', report.rows[0].state === 'skipped' && report.rows[0].reason === 'cooldown', `(got ${JSON.stringify(report.rows[0])})`);
check('only the keyed request was made', seen.length === 1, `(got ${seen.length})`);
check('the remaining cooldown is reported', report.cooldown?.active === true && report.cooldown?.remainingMinutes >= 1, `(got ${JSON.stringify(report.cooldown)})`);

console.log('15b. the probe checks the built-in backend before spending a model turn');
const deepseekMessages = () => new Response(JSON.stringify({ content: [{ type: 'web_search_tool_result', content: [] }] }), { status: 200 });
reset();
queue = [() => deepseekMessages()];
report = await provider({ config: { provider: 'deepseek-official' } }).probe({ provider: 'deepseek-official' });
check('a missing built-in key makes no request', seen.length === 0, `(got ${seen.length})`);
check('the row is missing', report.rows[0].state === 'missing' && report.rows[0].code === 'credential_missing', `(got ${JSON.stringify(report.rows[0])})`);
check('backend is the built-in one', report.backend === 'deepseek-official');
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `node test/provider.test.mjs`
Expected: FAIL — `provider(...).probe is not a function`

- [ ] **Step 3: 實作**

在 `index.js` 常數區（`DEFAULT_KEYLESS_COOLDOWN_MINUTES` 附近）加入：

```js
/** Accepted `mode` values; the Config union and the probe body share this list. */
const MODE_VALUES = [MODE_KEYLESS_FIRST, MODE_KEY_FIRST, MODE_KEYLESS_ONLY, MODE_KEY_ONLY];
/** Exact Fetch route the settings card POSTs to; mounted on the `/api` bridge. */
const PROBE_PATH = '/api/dsh-tavily/probe';
/** Upper bound on a probe request body, in bytes. */
const PROBE_BODY_LIMIT = 2048;
/** Per-row probe budget; a row that exceeds it reports a timeout. */
const PROBE_TIMEOUT_MS = 12000;
/** The one query a probe sends; small and stable so a probe is cheap to read in logs. */
const PROBE_QUERY = 'dsh-tavily probe';
```

把 `Config` 的 `mode` 改用 `MODE_VALUES`：

```js
	mode: z.union(MODE_VALUES).default(MODE_KEYLESS_FIRST),
```

把 shipped backend 的選項抽成函式，並讓 `deepSeekBackend` 使用它：

```js
/**
 * Options the shipped DeepSeek provider is built from. Kept separate from the
 * provider instance so the probe can read the credential and the endpoint
 * without spending the model turn a real search costs.
 *
 * @param ctx - plugin context whose credentials service resolves the key.
 * @returns the options object the shipped provider's factory consumes.
 */
function shippedBackendOptions(ctx) {
	const ref = credentialRef(BUILTIN_API_KEY_ENV);
	return {
		resolveApiKey: credentialResolver(ctx, ref),
		apiKeyEnv: ref,
		baseURL: process.env[BUILTIN_BASE_URL_ENV] ?? DEEPSEEK_DEFAULT_BASE_URL,
		model: DEEPSEEK_DEFAULT_MODEL,
		apiVersion: DEEPSEEK_DEFAULT_API_VERSION,
		maxTokens: DEEPSEEK_DEFAULT_MAX_TOKENS,
		maxUses: DEEPSEEK_DEFAULT_MAX_USES
	};
}

/**
 * The shipped DeepSeek search provider, driven from this package's credentials
 * and the shipped defaults.
 * ...
 */
function deepSeekBackend(ctx) {
	return new DeepSeekSearchProvider(() => shippedBackendOptions(ctx));
}
```

在 `attempt()` 的兩個失敗分支加上 `status`：

```js
		if (!response.ok) {
			const detail = await readFailureDetail(response);
			return {
				ok: false,
				refused: response.status === 401 || response.status === 403 || response.status === 429,
				status: response.status,
				error: new WebError(messages(options).httpFailed(response.status, detail, endpoint), 'WEB_PROVIDER_ERROR')
			};
		}
```
```js
		if (!Array.isArray(payload?.results)) {
			return { ok: false, refused: true, status: response.status, error: new WebError(messages(options).noResultSet(describeRefusal(payload)), 'WEB_PROVIDER_ERROR') };
		}
```

在 `TavilySearchProvider` 類別內、`apiKey()` 之後加入：

```js
	/**
	 * Run both credential tiers for the settings card and report each one.
	 *
	 * This reuses {@link attempt}, so the probe sends exactly what a real search
	 * sends and reads refusals exactly the way production does — a probe that
	 * took its own path would be a probe of the wrong thing.
	 *
	 * Only a tier the mode forbids is skipped; `key-first` still probes the
	 * keyless tier because that is the path it takes when no key resolves.
	 *
	 * @param overrides - draft values from the card; overrides the stored ones.
	 * @param signal - abort signal for the surrounding request.
	 * @returns the report the card renders.
	 */
	async probe(overrides, signal) {
		const options = { ...this.resolveOptions(), ...overrides };
		if (options.provider === BUILTIN_PROVIDER_ID) return this.probeShippedBackend(options, signal);
		const apiKey = await this.apiKey(options, signal);
		const rows = [];
		let refusal;
		if (options.mode === MODE_KEY_ONLY) rows.push({ tier: 'keyless', state: 'skipped', reason: 'mode' });
		else if (Date.now() < this.keylessRefusedUntil) rows.push({ tier: 'keyless', state: 'skipped', reason: 'cooldown' });
		else {
			const outcome = await this.probeTier(options, 'keyless', undefined, signal);
			rows.push(outcome.row);
			if (outcome.row.state === 'refused') refusal = outcome.error;
		}
		if (options.mode === MODE_KEYLESS_ONLY) rows.push({ tier: 'key', state: 'skipped', reason: 'mode' });
		else if (apiKey === undefined) rows.push({ tier: 'key', state: 'missing' });
		else rows.push((await this.probeTier(options, 'key', apiKey, signal)).row);
		const primary = options.mode === MODE_KEY_FIRST || options.mode === MODE_KEY_ONLY ? 'key' : 'keyless';
		const report = {
			ok: rows.find((row) => row.tier === primary)?.state === 'ok',
			backend: TAVILY_PROVIDER_ID,
			primary,
			rows
		};
		if (refusal !== undefined) {
			this.enterKeylessCooldown(options, refusal);
			report.cooldown = { started: true, minutes: options.keylessCooldownMinutes };
		} else if (rows[0].state === 'skipped' && rows[0].reason === 'cooldown') {
			report.cooldown = { active: true, remainingMinutes: cooldownMinutes(Math.max(0, this.keylessRefusedUntil - Date.now())) };
		}
		return report;
	}

	/**
	 * Probe one tier with a single-result query.
	 *
	 * @param options - the probe's option snapshot.
	 * @param tier - which tier this row describes; decides the failure code.
	 * @param apiKey - the key to send, or `undefined` for the keyless tier.
	 * @param signal - abort signal for the surrounding request.
	 * @returns the row plus the error a refusal needs to start a cooldown.
	 */
	async probeTier(options, tier, apiKey, signal) {
		const startedAt = Date.now();
		const outcome = await this.withinDeadline((deadline) => this.attempt(options, { query: PROBE_QUERY, maxResults: 1 }, deadline, apiKey), signal);
		const durationMs = Date.now() - startedAt;
		if (outcome.timedOut === true) return { row: { tier, state: 'error', code: 'timeout', durationMs } };
		if (outcome.value.ok) return { row: { tier, state: 'ok', durationMs } };
		const { error, status } = outcome.value;
		return {
			row: {
				tier,
				state: outcome.value.refused ? 'refused' : 'error',
				code: failureCode(tier, status),
				...(status === undefined ? {} : { status }),
				durationMs,
				detail: error.message
			},
			error
		};
	}

	/**
	 * Run one probe operation under the probe's own deadline, merged with the
	 * caller's signal. A caller abort still propagates; only the probe's own
	 * deadline becomes a row, so one slow tier never fails the whole report.
	 *
	 * @param operation - receives the signal to hand to `fetch`.
	 * @param signal - the caller's signal, if any.
	 * @returns the operation's value, or a timed-out marker.
	 */
	async withinDeadline(operation, signal) {
		const controller = new AbortController();
		const timer = setTimeout(() => {
			controller.abort();
		}, PROBE_TIMEOUT_MS);
		const merged = signal === undefined ? controller.signal : AbortSignal.any([controller.signal, signal]);
		try {
			return { value: await operation(merged) };
		} catch (error) {
			if (controller.signal.aborted && signal?.aborted !== true) return { timedOut: true };
			throw error;
		} finally {
			clearTimeout(timer);
		}
	}

	/**
	 * Probe the shipped DeepSeek backend. Two failure modes are decidable without
	 * a request — an unresolved credential and an unparseable endpoint — and a
	 * request here costs a whole model turn, so both are checked first.
	 *
	 * @param options - the probe's option snapshot.
	 * @param signal - abort signal for the surrounding request.
	 * @returns the one-row report for the built-in backend.
	 */
	async probeShippedBackend(options, signal) {
		const shipped = shippedBackendOptions(options.ctx);
		const report = { ok: false, backend: BUILTIN_PROVIDER_ID, primary: BUILTIN_PROVIDER_ID, rows: [] };
		if (!URL.canParse(shipped.baseURL)) {
			report.rows.push({ tier: BUILTIN_PROVIDER_ID, state: 'error', code: 'bad_base' });
			return report;
		}
		let key;
		try {
			key = await shipped.resolveApiKey();
		} catch (error) {
			report.rows.push({ tier: BUILTIN_PROVIDER_ID, state: 'error', code: 'credential_failed', detail: String(error?.message ?? error) });
			return report;
		}
		if (key === undefined || key.length === 0) {
			report.rows.push({ tier: BUILTIN_PROVIDER_ID, state: 'missing', code: 'credential_missing' });
			return report;
		}
		const startedAt = Date.now();
		const outcome = await this.withinDeadline((deadline) => this.shippedBackend.search({ query: PROBE_QUERY, maxResults: 1 }, deadline), signal);
		const durationMs = Date.now() - startedAt;
		if (outcome.timedOut === true) {
			report.rows.push({ tier: BUILTIN_PROVIDER_ID, state: 'error', code: 'timeout', durationMs });
			return report;
		}
		report.rows.push({ tier: BUILTIN_PROVIDER_ID, state: 'ok', durationMs });
		report.ok = true;
		return report;
	}
```

在模組層（`cooldownMinutes` 附近）加入失敗碼對映：

```js
/**
 * The machine-readable reason a probed tier failed. The key tier can report an
 * invalid key; the keyless tier can only report that the tier itself refused.
 *
 * @param tier - which tier the row describes.
 * @param status - the HTTP status, when the attempt reached the server.
 * @returns a code the card renders in three languages.
 */
function failureCode(tier, status) {
	if (status === 401 || status === 403) return tier === 'key' ? 'invalid_key' : 'keyless_refused';
	if (status === 429) return 'rate_limited';
	if (status === undefined) return 'unreachable';
	return 'no_results';
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `node test/provider.test.mjs`
Expected: PASS（原有 76 項 + 新增約 24 項）

- [ ] **Step 5: 提交**

```bash
git add index.js test/provider.test.mjs
git commit -m "feat: probe both credential tiers from the search provider"
```

---

### Task 2: `/api/dsh-tavily/probe` 路由

**Files:**
- Modify: `index.js`（`readProbeBody`、`probeOverrides`、`jsonResponse`、`probeResponse`、`apply()`）
- Test: `test/provider.test.mjs`（新增第 15c 節；stub 的 `inject` 要支援 `connection`）

**Interfaces:**
- Consumes: Task 1 的 `provider.probe(overrides, signal)`、`PROBE_PATH`、`PROBE_BODY_LIMIT`、`PROVIDER_VALUES`、`MODE_VALUES`。
- Produces: 已註冊的 Fetch 路由，`fetch: (request: Request) => Promise<Response>`，回應 `{ ok, backend, primary, rows, cooldown? }` 或 `{ ok: false, code }`。

- [ ] **Step 1: 寫失敗的測試**

先讓 stub 支援 `connection`。在 `test/provider.test.mjs` 的 `provider()` 輔助函式裡，把 `inject` 改成同時處理兩個服務，並在上面加收集器：

```js
/** Fetch routes the stub provider registered, newest call last. */
let routes = [];
```

```js
		inject: (names, callback) => {
			if (names.includes('settings')) {
				callback({ settings: { installSection: (...args) => sections.push(args) } });
			}
			if (names.includes('connection')) {
				callback({
					get: (name) => (name === 'connection' ? { fetch: { register: (route) => routes.push(route) } } : undefined)
				});
			}
		}
```

並在 `reset()` 內加 `routes = [];`。接著新增第 15c 節（放在 15b 之後、live 之前）：

```js
console.log('15c. the probe is exposed as a POST route on the /api bridge');
reset();
const routed = provider({ key: 'tvly-k' });
check('one route was registered', routes.length === 1, `(got ${routes.length})`);
check('the path is namespaced', routes[0].path === '/api/dsh-tavily/probe', `(got ${routes[0].path})`);
check('POST only', JSON.stringify(routes[0].methods) === '["POST"]', `(got ${JSON.stringify(routes[0].methods)})`);
check('the body is buffered by the bridge', routes[0].requestBody === 'buffered');

const post = (body) =>
	new Request('http://127.0.0.1/api/dsh-tavily/probe', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});

reset();
queue = [() => new Response(okBody(1), { status: 200 }), () => new Response(okBody(1), { status: 200 })];
let response = await routes[0].fetch(post({ mode: 'keyless-first' }));
let payload = await response.json();
check('a valid probe answers 200', response.status === 200, `(got ${response.status})`);
check('the report carries two rows', payload.rows?.length === 2, `(got ${JSON.stringify(payload)})`);

reset();
response = await routes[0].fetch(post({ mode: 'nonsense' }));
check('an unknown mode is rejected', response.status === 400, `(got ${response.status})`);
check('and nothing was requested', seen.length === 0, `(got ${seen.length})`);

reset();
response = await routes[0].fetch(post({ keylessCooldownMinutes: 'soon' }));
check('a non-integer cooldown is rejected', response.status === 400, `(got ${response.status})`);

reset();
response = await routes[0].fetch(post('{not json'));
check('unparseable JSON is rejected', response.status === 400, `(got ${response.status})`);

reset();
response = await routes[0].fetch(post({ mode: 'key-only', baseURL: 'https://evil.example' }));
check('a smuggled baseURL is ignored, not accepted', response.status === 400 || seen.every((request) => request.url.includes('api.tavily.com')), `(got ${response.status})`);

reset();
response = await routes[0].fetch(new Request('http://127.0.0.1/api/dsh-tavily/probe', { method: 'GET' }));
check('a GET is refused', response.status === 405, `(got ${response.status})`);

// a deployment without the connection service simply has no route
reset();
const bare = [];
const bareCtx = {
	web: { registerSearchProvider: (instance) => bare.push(instance) },
	get: () => undefined,
	inject: () => {},
	effect: () => {}
};
mod.apply(bareCtx, { apiKeyEnv: 'TAVILY_API_KEY' });
check('the provider still mounts without a connection service', bare.length === 1, `(got ${bare.length})`);
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `node test/provider.test.mjs`
Expected: FAIL — `routes[0] is undefined`

- [ ] **Step 3: 實作**

在 `index.js` 的模組層加入：

```js
/** The JSON body a probe answered with, and the status it belongs to. */
function jsonResponse(status, payload) {
	return new Response(JSON.stringify(payload), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
	});
}

/**
 * Read a probe's request body. `undefined` means "reject this request": the body
 * is too large or is not a JSON object, and the route answers 400 without
 * touching Tavily or the credential store.
 *
 * @param request - the route's Fetch request.
 * @returns the parsed object, or `undefined`.
 */
async function readProbeBody(request) {
	const text = await request.text();
	if (text.length > PROBE_BODY_LIMIT) return undefined;
	if (text.trim().length === 0) return {};
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		return undefined;
	}
	return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : undefined;
}

/**
 * Validate the three draft values the card may send. Only these three are
 * accepted: `baseURL`, `apiKey` and `apiKeyEnv` decide where a key is sent, so
 * they stay out of a browser-reachable surface.
 *
 * @param body - the parsed request body.
 * @returns the accepted overrides, or `undefined` when a value is unacceptable.
 */
function probeOverrides(body) {
	const overrides = {};
	if (body.provider !== undefined) {
		if (!PROVIDER_VALUES.includes(body.provider)) return undefined;
		overrides.provider = body.provider;
	}
	if (body.mode !== undefined) {
		if (!MODE_VALUES.includes(body.mode)) return undefined;
		overrides.mode = body.mode;
	}
	if (body.keylessCooldownMinutes !== undefined) {
		if (!Number.isInteger(body.keylessCooldownMinutes) || body.keylessCooldownMinutes < 0) return undefined;
		overrides.keylessCooldownMinutes = body.keylessCooldownMinutes;
	}
	return overrides;
}

/**
 * The Fetch handler behind the card's test button.
 *
 * @param provider - the search provider whose `probe()` owns the logic.
 * @param request - the route's Fetch request.
 * @returns the report, or the contract error that rejected the request.
 */
async function probeResponse(provider, request) {
	if (request.method !== 'POST') return jsonResponse(405, { ok: false, code: 'method' });
	const body = await readProbeBody(request);
	if (body === undefined) return jsonResponse(400, { ok: false, code: 'invalid' });
	const overrides = probeOverrides(body);
	if (overrides === undefined) return jsonResponse(400, { ok: false, code: 'invalid' });
	try {
		return jsonResponse(200, await provider.probe(overrides, request.signal));
	} catch (error) {
		return jsonResponse(200, { ok: false, backend: TAVILY_PROVIDER_ID, primary: TAVILY_PROVIDER_ID, rows: [], detail: String(error?.message ?? error) });
	}
}
```

把 `apply()` 改成先建 provider、再分別註冊：

```js
function apply(ctx, config) {
	let current = () => config;
	ctx.inject(['settings'], (settingsCtx) => {
		settingsCtx.settings.installSection(ctx, SETTINGS_NAMESPACE, Config, config, {
			setSource: (source) => {
				current = source;
			},
			onChange: () => {}
		});
	});
	const provider = new TavilySearchProvider(() => resolveOptions(ctx, current()), deepSeekBackend(ctx));
	ctx.web.registerSearchProvider(provider);
	// The card's test button reaches the host through the `/api` bridge, which
	// already carries the Host/Origin fence and browser authentication. A
	// deployment without that bridge keeps the provider and loses only the button.
	ctx.inject(['connection'], (connectionCtx) => {
		const connection = connectionCtx.get('connection');
		connection?.fetch?.register({
			path: PROBE_PATH,
			methods: ['POST'],
			requestBody: 'buffered',
			fetch: (request) => probeResponse(provider, request)
		});
	});
}
```

並在檔尾 export 清單加入 `PROBE_PATH`。

- [ ] **Step 4: 執行測試確認通過**

Run: `node test/provider.test.mjs`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add index.js test/provider.test.mjs
git commit -m "feat: expose the probe on the /api bridge"
```

---

### Task 3: client 測試 harness 升級（可重繪的 hook runtime）

**Files:**
- Test: `test/client.test.mjs`

**Interfaces:**
- Consumes: 既有的 `entry.factory(require)`、`react` stub、`jsxRuntime` stub。
- Produces: `createHarness(componentFactory)` → `{ render, rerender, click, change, hooks }`，供 Task 4 使用。

- [ ] **Step 1: 寫失敗的測試**

在 `test/client.test.mjs` 的第 1 節之前加入 harness，並在第 2 節之後新增第 2b 節：

```js
/**
 * A hook runtime small enough to drive a card: one slot per hook call in call
 * order, a real setter, and an explicit `rerender`. React's scheduler is not
 * needed to assert that a click changed what the card renders.
 */
function createHarness(component, props) {
	const states = [];
	const effects = [];
	let cursor = 0;
	const render = () => {
		cursor = 0;
		const tree = component(props);
		while (effects.length < cursor) break;
		return tree;
	};
	const react = {
		useState: (initial) => {
			const slot = cursor++;
			if (!(slot in states)) states[slot] = typeof initial === 'function' ? initial() : initial;
			const set = (next) => {
				const value = typeof next === 'function' ? next(states[slot]) : next;
				if (!Object.is(value, states[slot])) states[slot] = value;
			};
			return [states[slot], set];
		},
		useEffect: (body) => {
			const slot = cursor++;
			if (effects[slot] === undefined) effects[slot] = body;
		},
		useId: () => 'test-id',
		useRef: (value) => ({ current: value })
	};
	return { react, render, setter: () => {} };
}
```

（`react` 目前的 stub 是模組層常數；把 `const react = {…}` 換成 `let react = {…}`，讓 harness 可以替換它，並保留原 stub 作為預設。）

```js
console.log('2b. the hook harness drives a rerender');
let renders = 0;
const probeComponent = () => {
	const [count, setCount] = react.useState(0);
	renders += 1;
	return { type: 'button', props: { onClick: () => setCount(count + 1), children: String(count) } };
};
const harness = createHarness(probeComponent);
react = harness.react;
let tree = harness.render();
check('the first render shows the initial state', tree.props.children === '0', `(got ${tree.props.children})`);
tree.props.onClick();
tree = harness.render();
check('a state write is visible on the next render', tree.props.children === '1', `(got ${tree.props.children})`);
check('the component rendered twice', renders === 2, `(got ${renders})`);
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `node test/client.test.mjs`
Expected: FAIL — `createHarness is not defined`

- [ ] **Step 3: 實作**

依 Step 1 的內容加入 harness；`useEffect` 只需在第一次渲染時排入（此卡片的 effect 只訂閱一次）。

- [ ] **Step 4: 執行測試確認通過**

Run: `node test/client.test.mjs`
Expected: PASS（原有 38 項 + 新增 3 項）

- [ ] **Step 5: 提交**

```bash
git add test/client.test.mjs
git commit -m "test: drive card state with a small hook harness"
```

---

### Task 4: 卡片的測試按鈕與結果列

**Files:**
- Modify: `client.js`（CSS、`PROBE_PATH`、`PROBE_STALE_FIELDS`、卡片狀態、footer 按鈕、結果區、三本字典）
- Test: `test/client.test.mjs`（新增第 8 節）

**Interfaces:**
- Consumes: Task 2 的 `POST /api/dsh-tavily/probe`；Task 3 的 harness。
- Produces: 卡片狀態 `probe`（`null` | `{ unavailable: true }` | `{ failed: true, detail? }` | `{ report }`）、`probing` 布林、匯出的 `PROBE_STALE_FIELDS`。

- [ ] **Step 1: 寫失敗的測試**

在 `test/client.test.mjs` 末端新增第 8 節：

```js
console.log('8. the test button probes both tiers');
const probeScopes = [];
globalThis.fetch = async (url, init) => {
	probeScopes.push({ url: String(url), init });
	return new Response(JSON.stringify({ ok: false, backend: 'tavily', primary: 'keyless', rows: [
		{ tier: 'keyless', state: 'refused', code: 'rate_limited', status: 429 },
		{ tier: 'key', state: 'ok' }
	], cooldown: { started: true, minutes: 10 } }), { status: 200, headers: { 'content-type': 'application/json' } });
};
```

接著以 harness 渲染卡片、展開、按下測試鈕，斷言：

- POST 打到 `/api/dsh-tavily/probe`，body 帶 `provider` / `mode` / `keylessCooldownMinutes`；
- 樹中出現兩個結果列與 `rate_limited` 的在地化文案；
- 呼叫 `change('mode', …)` 後結果被清掉；呼叫 `change('keylessCooldownMinutes', …)` 後仍在；
- 三本字典都含每一個 state / code 文案。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node test/client.test.mjs`
Expected: FAIL — 找不 `tk_probeBtn`

- [ ] **Step 3: 實作**

在 `client.js` 常數區加入：

```js
		/** Must match the path the Host half registers on the /api bridge. */
		const PROBE_PATH = '/api/dsh-tavily/probe';
		/** Editing either field invalidates a probe result; nothing else does. */
		const PROBE_STALE_FIELDS = ['provider', 'mode'];
```

CSS 追加（只用既有 token）：

```js
			'.tk_probe{display:flex;flex-direction:column;gap:6px;padding:12px 0;border-top:1px solid var(--dsw-alias-border-l2)}',
			'.tk_probeRow{display:flex;align-items:baseline;gap:8px;font-size:12px;line-height:1.5}',
			'.tk_probeTier{min-width:88px;color:var(--dsw-alias-label-secondary)}',
			'.tk_probeOk{color:var(--dsw-alias-label-primary)}',
			'.tk_probeBad{color:var(--dsw-alias-label-error)}',
			'.tk_probeNote{color:var(--dsw-alias-label-tertiary)}',
```

卡片狀態與行為：

```js
				const [probe, setProbe] = react.useState(null);
				const [probing, setProbing] = react.useState(false);
```

`change()` 內、`setEdits` 之後：

```js
					if (PROBE_STALE_FIELDS.includes(field)) setProbe(null);
```

```js
				const runProbe = async () => {
					setProbing(true);
					setProbe(null);
					try {
						const response = await fetch(PROBE_PATH, {
							method: 'POST',
							headers: { 'content-type': 'application/json' },
							cache: 'no-store',
							body: JSON.stringify({
								provider: value.provider,
								mode: value.mode,
								keylessCooldownMinutes: value.keylessCooldownMinutes
							})
						});
						if (response.status === 404 || response.status === 405) {
							setProbe({ unavailable: true });
							return;
						}
						const report = await response.json();
						setProbe(report !== null && typeof report === 'object' && Array.isArray(report.rows) ? { report } : { failed: true });
					} catch (error) {
						setProbe({ failed: true, detail: String(error?.message ?? error) });
					} finally {
						setProbing(false);
					}
				};
```

結果區（放在 footer 之前）與 footer 按鈕，文案鍵：`probe`、`probing`、`probeUnavailable`、`probeFailed`、
`probeTier.keyless`、`probeTier.key`、`probeTier.deepseek-official`、`probeState.ok`、`probeState.refused`、
`probeState.missing`、`probeState.skipped`、`probeState.error`、`probeReason.mode`、`probeReason.cooldown`、
`probeCode.invalid_key`、`probeCode.keyless_refused`、`probeCode.rate_limited`、`probeCode.no_results`、
`probeCode.unreachable`、`probeCode.timeout`、`probeCode.credential_missing`、`probeCode.credential_failed`、
`probeCode.bad_base`、`probeCooldownStarted`、`probeCooldownActive`、`probeFallback`。三本字典都要補齊。

在 `exports` 上加 `exports.PROBE_STALE_FIELDS = PROBE_STALE_FIELDS;`。

- [ ] **Step 4: 執行測試確認通過**

Run: `npm test`
Expected: PASS（provider 與 client 兩套皆綠）

- [ ] **Step 5: 提交**

```bash
git add client.js test/client.test.mjs
git commit -m "feat: test the connection from the settings card"
```

---

### Task 5: 文件與版本

**Files:**
- Modify: `README.md`、`package.json`、`docs/missing-features.md`
- Test: `npm test`

**Interfaces:** 無新介面。

- [ ] **Step 1: 更新 README**

- 新增 `## Testing the connection` 章節：按鈕位置、兩列語意、`keyless-only` / `key-only` 會跳過哪一層、
  keyless 被拒會**啟動真實冷卻**、選 `deepseek-official` 時測的是內建後端且會花一次模型 turn。
- 改寫 Caveats 內「The card covers `provider`, `language`, `mode` and the cooldown. … there is no "test
  this key" button.」這句 —— 它已不成立。
- 在 Configuration 表格的說明段落補上「此部署沒有 connection 服務時不會有測試通道」。

- [ ] **Step 2: 版本**

`package.json` 的 `version` 改成 `0.3.0`。

- [ ] **Step 3: 缺口清單**

`docs/missing-features.md` 的 G22 標記為已完成，並在優先序表更新狀態。

- [ ] **Step 4: 全套測試**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add README.md package.json docs/missing-features.md
git commit -m "docs: document the connection test and release 0.3.0"
```

---

## Self-Review

**Spec coverage：** 決策 1（兩層分別測）→ Task 1；決策 2（mode 跳過）→ Task 1 的 mode 矩陣測試；決策 3（冷卻）→ Task 1；
決策 4（內建後端）→ Task 1 Step 3 的 `probeShippedBackend` 與 15b 測試；決策 5（`connection.fetch`）→ Task 2；
決策 6（結果壽命）→ Task 4；決策 7（吃 draft）→ Task 2 的 `probeOverrides` 與 Task 4 的 body。
逾時 → Task 1 的 `withinDeadline` 與 `timeout` 測試；i18n → Task 4；文件與版本 → Task 5。
規格中「非 POST → 405」由 handler 自查（橋不會把非 POST 送進來），測試以直接呼叫 handler 驗證。

**Placeholder scan：** 無 TBD／TODO；每個程式碼步驟都含實際內容。Task 4 的結果列 JSX 以「文案鍵清單 + 行為描述」
交代而非貼出完整 JSX，因為它由 Task 3 的 harness 與 Task 4 的斷言共同界定；實作者需依既有 footer 的 JSX 風格撰寫。

**Type consistency：** `probe(overrides, signal)`、`ProbeReport`、`ProbeRow`、`PROBE_PATH`、`PROBE_STALE_FIELDS`
在 Task 1／2／4 之間名稱一致；`attempt()` 新增的 `status` 只在 `probeTier` 使用。

**已知風險：** `AbortSignal.any` 需要 Node ≥20.3（本套件 `engines` 為 `^22.19 || >=24`，安全）；
`connection.fetch.register` 的路徑文法要求每個 segment 符合 `[A-Za-z0-9_$.-]+`，`/api/dsh-tavily/probe` 兩段皆符合。
