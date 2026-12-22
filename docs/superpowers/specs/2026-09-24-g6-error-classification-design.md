# G6 型別化錯誤分類設計

日期：2026-09-24 · 目標版本：`0.3.0`（已 pack、未發佈——G6 將隨首次發佈一起上線）· 外掛：`@0x427567/dsh-tavily`

## 問題

`docs/missing-features.md` 的 G6：本外掛把幾乎所有失敗收斂成 `WEB_PROVIDER_ERROR`，
使用者（或程式化的 caller）從錯誤碼分不出「該充值」還是「該等一等」還是「金鑰打錯了」。
最尖銳的一格：**432/433（餘額不足／配額用盡）現在落進 `failureCode()` 的 fallback 分支，
條件標籤是 `no_results`（「沒有回傳結果集」）——語義完全錯誤**。

競品參照：`dsh-tavily-provider` 有 `TAVILY_INVALID_KEY` / `QUOTA_EXCEEDED`(432,433) /
`RATE_LIMITED`(429) / `NETWORK_ERROR` / `WEB_PROVIDER_TIMEOUT` / `TAVILY_BUSY`。

本插件自己的先例：0.3.0 已為逾時單獨發碼 `WEB_SEARCH_TIMEOUT`（與呼叫端 cancel 分碼）——
G6 是把同一個紀律推廣到其餘失敗類別。

## 決策摘要

| # | 決定 | 理由 |
| --- | --- | --- |
| 1 | **完整分類，不改行為**（已與使用者確認） | 分類是同一個 switch 的多幾個分支，成本與「只拆 432/433」幾乎相同，但所有失敗都變得可處置；冷卻／重試行為是 G2/G7 的領地，不碰 |
| 2 | 新 code 一律 **`WEB_SEARCH_*`** 前綴 | 跟現有 `WEB_SEARCH_TIMEOUT` 一致、屬於 seam 的 `WEB_*` 家族；不混入 `dsh-tavily-provider` 的 `TAVILY_*` 風格 |
| 3 | 錯誤訊息附**一句處置提示**（三語） | G6 的核心價值是「失敗訊息能指出處置方式」；`WebError` 契約只有 message + code + cause，處置只能進 message |
| 4 | 探針（probe）行同步顯示新分類 | 探針行現在會把 432/5xx 顯示成「沒有回傳結果集」——同樣的 misleading 要在卡片上修掉 |
| 5 | 其他 4xx（400/404/422…）與 parse 失敗**維持** `WEB_PROVIDER_ERROR` | 現有測試已釘住 400→`WEB_PROVIDER_ERROR`；這類錯誤的訊息已含上游 detail，分碼收益低 |

## 分類表（核心契約）

`classifyFailure(tier, status)` 取代現在只回條件標籤的 `failureCode(tier, status)`，
回傳 `{ condition, code }`：

| tier | status | condition（探針行標籤） | WebError code | 處置提示（zh-Hant 示例） |
| --- | --- | --- | --- | --- |
| key | 401, 403 | `invalid_key` | `WEB_SEARCH_INVALID_KEY` | 金鑰被拒絕——請檢查金鑰是否正確有效。 |
| keyless | 401, 403, 432, 433 | `keyless_refused` | `WEB_SEARCH_KEYLESS_REFUSED` | 免金鑰額度已用盡——設定 API 金鑰可繼續搜尋。 |
| key | 432, 433 | `quota_exceeded` | `WEB_SEARCH_QUOTA_EXCEEDED` | 金鑰餘額不足或配額已用盡——請充值或檢查方案。 |
| 任一 | 429 | `rate_limited` | `WEB_SEARCH_RATE_LIMITED` | 已達限流——稍後重試。 |
| 任一 | 500–599 | `upstream_error`（新） | `WEB_SEARCH_UPSTREAM_ERROR`（新） | Tavily 暫時不可用——稍後重試。 |
| 任一 | undefined（fetch throw） | `unreachable` | `WEB_SEARCH_UNREACHABLE` | 連不上下游——請檢查網路或端點設定。 |
| 任一 | 其他 4xx | `no_results`（現狀保留，當一般 fallback） | `WEB_PROVIDER_ERROR`（不變） | 無處置提示（訊息已含上游 detail） |

