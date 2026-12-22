# `@0x427567/dsh-tavily` 與同類 plugin 的比較

初次比較 2026-09-23 · 更新 2026-09-24 · 本外掛：**0.3.0 已於 2026-09-24 發佈（npm latest，含 G6 型別化錯誤分類）**

---

## 0. 這份比較怎麼做的

DSH 生態裡「Tavily 搜尋 provider」至少有 **20 個以上**（`dsh-tavily`、`dsh-web-search-tavily`、
`dsh-tavily-provider`、`dsh-tavily-pool`、`dsh-tavily-web-search`、`dsh-tavily-firecrawl`、
`@pymodel/dsh-tavily`、`@moguiyu/dsh-tavily`、`@yuuz12/dsh-tavily`、`@zzy001/…`、`@dgeable/…`、
`dsh-web-search-tavily-pool`、`@arcaneorion/dsh-tavily-web`、`dsh-plugin-web-search-tavily`、
`dsh-tavily-search`、`@frost_with_snow/…`、`@wwskills/dsh-web-search-providers`、`dsh-web-search-multi`、
`dshsearch-multi` …），另有 2026-09-24 複掃新發現的 `dsh-web-tavily`（0.4.2、~470 dl/月、同 provider id
`tavily`，前次盤點漏掉，完整檔案見 `docs/research/dsh-web-tavily-profile.md`）。

**2026-09-24 複掃重大修訂**：npm 搜尋盤點（7 組 query × 50 hits、193 個唯一名字、61 個新套件的
tarball 全數下載檢查）發現生態遠比 0.1 盤的 37 個大——**另有 61 個搜尋／fetch 相關套件**
（`docs/research/2026-09-24-new-entrants.md` 有逐件檔案）。其中：

- **keyless-first 已不是空位**：至少 **6 個套件有 keyless Tavily**——`dsh-web-search-enhanced`
  （1,493 dl/月，keyless Tavily 是一等內建 + keyless Exa/TinyFish + LLM 當搜尋引擎 + 逐 session 選擇器）、
  `dsh-free-search`（**19,175 dl/月**，13 引擎含 keyless Tavily、引擎間自動 fallback）與其孿生
  `@darlingc/dsh-freesearch`（1,485 dl/月）等；另有 ~15 個提供某種免 key 路徑（Bing/DDG/SearXNG/Exa-MCP）。
- **多引擎傘狀套件是最大的一類新玩家**：`@liustack/modsearch`（**38,159 dl/月**，Firecrawl keyless
  預設 + 逗號分隔多 key 池）、`dsh-free-search`、`@240xu/dsh-websearch`（11 後端併發 fan-out）、
  `dsh-web-search-aggregation`（9 引擎 + 多 key）、`dsh-web-search-pro`（8,976 dl/月、11 工具 + 瀏覽器）。
  它們的下载量比原 A 類正面競品高一個數量級。
- 2 個受追蹤名字已從 registry 消失（404）：`dsh-web-search-mcp`、非 scoped 的 `dsh-web-fetch-http`。
- `dsh-tavily-keyless`（未 scoped 名字）曾在 2026-09-22 出版 v0.1.0 後 12 分鐘內撤銷——**該名字現在是空的**。

逐個讀 README 會得到行銷文案，不是行為，所以這裡的每條結論都取自：

1. **npm registry 文件**（版本、日期、peer/engines、`dsh.bundle.patch`）；
2. **已發佈的 tarball 原始碼**——provider id、`ctx.web` 註冊呼叫、locale 字典、工具註冊都直接引用檔案行號；
3. **npm 下載數**（`api.npmjs.org`，區間 2026-08-23 → 2026-09-21）；
4. **對 Tavily 的真實請求**（本檔第 3 節的 keyless 驗證）。

原始研究報告放在 `docs/research/`（英文），內含逐套件的行號級證據。

**驗證過的關鍵事實**：`POST https://api.tavily.com/search` 只帶
`x-tavily-access-mode: keyless`、完全沒有 key，回 **HTTP 200 + 正常結果**；同一個請求不帶任何
auth header 則回 **401**。所以 keyless 是真的，而且這個 header 是必要的。

---

## 1. 同類要分五類比，混在一起比會失真

