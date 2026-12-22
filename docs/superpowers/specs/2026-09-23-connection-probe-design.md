# 測試連線按鈕（G22）設計

日期：2026-09-23 · 目標版本：`0.3.0` · 外掛：`@0x427567/dsh-tavily`

## 問題

卡片目前有 `provider` / `language` / `mode` / `keylessCooldownMinutes` 四個欄位，但沒有任何方法
在儲存之後確認設定真的會動。README 自己在 Caveats 裡寫了「there is no "test this key" button」。
兩個主要競品（`dsh-tavily`、`dsh-tavily-provider`）都有連通測試，這是 `docs/missing-features.md`
的 G22。

這個外掛的差異化是「哪一層憑證服務了這次搜尋」，所以一個只回「ok / fail」的測試並不夠：
使用者要知道的是 **keyless 這一層還活著嗎、我的 key 有效嗎**，而不只是「Tavily 在不在」。

## 決策摘要

| # | 決定 | 理由 |
| --- | --- | --- |
| 1 | **兩層分別測、各自回報** | 直接回答「keyless 還活著嗎」與「key 有效嗎」兩個不同問題 |
| 2 | **`keyless-only` / `key-only` 時，該模式禁止的那一層標為 skipped 且不發請求** | 不對永遠不會走的路徑花錢，也不製造誤導性結果 |
| 3 | **keyless 被拒時啟動真實冷卻** | 被拒就是被拒；也讓下一次真實搜尋不再撞同一面牆 |
| 4 | **測「目前選用的後端」** | `deepseek-official` 時測 DeepSeek（會花一次模型 turn），Tavily 兩列不執行 |
| 5 | **掛在 `ctx.connection.fetch` 上，路徑 `/api/dsh-tavily/probe`** | 繼承 Host/Origin fence 與瀏覽器認證；不需要 `webServer`；不需要新 peer |
| 6 | **結果留到下次測試或 `provider` / `mode` 被改動為止** | 結論失效的條件是這兩個欄位；折疊與換頁不該清掉 |
| 7 | **吃卡片上目前的編輯**（`provider` / `mode` / `keylessCooldownMinutes`） | 「測我現在看到的設定」；這三個非敏感值可安全地由瀏覽器提供 |

## 架構

### 為什麼不是另開一條 `/api/...` 裸路由

`@deepseek-ai/dsh-host-webserver` 的 README 明說這個伺服器「carries no TLS, authentication, or
origin policy of its own」。競品（`dsh-tavily`）用 `ctx.webServer.register` 開
`/api/tavily-probe`，等於開了一條無防護的對外端點；本設計不走這條。

`@deepseek-ai/dsh-client-connection` 的 `HostConnectionService` 同時提供：

- `connection.fetch.register({ path, methods, requestBody, fetch })` —— 註冊在既有 `/api` 橋上的
  exact Fetch 路由（出貨的 `/api/session.export` 就是這樣掛的）。handler 收 `Request`、回
  `Response`；disposer 由 `registerFetchRoute` 內部以 `owner.effect(...)` 自動管理。
- `connection.requestRejection(request)` —— Host/Origin fence（Host 必須是 loopback 或
  `trustedHosts`；`sec-fetch-site: cross-site` 直接拒；帶 `Origin` 時必須同源）加上瀏覽器 session
  認證，不通過回 403 / 401。

因此本設計**繼承** harness 既有的安全邊界，而不是自製一套。取得服務用
`ctx.inject(['connection'], (scoped) => Reflect.get(scoped, 'connection'))`，與現有 `settings`
的用法相同 —— **不需要 import，因此不需要新增 peer dependency**。

### 路由契約

```js
const PROBE_PATH = '/api/dsh-tavily/probe';
```

- `methods: ['POST']`、`requestBody: 'buffered'`，其他 method → 405。
- body 上限 2 KiB；JSON 解析失敗 → 400。
- body 只接受三個鍵（缺省時用已儲存值）：
  - `provider` ∈ `tavily` | `deepseek-official`
  - `mode` ∈ `keyless-first` | `key-first` | `keyless-only` | `key-only`
  - `keylessCooldownMinutes`：整數 ≥ 0
  值不合型別或超出 union → 400 `{ ok:false, code:'invalid' }`，**不發出任何上游請求**。
  其他鍵忽略。
- `baseURL`、`apiKey`、`apiKeyEnv` **一律不接受**：這三者決定了金鑰會被送到哪裡，不能由瀏覽器提供。
- 探針執行完畢一律回 **200 + 結構化報告**（即使探針失敗）；4xx 保留給契約錯誤，404/405 讓卡片
  區分「這個部署沒有測試通道」。
- 沒有 `connection` 服務時路由不註冊，外掛其餘功能照常。

### 報告結構

