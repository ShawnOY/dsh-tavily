# 競品有、`@0x427567/dsh-tavily` 沒有：缺口清單

盤點日期：2026-09-23 · 更新 2026-09-24 · 本外掛版本：**0.5.0（2026-09-24，0.4.0 韌性補強 G3/G7/G8/G10/G11/G26/G32/G35 之上，再補 G5 用量列、G13 搜尋參數、G15 卡片補齊）**
證據來源：`docs/research/`（三份 tarball 行號級報告）、`docs/comparison-vs-other-plugins.md`
以及 2026-09-23 的追加實測、2026-09-24 的複掃與 0.2.1／0.3.0 tarball 比對。

**先講結論**：真正稱得上「功能缺口」的現在只剩 **4 項**（G1 多 key 池、G16 工具面、
G17 fetch 面、G33 垂直搜尋）——G5 用量檢視與 G32 結果快取已在 0.4.0/0.5.0 收掉，其餘多半是
**韌性與工程細節**（0.4.0 已清一輪：G3/G7/G8/G10/G11/G26/G35）——單看功能表會覺得差距很大，
但把權重放回「使用者實際會不會撞到」，優先序會很不一樣（見文末）。

**2026-09-24 複掃修訂**：npm 搜尋盤點找到 **61 個新套件**（`docs/research/2026-09-24-new-entrants.md`），
其中 6 家有 keyless Tavily（`dsh-web-search-enhanced`、`dsh-free-search`／`@darlingc/dsh-freesearch` 等）、
~15 家有某種免 key 路徑；多引擎傘狀套件（E 類）下載量比原 A 類高一個數量級
（`@liustack/modsearch` 38,159／月、`dsh-free-search` 19,175／月）。keyless 本身已不稀有，
本外掛的獨特位置收窄到「同一後端、雙憑證層、降級可見」——新增缺口見 G32–G35。

---

## 1. 憑證規模化（最大、也最難補的一組）