| 類別 | 代表 | 與本外掛的關係 |
| --- | --- | --- |
| **A. 直接取代 `web_search` 後端的 Tavily provider** | `dsh-tavily`、`dsh-web-search-tavily`、`dsh-tavily-provider`、`@pymodel/dsh-tavily`、`dsh-plugin-web-search-tavily`、`dsh-tavily-search`、`dsh-web-tavily` | **正面競爭**，同一格位置、同一個 provider id `tavily` |
| **B. 多 key 池 / 附加工具型** | `dsh-tavily-pool`、`dsh-tavily-web-search`、`@yuuz12`、`@zzy001`、`dsh-web-search-tavily-pool`、`dsh-tavily-firecrawl`、`@arcaneorion`、`@moguiyu`、`@pymodel` | 功能互補，但 id 衝突／搶 seam |
| **C. 非 Tavily 的免 key 搜尋** | `@tonydua/dsh-web-search-exa`、`@hy-sde-org/dsh-web-search-public`、`@djdowbnac/dsh-web-search-local`、`dsh-web-search-ddg`、`@sheep233_/dsh-web-search-free`、`@softspark/searxng` | 替代方案，不是同技術但搶同一個需求 |
| **D. 內建 `deepseek-official`**（`@deepseek-ai/dsh-web-search-deepseek`） | 隨 harness 出貨 | 本外掛可以設定切回去，所以它是「對手」也是「備援」 |
| **E. 多引擎傘狀／free-first 聚合**（2026-09-24 新發現的最大類） | `@liustack/modsearch`（38k dl/月）、`dsh-free-search`（19k）、`dsh-web-search-pro`（9k）、`@240xu/dsh-websearch`、`dsh-web-search-aggregation`、`dsh-web-search-enhanced`、`dsh-search-free`、`dsh-search-boost`、`dsh-web-search`、`dsh-search-failover`、`@klarkxy/dsh-web-search-manager` | 取代 `web_search` 且多數含 keyless 路徑（其中 3 家含 keyless **Tavily**）；與本外掛搶同一格，但定位是「多引擎保險」而非「單一後端做深」 |

---

## 2. 一覽表（正面競爭的 A 類為主）

| 外掛 | 版本 / 下載（月） | 取代 `web_search`？ | keyless | 有 key 時會不會先走 keyless | 降級是否看得見 | 設定卡 | i18n |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **`@0x427567/dsh-tavily`（本外掛）** | 0.3.0（已發佈） | 是，patch 釘住 seam | 是，`x-tavily-access-mode: keyless` | **會（預設 `keyless-first`）** | **會：結果內容 + log 警告 + 冷卻** | 6 欄 + 金鑰欄 + **連通測試** + tier 狀態行（0.3.0） | **zh / zh-Hant / en，可 per-plugin 覆寫** |
| `dsh-tavily`（SZMY-haruhi） | 0.3.1 / 682 | 是 | 是 | 不會——有 key 一律走帳號檔 | 不會（失敗就 throw） | 開關 / key / **連通測試** | zh + en |
| `dsh-web-search-tavily`（cnChenKai） | 0.2.2 / 696 | 是 | **是，且是唯一路徑** | 不適用（**完全不送 key**） | 不會 | **無卡片**，只能改 profile patch | 無 runtime 文案 |
| `dsh-tavily-provider`（roojay） | 0.5.1 / 498 | 是 | 是，但開關預設關 | 不會 | 不會（「不靜默切換」，但也不公告） | 開關 / **深度** / key / 連通測試 | zh + en |
| `dsh-plugin-web-search-tavily` | 0.1.2 / 640 | **patch 沒有選它** | 否（README 的「keyless」指它自己的測試） | — | 不會 | 無 | 無 |
| `dsh-tavily-search`（ouones） | 0.1.2 / 350 | patch 沒有選它 | 否 | — | 不會 | 只有 server section，無卡片 | README 只有中文 |
| `@pymodel/dsh-tavily` | 0.3.0 / 500 | 是 | 是（全生態另一個真有 keyless 的） | 不會（開關預設關 = 官方） | 不會 | 開關 / key | **只有 en** |
| `dsh-web-tavily`（2026-09-24 新發現） | 0.4.2 / 470 | **否**（patch 只掛 plugin、不釘 `searchProvider`，要手改 `web` 列） | **否**（一律 `Bearer`，無 key 即 `WEB_PROVIDER_CREDENTIAL_MISSING`） | — | 不會 | **只有 TUI 卡**（無 web 卡、無連通測試、無 key 欄） | TUI 卡內聯 zh/en（無 `ctx.locale.register`） |
| `@moguiyu/dsh-tavily` | 0.3.1 / **2110** | **完全不碰 `ctx.web`** | 否 | — | 不會 | Plugins 頁工具卡 | 只有 en |
| `dsh-tavily-pool` | 0.3.0 / 454 | 是 | **明文拒用**（keyless 無法歸戶、無法計費） | — | 每一把 key 的狀態在卡上 | 多 key 池 / 餘額 / usage | zh + en |
| `dsh-web-search-tavily` 等池系列 | 137–256 | 是 | 否 | — | 同上 | 多 key 池 | 多為 zh 或 en |
| `dsh-web-search-enhanced`（E 類，2026-09-24 新） | 0.1.2 / 1493 | 是（repoint + 關掉 deepseek） | **是**：keyless Tavily 是一等內建（`x-tavily-access-mode: keyless`），另有 keyless Exa/TinyFish、LLM 當搜尋引擎 | 逐 session 選擇器（keyless/api-key 逐連線切） | 不會 | 大（picker、telemetry，~436KB client） | zh-CN 文件 |
| `dsh-free-search`（E 類，2026-09-24 新） | 0.4.36 / **19175** | 是 | **是**：13 引擎含 keyless Tavily/Bing/DDG/Exa/Firecrawl… | 引擎間自動 fallback（非 key 層） | 不會（引擎切換） | 有（React 卡，UI 寫死簡中） | 無 locale 包 |
| `@liustack/modsearch`（E 類，2026-09-24 新） | 5.10.4 / **38159** | 是 | **是**：Firecrawl keyless 預設（月 1000 credits） | — | X search 降級會標 `degraded` | 有（key 走自己的 webServer route，不過瀏覽器） | en/zh 寫死 |