```json
{
  "ok": false,
  "backend": "tavily",
  "primary": "keyless",
  "rows": [
    { "tier": "keyless", "state": "refused", "code": "rate_limited", "status": 429, "durationMs": 180, "detail": "…" },
    { "tier": "key", "state": "ok", "durationMs": 412 }
  ],
  "cooldown": { "started": true, "minutes": 10 }
}
```

- `state` ∈ `ok` | `refused` | `missing` | `skipped` | `error`。
- `skipped` 帶 `reason` ∈ `mode` | `cooldown` | `provider`。
- `ok`（頂層）= primary 那一列是 `ok`。
- `primary` = keyless-first / keyless-only 取 `keyless`；key-first / key-only 取 `key`。
- `detail` 是既有人類可讀訊息（`MESSAGES` 表），供卡片當次要文字顯示。
- `cooldown` 只在相關時出現：`{ started: true, minutes }` 或 `{ active: true, remainingMinutes }`。

## 兩列狀態機（`backend: tavily`）

| mode | keyless 列 | key 列 |
| --- | --- | --- |
| `keyless-first` | 真的打；冷卻中 → `skipped(cooldown)` | 真的打；無 key → `missing` |
| `key-first` | 真的打 | 真的打；無 key → `missing` |
| `keyless-only` | 真的打 | **`skipped(mode)`，不發請求** |
| `key-only` | **`skipped(mode)`，不發請求** | 真的打；無 key → `missing` |

只有「該模式明文禁止」的層才跳過。`key-first` 的 keyless 仍是合法路徑（沒有 key 時會走），所以照測。

key 列的 `refused` code 依狀態：401/403 → `invalid_key`，429 → `rate_limited`，
200 但 body 沒有 `results` 陣列 → `no_results`。keyless 列的 `refused` 沿用既有的拒絕判定
（401/403/429，或 200 但沒有 `results`），code 同樣由狀態推得。

## 冷卻與副作用

- keyless 列真的打且回 `refused` → 呼叫既有的 `enterKeylessCooldown(options, error)`，其中
  `options.keylessCooldownMinutes` 來自 **draft**。報告 `cooldown.started = true`。
- 冷卻已生效時 keyless 列為 `skipped(cooldown)` 並附剩餘分鐘，**不再打一次**。
  已知代價：冷卻期間無法用測試提早發現 keyless 恢復。
- 探針不寫入 settings 文件，不改任何持久狀態。

## 內建後端那一條

`provider === 'deepseek-official'` 時回**單列** `{ tier: 'deepseek-official', state }`，primary 即該列：

1. 零成本前置檢查：`DEEPSEEK_API_KEY` 解析不到 → `missing(credential_missing)`，**不發請求**；
   base URL 解析不了（`DEEPSEEK_SEARCH_BASE_URL` 或出貨預設）→ `error(bad_base)`，同樣不發請求。
2. 通過後呼叫既有的 `deepSeekBackend(ctx).search({ query: 'probe', maxResults: 1 }, signal)`，
   成功 → `ok`，失敗 → `error`（沿用該 provider 自己的 `WebError` 訊息）。

Tavily 兩列此時不出現；卡片以說明文字指出它們只在選 Tavily 時生效。

## 逾時

每一列 12 秒（`AbortController` ＋ `setTimeout`，與呼叫端 signal 合併），逾時 → `error(code:'timeout')`。
兩列上限約 25 秒。這是**探針自己的護欄**，不是 G9；生產路徑的 `searchTimeoutMs` 不在本次範圍。

**後續變更（同日，G9 併入後）**：這兩件事後來說好了要一起做，所以上面的描述已不是現況——

- 逾時改用 harness 出貨的 **`@deepseek-ai/dsh-timeout`**（`deadline(signal, ms, code)` /
  `timeoutOf(signal, code)`），與 `dsh-web-fetch-http` 同一套。原本手寫的 `withinDeadline`
  是以「控制器被中止且呼叫端沒被中止」**推論**逾時，改後是從 abort reason 的 `TimeoutReason`
  **分類**，兩者同時觸發時不再有誤判空間。`@deepseek-ai/dsh-timeout` 因此成為第 4 個 peer。
- 探針與生產搜尋**共用同一個預算**（`searchTimeoutMs`，預設 12000），所以探針量到的就是真實
  搜尋會發生的事；本節原本寫的「12 秒、兩列約 25 秒」只在預設值下成立。
- 生產逾時的錯誤碼是 `WEB_SEARCH_TIMEOUT`（`dsh-web-fetch-http` 以 `WEB_FETCH_TIMEOUT` 為先例），
  與呼叫端中止的 `WEB_ABORTED` 區分。

## 客戶端