| # | 缺口 | 誰有 | 說明 |
| --- | --- | --- | --- |
| **G1** | **多 key 池 + 輪替** | `dsh-tavily-pool`、`dsh-tavily-web-search`、`@yuuz12`、`@zzy001`、`dsh-web-search-tavily-pool`、`@arcaneorion`、`dsh-tavily-firecrawl`、`@moguiyu`、`@liustack/modsearch`（逗號分隔 key 列表，auth/限流/配額失敗後換下一把）、`dsh-web-search-aggregation`（每 provider 條目多 key） | 本外掛是**單 key**：`apiKey` / `apiKeyEnv` 只解析出一個值。競品的輪替策略各異——`dsh-tavily-pool` 餘額感知（預設）或手動；`@yuuz12` 餘額優先、同分以請求數 round-robin；`dsh-tavily-firecrawl`、`@zzy001`、`dsh-tavily-web-search` 純 round-robin；`@moguiyu` 可用官方 `/usage` 做 rotate / low-usage-first / high-usage-first。`@arcaneorion` 預設就吃 `TAVILY_API_KEY` ~ `TAVILY_API_KEY_8` 八個 ref。 |
| **G2** | **逐 key 冷卻，且按失敗類別給不同窗口** | `@yuuz12`（401/403 → 5 分鐘、429 → 30 秒）、`dsh-tavily-firecrawl`（401 永久；429 → 60 秒；402/403/432/433 → 指數退避 30 分鐘→24 小時；5xx → 換下一把、不歸咎；400 類 → 立即報錯、**不燒 key**）、`@arcaneorion`（預設 900 秒，並用 FNV-1a 指紋偵測 key 值被換掉就清退避）、`dsh-web-search-tavily-pool`（432/433 30 分鐘、429 1 分鐘、其他 5 分鐘）、`@zzy001`（60 秒） | 本外掛只有**一層 keyless 冷卻**（10 分鐘，不分類別，只在記憶體）。池系列把「哪一把 key、因為什麼、冷卻多久」當一等公民。 |
| ~~**G3**~~ **已完成（0.4.0）** | **尊重上游 `Retry-After`** | `dsh-tavily-pool`、`dsh-tavily-provider`（重試時）、`dsh-search-enhance`（工具側：3 次重試、指數退避 + jitter） | 0.4.0：429 帶 `Retry-After` 時等該長（上限 5 秒、在搜尋逾時預算內）重試同層一次；432/433 永不重試（等也不會換答案），無標頭的 429 維持原行為直接失敗。 |
| **G4** | **池的 UI 管理** | `dsh-web-search-tavily-pool`（每把 key 可新增／移除／啟用／測試，還有「重置冷卻」按鈕）、`@zzy001`（roster 同步且保留冷卻狀態）、`dsh-web-search-brightdata`（同型） | 本外掛 0.3.0 起卡片有單 key 輸入 + 清除（見 G23），但**只能有一把**——無 per-key 新增／移除／啟用／測試／重置冷卻。 |
| ~~**G5**~~ **已完成（0.5.0，本地視角）** | **用量／餘額檢視** | `dsh-tavily-pool`（官方 `/usage` 的 limit−used、**14 天呼叫歷史圖**）、`dsh-tavily-web-search`（官方逐 key 用量）、`@yuuz12`（每 key 統計寫在 `<profile>/dsh-tavily.json`）、`@yuuz12`/`dsh-tavily-pool`（卡片上顯示每把 key 狀態與最後錯誤）、`@wwskills/dsh-web-search-providers`（每月用量對照免費額度，寫 `~/.dsh/web-search-providers/usage.json`） | 0.5.0：Tavily 不公開 keyless 限額，官方 `/usage` 也只看得到密鑰帳戶，所以本外掛改為**本地計數**——卡片頭部多一列「本次啟動以來」：搜尋次數（含快取命中）、免密被拒次數、免密／密鑰各幾次請求。純本地狀態、讀取零上游請求、重啟歸零（卡片文字誠實標明視窗）。「省了多少」由快取命中數直接回答。 |

---

## 2. 韌性與錯誤分類