E 類完整 61 個套件的逐件檔案見 `docs/research/2026-09-24-new-entrants.md`（含 `@240xu/dsh-websearch`、
`dsh-web-search-aggregation`、`dsh-web-search-pro`、`dsh-search-free`、`dsh-search-boost` 等）。

`dsh-web-tavily` 另註冊第二個 fetch provider `http-trusted`（官方 `dsh-web-fetch-http` 的傳輸放寬到
容納 Clash fake-IP `198.18.0.0/15`）——A 類裡唯一的 fetch 面（G17 的「誰有」要加它）。

**0.3.0 相對 0.2.1 的變更（2026-09-24 發佈）**：連通測試（keyless／key 兩層各報一列，被拒會啟動真實冷卻）、
卡片金鑰欄位（走 harness credentials，結構上唯寫、永不預填）、官方 host 鎖定（`allowCustomBaseURL` 預設 `false`，
非官方 `baseURL` 在 search／probe／status 三條路徑都被拒絕）、摘要截斷（`snippetChars` 預設 1200，`0` 關閉）、
`searchDepth`／`maxResults` 上卡片（maxResults 卡片端夾 1–20）、自帶逾時（`@deepseek-ai/dsh-timeout` 的 `deadline()`，
預設 12 秒、最小 1 秒，專屬錯誤碼 `WEB_SEARCH_TIMEOUT`，與呼叫端 abort 分碼）、卡片 tier 狀態行（只讀本地冷卻狀態，不發請求）。
已對 0.2.1 與 0.3.0 的 tarball 逐一核對：0.2.1 不含上述任何一項（0.3.0 發佈前 npm 上的 0.2.1 沒有這些功能，
2026-09-24 起 npm latest 為 0.3.0，競品對照的雙方都是已發佈版本）。

非 Tavily 的免 key 選項（C 類）月下載：`@tonydua/dsh-web-search-exa` 827、`@hy-sde-org/dsh-web-search-public` 807、
`@sheep233_/dsh-web-search-free` 628、`@djdowbnac/dsh-web-search-local` 586、`dsh-web-search-ddg` 462、
`@softspark/dsh-web-search-searxng` 197。它們的共同代價是：匿名 MCP 額度、HTML 爬取（ToS／反爬風險）、
或自架實例——沒有一個像 Tavily keyless 那樣是「同一個 API、換一個 header」。
0.1.5（09-23 發佈）的 `@tonydua/dsh-web-search-exa` 在 keyless 通道加了**斷路器**（連續 3 次瞬時失敗
→ 5 分鐘 `available()` 為 false，4xx 除外）與獨立的 `WEB_RATE_LIMITED` 錯誤碼——C 類開始補韌性了，
但仍是單 key、無用量檢視、無卡片（詳見 `docs/research/2026-09-24-release-deltas.md`）。

**0.1.10 的 `dsh-search-enhance`（700 dl/月）是新一類的競爭者**：它不是 `ctx.web` provider，
而是一個工具包（13 個工具：常駐 5 個 `web_search`/`docs_search`/`web_extract`/`search_tools`/`search_call`
＋ 8 個延遲載入）。它的 `web_search` 會**逐 agent 遮蔽內建 `web_search`**（僅當該 agent 已看得到
`web_search` 時），所以在標準 profile 上，模型的 `web_search` 會**靜默變成它的 Grok 後端**——
主搜尋要付費 `SEARCH_API_KEY`（無 keyless 搜尋；只有本地 `web_extract` 免 key）。它不碰 `ctx.web`
seam，因此與本外掛**可以並存**，但並存時使用者要清楚自己的 `web_search` 到底被誰接管。
0.2.3 的 `dsh-web-search-multi` 則只是 composer 開關改成 Off/On 雙鈕的純 UI 修補，無競品移動。

---

## 3. 優勢

### 3.1 降級可見——Tavily 直接競品中唯一
2026-09-23 的兩個獨立研究對 20+ 個套件做原始碼 grep 時，**沒有任何一個外掛會把降級／fallback 公告寫進
回傳的搜尋結果**；2026-09-24 複掃的 61 個新套件裡，只有引擎層開始標註：`@240xu/dsh-websearch` 在結果尾
附每後端健康 telemetry 行、「model can self-diagnose」，`@liustack/modsearch` 的 X search 降級到
keyless 引擎時標 `degraded`，`dsh-web-search-strategy` 標 `fallback · via tavily`。
但**憑證層**的降級公告（「這次用的是 keyless 還是你的 key」）仍然只有本外掛——這是「同一個後端、
兩層憑證」的獨有位置，多引擎聚合不需要也不做這層。

