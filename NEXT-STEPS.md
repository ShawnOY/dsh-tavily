# dsh-tavily-keyless — 待辦交接

> **2026-09-25 註**：本文件描述的是 0.1.5 時代的工作狀態。plugin 已遷移到
> DSH 0.3.0-rc.4（0.6.0）：設定卡片從 `settings.plugin.item` slot 的舊 namespace
> 卡片，改為 `plugins.row.config` 的 row-config 卡片（key
> `@0x427567/dsh-tavily#web-search-tavily`），Host 端不再註冊 settings namespace。
> 涉及 UI 挂载点的條目以 README.md 與 `client.js` 為準。

三個獨立的收尾工作，**互不依賴**，可以分開做、分開驗收。難度由低到高：工作 1 是一行改動，工作 3 幾乎只是跑流程。

---

## 專案背景（沒有這段上下文會做錯）

**這是什麼**：一個 DeepSeek Harness（DSH）的 web search provider plugin，走 Tavily API。核心特色是 **keyless 優先**——先用 Tavily 的免 key 層，被拒才冷卻並改用使用者的 API key，而且**降級會在搜尋結果裡顯示出來**，不會默默切換。

| | |
|---|---|
| 本機路徑 | `/Users/shirelyhuang/Documents/Project/dsh-tavily-keyless` |
| GitHub | https://github.com/ShawnOY/dsh-tavily-keyless （public, MIT） |
| 套件名 | `dsh-tavily-keyless` |
| 版本 | `0.1.0` |
| 結構 | `index.js`（Node half）、`client.js`（瀏覽器 half，預建 bundle）、`cordis.patch.yml`（bundle patch）、`test/` |
| 已安裝於 | `~/.dsh/profiles/web/node_modules/dsh-tavily-keyless`，來源 `github:ShawnOY/dsh-tavily-keyless` |

**跑測試**：

```bash
cd /Users/shirelyhuang/Documents/Project/dsh-tavily-keyless
npm test          # 89 項斷言：provider 57 + client 32，目前全過
```

`node_modules` 已存在（為跑測試而裝）。**注意**：它裝的是 `@deepseek-ai/*` 的 npm 最新版（`0.1.5-rc.3`），而使用者的 harness 跑 `0.1.5-rc.2`。這對**測試**無所謂（測試都 stub 掉宿主），但**絕不能**把 repo 目錄直接掛進 harness 當載入來源——原因見最後一節。

---

## 工作 1：把 `max_results` 夾在 Tavily 的 20 上限

**為什麼**：Tavily 的 `/search` 上限是 20。目前 plugin 把 caller 傳來的值原封不動送出去，有人傳 30 就會被退件。另一個同類 plugin 有做這個夾限。

**改哪裡**：`index.js` 的 `attempt()` 方法。目前是：

```js
const requested = Number.isInteger(request.maxResults) && request.maxResults > 0 ? request.maxResults : options.maxResults;
```

**怎麼改**：

1. 在常數區加 `const TAVILY_MAX_RESULTS = 20;`（放在 `DEFAULT_MAX_RESULTS` 附近）
2. 把上面那行包成 `Math.min(TAVILY_MAX_RESULTS, …)`

`requested` 同時餵給請求 body 的 `max_results` 和 `mapTavilyResponse(payload, requested)`（後者用它切結果並算 `truncated`），所以在源頭夾一次就夠，兩個地方都會正確。

**判斷點（自己決定，兩者都合理）**：要不要同時把 `Config` 的 `maxResults` 加上 `.max(TAVILY_MAX_RESULTS)`，讓設定卡直接擋掉大於 20 的值？
- 只夾限：對既有設定完全相容，超過就靜默夾到 20（`truncated` 會是 true）
- 也加 schema 上限：UI 更早報錯，但若有人已在 patch 裡寫 30，載入時會驗證失敗

建議：**先只做夾限**，schema 上限列為後續選項。

**測試**（加在 `test/provider.test.mjs`，插在 live 區塊之前，記得把 live 的章節編號往後移）：

```js
console.log('N. max_results is clamped to Tavily\'s ceiling');
reset();
queue = [() => new Response(okBody(3), { status: 200 })];
await provider({ key: 'k' }).search({ query: 'q', maxResults: 30 });
check('a caller asking for 30 sends 20', seen.at(-1).body.max_results === 20, `(got ${seen.at(-1).body.max_results})`);
reset();
queue = [() => new Response(okBody(3), { status: 200 })];
await provider({ key: 'k', config: { maxResults: 50 } }).search({ query: 'q' });
check('a config asking for 50 sends 20', seen.at(-1).body.max_results === 20, `(got ${seen.at(-1).body.max_results})`);
```

**驗收**：`npm test` 全過（數字會從 89 增加）。

**收尾**：commit（英文 Conventional Commits）、`git push origin main`，然後更新安裝：

```bash
dsh plugin --profile web update dsh-tavily-keyless
```

---

## 工作 2：發佈到 npm

**為什麼**：npm 安裝是預編譯路徑，使用者不需要任何 build 授權。這個 plugin 本來就是純 JS 無建置步驟，所以 npm 與 GitHub 安裝的內容一樣，但 npm 有版本可 pin、有 `npm update` 可升級。

**名稱可用性**：`dsh-tavily-keyless` 先前查是**未被註冊**的（`dsh-tavily`、`dsh-web-search-tavily`、`dsh-search-tavily`、`dsh-tavily-provider` 都已被佔用，別用那幾個）。動手前先確認一次：

```bash
npm view dsh-tavily-keyless version    # 預期 404 / E404
```

**步驟**：