| # | 缺口 | 誰有 | 說明 |
| --- | --- | --- | --- |
| **G6** | **型別化的錯誤分類** | `dsh-tavily-provider`：`TAVILY_INVALID_KEY` / `QUOTA_EXCEEDED`(432,433) / `RATE_LIMITED`(429) / `NETWORK_ERROR` / `WEB_PROVIDER_TIMEOUT` / `TAVILY_BUSY`；`@tonydua/dsh-web-search-exa` 0.1.5：匿名 429 專屬 `WEB_RATE_LIMITED`（keyless 通道） | 本外掛把幾乎所有失敗都收斂成 `WEB_PROVIDER_ERROR`（外加 `WEB_ABORTED`、`WEB_PROVIDER_CREDENTIAL_MISSING`、0.3.0 的 `WEB_SEARCH_TIMEOUT`）。實務差別最大的是 **432/433**：「餘額不足」與「配額用盡」是不同處置（一把 key 該退避 vs 該停用），本外掛分不出來。本外掛已完成（0.3.0，2026-09-24 已發佈）：六個 `WEB_SEARCH_*` code＋三語處置提示；432/433 不再被誤標為 no_results |
| ~~**G7**~~ **已完成（0.4.0，條件式）** | **重試與退避** | `dsh-tavily-provider`（`maxRetries` 預設 1、上限 2，每次等待 ≤2000 ms，**配額類永不重試**）、`dsh-tavily-pool`（全池冷卻時，在呼叫預算內等到最早到期的那一把）、`@arcaneorion`（最後一輪會回頭重試已退避的 key）、`dsh-search-enhance`（工具側 3 次重試 + 指數退避 + jitter） | 0.4.0：採「上游說了才等」的條件式重試——429 帶 `Retry-After` 重試一次（上限 5 秒），配額類永不重試；不盲等（無標頭 429 與 5xx 仍直接失敗/換層），與 G3 一併收掉。 |
| ~~**G8**~~ **已完成（0.4.0）** | **併發限流（backpressure）** | `dsh-tavily-provider`：4 個進行中 / 32 個排隊，**與連通測試共用**，滿了回 `TAVILY_BUSY` | 0.4.0：每個 plugin instance 上限 **4 個進行中**上游請求（與連通測試共用），第 5 個排隊等位——等待受搜尋逾時預算約束，所以滿時是「變超時」而不是新增一個 `BUSY` 錯誤碼。 |
| ~~**G9**~~ **已完成（0.3.0，已發佈）** | **內建請求逾時** | `dsh-tavily`（`searchTimeoutMs`）、`dsh-tavily-provider`（`searchTimeoutMs`）、`dsh-web-search-tavily`（寫死 30 秒） | 0.3.0 用平台 `@deepseek-ai/dsh-timeout` 的 `deadline(signal, searchTimeoutMs)` 給每一層搜尋裝自帶逾時（預設 **12 秒**、最小 1 秒、檔案可調），專屬錯誤碼 `WEB_SEARCH_TIMEOUT`，與呼叫端 abort **分碼**（只有自己的 deadline 到期才會在結果裡成為一列）；search、probe、status 三條路徑都裝了。仍為檔案層級（卡片未暴露，見 G15 剩餘項）。 |
| ~~**G10**~~ **已完成（0.4.0）** | **回應大小上限** | `dsh-tavily-provider`：1 MiB bounded body | 0.4.0：先 `text()` 再 parse，超 **1 MiB** 直接丟掉並報「超過 1024 KiB 上限」（`WEB_PROVIDER_ERROR`），不再無界 `response.json()`。 |

---

## 3. 檢索結果品質與參數

| # | 缺口 | 誰有 | 說明 |
| --- | --- | --- | --- |
| ~~**G11**~~ **已完成（0.4.0）** | **URL 正規化去重** | `dsh-tavily-provider`：剝掉 `utm_*` / `gclid` / `fbclid` / `msclkid` / `_gl` 與 fragment，但保留功能性參數與協定 | 0.4.0：剝 fragment 與 `utm_*` / `gclid` / `fbclid` / `msclkid` / `_gl` / `cmpid` / `s_kwcid` / `mkt_tok`，以乾淨 URL 作為去重鍵**與存放值**；功能性參數保留，無法 parse 的 URL 原樣保留。 |
| ~~**G12**~~ **已完成** | **摘要長度控制** | `dsh-tavily`（800 字元上限）、`dsh-tavily-provider`（在 `" [...] "` 處截斷，另有 `snippetChars`、`chunksPerSource` 可調） | 本外掛原封不動把 Tavily 的 `content` 塞進 `snippet`。長摘要會直接吃掉 context 預算。 |
| ~~**G13**~~ **已完成（0.5.0）** | **`topic: general \| news`** | `dsh-plugin-web-search-tavily`（五個同類裡唯一有，並用它填 `publishedAt`） | 0.5.0：`topic`（general/news）、`days`（1–365，只隨 news 送出）、`includeDomains` / `excludeDomains` 全部透傳進請求；預設 general、參數不變時請求 body 與舊版逐位元相同（byte-stable）；四個參數都進快取鍵。檔案層級（卡片未暴露，避免卡片過載）。 |
| **G14** | **卡片可調 `search_depth`** | `dsh-tavily-provider`（basic / fast / ultra-fast / advanced） | 本外掛的 `searchDepth` 只能改檔案。 |
| ~~**G15**~~ **已完成（0.5.0）** | **卡片可調 `searchDepth` / `maxResults` / `baseURL` / 逾時 / 摘要參數** | `dsh-tavily`、`dsh-tavily-provider`（`maxResults`、`allowCustomBaseURL`、`searchTimeoutMs`、`snippetChars`…） | 0.3.0 上卡片 `searchDepth` / `maxResults`；0.5.0 補齊 `searchTimeoutMs`（卡片以秒顯示、存為 ms）、`snippetChars`（0＝保留原文）、`includeAnswer`（核取方塊）、`baseURL`（清空＝回到官方端點，避免存進空值）。卡片只剩 `apiKey` / `apiKeyEnv` / `topic` / `days` / `includeDomains` / `excludeDomains` / `cacheTtlSeconds` 是檔案層級。 |