本外掛是唯一把「這次用的是哪一層」講出來、而且講在使用者真的會看到的地方（tool output）：
> ⚠️ Tavily 免金鑰額度已用盡，這次改用金鑰；接下來約 10 分鐘內直接使用金鑰。

### 3.2 「同一個後端、有 key 也先走 keyless」——只有這一個
注意 2026-09-24 複掃後的修訂：**免 key 搜尋本身已不稀有**（6 家有 keyless Tavily、~15 家有某種免 key 路徑，
`dsh-free-search` 預設就走 Bing keyless、`dsh-web-search-enhanced` 預設 Exa keyless）。
稀有的是本外掛的組合：**在用戶自己的後端（Tavily）上，先用免額度層、被拒才冷卻改用同一個後端的付費 key**——
別家的 keyless 要嘛是「另一個免費引擎」（Bing/DDG/Exa/ Firecrawl），要嘛只是多引擎池裡的一員，
要嘛（A 類直接競品）把 keyless 鎖在預設關閉的開關後：
- `dsh-tavily`、`dsh-tavily-provider`、`@pymodel`：keyless 被關在**預設關閉**的開關後，打開後只要有
  key 就直接走帳號檔。
- `dsh-web-search-tavily`（cnChenKai）：**根本不送 key**，你付費的額度它永遠用不到。
- `dsh-tavily-pool` 家族：明文拒絕 keyless。

對有 key 但想省 credit 的人，「免費優先 + 同一後端付費兜底」仍只有本外掛提供；
`dsh-web-search-enhanced` 最接近，但它是「多後端選擇器」，不是「單後端雙憑證層」。

### 3.3 四種模式 + 冷卻旋鈕，而且能即時改
`keyless-first` / `key-first` / `keyless-only` / `key-only`，加 `keylessCooldownMinutes`（可設 0 關閉）。
池系列外掛有 per-key 冷卻（`dsh-tavily-pool` 尊重 `Retry-After`、`@yuuz12` 401/403 五分鐘、429 三十秒…），
但**單層 provider 裡沒有任何一個有「keyless 這一層的冷卻」**——被拒之後每一搜都會再撞一次牆。

### 3.4 被拒的判定涵蓋「200 但回散文」這種情況
Tavily 對超額的 keyless 呼叫會回 `200` 加一段說明文字，而不是機器可讀的錯誤。
本外掛把「沒有 `results` 陣列」也當成拒絕（`index.js` 的 `attempt()`），而不只看 status code。
其他外掛只看 status code，遇到這種回應會直接失敗。

### 3.5 i18n 深度仍是最好的（2026-09-24 複掃後仍成立）
zh / zh-Hant / en 三種，**可以 per-plugin 覆寫** harness 語言，而且內建一份 `zh-Hant` 語言包
（掛在 script tag `zh-Hant`，不是 `zh-TW`，所以 `zh-TW`/`zh-HK` 的瀏覽器仍預設簡中）。
2026-09-24 複掃的 61 個新套件裡**沒有一家有 zh-Hant 語言包**（多數是 zh-CN 或 en，
`dsh-free-search`／`@liustack/modsearch` 的卡片甚至是寫死文案）；有完整 locale 包的
（`dsh-web-search-searxng`、`dsh-web-search-pro`、`@anweat/dsh-browser`）也只到 zh-CN + en。

### 3.6 無 build step、安裝不執行任何腳本
`files` 白名單出貨、`index.js`/`client.js` 皆為預建純 ESM、沒有 `prepare`/`install` script，
所以不需要 `allowBuilds` 授權。反例：`dsh-plugin-web-search-tavily` 要跑 `tsc`；
`dsh-web-search-multi` 的 `prepare` 會跑 typecheck + vitest + tsdown；`@djdowbnac/dsh-web-search-local` 用 Bun 建。

### 3.7 peer 範圍與 engines 對得上現行 harness（但 peer 不是硬保證）
peers 全部 `^0.1.5-rc.2`、`engines` 明寫 `^22.19 || >=24`，與現行 `@deepseek-ai/dsh@0.1.5-rc.2` 一致。

**但要修正一個常見說法**：peer 不合在 pnpm 12 只會 **WARN，不會讓安裝失敗**。
本機實測 `pnpm add react@19 react-dom@18`（刻意製造 peer 衝突）→
`[WARN] Issues with peer dependencies found`，**exit 0，安裝成功**。
所以「peer 宣告讓舊 harness 安裝失敗」是**過度承諾**；peer 只在安裝時發出警告，真正的保護來自
執行時 import 的符號是否存在（失敗形態見 4.11）。

對照組：`dsh-plugin-web-search-tavily` 把 `@deepseek-ai/dsh-web` 釘在 `0.0.1-rc.1`（與現行差很遠）。

### 3.8 測試與驗證方式
`npm test` 共 114 項斷言（provider 76 + client 38）全過，offline 全部 stub 掉 `fetch`，
另有 opt-in 的 live keyless 呼叫（本檔的 keyless 結論就是這樣驗出來的）。多數同類套件沒有可跑的測試。