1. `package.json` 拿掉 `"private": true`（這是目前唯一的發佈阻擋）
2. 檢查 tarball 內容正確——`files` 白名單是 `["index.js", "client.js", "cordis.patch.yml"]`：

   ```bash
   npm pack --dry-run
   ```

   預期看到 `index.js`、`client.js`、`cordis.patch.yml`、`package.json`、`README.md`、`LICENSE`，**不應**出現 `test/`。

3. `npm publish`（可能需要 2FA）
4. 驗證：`npm view dsh-tavily-keyless version` → `0.1.0`
5. 更新 README 的安裝段落，加上 npm 形式：

   ```bash
   dsh plugin --profile web add dsh-tavily-keyless
   ```

6. commit + push

**絕對不要做的事**：**不要改套件名**。`cordis.patch.yml` 裡 insert row 的 `name:` 必須等於 `package.json` 的 `name`，否則那條 row 解析不到、plugin 整棵樹載入失敗。目前兩者都是 `dsh-tavily-keyless`，一致。真要改名，這兩個檔案必須同一個 commit 一起改。

**`publishConfig`**：目前是 `{"access": "public"}`。非 scoped 套件不需要它，留著無害。

**版本策略**：現在 `0.1.0`，第一次公開發佈就用它即可。

---

## 工作 3：投稿到 plugin 目錄站

**為什麼**：這些站是 DSH 生態系實際的曝光管道。它們會自動偵測 **bundle 契約**——本專案 `package.json` 的 `dsh.bundle.patch` 正是它們在找的東西，所以應該會直接通過。

**已具備的條件**（不用再做）：public repo、`dsh-plugin` topic（已設，另有 `deepseek-harness`、`tavily`、`web-search`）、MIT LICENSE 檔、含安裝說明的 README、bundle 契約。

**已知的目錄站**：

- https://dsh.directory
- https://dshhub.org
- https://dshplugin.market
- https://www.dshplugin.store
- https://awesome-dsh-plugin.com
- https://deepseekharness.io
- https://dsh.deepseek404.com
- https://cordis.run

**步驟**：

1. 先查 `ShawnOY/dsh-tavily-keyless` 是否**已經**被自動索引（有些站會掃 GitHub topic，可能不需投稿）：

   ```bash
   # 以站上搜尋或直接猜 URL 形式確認
   ```

2. 對需要投稿的站，送出 repo URL：`https://github.com/ShawnOY/dsh-tavily-keyless`
3. 若表單要求分類，選 **Web Search Provider / Browser & Web**
4. 記錄已投稿的站與日期（可用一個 checklist 記在 issue 或本檔案）

**驗收**：listing 頁面出現，且頁上的安裝指令 `dsh plugin --profile web add github:ShawnOY/dsh-tavily-keyless` 可用。

**行銷重點（README 已主打，投稿描述沿用）**：既有同類 plugin 已經有六個以上，本專案的差異化是 **keyless 優先 + 被拒後冷卻 + 降級在搜尋結果裡看得見**，外加四種憑證模式與 per-plugin 語言覆寫。不要只寫「Tavily web search」——那跟其他六個無法區分。

---

## 共通注意事項：踩過的坑，別再踩一次

1. **`dsh plugin add <本地目錄>` 對本 plugin 是壞的。** pnpm 把目錄依賴裝成 symlink，而 **Node 會把 symlink 解析成真實路徑**，所以 checkout 在 harness home 之外時，plugin 的 `@deepseek-ai/*` import 會往上找 checkout 自己的 `node_modules`（或什麼都找不到），開機失敗於 `Cannot find package '@deepseek-ai/schemastery'`。正確做法是 `github:` 或 npm 安裝（pnpm 會把套件放進 profile 內的真實目錄），本機開發則用 `npm pack` 裝 tarball。README 已寫明。

2. **（0.3.0-rc.4 起已改）UI 挂载點是 row-config slot。** 舊版靠 `settings.plugin.item` slot 認領 Host namespace；0.3.0-rc.4 起，卡片改認領 `plugins.row.config`（key `<package>#<row id>`），row 的 config 由 settings 服務以 volatile 欄位投影成 live form（`ctx.configForms.get('<row id>')`），并用 `configForms.whileServed([...])` 決定何時挂载。沒有卡片認領的 row 不會出現 configure 按鈕。本專案的 `client.js` 就是那個認領者。

3. **locale namespace 撞名是靜默失敗。** 錯誤長這樣：`locale namespace "X" already has locale "zh"`。恐怖的是 **server log 完全乾淨、頁面照常載入，只有那個 UI 功能默默消失**，錯誤只存在於瀏覽器 banner。本專案用套件專屬的 `web-search-tavily-keyless`，撞名機率極低，但若卡片沒出現，**先看瀏覽器 console，不是 server log**。

4. **診斷一律看實際組出的樹，不是 package.json**：

   ```bash
   dsh --profile web --dump-config
   ```

   這會印出機器實際開機用的樹。grep 你安裝的 bundle id，確認 row 真的在裡面。

5. **改完 `index.js` 或 `client.js` 一定要重啟 harness**：base 的 `hmr` row 是 `disabled: true`，新模組不會熱重載。而且**不要由 agent 自己重啟**——`dsh web` 就是使用者正在對話的 server，重啟會把 session 弄斷。請使用者重啟。

6. **改完 repo 要同步到安裝副本**，否則 harness 還是跑舊的：

   ```bash
   dsh plugin --profile web update dsh-tavily-keyless
   ```

7. **修改 `~/.dsh` 底下的任何東西都需要提權**（檔案沙箱預設只寫 session workspace）。repo 在 `~/Documents/Project/` 底下，同樣在 workspace 之外。

(End of file - total 176 lines)
