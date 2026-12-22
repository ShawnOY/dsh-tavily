# 端點鎖定、卡片憑證、摘要與欄位（G25 + G23 + G12/G15）設計

日期：2026-09-23 · 外掛：`@0x427567/dsh-tavily` · 版本：`0.3.0`（未發布）

三件事一起做，因為 **G23 的安全性取決於 G25 先存在**：把金鑰輸入放到 UI 之後，一個可自由
設定的 `baseURL` 就從「設定失誤」升級成「把金鑰送到任意主機」。

## 0. 先查實的事實（決定 G23 怎麼做才安全）

憑證的遠端契約（`dsh-api-settings-controller`，走 `/api` 橋的 typed remote）：

```
ctx.remote.credentials.describe(refs) → { ok, value: { [ref]: { configured, source?, writable } } }
ctx.remote.credentials.set(ref, value) → { ok }
ctx.remote.credentials.unset(ref)       → { ok }
```

- **`describe` 不回傳秘密值**，只有「有沒有、來自哪、可否寫」→ 卡片在結構上是唯寫。
- **這是平台自己的路徑**：出貨的 `dsh-client-ui-settings-models` 就是用同一組 API 讓使用者輸入
  API key。G23 不是新通道。
- 回傳是 **Result 信封**（`{ ok, value | error }`），不是 throw；錯誤經 `error.message`。
- 這條與整個 `/api` 橋一樣在 Host/Origin fence + 瀏覽器認證後面。
- 落地位置是 `~/.dsh/.credentials.yaml`（`600`、明文），與手改相同。

## 1. G25：端點鎖定

- 新設定鍵 `allowCustomBaseURL: boolean = false`。
- 當 `allowCustomBaseURL` 為 `false` 而 `baseURL` 正規化後不等於官方端點時，`search()`、
  `probe()`、`status()` 都在**建立任何請求之前**丟出 `WEB_PROVIDER_ERROR`，訊息指名
  `allowCustomBaseURL` 與目前的值（三語）。
- **不改 `available()`**：維持「只要 base URL 解析得動就可用」。若讓 `available()` 回 false，
  seam 會回它自己的 `WEB_PROVIDER_CONFIGURED_UNAVAILABLE`，使用者就看不到我們那句可操作的訊息。
- 正規化只做尾斜線與大小寫，不做 DNS 或 redirect 解析——這是防誤用，不是防惡意軟體。
- 客戶端：探針失敗時把 `detail` 也顯示出來，否則這句訊息在 UI 裡看不到。

## 2. G23：卡片憑證欄位

- **ref 由 Host 決定**：狀態報告新增 `keyEnv`（Tavily 時是 `apiKeyEnv`，內建時是
  `DEEPSEEK_API_KEY`）。卡片不選 ref，只填值。
- 欄位：password 輸入（**永不預填**）、placeholder 說明「已設定金鑰（留空則保留）」、
  既有金鑰旁一個明確的「清除金鑰」動作。
- 尊重 `writable` 與 `source`：不可寫時停用輸入並顯示來源（例如環境變數）。
- Save 的內容變成三部分：settings 編輯、`set(ref, 新值)`、`unset(ref)`；只要其中任一有變動，
  Save 就要可用（`blocked` 目前是 `!dirty`，要放寬）。
- `ctx.get('remote')` 以**可選**方式取得；取不到時整個憑證欄位不渲染（卡片其餘功能照常）。

### 不變式（寫成測試）

**卡片輸入的金鑰只准進 `ctx.remote.credentials.set`，永遠不得出現在探針或狀態請求的 body 或
query 裡。** 探針路由仍然只收 `provider` / `mode` / `keylessCooldownMinutes`；這條界線從註解
升級成機器守著的斷言。

## 3. G12：摘要長度上限

- 新設定鍵 `snippetChars: number ≥ 0 = 1200`；`0` 表示維持 Tavily 原樣。
- 超過時在該長度截斷並附 `…`，讓模型知道被截過。
- 具名說明這是**行為變更**（原本原封不動）。

## 4. G15：`searchDepth` 與 `maxResults` 上卡片

- 兩者本來就是 `Config` 的鍵，只是只能改檔案；現在由 `settingsScope` 承載，與其他欄位一致。
- `searchDepth` 用 select（`basic` / `advanced`）；`maxResults` 用數字輸入（UI 限 1–20，
  但 schema 不放上限，以免既有設定在載入時失敗）。
- README 的「卡片涵蓋四個欄位」要改成六個。

## 測試

- **Host**：鎖定在預設下拒絕非官方端點且**零請求**、`allowCustomBaseURL: true` 時放行；
  三條路徑（search / probe / status）都受管；`snippetChars` 截斷與 `0` 不截斷；狀態報告帶 `keyEnv`。
- **Client**：憑證欄位在 `writable: false` 時停用並顯示來源；沒有 `remote` 時不渲染；
  Save 會呼叫 `set`／`unset`；**探針 body 不含金鑰**；`searchDepth`／`maxResults` 可改且寫入 scope；
  三語文案齊全。

## 不在範圍

多 key 池（G1/G2）、工具與 fetch 面（G16/G17）、`max_results` 夾限。