### 3.9 架構上的一點小勝：切換後端不用搬 pin
`dsh-tavily` / `dsh-tavily-provider` 的「切回官方」是靠 credentials 裡的開關；
本外掛是**在 provider 內部路由**（`search()` 依 `provider` 設定決定要不要 delegate 給
`DeepSeekSearchProvider`），seam pin 從頭到尾不動，所以：
切換即時生效、卡片只會有一張、而且**第三方 provider 裝在旁邊也無法讓 seam 變得歧義**。

### 3.10 連通測試會報兩層（0.3.0，已發佈）
`dsh-tavily`（無 key 也測得通，會走 keyless；有 key 則消耗 1 credit）與 `dsh-tavily-provider` 的測試只驗「目前
會用的那一條路」。本外掛的 probe 把 **keyless 與 key 兩層各打一次**（`keyless-only`／`key-only` 時另一層標為
未測試、不發請求），一次就能看到兩層各自的狀態；keyless 被拒會啟動**真實冷卻**並在結果裡說明。實作掛在 `/api`
橋上，繼承 Host/Origin fence 與瀏覽器認證；金鑰欄位只走 harness credentials，`describe` 從不回傳值（有測試守護
「卡片輸入的金鑰永不出現在探針或狀態請求裡」這一不變式）。

### 3.11 每層搜尋有自帶逾時（0.3.0，已發佈）
`dsh-tavily`、`dsh-tavily-provider`（皆 `searchTimeoutMs`）與 `dsh-web-search-tavily`（寫死 30 秒）有逾時；
本外掛 0.2.1 只轉發呼叫端 `AbortSignal`，0.3.0 起用平台的 `deadline()` 給每一層裝自己的逾時（預設 12 秒），
逾時有專屬錯誤碼 `WEB_SEARCH_TIMEOUT`，且與呼叫端取消分碼——呼叫端 abort 仍歸呼叫端，只有自己的 deadline
到期才會在結果裡成為一列。

---

## 4. 劣勢

### 4.1 完全沒有多 key 池、輪替、用量檢視（最大缺口）
`dsh-tavily-pool`（餘額感知排程、432/433 先隔離、尊重 `Retry-After`、官方 `/usage` + 14 天圖表）、
`dsh-tavily-web-search`、`@yuuz12`、`@zzy001`、`dsh-web-search-tavily-pool`、`@arcaneorion`
都有多 key 輪替與每把 key 的狀態／用量；`@moguiyu` 也能用官方 `/usage` 做 rotate / low-usage-first。
本外掛**單 key、無用量查詢、無餘額顯示**。多 key 或團隊情境下直接劣勢。

### 4.2 冷卻只在記憶體裡
`keylessRefusedUntil` 是 provider 實例上的欄位，重啟就忘記，也不會跨行程共享。
好處是沒有殘留狀態，代價是「剛被拒 → 重啟 harness → 再撞一次牆」。

### 4.3 卡片仍缺五個檔案層級鍵（0.3.0 已補掉大部分，已發佈）
0.3.0 的卡片有 6 個可調欄位（`provider` / `language` / `mode` / `keylessCooldownMinutes` / `searchDepth` /
`maxResults`）+ 唯寫金鑰欄（含清除）+ 連通測試 + tier 狀態行；但 `baseURL`、`searchTimeoutMs`、`snippetChars`、
`includeAnswer`、`apiKeyEnv` 仍只能改檔案。`dsh-tavily-provider` 的卡片仍較寬（`maxResults`、`allowCustomBaseURL`、
`searchTimeoutMs`、`snippetChars` 皆可調）。

### 4.4 只有搜尋，沒有 extract / crawl / map / fetch
`@moguiyu`（月下載 2110，全生態最高）提供 `tavily_search` / `tavily_extract` / `tavily_map` /
`tavily_crawl`；`@pymodel` 用 MCP 補 extract/crawl/map；`@arcaneorion` 註冊 fetch provider；
`dsh-tavily-firecrawl`、`@djdowbnac/dsh-web-search-local`（甚至能讀 `file://`）也都有 fetch 面。
本外掛只註冊一個 search provider。

### 4.5 它「接管」seam，不能與複合式外掛並存
`cordis.patch.yml` 會覆寫 `web` 這一列的**整個 `config`** 並把 `web-search-deepseek` 設為 disabled。
結果是：想同時用 `dsh-web-search-strategy`、`dsh-web-search-multi`、`@ai4gensteam/dsh-web-search`
這類「多後端 / 平行 fallback」的複合 provider，就得自己手改 YAML，而且任何也 patch `web` 列的 bundle 都會撞。
（池系列與 firecrawl 也會釘 seam，所以這是生態通病，但本外掛的接管最徹底。）

### 4.6 硬依賴 `@deepseek-ai/dsh-web-search-deepseek` 的內部匯出
為了在內部 delegate，它 import 了 `DeepSeekSearchProvider` 與 `DEEPSEEK_DEFAULT_*` 常數
（設計文件自己列為風險）。harness 一旦改動這個 class 或其 options 形狀，本外掛在**載入時**就壞。
不 delegate 的同類少一個 peer。附帶代價：**官方那張設定卡消失了**，DeepSeek 的 endpoint / model
只能靠 `DEEPSEEK_SEARCH_BASE_URL` 覆寫，UI 無法編輯。