- footer 左側新增 **測試連線** 按鈕，`probing` 或 `saving` 時停用。按下即清掉舊結果。
- footer 上方新增結果區，一列一個 tier：標籤（keyless / 你的 key / 內建後端）＋ 狀態 chip ＋
  次要 `detail`。視覺分級：primary 為 `ok` → 主色（`--dsw-alias-label-primary`）；primary 非 ok
  但另一列 `ok` → 次色（`--dsw-alias-label-secondary`）＋「首選層被拒，已啟動冷卻」文案；
  全部非 ok → 錯誤色（`--dsw-alias-label-error`）。
  **實作說明（2026-09-23 補）**：規格最初寫的是「綠／黃／紅」，但這個卡片的 CSS 只用
  `--dsw-alias-label-primary` / `-secondary` / `-tertiary` / `-error` 這組既有 token，沒有
  （也不該發明）`-success` 之類的顏色。因此改用上列三個既有 token 表達同樣的三級語意：
  顏色只是輔助，真正的判讀來自 chip 文字。
- **壽命**：`change('provider')` 或 `change('mode')` 會清掉結果；改 `language`、改
  `keylessCooldownMinutes`、折疊卡片、按 Save 都不清。
- 呼叫方式：`fetch(PROBE_PATH, { method:'POST', headers:{'content-type':'application/json'},
  cache:'no-store', body })`。同源請求會帶瀏覽器 session cookie，通過 `requestRejection` 的認證。
- 404 / 405 → 顯示「此部署沒有測試通道」。

## 文案與語言

所有新文案進三本字典（`zh` / `zh-Hant` / `en`）：按鈕、三種 tier 標籤、五種 state、五種
skip/error code，以及「此部署沒有測試通道」。Host 端的 `detail` 沿用既有 `MESSAGES` 表，跟著
**已儲存**的 `language`（body 不含 language）；卡片自己的標籤仍即時跟隨卡片語言。這是決策 7
界線的已知代價。

## 測試

**Host**（`test/provider.test.mjs`）：stub ctx 的 `inject` 同時觸發 `settings` 與 `connection`
callback，攔下 `fetch.register` 的 route，用 `new Request(...)` 驅動 handler。斷言：

- 路徑、methods、`requestBody` 正確；沒有 `connection` 服務時不註冊；
- 非 POST → 405；body 型別錯或過大 → 400 且**零上游請求**；
- keyless-first 兩列皆 `ok` 且 `ok:true`、primary 為 `keyless`；
- keyless 429 → key 200：keyless 列 `refused`、key 列 `ok`、頂層 `ok:false`、冷卻以 **draft 分鐘數**
  啟動、並寫出 warn；
- `keyless-only` 恰好一次上游請求且 key 列 `skipped(mode)`；
- `key-only` 無 key：零上游請求、key 列 `missing`、keyless 列 `skipped(mode)`；
- 200-無-`results` 判為 refused；
- `deepseek-official`：只打 Messages 端點；缺 key 時零請求且 `missing`；
- AbortError → `error(code:'timeout')`。

**Client**（`test/client.test.mjs`）：現有 stub 的 `useState` 是空 setter，無法驅動互動，因此升級成
最小可重繪的 store（真實的 state 容器 ＋ `rerender()`），以斷言：

- 按測試 → 對 `PROBE_PATH` 發出 POST → 兩列渲染；
- 改 `mode` → 結果被清；改 `keylessCooldownMinutes` → 不被清；
- 每個 state / skip code 在三本字典都有文案。

退路（僅在升級被證明代價過高時）：保留樹狀結構斷言（按鈕存在、三語文案齊全）並直接斷言匯出的
`PROBE_STALE_FIELDS` 常數。

既有 114 項斷言必須全綠。

## 不在範圍

G9（生產逾時）、G25（host 鎖定 / `allowCustomBaseURL`）、G23（卡片輸入 key）、多 key 池、
DeepSeek 卡片的 endpoint / model 欄位。

## 已知取捨

1. **冷卻期間 keyless 列採 `skipped`**：換來不重複撞牆，代價是無法用測試提早探知恢復。
2. **`key-first` 的 keyless 列照測**：它在有 key 時不會被走到，但缺 key 時是合法路徑。
3. **client 測試 harness 需要升級**：這是讓「結果壽命」可驗證的必要代價。
4. **Host `detail` 的語言跟著已儲存設定**：body 不含 `language`，所以改了語言未儲存時，卡片標籤
   已是新語言、`detail` 仍是舊語言。

## 交付物

- `index.js`：`PROBE_PATH`、`TavilySearchProvider.probe()`、`ctx.inject(['connection'], …)` 註冊。
- `client.js`：按鈕、結果區、三語文案、`PROBE_STALE_FIELDS`。
- `test/provider.test.mjs`、`test/client.test.mjs`（harness 升級）。
- `README.md`：新的測試連線章節；Caveats 那句「沒有 test this key」改寫。
- `package.json` → `0.3.0`。
