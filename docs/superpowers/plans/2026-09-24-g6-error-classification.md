# G6 型別化錯誤分類 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `@0x427567/dsh-tavily` 的搜尋失敗從「一律 `WEB_PROVIDER_ERROR`」變成可區分的型別化錯誤（432/433 配額、429 限流、401/403 金鑰/免金鑰拒絕、5xx 上游、網路不可達），並在訊息與探針行附上處置提示。

**Architecture:** 單一分類函式 `classifyFailure(tier, status)` 取代現有的 `failureCode()`，回傳 `{ condition, code }`；`attempt()` 的 HTTP 失敗與網路失敗改用分類出的 code；訊息字典加 `actions` 子表（三語），`httpFailed` / `requestFailed` 在句尾附處置；探針行條件與 client 字典同步加 `quota_exceeded` / `upstream_error`。行為（`refused` 旗標、冷卻、重試、逾時）完全不變。

**Tech Stack:** 純 Node.js（ESM，無 build step、無新增相依）；`@deepseek-ai/dsh-web` 的 `WebError(message, code, { cause })`；自製測試腳本（`node test/*.test.mjs`，`check()` 計數）。

**Spec:** `docs/superpowers/specs/2026-09-24-g6-error-classification-design.md`（本計畫的每個決定都來自它）

## Global Constraints

- **行為不變**：`refused` 旗標維持 `status === 401 || status === 403 || status === 429`；冷卻、回落、重試、`WEB_SEARCH_TIMEOUT` 邏輯一律不碰。keyless 層 432/433 **不回落**（只發 1 個請求、直接 throw）。
- 新 code 一律 `WEB_SEARCH_*` 前綴：`WEB_SEARCH_QUOTA_EXCEEDED`、`WEB_SEARCH_RATE_LIMITED`、`WEB_SEARCH_INVALID_KEY`、`WEB_SEARCH_KEYLESS_REFUSED`、`WEB_SEARCH_UPSTREAM_ERROR`、`WEB_SEARCH_UNREACHABLE`。
- 其他 4xx（400/404/422…）維持 `WEB_PROVIDER_ERROR`；parse 失敗維持 `WEB_PROVIDER_ERROR`。
- **不得修改任何現有測試斷言**——實作後全部既有測試必須保持綠（已逐一核過：訊息斷言都是 `includes()`，唯一釘 code 的是 400→`WEB_PROVIDER_ERROR` 與探針 429 行，均保留）。
- 所有新字串必須在 `zh`（簡中）、`zh-Hant`（繁中）、`en` 三語字典都存在且非空（client 測試 9 會驗收）。
- 無新增 dependency；無 build step；Node ≥ 22（`engines` 現狀）。
- 測試執行方式：`npm test`（= `node test/provider.test.mjs && node test/client.test.mjs`）。provider 測試可單跑：`node test/provider.test.mjs`。
- 提交訊息用英文、conventional commits（本 repo 慣例：`feat: ...` / `docs: ...`）。

## File Structure

| 檔案 | 責任（本次改動） |
| --- | --- |
| `index.js` | 6 個新 code 常數（~line 79）；`classifyFailure()` 取代 `failureCode()`（~line 436-441）；`MESSAGES` 三語加 `actions` 子表（~line 137-204）；`httpFailed` / `requestFailed` 加 action 參數；`attempt()` 三個失敗點改用分類 code（~line 637-689）；`probeTier()` 行條件改用 `classifyFailure(...).condition`（~line 797-824） |
| `client.js` | 三語 `DICTS` 各加 `probeCode.quota_exceeded` / `probeCode.upstream_error`（en ~line 591、zh ~line 667、zh-Hant ~line 740） |
| `test/provider.test.mjs` | 新增 section 15j（型別化 code）、15k（處置提示）；插入位置：line 780（`15i` 結尾）之後、line 781（live test 區塊）之前 |
| `test/client.test.mjs` | `probeKeys` 清單（~line 350）加 2 鍵 |
| `README.md` | 新 section「Error classification」，插在 line 228（`What you see when it falls back` 結尾）與 line 229（`## Switching providers`）之間 |
| `docs/missing-features.md` | G6 標記完成 |
| `docs/comparison-vs-other-plugins.md` | appendix 加一句 tarball 重新 pack |
| `0x427567-dsh-tavily-0.3.0.tgz` | `npm pack` 重新產生（內容含 G6） |