### 4.7 provider id `tavily` 與 5 個以上外掛相撞
`dsh-tavily`、`dsh-web-search-tavily`、`dsh-tavily-provider`、`dsh-plugin-web-search-tavily`、`dsh-web-tavily`
都用 `tavily`（`dsh-tavily` 與 `dsh-tavily-provider` 甚至是 fork 關係，README 明講要先移除前者；
`dsh-web-tavily` 是另一條譜系：作者自稱與 cnChenKai 的 `dsh-web-search-tavily` 無關，
是 `dsh-web-search-tavily`→`dsh-tavily-search`→`dsh-web-tavily` 一路改名而來的獨立專案）。
遷移一定要先卸載舊的，否則 seam 會歧義。這是生態問題，但你會實際踩到。

### 4.8 上線時間與實績
`0.2.1` 在 2026-09-23 發佈，GitHub 0 star / 0 fork，月下載數還沒被統計到；
`0.3.0` 於 2026-09-24 發佈（npm latest），加上 G6 型別化錯誤分類後才是競品實際對照的對象。
對照：`dsh-web-search-tavily` 696、`dsh-tavily` 682（3 star）、`dsh-tavily-provider` 498、
`@moguiyu` 2110。**沒有實績**是目前最現實的劣勢——不是品質問題，是還沒被踩過。

### 4.9 預設就把你放在「無法歸戶」的通道上
keyless 沒有帳號、沒有合約、Tavily 不公開限額，出問題時你沒有任何槓桿；README 已把這列為 caveat。
`dsh-tavily-pool` 拒用 keyless 的理由正是「無法歸戶、無法計費」。
本外掛把它當**預設**，所以新使用者的第一次搜尋就走這條路（想要相反行為要自己設 `mode: key-first`）。

### 4.10 其他小點
- 選了 `deepseek-official` 時，卡片仍顯示 `mode` / 冷卻這些 Tavily 專屬欄位（設計文件已列為 accepted edge）。
- 降級公告是**插進 `result.content`**，也就是會進入模型上下文、並覆蓋 `include_answer` 的內容；這是為了可見性付的代價。
- `max_results`：0.3.0 的**卡片端**夾限 1–20，但檔案層級的 `maxResults` 仍無上限夾限（Tavily 文件寫上限 20，
  實測 keyless 層對 25 / 30 仍回 200）——從設定檔改值時仍可能送出超出上限的數字。
- 沒有 `docs/COMPATIBILITY.md` / `REGRESSION.md` 這類相容性文件（`dsh-tavily-provider` 有）。
- 沒有上架目錄站的 badge / listing（`dsh-tavily` README 有 awesome-dsh-plugin、dshfind 徽章）。

### 4.11 已驗證的真實前例：peer 過了，載入才炸（本外掛的預警）
`dsh-tavily-search@0.1.2`（ouones，350 dl/月）的 `lib/index.js:3`：

```js
import { installSettingsSection, settingsNamespace } from "@deepseek-ai/dsh-settings";
```

- `dsh-settings@0.1.1-rc.2`（含）以前有這兩個匯出；**`0.1.2-alpha.2` 起移除**。
  逐一抓 tarball 驗證的邊界：`0.1.0-rc.6/rc.7/rc.8`、`0.1.1-rc.1/rc.2` 有；
  `0.1.2-alpha.2`、`0.1.2-alpha.5`、`0.1.2-rc.1`、`0.1.3-alpha.2`、`0.1.5-*` 沒有。
- 現行 `0.1.5-rc.2` 的完整匯出只有 `SettingsConflictError`、`SettingsProvider`、`default`、`redactSecrets`
  （實際 import 該模組後列舉 `Object.keys` 的結果）。
- 它的 peer 寫 `^0.1.0-rc.6`，而在 prerelease-aware semver 下 **`0.1.5-rc.2` 不滿足 `^0.1.0-rc.6`**
  （只有 `includePrerelease: true` 才滿足）——但 pnpm 12 預設只 warn，安裝照樣成功。
- 後果是**載入時的 ESM 連結錯誤**，實測可重現：

  ```
  SyntaxError: The requested module '…/@deepseek-ai/dsh-settings/lib/index.js'
  does not provide an export named 'installSettingsSection'
  ```

  整個 plugin 掛不起來，而安裝階段沒有任何錯誤。

本外掛的處境機制相同（同樣宣告 peer、同樣在載入時才 import `@deepseek-ai/dsh-web-search-deepseek`
的 class 與 `DEEPSEEK_DEFAULT_*` 常數），差別只在它需要的符號在 `0.1.5-rc.2` **確實存在**。
換句話說：對 harness 版本的耦合是**執行時**的，peer 宣告不會替未來的 harness 擋下任何東西。