註解要寫明的邊界（corner case，行為**不變**）：keyless 層的 432/433 歸入
`keyless_refused`（免金鑰層沒有帳戶可充值，語義上就是「該層額度用盡」），但
`refused` 旗標仍是 401/403/429——也就是 keyless-first 模式下 keyless 層回 432/433
會**直接 throw 而不會回落到 key**（今天 432 也是直接 throw）。讓 432 觸發回落屬於
G2（按失敗類別的冷卻／處置），不在本範圍。

## 實作要點

### 1. 常數與分類函式（`index.js`）

```js
const SEARCH_QUOTA_CODE = 'WEB_SEARCH_QUOTA_EXCEEDED';
const SEARCH_RATE_LIMITED_CODE = 'WEB_SEARCH_RATE_LIMITED';
const SEARCH_INVALID_KEY_CODE = 'WEB_SEARCH_INVALID_KEY';
const SEARCH_KEYLESS_REFUSED_CODE = 'WEB_SEARCH_KEYLESS_REFUSED';
const SEARCH_UPSTREAM_CODE = 'WEB_SEARCH_UPSTREAM_ERROR';
const SEARCH_UNREACHABLE_CODE = 'WEB_SEARCH_UNREACHABLE';

/** @returns {{ condition: string, code: string }} */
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

### 2. `attempt()` 的三個失敗點

- **HTTP 非 2xx**（現 line ~665）：`const { condition, code } = classifyFailure(tier, response.status)`；
  WebError 改用分類出的 `code`（不再是常數 `WEB_PROVIDER_ERROR`）。
  `refused` 旗標維持 `401 || 403 || 429` 不變。
- **fetch throw（無 status）**（現 line ~661）：code 改為 `SEARCH_UNREACHABLE_CODE`，
  訊息用 `requestFailed` + unreachable 處置提示。
- **parse 失敗**：維持 `WEB_PROVIDER_ERROR`（出範圍）。
- **200 但無 `results`**：維持現狀（`WEB_PROVIDER_ERROR` + `noResultSet` 訊息；
  keyless 時仍由 `refused: true` 驅動冷卻與回落）。

### 3. 訊息（`MESSAGES` 三語字典）

- 新增 `actions` 子字典（與 `conditions` 並列），六個鍵：
  `quota_exceeded` / `rate_limited` / `invalid_key` / `upstream_error` / `unreachable` / `keyless_refused`。
- `httpFailed(status, condition, detail, endpoint)`：若 `actions[condition]` 存在，
  在句尾附 `。<action>`（en 為 ` <action>`）。`no_results` 無 action 條目 → 不附。
- `requestFailed(endpoint, error)`：固定附 unreachable 的 action。
- 例（zh-Hant）：
  > Tavily 搜尋失敗（HTTP 432，餘額不足）：…（端點 "https://api.tavily.com/search"）。金鑰餘額不足或配額已用盡——請充值或檢查方案。

### 4. 探針（`probeTier()` + client）

- 行的 `code` 欄改取 `classifyFailure(tier, status).condition`——出現兩個新值：
  `quota_exceeded`、`upstream_error`（`invalid_key` / `keyless_refused` / `rate_limited` /
  `unreachable` / `no_results` 與現狀相同）。
- `client.js` 的三語 `DICTS` 各加 `probeCode.quota_exceeded` 與 `probeCode.upstream_error`
  （en: `Quota exceeded` / `Tavily is temporarily unavailable`；
  zh: 「餘額不足」/「Tavily 暫時不可用」；zh-Hant: 「餘額不足」/「Tavily 暫時不可用」）。
  渲染邏輯不變（未知 code 本來就 fallback 到原字串）。
- 探針行為（冷卻啟動、skipped 行、timeout 行）完全不變。

### 5. 不改的部分（明確列出，防跑偏）

- `refused` 判定、keyless 冷卻邏輯、`enterKeylessCooldown`、`annotate`（結果內公告）
- `WEB_ABORTED`、`WEB_PROVIDER_CREDENTIAL_MISSING`、`WEB_SEARCH_TIMEOUT`、endpoint lock 錯誤
- status 路由（`/api/dsh-tavily/status`）——本地讀取，不經 `attempt()`
- `dsh-web-search-multi` 等外部契約：本外掛不消費這些 code

## 測試（`test/provider.test.mjs` 約 +13 條斷言、`test/client.test.mjs` +1）

provider：

1. key 層 432 → code `WEB_SEARCH_QUOTA_EXCEEDED`，訊息含 quota 處置提示（en + zh-Hant 各一）
2. key 層 433 → 同 code
3. key 層 429 → code `WEB_SEARCH_RATE_LIMITED`
4. keyless 層 429 → code `WEB_SEARCH_RATE_LIMITED`，且仍 `refused`（回落行為回歸）
5. key 層 401 → code `WEB_SEARCH_INVALID_KEY`；403 → 同
6. keyless 層 401 → code `WEB_SEARCH_KEYLESS_REFUSED`，且仍 `refused`
7. keyless 層 432/433 → code `WEB_SEARCH_KEYLESS_REFUSED`，**不** `refused`（search 層釘死：
   keyless-first 且有 key 時只發 1 個請求、**不**回落 key 層、直接 throw；corner case）
8. 500 → code `WEB_SEARCH_UPSTREAM_ERROR`；503 → 同
9. fetch 丟出網路錯誤 → code `WEB_SEARCH_UNREACHABLE`
10. 400 → **維持** `WEB_PROVIDER_ERROR`（現 line 143 的測試不回歸）
11. 探針：key 層 432 的行 `code === 'quota_exceeded'`；500 的行 `code === 'upstream_error'`
12. 現行 timeout / credential-missing / abort 測試全部保持綠
13. 現行 401/403/429/400/500 相關斷言全部保持綠——已逐一核過：訊息與條件標籤的斷言都是
   `includes()`（處置提示附在句尾不影響），唯一釘 code 的是 400→`WEB_PROVIDER_ERROR`（保留），
   探針 429 行的 `code === 'rate_limited'` 與 `status === 429`（保留）——**不需要改任何現有測試**

client：

14. `DICTS.en` / `zh` / `zh-Hant` 各有 `probeCode.quota_exceeded` 與 `probeCode.upstream_error`

## 文件更新

- `README.md`：加一節「Error classification」表（code → 情境 → 處置）；
  `README.zh.md` 是 G28 的獨立工作，不在此範圍。
- `docs/missing-features.md`：G6 標記「已完成（0.3.0，未發佈）」；優先序表第 3 項除勾。
- **重新 pack 0.3.0**：實作完成後 `npm pack` 產生新 tarball 取代 workspace 的舊
  `0x427567-dsh-tavily-0.3.0.tgz`（內容將含 G6）；`docs/comparison-vs-other-plugins.md`
  appendix 加一句「0.3.0 tarball 於 G6 後重新 pack 並複驗功能標記」。
- 本 spec + 實作 commit 後，`docs/comparison-vs-other-plugins.md` 的 4.12／優勢敘事不需動
  （G6 不是競品差異化的賣點，只是把「失敗可處置」做到位）。

## 出範圍（明確不做）

- G2：冷卻按失敗類別分窗口（例如 keyless 429 短冷卻）
- G3/G7：重試、`Retry-After` 解析
- parse 失敗的專屬 code
- `refused` 旗標行為變更（keyless 432/433 不回落）
- 多 key 池的任何部分（G1）