---

### Task 1: `classifyFailure()` 與 server 端 code 分發

**Files:**
- Modify: `index.js:79`（常數區）、`index.js:436-441`（`failureCode`）、`index.js:637-689`（`attempt()`）
- Test: `test/provider.test.mjs`（新增 section 15j，插在 line 780 之後、line 781 之前）

**Interfaces:**
- Produces:
  - 常數 `SEARCH_QUOTA_CODE = 'WEB_SEARCH_QUOTA_EXCEEDED'`、`SEARCH_RATE_LIMITED_CODE = 'WEB_SEARCH_RATE_LIMITED'`、`SEARCH_INVALID_KEY_CODE = 'WEB_SEARCH_INVALID_KEY'`、`SEARCH_KEYLESS_REFUSED_CODE = 'WEB_SEARCH_KEYLESS_REFUSED'`、`SEARCH_UPSTREAM_CODE = 'WEB_SEARCH_UPSTREAM_ERROR'`、`SEARCH_UNREACHABLE_CODE = 'WEB_SEARCH_UNREACHABLE'`（module 頂層）
  - `function classifyFailure(tier, status)`，`tier ∈ 'keyless' | 'key'`，`status` 為 HTTP 整數或 `undefined`；回傳 `{ condition: string, code: string }`（Task 2 會用到 `.condition`）
- Consumes: 無（只依賴既有 `WebError` import）

分類契約（與 spec 表一致）：

| tier | status | condition | code |
| --- | --- | --- | --- |
| 任一 | 429 | `rate_limited` | `WEB_SEARCH_RATE_LIMITED` |
| key | 432, 433 | `quota_exceeded` | `WEB_SEARCH_QUOTA_EXCEEDED` |
| keyless | 432, 433 | `keyless_refused` | `WEB_SEARCH_KEYLESS_REFUSED` |
| key | 401, 403 | `invalid_key` | `WEB_SEARCH_INVALID_KEY` |
| keyless | 401, 403 | `keyless_refused` | `WEB_SEARCH_KEYLESS_REFUSED` |
| 任一 | undefined | `unreachable` | `WEB_SEARCH_UNREACHABLE` |
| 任一 | 500-599 | `upstream_error` | `WEB_SEARCH_UPSTREAM_ERROR` |
| 任一 | 其他 | `no_results` | `WEB_PROVIDER_ERROR` |

- [ ] **Step 1: 寫失敗測試（section 15j）**

在 `test/provider.test.mjs` 的 line 780 之後（`15i` 區塊結尾）、line 781 的 `if (process.env.TAVILY_LIVE_TEST !== '1')` 之前，插入：