---

## 4. 能力面（工具 / fetch / 複合路由）

| # | 缺口 | 誰有 | 說明 |
| --- | --- | --- | --- |
| **G16** | **`tavily_extract` / `crawl` / `map` 等模型可見工具** | `@moguiyu/dsh-tavily`（月下載 2110，全生態最高；提供 `tavily_search`/`tavily_extract`/`tavily_map`/`tavily_crawl`）、`@pymodel/dsh-tavily`（MCP 補 extract/crawl/map）、`dsh-search-enhance`（0.1.10 實證：`web_extract` 4 條路徑、`web_map` 只走 Tavily `/map`、`research_plan` 純離線生成；但**主搜尋是 Grok、要付費 key**，免 key 只有本地抽取；它會遮蔽內建 `web_search`，且不碰 `ctx.web` seam，與本外掛可並存） | 本外掛只註冊一個 search provider。要抓整頁內容得靠別的插件。 |
| **G17** | **`web_fetch` provider** | `@arcaneorion/dsh-tavily-web`（id `dsh-curl-fetch`，另加 `tavily_search`/`web_fetch` 工具）、`dsh-tavily-firecrawl`（Firecrawl fetch）、`@djdowbnac/dsh-web-search-local`（本地 fetch，**含 `file://`**）、`dsh-web-tavily`（0.4.2 新增的 `http-trusted`：官方 fetch 傳輸放寬到容納 Clash fake-IP `198.18.0.0/15`，A 類裡唯一） | 本外掛不碰 `fetchProvider`（patch 只是把 base 的 `http` 原樣重述）。 |
| **G18** | **對外 MCP 暴露（給 Claude Code / Codex 等）** | `@pymodel`（Tavily MCP）、`@sheep233_/dsh-web-search-free`（stdio + HTTP/SSE 雙傳輸） | 本外掛的能力只存在於 DSH 內。 |
| **G19** | **複合／多後端路由** | `dsh-web-search-strategy`（平行或 fallback 策略，結果標註 `fallback · via tavily`，另有 admin service）、`dsh-web-search-multi`、`@ai4gensteam/dsh-web-search`（Serper/Tavily/Brave）、`dsh-web-search-routerai`、`@mini-z/dsh-search-providers`（Codex 優先 + 能力感知 failover）、`@mikasomaka/dsh-web-search`（Gemini→Exa→Firecrawl 鏈） | 本外掛**結構上不能**與它們並存：patch 覆寫 `web` 整列並釘死 `searchProvider`（見 G25）。 |
| **G20** | **不依賴 Tavily 的免 key 路徑** | `@tonydua/dsh-web-search-exa`（Exa 匿名 MCP）、`@hy-sde-org/dsh-web-search-public`（多引擎 HTML fan-out + 共識合併）、`dsh-web-search-ddg`、`dsh-web-search-duckduckgo`、`@djdowbnac/dsh-web-search-local`（in-process metasearch）、`@softspark/dsh-web-search-searxng`、`@sheep233_/dsh-web-search-free`（Parallel MCP） | 本外掛的「免 key」**完全建立在 Tavily 願意繼續提供 keyless 之上**。Tavily 一旦關掉這個通道，`keyless-first` 立刻退化成「直接用你的 key」，`keyless-only` 則直接失敗。競品至少分散了這個單點風險。 |
| **G21** | **fan-out / 共識排序 / 斷路器** | `@hy-sde-org/dsh-web-search-public`（soft/hard deadline、共識合併、per-engine circuit breaker）；`@tonydua/dsh-web-search-exa` 0.1.5（單通道 keyless 斷路器：連續 3 次瞬時失敗 → 5 分鐘不可用，非多引擎） | 本外掛單一上游，沒有這種橫向冗餘（只有 keyless 一層冷卻，且不分失敗類別）。 |

