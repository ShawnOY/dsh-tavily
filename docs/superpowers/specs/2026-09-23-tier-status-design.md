# 憑證層狀態顯示（G5 便宜版）設計

日期：2026-09-23 · 外掛：`@0x427567/dsh-tavily` · 依賴：0.3.0 已完成

## 問題

`docs/missing-features.md` 的 G5 是「用量／餘額檢視」：多 key 池那組外掛（`dsh-tavily-pool`、
`dsh-tavily-web-search`、`@yuuz12`）會顯示官方 `/usage` 的 limit−used、每把 key 的狀態與
14 天歷史。本外掛完全看不到任何一層的健康狀況——**連自己已經在冷卻中都看不出來**，
除非按一次測試連線。

完整版 G5 需要多 key 記帳、呼叫 Tavily `/usage`、持久化歷史，是一個子系統。這一版只做
**「我們本來就知道、只是沒顯示出來」**的那一塊：冷卻狀態與憑證是否解析得到。

## 決策

| # | 決定 | 理由 |
| --- | --- | --- |
| 1 | **新增唯讀路由 `GET /api/dsh-tavily/status`，不打任何上游** | 冷卻狀態在 provider 實例的記憶體裡；讀它不需要網路，也不該花掉一次搜尋或 1 個 credit |
| 2 | **連 `key.configured` 一起報** | 卡片目前要按測試才知道有沒有解析到金鑰；同一條 fence 後面，且探針本來就會揭露這件事 |
| 3 | **顯示看當前 mode** | `key-only` 時 keyless 不會被用到，那時顯示「免金鑰冷卻中」是誤導 |
| 4 | **刷新時機：掛載、展開卡片、存檔後、測試後。不做定時輪詢** | 冷卻可能被卡片關著時發生的真實搜尋啟動；這四個時機涵蓋絕大多數情況，而輪詢要多一個計時器與相應的生命週期 |
| 5 | **路由缺席時整行不渲染** | 測試按鈕那行已經會說明「此部署沒有測試通道」，不需要講兩次 |

## 路由契約

```js
const STATUS_PATH = '/api/dsh-tavily/status';
ctx.inject(['connection'], (connectionCtx) => {
	connectionCtx.get('connection').fetch.register({
		path: STATUS_PATH, methods: ['GET'], requestBody: 'buffered', fetch: (request) => statusResponse(provider, request)
	});
});
```

- `methods: ['GET']`；`requestBody: 'buffered'` 是出貨的 GET 路由（`/api/session.export`）用的同一個值。
- 參數走 query string：只接受 `provider` 與 `mode` 兩個值，各自用與 `Config` 相同的 union 驗證，
  不合 → `400 { ok:false, code:'invalid' }`。**不接受 `keylessCooldownMinutes`**：狀態讀取不會
  動到預算，也不需要它。
- 與探針路由共用同一條 fence 與瀏覽器認證（都在 `/api` 橋上）。

## 報告結構

```json
{
  "backend": "tavily",
  "provider": "tavily",
  "mode": "keyless-first",
  "keyless": { "used": true, "state": "cooling", "remainingMinutes": 7 },
  "key": { "used": true, "configured": true }
}
```

- `keyless.state` ∈ `ready` | `cooling`；`cooling` 時帶 `remainingMinutes`（最小 1）。
- `keyless.used` / `key.used` 由被查詢的 `mode` 決定，供報告自我一致。
- 選用內建後端時回 `{ backend: 'deepseek-official', provider, mode, key: { configured, used } }`——
  憑證解析是本地讀取，不花模型 turn。讀取失敗一律當成 `configured: false`；真正的失敗原因
  由探針那條路徑負責報。
- **這個回應永遠不含秘密**，也不含任何上游提供的數字。

## 客戶端

- 卡片標題列多一行小字（不用展開就看得到），依序判斷：
  1. 選用內建後端 → 「內建後端：已設定金鑰 / 未設定金鑰」
  2. 當前 mode 不使用 keyless（`key-only`）→ 「這個模式不使用免金鑰層」
  3. `keyless.state === 'cooling'` → 「免金鑰冷卻中（約剩 N 分鐘）」
  4. 其他 → 「免金鑰就緒」＋金鑰已設定／未設定
- 讀取失敗（404/405 或網路錯誤）→ 整行不渲染。
- 文案進三本字典（`zh` / `zh-Hant` / `en`）；分鐘數用 `{minutes}` 佔位再由程式替換，
  字典本身維持扁平字串（與既有測試的「三本字典鍵集相同」斷言相容）。

## 已知界線

1. **沒有「keyless 還剩幾次」**。Tavily 不公開免額度上限、也沒有對應端點；能誠實講的只有
   「冷卻中／沒在冷卻」加上最後一次探針看到什麼。
2. **沒有本月用量、每 key 餘額**——那需要 key 與官方 `/usage`，屬於完整版 G5。
3. **重啟後狀態是 `ready`**。冷卻本來就只在記憶體；重啟即「再試一次」，這個語義是對的。
4. **`remainingMinutes` 是讀取當下的值**，卡片開著不動會逐漸過期；展開卡片會重新讀取，
   這是刻意用「再讀一次」取代計時器。

## 測試

**Host**（`test/provider.test.mjs` 第 15f 節）：

- `status()` 在無 key、無冷卻時回 `ready` 且 **`seen.length === 0`**（不打上游是這一版的重點）；
- 冷卻啟動後回 `cooling` 且 `remainingMinutes >= 1`，同樣零請求；
- `mode: 'key-only'` → `keyless.used === false`；
- `provider: 'deepseek-official'` 有／無憑證 → `configured` 對應，且零請求；
- 路由以 `GET` 註冊在 `STATUS_PATH`；`?mode=nonsense` → 400；POST → 405。

**Client**（`test/client.test.mjs` 第 10 節）：

- 掛載時讀取並渲染冷卻那行（含分鐘數）；
- 草稿改成 `key-only` 後顯示「不使用免金鑰層」而不是冷卻；
- 路由回 404 → 不渲染任何狀態行；
- 三本字典都具備所有新鍵。

## 不在範圍

多 key 池與 `/usage`（完整版 G5）、G23 卡片輸入金鑰、G12/G15、G25。