```js
console.log('15j. failures carry typed codes');
const failCode = async (respond, options) => {
	reset();
	queue = [respond];
	try {
		await provider(options).search({ query: 'q' });
		return undefined;
	} catch (error) {
		return error;
	}
};
let quota = await failCode(() => new Response(JSON.stringify({ detail: 'insufficient balance' }), { status: 432 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('432 on the key tier is a quota error', quota?.code === 'WEB_SEARCH_QUOTA_EXCEEDED', `(code=${quota?.code})`);
quota = await failCode(() => new Response('nope', { status: 433 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('433 on the key tier is a quota error too', quota?.code === 'WEB_SEARCH_QUOTA_EXCEEDED', `(code=${quota?.code})`);
let limitedKey = await failCode(() => new Response('slow down', { status: 429 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('429 on the key tier is rate limited', limitedKey?.code === 'WEB_SEARCH_RATE_LIMITED', `(code=${limitedKey?.code})`);
let rejectedKey = await failCode(() => new Response('nope', { status: 401 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('401 on the key tier names an invalid key', rejectedKey?.code === 'WEB_SEARCH_INVALID_KEY', `(code=${rejectedKey?.code})`);
rejectedKey = await failCode(() => new Response('nope', { status: 403 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('403 on the key tier names an invalid key too', rejectedKey?.code === 'WEB_SEARCH_INVALID_KEY', `(code=${rejectedKey?.code})`);
let keyless401 = await failCode(() => new Response('nope', { status: 401 }), { key: 'tvly-k', config: { mode: 'keyless-only' } });
check('401 on the keyless tier is a keyless refusal', keyless401?.code === 'WEB_SEARCH_KEYLESS_REFUSED', `(code=${keyless401?.code})`);
let keyless432 = await failCode(() => new Response('nope', { status: 432 }), { key: 'tvly-k', config: { mode: 'keyless-only' } });
check('432 on the keyless tier is a keyless refusal too', keyless432?.code === 'WEB_SEARCH_KEYLESS_REFUSED', `(code=${keyless432?.code})`);
let upstream = await failCode(() => new Response(JSON.stringify({ error: { message: 'nope' } }), { status: 500 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('500 is an upstream error', upstream?.code === 'WEB_SEARCH_UPSTREAM_ERROR', `(code=${upstream?.code})`);
upstream = await failCode(() => new Response('nope', { status: 503 }), { key: 'tvly-k', config: { mode: 'key-only' } });
check('503 is an upstream error too', upstream?.code === 'WEB_SEARCH_UPSTREAM_ERROR', `(code=${upstream?.code})`);
let down = await failCode(() => {
	throw new TypeError('fetch failed');
}, { key: 'tvly-k', config: { mode: 'key-only' } });
check('a network failure is unreachable', down?.code === 'WEB_SEARCH_UNREACHABLE', `(code=${down?.code})`);
// Corner case pinned at the search level: a keyless 432 throws instead of
// falling back, because `refused` still means 401/403/429 (G2 owns that change).
reset();
queue = [() => new Response('nope', { status: 432 })];
let corner;
try {
	await provider({ key: 'tvly-k' }).search({ query: 'q' });
} catch (error) {
	corner = error;
}
check('a keyless 432 throws without falling back to the key', corner?.code === 'WEB_SEARCH_KEYLESS_REFUSED' && seen.length === 1, `(code=${corner?.code}, requests=${seen.length})`);
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `node test/provider.test.mjs`
Expected: 15j 的 11 條新斷言 FAIL（目前這些 code 都是 `WEB_PROVIDER_ERROR`），既有斷言全綠；尾行 `N passed, 11 failed`，exit code 1。

- [ ] **Step 3: 實作**

`index.js` line 79 附近（`SEARCH_TIMEOUT_CODE` 之後）加：

```js
const SEARCH_QUOTA_CODE = 'WEB_SEARCH_QUOTA_EXCEEDED';
const SEARCH_RATE_LIMITED_CODE = 'WEB_SEARCH_RATE_LIMITED';
const SEARCH_INVALID_KEY_CODE = 'WEB_SEARCH_INVALID_KEY';
const SEARCH_KEYLESS_REFUSED_CODE = 'WEB_SEARCH_KEYLESS_REFUSED';
const SEARCH_UPSTREAM_CODE = 'WEB_SEARCH_UPSTREAM_ERROR';
const SEARCH_UNREACHABLE_CODE = 'WEB_SEARCH_UNREACHABLE';
```

把 `failureCode`（line 436-441，含其 JSDoc 一起換）換成：

```js
/**
 * What a failed attempt means, by which tier sent it and what it answered.
 * `condition` is the human label the message and the probe row share; `code`
 * is the WebError code a caller can switch on. A keyless 432/433 reads as the
 * tier refusing — there is no keyless account to top up — while a key tier
 * 432/433 is a billing problem on the caller's own plan.
 *
 * @param tier - which tier the failure came from.
 * @param status - the HTTP status, when the attempt reached the server.
 * @returns {{ condition: string, code: string }}
 */
function classifyFailure(tier, status) {
	if (status === 429) return { condition: 'rate_limited', code: SEARCH_RATE_LIMITED_CODE };
	if (status === 432 || status === 433) {
		return tier === 'keyless'
			? { condition: 'keyless_refused', code: SEARCH_KEYLESS_REFUSED_CODE }
			: { condition: 'quota_exceeded', code: SEARCH_QUOTA_CODE };
	}
	if (status === 401 || status === 403) {
		return tier === 'keyless'
			? { condition: 'keyless_refused', code: SEARCH_KEYLESS_REFUSED_CODE }
			: { condition: 'invalid_key', code: SEARCH_INVALID_KEY_CODE };
	}
	if (status === undefined) return { condition: 'unreachable', code: SEARCH_UNREACHABLE_CODE };
	if (status >= 500 && status <= 599) return { condition: 'upstream_error', code: SEARCH_UPSTREAM_CODE };
	return { condition: 'no_results', code: 'WEB_PROVIDER_ERROR' };
}
```

`attempt()` 的 HTTP 失敗分支（現 line 665-675）改為：

```js
		if (!response.ok) {
			const detail = await readFailureDetail(response);
			const copy = messages(options);
			const { condition, code } = classifyFailure(apiKey === undefined ? 'keyless' : 'key', response.status);
			return {
				ok: false,
				refused: response.status === 401 || response.status === 403 || response.status === 429,
				status: response.status,
				error: new WebError(copy.httpFailed(response.status, condition, detail, endpoint), code)
			};
		}