---

## 5. 設定與 UI

| # | 缺口 | 誰有 | 說明 |
| --- | --- | --- | --- |
| ~~**G22**~~ | ~~**連通測試按鈕**~~ **已完成（0.3.0）** | `dsh-tavily`（無 key 也測得通，會走 keyless；有 key 則消耗 1 credit）、`dsh-tavily-provider`、`dsh-web-search-multi`（测试配置） | 本外掛 0.3.0 已在卡片上提供 **Test connection**，比競品多回報一層：keyless 與 key 各自一列（`keyless-only`／`key-only` 會把該模式不用的那一層標為未測試且不發請求），keyless 被拒會啟動真實冷卻並在結果中說明；選內建後端時測的是內建那一條。實作掛在 `/api` 橋上，因此繼承 Host/Origin fence 與瀏覽器認證。 |
| ~~**G23**~~ **已完成** | **從 UI 輸入／清除 key** | `dsh-tavily`（key 存進 credentials 平面，不寫設定檔）、`dsh-tavily-provider` | 本外掛只能改 `~/.dsh/.credentials.yaml` 或環境變數。 |
| **G24** | **卡片放在 Plugins 頁（bundle config slot）** | `@moguiyu/dsh-tavily` | 本外掛的卡片在「Settings → Plugins → Plugin configuration」。兩種擺法各有道理，但 `@moguiyu` 的做法讓它**完全不必碰 `web_search`**，也就沒有 id 衝突問題。 |

---

## 6. 安全與邊界

| # | 缺口 | 誰有 | 說明 |
| --- | --- | --- | --- |
| ~~**G25**~~ **已完成** | **官方 host 鎖定 / `allowCustomBaseURL` 閘門** | `dsh-tavily`（README 明列「官方 Host 锁定」）、`dsh-tavily-provider`（`allowCustomBaseURL` 開關）、`dsh-web-search-tavily`（同樣鎖官方 host） | 本外掛的 `baseURL` 是**自由字串**（`z.string().default('https://api.tavily.com')`），沒有任何白名單或二次確認。誰能寫 profile patch 或改設定文件，就能把**你的 API key 與查詢送到任意主機**。競品把「換 endpoint」變成一個要明示開啟的動作。 |
| ~~**G26**~~ **已完成（0.4.0）** | **錯誤訊息秘密遮蔽（redaction）** | `dsh-tavily-provider`（secret redaction） | 0.4.0：`readFailureDetail` 對前 500 字元做 key 樣式遮蔽（`tvly-…`、`Bearer …`、`api_key: …` 等），訊息中的端點也會先剝掉 userinfo。 |
| **G27** | **`redirect: 'error'`** | 本外掛**已有** ✓（`dsh-tavily-provider` 也有） | 不列為缺口，僅記錄已對齊。 |

---

## 7. 專案與行銷面