**2026-09-24 平台複驗**：harness 已由 `0.1.5-rc.2` 推進到 `0.1.5-rc.3`（2026-09-22 發佈，本機即此版本），
且 `next` 標上已出現新線 `0.1.7-rc.1`（2026-09-23）。逐個抓兩條線的 tarball 列舉 `lib/index.js` 的 `export`：
本外掛需要的全部 12 個符號（`DeepSeekSearchProvider`、`DEEPSEEK_DEFAULT_API_VERSION` / `BASE_URL` /
`MAX_TOKENS` / `MAX_USES` / `MODEL`、`deadline`、`timeoutOf`、`WebError`、`credentialRef`、
`isCredentialRefName`、schemastery 預設匯出）**在 `0.1.5-rc.3` 與 `0.1.7-rc.1` 都存在**。
`^0.1.5-rc.2` 對 `0.1.5-rc.3` 仍滿足（同 tuple）；對 `0.1.7-*` 線會 pnpm WARN、安裝照過，載入也不壞——
4.11 的機制在當前平台上再次驗證成立。

### 4.12 2026-09-24 複掃新暴露的缺口（2026-09-24 複掃，E 類帶起來的）
- **結果快取**：`dsh-free-search`（LRU 50 條、TTL 0–5 分鐘、fallback 條目 TTL/5）、
  `dsh-web-search-pro`（SQLite+LRU 持久化）——本外掛每次搜尋都是真實請求，重問同一次會再燒 credit／keyless 額度。
- **垂直／平台搜尋工具**：`dsh-free-search` 的 `platform_search`（GitHub/V2EX/B站/Reddit/HN/SO/Wikipedia/npm）、
  `dsh-web-search-pro` 的 9 個平台後端（含 YouTube/小紅書/X）、`dsh-zhihu-search`（3,688 dl/月、知乎系）——
  本外掛只有通用 web 搜尋。
- **搜尋遥测／統計**：`dsh-web-search-enhanced`（per-session/turn/step 遥测）、`@240xu`（每後端健康行）、
  `dsh-web-search-pro`（`web_search_stats` 工具）、`@wwskills/dsh-web-search-providers`
  （每月用量對照免費額度寫進 `~/.dsh/…/usage.json`）——本外掛除了 tier 狀態行什麼都不記。
- **不信任內容邊界**：`dsh-free-search` 把自己的工具輸出包在 `<untrusted-web-content>` 裡（注入防線）；
  本外掛的搜尋結果直接進模型上下文（降級公告也是）。
- **逗號分隔多 key 池**：`@liustack/modsearch`（key 列表、auth/限流/配額失敗後換下一把）、
  `dsh-web-search-aggregation`（每個 provider 條目多 key）——G1 的「誰有」又加兩家。
- **LLM 當搜尋引擎**：`dsh-web-search-enhanced` 的 `builtin:session-model`（用一個模型回合當搜尋）——
  功能奇技，但代表「搜尋」的定義正在被競品擴寬。
- **生態位置**：E 類頂部的下載量（modsearch 38k、free-search 19k）比 A 類最高（696）高 **50 倍**——
  使用者心智裡「DSH 搜尋外掛」的代表正在從單引擎 Tavily 轉向多引擎聚合；本外掛 0.3.0 已發佈但
  下載數仍接近 0（0.2.1 在 npm 上只有兩天的生命期），分發（README.zh、dshmarket 上架）是下一仗。

---

## 5. 什麼情況選誰

| 你的需求 | 建議 |
| --- | --- |
| 想省 credit，又不想放棄自己的 key（同一後端免費優先＋付費兜底） | **本外掛** |
| 想知道「這次搜尋到底用了哪一層憑證」 | **本外掛** |
| 多把 key、要看餘額／用量、要自動輪替 | `dsh-tavily-pool`、`@yuuz12`、`@zzy001`、`dsh-tavily-web-search`、`@liustack/modsearch`（逗號分隔 key 池） |
| 一站式免 key 多引擎（零設定、引擎間自動 fallback） | `dsh-free-search`（19k dl/月）、`@liustack/modsearch`（38k）、`dsh-web-search-pro`（9k，要配 `@anweat/dsh-browser`） |
| 要 keyless Tavily／Exa／LLM 搜尋逐 session 切換 | `dsh-web-search-enhanced` |
| 要 extract / crawl / map，或要 `web_fetch` | `@moguiyu/dsh-tavily`（工具，不動 `web_search`）、`@pymodel`、`@arcaneorion`、`dsh-search-enhance`（extract／map／研究規劃；但主搜尋需付費 Grok key，且會**遮蔽內建 `web_search`**，見下） |
| 完全不想管 key，也不想要 Tavily 帳號 | `dsh-web-search-tavily`（keyless 唯一路徑）、`@djdowbnac/dsh-web-search-local`、`dsh-web-search-ddg` |
| 要平行多引擎／共識排序 | `@hy-sde-org/dsh-web-search-public`（alpha）、`dsh-web-search-strategy`、`dsh-web-search-multi` |
| 要最穩、最多人踩過 | 下載量最高的是 E 類聚合（`@liustack/modsearch` 38k、`dsh-free-search` 19k）；Tavily 單引擎裡仍是 `dsh-web-search-tavily` / `dsh-tavily`（~700，功能比較窄） |
| 繁體中文介面 | **本外掛**（複掃 100 套件後仍唯一有 `zh-Hant` 語言包） |