```

`attempt()` 的 fetch throw 分支（現 line 661-664）改為：

```js
		} catch (error) {
			if (signal?.aborted === true || isAbortError(error)) throw searchAborted(options, error);
			throw new WebError(messages(options).requestFailed(endpoint, error), SEARCH_UNREACHABLE_CODE, { cause: error });
		}
```

`probeTier()`（line 817）**先不動**（仍呼叫 `failureCode`）——Task 2 會切過來，所以 `failureCode` 目前保留。

- [ ] **Step 4: 跑測試確認全綠**

Run: `npm test`
Expected: provider 全部 PASS（含 15j 的 11 條新斷言與既有 175 條），client 78 條不受影響；尾行 `0 failed`，exit code 0。

- [ ] **Step 5: Commit**

```bash
git add index.js test/provider.test.mjs
git commit -m "feat: type search failures into WEB_SEARCH_* codes"
```

---

### Task 2: 新條件標籤（server `conditions`）+ 探針行驗證 + client 三語字典

> Task 1 實際執行紀實：`failureCode` 已刪除、`probeTier()` 已改用
> `classifyFailure(tier, status).condition`（因 `failureCode` 被移除，此呼叫點隨 Task 1 一併遷移）。
> 但 `conditions` 子表還沒有 `quota_exceeded` / `upstream_error` 條目，所以 432/5xx 的
> 訊息目前**沒有**條件標籤——本 task 補上（spec 的訊息範例「（HTTP 432，餘額不足）」要靠它）。
> 另：所有傳給 `httpFailed` 的條件標籤一律用 `copy.conditions?.[condition]`（本地化標籤，
> 找不到時為 `undefined` → 不顯示），**不可**把 raw key 傳進去——那會打爆既有 4 條
> 訊息斷言（`test/provider.test.mjs` 的 `rate limited` / `the key was rejected` /
> `keyless tier refused` / `被限流`）。

**Files:**
- Modify: `index.js`（`MESSAGES` 三語的 `conditions` 子表）
- Modify: `client.js`（三語 `DICTS`：en ~line 595、zh ~line 671、zh-Hant ~line 744，各在 `probeCode.unreachable` 行後插入）
- Test: `test/provider.test.mjs`（15j 補 2 條探針斷言 + 2 條訊息標籤斷言）、`test/client.test.mjs`（`probeKeys` ~line 350 補 2 鍵）

**Interfaces:**
- Consumes: `classifyFailure(tier, status).condition`（Task 1 產出）
- Produces: 探針行 `code` 欄出現 `quota_exceeded` / `upstream_error`（值已可用，本 task 加測試釘死）；server 訊息與 client 卡片都能讀出新標籤；client 三語字典含 `probeCode.quota_exceeded` / `probeCode.upstream_error`

新條件標籤（server `conditions` 與 client `probeCode` 各自一份，措辭可略不同）：

| key | zh | zh-Hant | en |
| --- | --- | --- | --- |
| `quota_exceeded` | 余额不足 | 餘額不足 | quota exceeded |
| `upstream_error` | Tavily 暂时不可用 | Tavily 暫時不可用 | Tavily is temporarily unavailable |

- [ ] **Step 1: 寫失敗測試**

`test/provider.test.mjs`，接在 15j 區塊最後（corner case 斷言之後）插入：

```js
// The probe row says what the status means, in the card's own labels.
reset();
queue = [() => new Response(JSON.stringify({ detail: 'insufficient balance' }), { status: 432 })];
let quotaProbe = await provider({ key: 'tvly-k', config: { mode: 'key-only' } }).probe({});
check('the probe row for 432 says quota_exceeded', quotaProbe.rows[1].code === 'quota_exceeded', `(got ${JSON.stringify(quotaProbe.rows[1])})`);
reset();
queue = [() => new Response(JSON.stringify({ error: { message: 'nope' } }), { status: 500 })];
let upstreamProbe = await provider({ key: 'tvly-k', config: { mode: 'key-only' } }).probe({});
check('the probe row for 500 says upstream_error', upstreamProbe.rows[1].code === 'upstream_error', `(got ${JSON.stringify(upstreamProbe.rows[1])})`);
const quotaLabel = await failureMessage(() => new Response('nope', { status: 432 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
check('a 432 names its condition in the message', quotaLabel.includes('(quota exceeded)'), `(got ${quotaLabel})`);
const upstreamHant = await failureMessage(() => new Response('nope', { status: 500 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'zh-Hant' });
check('and zh-Hant names upstream failures too', upstreamHant.includes('暫時不可用'), `(got ${upstreamHant})`);
```

（`key-only` 模式 rows[0] 是 skipped 的 keyless 行、rows[1] 是 key 行；`failureMessage` 是 test 檔既有的 helper，~line 618-626。）

`test/client.test.mjs` line 350-352 的 `probeKeys` 清單，把

```js
	'probeCode.invalid_key', 'probeCode.keyless_refused', 'probeCode.rate_limited', 'probeCode.no_results',
	'probeCode.unreachable', 'probeCode.timeout', 'probeCode.credential_missing', 'probeCode.credential_failed',
	'probeCode.bad_base', 'probeCode.provider_error',
```

改為

```js
	'probeCode.invalid_key', 'probeCode.keyless_refused', 'probeCode.rate_limited', 'probeCode.no_results',
	'probeCode.upstream_error', 'probeCode.quota_exceeded', 'probeCode.unreachable', 'probeCode.timeout',
	'probeCode.credential_missing', 'probeCode.credential_failed', 'probeCode.bad_base', 'probeCode.provider_error',
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `node test/provider.test.mjs && node test/client.test.mjs`
Expected: 2 條訊息標籤斷言 FAIL（`conditions` 還沒有新條目）+ client 的 3 條語言斷言 FAIL（缺 2 鍵）；2 條探針行斷言已綠（Task 1 已切過來）；其餘全綠。

- [ ] **Step 3: 實作**

`index.js`：三語 `MESSAGES` 的 `conditions` 子表各加 2 鍵（插在各語 `no_results` 行附近，順序不影響）：

zh：

```js
			quota_exceeded: '余额不足',
			upstream_error: 'Tavily 暂时不可用',
```

zh-Hant：

```js
			quota_exceeded: '餘額不足',
			upstream_error: 'Tavily 暫時不可用',
```

en：

```js
			quota_exceeded: 'quota exceeded',
			upstream_error: 'Tavily is temporarily unavailable',
```

`client.js` 三語各加 2 鍵（插在各語 `probeCode.unreachable` 行之後）：

en（~line 595）：

```js
			'probeCode.quota_exceeded': 'Quota exceeded',
			'probeCode.upstream_error': 'Tavily is temporarily unavailable',
```

zh（~line 671）：

```js
			'probeCode.quota_exceeded': '余额不足',
			'probeCode.upstream_error': 'Tavily 暂时不可用',
```

zh-Hant（~line 744）：

```js
			'probeCode.quota_exceeded': '餘額不足',
			'probeCode.upstream_error': 'Tavily 暫時不可用',
```

- [ ] **Step 4: 跑測試確認全綠**

Run: `npm test`
Expected: 全部 PASS，exit code 0。

- [ ] **Step 5: Commit**

```bash
git add index.js client.js test/provider.test.mjs test/client.test.mjs
git commit -m "feat: name quota and upstream failures in the probe row"
```

---

### Task 3: 處置提示（三語 `actions` + 訊息句尾附帶）

**Files:**
- Modify: `index.js:137-204`（`MESSAGES` 三語）、`index.js` `attempt()` 的兩個 WebError 呼叫點
- Test: `test/provider.test.mjs`（新增 section 15k，插在 15j 之後、live 區塊之前）

**Interfaces:**
- Produces: `httpFailed(status, condition, detail, endpoint, action)` 與 `requestFailed(endpoint, error, action)`——多一個 `action` 參數（字串，空串 = 不附）；每語字典多一個 `actions` 子表（6 鍵）
- Consumes: `classifyFailure`（Task 1）

`actions` 子表內容（每語各自一份，放進該語的字典物件裡）：

```js
		actions: {
			quota_exceeded: '金鑰餘額不足或配額已用盡——請充值或檢查方案。',
			rate_limited: '已達限流——稍後重試。',
			invalid_key: '金鑰被拒絕——請檢查金鑰是否正確有效。',
			upstream_error: 'Tavily 暫時不可用——稍後重試。',
			unreachable: '連不上下游——請檢查網路或端點設定。',
			keyless_refused: '免金鑰額度已用盡——設定 API 金鑰可繼續搜尋。'
		}
```

```js
		actions: {
			quota_exceeded: '密钥余额不足或配额已用尽——请充值或检查方案。',
			rate_limited: '已达限流——稍后重试。',
			invalid_key: '密钥被拒绝——请检查密钥是否正确有效。',
			upstream_error: 'Tavily 暂时不可用——稍后重试。',
			unreachable: '连不上下游——请检查网络或端点设置。',
			keyless_refused: '免密钥额度已用尽——设置 API 密钥可继续搜索。'
		}
```

```js
		actions: {
			quota_exceeded: 'Top up the key or check its plan.',
			rate_limited: 'Retry later.',
			invalid_key: 'Check that the key is correct and valid.',
			upstream_error: 'Tavily is temporarily unavailable; retry later.',
			unreachable: 'Check the network or endpoint settings.',
			keyless_refused: 'Set an API key to keep searching.'
		}
```

（上順次為 `zh-Hant`、`zh`、`en`——對照 `MESSAGES` 的既有順序 `zh`、`zh-Hant`、`en` 依序放進各語。）

- [ ] **Step 1: 寫失敗測試（section 15k）**

`test/provider.test.mjs`，在 15j 區塊之後插入：

```js
console.log('15k. failure messages say what to do');
const quotaMsg = await failureMessage(() => new Response('nope', { status: 432 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
check('a 432 says to top up or check the plan', quotaMsg.includes('Top up the key or check its plan'), `(got ${quotaMsg})`);
const quotaHant = await failureMessage(() => new Response('nope', { status: 432 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'zh-Hant' });
check('and zh-Hant says so too', quotaHant.includes('請充值或檢查方案'), `(got ${quotaHant})`);
const rateHant = await failureMessage(() => new Response('slow down', { status: 429 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'zh-Hant' });
check('a 429 says to wait', rateHant.includes('稍後重試'), `(got ${rateHant})`);
const downMsg = await failureMessage(() => {
	throw new TypeError('fetch failed');
}, { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
check('a network failure says to check the network', downMsg.includes('Check the network or endpoint settings'), `(got ${downMsg})`);
const plain400 = await failureMessage(() => new Response(JSON.stringify({ detail: 'bad query' }), { status: 400 }), { key: 'tvly-k', config: { mode: 'key-only' }, locale: 'en' });
check('a plain 400 carries no action hint', plain400.endsWith('")'), `(got ${plain400})`);
```

（`failureMessage` 是 test 檔既有的 helper，~line 618-626：跑一次 search、回傳 `error.message` 字串。）

- [ ] **Step 2: 跑測試確認失敗**

Run: `node test/provider.test.mjs`
Expected: 15k 的 5 條 FAIL（訊息現在沒有處置句尾）；其餘全綠。

- [ ] **Step 3: 實作**

`MESSAGES` 三語各加上面的 `actions` 子表。三語的 `httpFailed` 各加第 5 參數 `action`，句尾附帶（各語分隔符不同）：

zh（現 line 141-142）：

```js
		httpFailed: (status, condition, detail, endpoint, action = '') =>
			`Tavily 搜索失败（HTTP ${status}${condition === undefined ? '' : `，${condition}`}）${detail === undefined ? '' : `：${detail}`}（端点 ${JSON.stringify(endpoint)}）${action === '' ? '' : `。${action}`}`,
```

zh-Hant（現 line 163-164）：

```js
		httpFailed: (status, condition, detail, endpoint, action = '') =>
			`Tavily 搜尋失敗（HTTP ${status}${condition === undefined ? '' : `，${condition}`}）${detail === undefined ? '' : `：${detail}`}（端點 ${JSON.stringify(endpoint)}）${action === '' ? '' : `。${action}`}`,
```

en（現 line 185-186）：

```js
		httpFailed: (status, condition, detail, endpoint, action = '') =>
			`Tavily search failed with HTTP ${status}${condition === undefined ? '' : ` (${condition})`}${detail === undefined ? '' : `: ${detail}`} (endpoint ${JSON.stringify(endpoint)})${action === '' ? '' : ` ${action}`}`,
```

三語的 `requestFailed` 各加第 3 參數 `action`，同樣句尾附帶：

```js
		requestFailed: (endpoint, error, action = '') => `Tavily 搜索请求 ${JSON.stringify(endpoint)} 失败：${String(error)}${action === '' ? '' : `。${action}`}`,
```

（zh-Hant / en 同理，用各語現有的句子與分隔符：zh-Hant 用「。」，en 用空格。）

`attempt()` HTTP 分支：Task 1 已接好 `classifyFailure`，本 task 只需在 `httpFailed` 呼叫加第 5 參數。
注意第 2 參數**維持** `copy.conditions?.[condition]`（本地化標籤，Task 1 已如此）——不可傳 raw key：

```js
			error: new WebError(copy.httpFailed(response.status, copy.conditions?.[condition], detail, endpoint, copy.actions?.[condition] ?? ''), code)
```

`attempt()` fetch throw 分支改為：

```js
		} catch (error) {
			if (signal?.aborted === true || isAbortError(error)) throw searchAborted(options, error);
			const copy = messages(options);
			throw new WebError(copy.requestFailed(endpoint, error, copy.actions?.unreachable ?? ''), SEARCH_UNREACHABLE_CODE, { cause: error });
		}
```

- [ ] **Step 4: 跑測試確認全綠**

Run: `npm test`
Expected: 全部 PASS——含既有的 `includes('搜索失败')`、`includes('Tavily search failed with HTTP 400')`、`includes('rate limited')`、`includes('被限流')` 等（處置句尾不影響前綴/中段的 `includes` 斷言），exit code 0。

- [ ] **Step 5: Commit**

```bash
git add index.js test/provider.test.mjs
git commit -m "feat: tell the operator what to do in failure messages"
```

---

### Task 4: 文件、重新 pack、收尾

**Files:**
- Modify: `README.md`（line 228 與 line 229 之間）
- Modify: `docs/missing-features.md`（G6 行與優先序表）
- Modify: `docs/comparison-vs-other-plugins.md`（appendix）
- Regenerate: `0x427567-dsh-tavily-0.3.0.tgz`

**Interfaces:**
- Consumes: Task 1-3 的全部分類表（README 表格直接抄 spec 表）
- Produces: 含 G6 的 0.3.0 tarball

- [ ] **Step 1: README 加「Error classification」section**

`README.md` 的 line 228（`## What you see when it falls back` 區塊結尾）與 line 229（`## Switching providers`）之間插入：

```markdown
## Error classification

A failed search throws a `WebError` whose `code` tells you what to do, instead
of one generic `WEB_PROVIDER_ERROR`:

| Code | When | What to do |
| --- | --- | --- |
| `WEB_SEARCH_QUOTA_EXCEEDED` | HTTP 432/433 on the key tier | Top up the key or check its plan |
| `WEB_SEARCH_RATE_LIMITED` | HTTP 429 on either tier | Wait a bit and retry |
| `WEB_SEARCH_INVALID_KEY` | HTTP 401/403 on the key tier | Check that the key is correct and valid |
| `WEB_SEARCH_KEYLESS_REFUSED` | the keyless tier refuses (401/403/432/433) | Set an API key to keep searching |
| `WEB_SEARCH_UPSTREAM_ERROR` | HTTP 5xx | Tavily is down for a moment; retry later |
| `WEB_SEARCH_UNREACHABLE` | the request never reached Tavily | Check the network or endpoint settings |
| `WEB_SEARCH_TIMEOUT` | no answer within `searchTimeoutMs` | Lower `maxResults`, or raise the budget |
| `WEB_SEARCH_CREDENTIAL_MISSING` | the mode needs a key and none resolved | Provide the credential (see Credentials) |
| `WEB_PROVIDER_ERROR` | anything else (e.g. a 400, or an unparseable body) | Read the message; it carries Tavily's detail |

The message itself ends with the matching action, in the interface language,
so the operator does not have to map codes by hand.
```

- [ ] **Step 2: `docs/missing-features.md` 標記 G6 完成**

把 G6 行（「**G6** | **錯誤分類／型別化錯誤碼**」開頭那一行）的「誰有」欄保留、說明欄結尾補上「本外掛已完成（0.3.0，未發佈）：六個 `WEB_SEARCH_*` code＋三語處置提示；432/433 不再被誤標為 no_results」；優先序建議表的 `| 3 | **G6 錯誤分類（至少拆出 432/433）** | ... |` 整行改成 `| ~~3~~ | ~~**G6 錯誤分類**~~ **已完成（0.3.0）** | — | 小 |`。

- [ ] **Step 3: `docs/comparison-vs-other-plugins.md` appendix 補一句**

appendix 的「2026-09-24 複掃」段末（`0.2.1 與 0.3.0 兩個本外掛 tarball 已逐一比對功能標記。`）加：

```
0.3.0 tarball 於 G6（型別化錯誤分類）後重新 pack 並複驗功能標記。
```

- [ ] **Step 4: 重新 pack 並複驗 tarball**

```bash
npm pack
```

Expected: 產生 `0x427567-dsh-tavily-0.3.0.tgz`（覆蓋 workspace 的舊 tarball；`npm pack` 會先警告舊檔存在，用 `-f` 或直接確認覆蓋——以實際輸出為準）。

複驗：

```bash
tar -xzf 0x427567-dsh-tavily-0.3.0.tgz -O package/index.js | grep -c "WEB_SEARCH_QUOTA_EXCEEDED\|WEB_SEARCH_RATE_LIMITED\|WEB_SEARCH_INVALID_KEY\|WEB_SEARCH_KEYLESS_REFUSED\|WEB_SEARCH_UPSTREAM_ERROR\|WEB_SEARCH_UNREACHABLE"
```

Expected: ≥ 6（6 個常數定義）；再

```bash
tar -xzf 0x427567-dsh-tavily-0.3.0.tgz -O package/index.js | grep -c "classifyFailure"
```

Expected: ≥ 3（定義 + 2 處呼叫）。

- [ ] **Step 5: 全量測試 + commit**

```bash
npm test
git add README.md docs/missing-features.md docs/comparison-vs-other-plugins.md 0x427567-dsh-tavily-0.3.0.tgz
git commit -m "docs: record G6 completion and repack 0.3.0"
```

Expected: `npm test` 全綠（provider 約 195 條 + client 79 條斷言）；commit 成功。

---

## Self-Review（寫完計畫後對 spec 逐節核過）

1. **Spec 覆蓋**：
   - 分類表 8 列 → Task 1 的 `classifyFailure` 契約表逐列一致，且 15j 測試 11 條覆蓋 7 列（其他 4xx 由既有 test 6 的 400 斷言釘住）✓
   - 處置提示 6 條三語 → Task 3 ✓
   - 探針行 + client 字典 → Task 2 ✓
   - 「不改的部分」清單（refused、冷卻、timeout、status 路由、abort/credential codes）→ Global Constraints + Task 1 實作只碰指定兩處 ✓
   - 測試清單 14 條 → 15j（11）+ 15k（5，含 400 無提示）+ Task 2 探針（2）+ client 字典（1 條循環斷言）✓
   - 文件更新（README 表、G6 標記、tarball 重新 pack、appendix）→ Task 4 ✓
2. **Placeholder 掃描**：無 TBD/TODO；每個 code step 都有完整程式碼。
3. **Type 一致性**：`classifyFailure` 回傳 `{ condition, code }` 在 Task 1 定義、Task 2 用 `.condition`、Task 3 用 `.condition` 與 `copy.actions?.[condition]`——名稱一致；`httpFailed`/`requestFailed` 新簽名在 Task 3 一次定義、一次使用；client 鍵名 `probeCode.quota_exceeded`/`probeCode.upstream_error` 在 Task 2 兩邊（index 行值 + client 字典 + 測試清單）拼寫一致。