| # | 缺口 | 誰有 | 說明 |
| --- | --- | --- | --- |
| **G28** | **雙語 README（`README.zh.md`）** | `dsh-tavily`、`dsh-web-search-tavily`、`dsh-plugin-web-search-tavily`、`dsh-tavily-provider`（`README.zh.md` + `README.en.md`） | 本外掛 README 只有英文，但 UI 有繁中——**介面說繁中、文件說英文**，對中文使用者是最容易被別家比下去的一格。 |
| **G29** | **相容性／回歸文件** | `dsh-tavily-provider`（`docs/COMPATIBILITY.md` + `docs/REGRESSION.md`） | 本外掛只有 `docs/superpowers/` 的設計文件。 |
| **G30** | **目錄站上架與 badge** | `dsh-tavily`（awesome-dsh-plugin、dshfind 徽章）、多家有 listing | 本外掛 GitHub 0 star / 0 fork，月下載數尚未統計。 |
| **G31** | **npm 發佈 provenance（OIDC trusted publishing）** | `dsh-tavily`、`dsh-tavily-provider`（publisher 顯示為 GitHub Actions OIDC） | 本外掛目前是裸 `npm publish`，供應鏈可驗證性較弱。 |

---

## 7.5 2026-09-24 複掃新缺口（E 類多引擎傘狀帶來，G32–G35）

| # | 缺口 | 誰有 | 說明 |
| --- | --- | --- | --- |
| ~~**G32**~~ **已完成（0.4.0）** | **結果快取（LRU + TTL）** | `dsh-free-search`（LRU 50 條、TTL 0–5 分鐘、fallback 條目 TTL/5）、`dsh-web-search-pro`（SQLite+LRU 持久化） | 0.4.0：記憶體 LRU（100 條）+ TTL（`cacheTtlSeconds` 預設 300 秒、`0` 關閉）；key 為 query＋depth＋maxResults＋includeAnswer（不含金鑰層）；**探針永遠不走近快取**（它是健康檢查），快取命中打 `debug` 日誌；重啟即清空。 |
| **G33** | **垂直／平台搜尋工具** | `dsh-free-search`（`platform_search`：GitHub/V2EX/B站/Reddit/HN/SO/Wikipedia/npm）、`dsh-web-search-pro`（9 平台後端含 YouTube/小紅書/X）、`dsh-zhihu-search`（3,688 dl/月，知乎內搜/直答/全球搜） | 本外掛只有通用 web 搜尋。CJK 市場牽引是真實的（`dsh-zhihu-search` 3.7k/月）。要不要做取決於是否打中文垂直市場。 |
| **G34** | **搜尋遙測／統計** | `dsh-web-search-enhanced`（per-session/turn/step 遙測）、`@240xu/dsh-websearch`（每後端健康行附在結果尾）、`dsh-web-search-pro`（`web_search_stats` 工具）、`@wwskills/dsh-web-search-providers`（月度用量對照） | 本外掛只有 tier 狀態行（冷卻倒數），不記任何歷史。對調錯與「省了多少」都重要。 |
| ~~**G35**~~ **已完成（0.4.0）** | **不信任內容邊界標記** | `dsh-free-search`（自己的工具輸出包在 `<untrusted-web-content>` 裡） | 0.4.0：結果裡每一段 Tavily 來源文字（title、snippet、answer）都包在 `<untrusted-web-content>…</untrusted-web-content>` 裡；本外掛自己的通知（降級／冷卻）留在邊界外。 |

另有兩項不列為缺口的觀察：`dsh-web-search-enhanced` 的 **LLM 當搜尋引擎**（`builtin:session-model`，
用一個模型回合當搜尋）是功能奇技；`@liustack/modsearch` 的 **X/Twitter 搜尋**（Grok，keyless 時降級並
標 `degraded`）代表「搜尋」的定義正在被競品擴寬——本外掛的「一個搜尋 = 一個 HTTP 請求」定位仍然
乾淨，但要知道市場邊界在動。

---

## 8. 有些缺口是架構取捨，不是疏漏