---

## 6. 如果要補差異化（優先序建議）

1. **多 key 池 + `/usage` 餘額**——2026-09-24 複掃後壓力更大：`@liustack/modsearch`（38k dl/月）已有
   逗號分隔多 key 池 + 引擎 fallback，`dsh-web-search-aggregation` 有多 key 條目——「別人一整排、你完全沒有」
   的面現在下載量還最高。
2. **冷卻持久化**（寫進 settings 文件而非實例欄位）——讓重啟不再重撞。
3. **`web_fetch` / extract 面**——若不想搶 `web_search` 的定位，可學 `@moguiyu` 只加工具、不動 seam。
4. **結果快取**（LRU + TTL，學 `dsh-free-search`）——省 credit、keyless 額度、延遲；成本小。
5. ~~**G6 型別化錯誤分類（至少拆出 432/433）**~~ **已完成（0.3.0，2026-09-24 發佈）**——六個 `WEB_SEARCH_*` code＋三語處置提示。
6. ~~**連通測試按鈕**~~ 已完成（0.3.0，已發佈）——且比兩家競品多報一層（keyless／key 各自一列）。
7. ~~**卡片補 `searchDepth` / `maxResults`**~~ 已完成（0.3.0，已發佈）——`baseURL`／逾時／摘要參數仍為檔案層級。
8. ~~**發佈 0.3.0**~~ **已完成（2026-09-24，npm latest）**——2026-09-24 複掃顯示 E 類聚合（38k／19k dl/月）
   正在佔據「DSH 搜尋外掛」的使用者心智，發佈速度本身已是競爭項；下一步是**分發**：
   `README.zh.md`（G28）＋上架 `dshmarket`（G30），讓已發佈的 0.3.0 被看見。

---

## 附錄：資料來源

- 逐套件證據（tarball 行號引用、provider id、locale 註冊）：`docs/research/`
- npm registry 與下載數：`https://registry.npmjs.org/`、`https://api.npmjs.org/downloads/point/last-month/<pkg>`
- 本外掛自身行為：`index.js`、`client.js`、`cordis.patch.yml`、`README.md`、
  `docs/superpowers/specs/2026-09-23-search-provider-switch-design.md`
- 本外掛測試：`npm test`（0.3.0：253 項斷言全過——provider 175 + client 78）、
  `TAVILY_LIVE_TEST=1 node test/provider.test.mjs`（live keyless 通過）
- 2026-09-23 追加實測（`dsh-tavily-search` 的載入失敗、`dsh-settings` 匯出邊界、pnpm peer 行為）：
  對 `@deepseek-ai/dsh@0.1.5-rc.2` 內附的 `dsh-settings` 直接 `import` 列舉匯出、
  逐一抓 `dsh-settings` 各版本 tarball 比對、以及 `pnpm 12.3.4` 的 peer 衝突實測
- 2026-09-24 平台複驗：harness `0.1.5-rc.3` 與 `next` 線 `0.1.7-rc.1` 的 tarball 逐一列舉 `export`，
  確認本外掛載入時所需的 12 個符號皆在（見 4.11 末段）
- 2026-09-24 複掃：對全部 37 個受追蹤套件重查 registry（版本／日期／月下載）——A 類正面競品全部無新版本；
  同日新發佈的 `@tonydua/dsh-web-search-exa@0.1.5`、`dsh-web-search-multi@0.2.3`、`dsh-search-enhance@0.1.10`
  的差異分析見 `docs/research/2026-09-24-release-deltas.md`；0.2.1 與 0.3.0 兩個本外掛 tarball 已逐一比對功能標記。
  0.3.0 tarball 於 G6（型別化錯誤分類）後重新 pack 並複驗功能標記。
- 2026-09-24 新進盤點（npm 搜尋 7 組 query × 50 hits、193 唯一名字、61 個新套件 tarball 全數檢查）：
  `docs/research/2026-09-24-new-entrants.md`（6 層分級逐件檔案）；漏網的 `dsh-web-tavily` 獨立檔案
  `docs/research/dsh-web-tavily-profile.md`。受追蹤名單中 `dsh-web-search-mcp` 與非 scoped 的
  `dsh-web-fetch-http` 已 404；`dsh-tavily-keyless`（未 scoped 名字）於 2026-09-22 出版 v0.1.0 後
  ~12 分鐘撤銷，**該名字目前為空**。

**標為未驗證、不寫進結論的項目**：`dsh-tavily-search` 的 settings section 是否被現行通用外掛設定頁渲染；
`@frost_with_snow/dsh-tavily-search` 是否真的取代內建後端；`@moguiyu` 是否在 tool output 透露任何降級資訊；
`dsh-web-tavily` 的 `tuiSettingsSections` 卡是否會被 Web GUI 渲染、重覆 `tavily` id 時 seam 的實際行為、
其 `dsh-plugin.json`（manifest 0.15）是否被現行 DSH 消費。