- **G19 不能與複合 provider 並存**：這是「釘死 seam + 關掉內建列」換來的**確定性**（一張卡、不被第三方 provider 弄成歧義）。要保留這個優點就補不了 G19；只能靠文件說清楚。
- **G20 依賴 Tavily keyless**：keyless-first 的整個賣點就是這個通道；它不是可「補」的缺口，而是**已經寫進 README caveat 的風險**。唯一能緩解的是把 `mode` 的預設與說明做得更醒目。
- **G4/G5 的池功能**：與「單帳號、看得見」的定位其實相容（池也可以顯示狀態），但工作量最大。
- **G24 卡片位置**：不建議改——本外掛的價值之一就是取代 `web_search` 後端，卡片跟著 provider 走是合理的。

---

## 2026-09-23 第二批：G25 + G23 + G12/G15 + G9

- **G25 端點鎖定**：`allowCustomBaseURL` 預設 `false`。非官方 `baseURL` 會被 `search`、探針、
  狀態讀取三條路徑在建立請求之前拒絕，訊息指名該開關。這是防誤用，不是沙箱。
- **G23 卡片憑證**：卡片新增 API key 欄位，走 harness 自己的 `ctx.remote.credentials`
  （與出貨的 Models 設定頁同一條路）。`describe` 只回 `configured` / `source` / `writable`，
  **從不回傳值**，所以欄位在結構上是唯寫、永不預填；`writable: false` 時停用並顯示來源。
  **不變式（有測試）**：卡片輸入的金鑰只進 `credentials.set`，永不出現在探針或狀態請求裡。
- **G12 摘要上限**：`snippetChars` 預設 1200，超過截斷並附 `…`；`0` 維持原樣。這是行為變更。
- **G15 部分**：`searchDepth`、`maxResults` 上卡片；`baseURL`、`searchTimeoutMs`、`snippetChars`、
  `includeAnswer` 仍是檔案層級。
- **G9 逾時**：平台 `deadline()` 給每層搜尋自帶逾時（預設 12 秒、`searchTimeoutMs` 可調、最小 1 秒），
  專屬碼 `WEB_SEARCH_TIMEOUT` 與呼叫端取消分碼；search／probe／status 三條路徑都裝了。

## 優先序建議（成本 × 實際撞到的機率）

| 序 | 項目 | 為什麼先做 | 粗估成本 |
| --- | --- | --- | --- |
| ~~1~~ | ~~**G22 連通測試**~~ **已完成（0.3.0）** | 兩家主要競品都有；一次 `max_results: 1` 的請求，卻直接解決「設定完不知道會不會動」 | 小 |
| ~~1~~ | ~~**G12 摘要長度上限**~~ **已完成（0.3.0）**；G15 的 `searchDepth` / `maxResults` 一併上卡片 | — | 小 |
| ~~2~~ | ~~**G25 官方 host 鎖定**~~ **已完成（0.3.0）** | — | 小 |
| ~~3~~ | ~~**G6 錯誤分類**~~ **已完成（0.3.0）** | — | 小 |
| ~~4~~ | ~~**G23 卡片輸入 key**~~ **已完成（0.3.0）** | — | 中 |
| ~~5~~ | ~~**G5 keyless 用量可見度**~~ **已完成（0.5.0，本地計數）** | — | — |
| 6 | **G1/G2 多 key 池** | 2026-09-24 複掃後壓力升級：`@liustack/modsearch`（38k dl/月）已有多 key 池，「別人一整排、你完全沒有」的功能面現在下載量最高 | 大 |
| 7 | **G16/G17 工具與 fetch 面** | 建議走 `@moguiyu` 路線：**另加工具、不動 `web_search`**，避免與自身定位衝突 | 大 |
| ~~8~~ | ~~**G32 結果快取（LRU+TTL）**~~ **已完成（0.4.0）** | — | — |
| 9 | **G33 垂直搜尋**（條件式） | 只在打中文垂直市場時才值得（`dsh-zhihu-search` 3.7k/月是訊號） | 中～大 |

**不建議做**：G19（會毀掉架構賣點）、G31 之外的品牌類工作（優先序低於前四項）。