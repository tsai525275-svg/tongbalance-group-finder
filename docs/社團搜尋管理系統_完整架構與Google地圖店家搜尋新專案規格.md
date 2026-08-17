# 社團搜尋管理系統完整架構報告

## 以及 Google 地圖店家搜尋新專案移植規格

- 文件版本：1.0
- 整理日期：2026-08-17
- 現行擴充功能版本：1.9.0
- 公司品牌：通衡科技／TongBalance Technology
- 現行獨立專案：`tongbalance-group-finder`
- 本文件用途：交給新的 AI、工程師或開發團隊，作為建立「Google 地圖店家搜尋管理系統」的需求與架構基準。

---

## 1. 重要原則

1. 社團搜尋系統與 AIAA 是兩個完全不同的產品，不得放在同一個專案、GitHub 儲存庫或部署流程。
2. 新的 Google 地圖店家搜尋系統也必須建立第三個獨立資料夾與獨立 GitHub 儲存庫。
3. 系統只可輸出實際從來源頁面或正式 API 取得的資料，禁止產生範例店家、假網址、假電話或推測資料。
4. 店家沒有公開電話時，電話欄位應留白並標示「未提供」，不得自行補造。
5. 每一筆結果必須保留來源網址，讓使用者可以自行驗證。
6. Chrome 擴充功能只是執行搜尋與擷取資料的工具；網站負責輸入條件、顯示進度、整理結果與匯出 Excel。
7. 現行系統不需要 Codex、ChatGPT 或生成式 AI 才能執行。它是一般 HTML、JavaScript、Chrome Extension 與 GitHub Pages 組成的自動化系統。

---

## 2. 現行社團搜尋系統的產品目的

使用者在網站輸入一個或多個關鍵字與目標數量，網站將工作交給 Chrome 擴充功能。擴充功能開啟 Google 搜尋頁，使用 `site:facebook.com/groups` 搜尋 Facebook 社團，從真正的 Google 結果頁擷取社團名稱與網址，去除重複資料後回傳網站，最後可匯出格式化 Excel。

主要輸入：

- 一個或多個搜尋關鍵字
- 目標社團數量，範圍 1～1000

主要輸出：

- 排名
- 社團名稱
- Facebook 社團網址
- 該筆資料使用的搜尋關鍵字
- 格式化 `.xlsx` Excel 檔案

---

## 3. 整體架構

```mermaid
flowchart LR
    U["使用者"] --> W["GitHub Pages 管理網站"]
    W <-->|"window.postMessage"| B["site-bridge.js 網站橋接程式"]
    B <-->|"chrome.runtime 訊息"| SW["Chrome Extension 背景服務"]
    SW --> T["Google 真實搜尋分頁"]
    T --> D["DOM 網址擷取與正規化"]
    D --> SW
    SW --> S["chrome.storage.local 進度與結果"]
    SW --> B
    B --> W
    W --> X["ExcelJS 產生 Excel"]
```

### 3.1 為什麼要採用「網站＋Chrome 擴充功能」

單純放在 GitHub Pages 的網頁受瀏覽器同源政策、CORS 與權限限制，不能任意讀取 Google 搜尋頁。Chrome 擴充功能取得使用者授權後，可以：

- 建立與控制 Google 搜尋分頁。
- 等待搜尋頁載入完成。
- 在該分頁執行 DOM 擷取程式。
- 使用本機瀏覽器狀態處理真人驗證。
- 將結果送回管理網站。
- 將搜尋進度保存在使用者瀏覽器中。

---

## 4. 現行專案資料夾結構

```text
tongbalance-group-finder/
├─ .github/
│  └─ workflows/
│     └─ deploy-pages.yml       # 將 site/ 發布到 gh-pages
├─ chrome-extension/
│  ├─ manifest.json             # Manifest V3、權限、版本、網址白名單
│  ├─ background.js             # 搜尋主流程、翻頁、重試、續搜、去重
│  ├─ site-bridge.js            # 網站與擴充功能之間的訊息橋接
│  ├─ collector.js              # Google 搜尋頁的內容腳本掛載點
│  ├─ popup.html                # 擴充功能彈出視窗
│  ├─ popup.css
│  └─ popup.js
├─ site/
│  ├─ index.html                # 品牌首頁與「進入系統」按鈕
│  ├─ system.html               # 後台管理式搜尋介面
│  ├─ script.js                 # 網站狀態、表格、訊息、Excel 匯出
│  └─ assets/
│     └─ group-finder-home-hero.png
├─ docs/
│  └─ 本報告
├─ chrome-extension.zip         # 給其他使用者的擴充功能壓縮檔
├─ .gitignore
└─ README.md
```

---

## 5. 使用的技術、技能與功能

### 5.1 網站技術

- HTML5：首頁、管理系統、輸入表單與結果表格。
- CSS／Tailwind CSS CDN：後台管理介面、響應式版面、狀態顏色。
- 原生 JavaScript：表單、結果渲染、狀態管理與跨程式訊息。
- ExcelJS 4.4.0：在瀏覽器中直接製作 `.xlsx` 檔案。
- GitHub Pages：公開網站託管。
- GitHub Actions：每次推送 `main` 後，將 `site/` 發布到 `gh-pages`。

### 5.2 Chrome 擴充功能技術

- Chrome Extension Manifest V3。
- Service Worker 背景程式。
- `chrome.tabs`：建立、更新、切換與關閉搜尋分頁。
- `chrome.scripting`：在 Google 結果頁執行 DOM 擷取。
- `chrome.storage.local`：保存結果、狀態與中斷點。
- `chrome.runtime.sendMessage`／`chrome.tabs.sendMessage`：擴充功能內部通訊。
- Content Script：把一般網站訊息安全轉交給擴充功能。

### 5.3 自動化與資料技能

- 瀏覽器分頁自動化。
- DOM 元素與超連結擷取。
- Google 重新導向網址還原。
- URL 正規化。
- `Set` 去除重複網址。
- 多關鍵字拆分與輪流搜尋。
- 固定間隔換頁。
- 指數式等待重試。
- 真人驗證偵測與續搜中斷點。
- Excel 欄寬、凍結標題列、篩選、超連結與交錯底色。

---

## 6. 網站與擴充功能通訊協定

網站不能直接呼叫 Chrome Extension API，因此使用兩層訊息：

1. `site/script.js` 使用 `window.postMessage`。
2. `site-bridge.js` 接收訊息，再使用 `chrome.runtime.sendMessage` 交給背景程式。

### 6.1 網站傳給擴充功能

| 訊息 | 用途 |
|---|---|
| `PING` | 檢查擴充功能是否存在與是否連線 |
| `START_SEARCH` | 傳送關鍵字與目標數量，開始新的搜尋 |
| `RESUME_SEARCH` | 從儲存的中斷點繼續搜尋 |
| `RESET_SEARCH` | 取消目前工作並清除結果與進度 |

### 6.2 擴充功能傳回網站

| 訊息 | 用途 |
|---|---|
| `EXTENSION_READY` | 告知已連線，並回傳是否有可續搜進度 |
| `SEARCH_STATUS` | 更新搜尋中的文字狀態 |
| `SEARCH_BLOCKED` | Google 要求真人驗證，搜尋暫停 |
| `SEARCH_RESULTS` | 回傳完整結果、要求數量與是否已耗盡結果 |

### 6.3 訊息來源識別

目前使用兩個固定來源字串：

- 網站：`aiaa-group-finder-page`
- 擴充功能：`aiaa-group-finder-extension`

新專案不應再使用 `aiaa` 名稱。Google 地圖新系統應改成：

- `tongbalance-maps-finder-page`
- `tongbalance-maps-finder-extension`

---

## 7. 社團搜尋完整邏輯

### 7.1 關鍵字解析

關鍵字支援：

- 換行
- 半形或全形逗號
- 頓號
- 分號
- 直線符號 `|`
- `或`／`OR`

每個關鍵字會各自建立 Google 查詢：

```text
site:facebook.com/groups 關鍵字
```

多個關鍵字會分配目標數量。例如要求 100 筆、輸入兩個關鍵字，第一個關鍵字先收集約 50 筆，再用第二個關鍵字補到 100 筆；重複網址不重複計算。

### 7.2 Google 搜尋網址

搜尋網址由程式產生，包含：

- `q`：查詢文字
- `num=10`：每頁要求 10 筆
- `start`：0、10、20……代表頁次偏移
- `hl=zh-TW`：繁體中文介面
- `pws=0`：降低個人化影響

### 7.3 分頁與 DOM 擷取

1. 每個關鍵字建立一個 Google 搜尋分頁。
2. 更新分頁網址到指定的 `start` 偏移。
3. 等待分頁載入完成。
4. 使用 `chrome.scripting.executeScript` 掃描頁面內所有 `<a href>`。
5. 若 Google 使用 `q` 或 `url` 參數包裝 Facebook 網址，先還原目標網址。
6. 只保留符合下列格式的網址：

```text
https://www.facebook.com/groups/{社團識別碼或名稱}
```

7. 將 HTTP 統一成 HTTPS。
8. 使用 `Set` 依網址去重。
9. 儲存超連結文字作為社團名稱；名稱不存在時顯示「Facebook 社團」。

### 7.4 速度、重試與驗證

- 每次換頁固定等待 12 秒。
- 每頁最多額外重試 2 次。
- 第一次重試等待 12 秒，第二次等待 24 秒。
- 若網址出現 Google `/sorry/`，視為真人驗證。
- 驗證時將搜尋分頁切換到前景，讓使用者完成驗證。
- 中斷點會保留關鍵字、數量、目前關鍵字索引、頁次、偏移與已取得結果。
- 使用者完成驗證後可按「繼續搜尋」。

### 7.5 搜尋狀態資料

`chrome.storage.local` 主要保存：

```text
lastStatus
lastResults
searchCheckpoint
```

`searchCheckpoint` 概念資料：

```json
{
  "keywords": "越南房地產\nBất động sản Việt Nam",
  "count": 100,
  "queryIndex": 0,
  "start": 30,
  "pageNumber": 4,
  "results": [],
  "status": "running"
}
```

---

## 8. 網站介面功能

### 8.1 首頁

- 品牌名稱「通衡科技」。
- 英文名稱「TongBalance Technology」。
- TH 品牌標誌。
- 單張主視覺圖片。
- 「進入系統」按鈕連到 `system.html`。

### 8.2 管理系統

- 左側導覽：首頁、社團搜尋、搜尋結果、Excel 匯出。
- 右上角連線狀態：已連線／未連線。
- 關鍵字輸入框。
- 目標數量輸入框。
- 開始搜尋／繼續搜尋按鈕。
- 重新搜尋按鈕。
- 下載 Excel 按鈕。
- 即時搜尋狀態。
- 結果表格。

### 8.3 Excel 匯出

網站使用 ExcelJS 在本機產生 Excel，不需要後端伺服器。功能包含：

- 檔案格式：`.xlsx`
- 工作表名稱：社團搜尋結果
- 凍結第一列
- 自動篩選
- 藍色標題列
- 自動換行與設定欄寬
- 網址為可點擊超連結
- 橫向列印與符合頁寬

---

## 9. 現行系統限制

1. Google 搜尋結果數量不保證等於使用者要求數量；系統只能收集 Google 實際提供且不重複的結果。
2. Google 可能出現真人驗證、流量限制或暫時沒有更多結果。
3. Google 頁面 DOM 或重新導向格式變更後，擷取規則可能需要更新。
4. Facebook 私密、刪除、限制地區或限制帳號的社團網址可能無法開啟。
5. Google 搜尋結果顯示的文字可能包含摘要，不一定是乾淨的正式社團名稱。
6. Chrome Service Worker 可能被瀏覽器暫停，因此重要進度必須寫入 `chrome.storage.local`。
7. 目標數量 1000 是上限，不代表 Google 一定能提供 1000 個有效且不同的結果。

---

# Google 地圖店家搜尋管理系統新專案規格

## 10. 新系統目標

建立完全獨立、專門搜尋越南店家的「Google 地圖店家搜尋管理系統」。使用者可以：

- 直接輸入包含越南地點與行業的完整關鍵字，不使用台灣縣市或行政區下拉選單。
- 使用中文或越南文搜尋，例如「胡志明市第1郡當鋪」或 `tiệm cầm đồ Quận 1 TP.HCM`。
- 由系統根據關鍵字中的越南城市／郡／區域解析搜尋中心。
- 設定半徑，例如預設 30 公里。
- 輸入一個或多個產業／店家關鍵字。
- 設定希望取得的店家數量。
- 按「開始搜尋」。
- 取得店家名稱、地址、電話、店家行業與 Google Maps 來源網址。
- 在結果中顯示距離搜尋中心多少公里。
- 匯出格式化 Excel。

建議新專案名稱：

```text
tongbalance-maps-business-finder
```

禁止放入：

```text
aiaa-platform-v2
tongbalance-group-finder
```

---

## 11. Google 地圖新系統建議架構

```mermaid
flowchart LR
    U["使用者輸入越南地點＋行業關鍵字、半徑與數量"] --> W["店家搜尋管理網站"]
    W --> G["越南地點文字與中心座標解析"]
    W <-->|"工作與進度訊息"| E["Chrome Extension"]
    E --> M["Google Maps 網頁搜尋分頁"]
    M --> C["結果清單捲動與店家詳情擷取"]
    C --> N["資料正規化與去重"]
    N --> R["半徑距離篩選"]
    R --> W
    W --> X["Excel 匯出"]
```

### 11.1 建議提供兩種資料來源模式

#### 模式 A：Google Places 正式 API（正式商用建議）

- 優點：資料結構穩定、通常能取得 place ID、座標、地址、類別與電話。
- 缺點：需要 Google Cloud 帳號、API 金鑰、帳務設定及使用費用。
- API 金鑰不可寫在公開 GitHub Pages 或 Chrome 擴充功能內。
- 若採 API，必須增加 Cloudflare Worker、Vercel Function 或其他後端代理，並將金鑰放在伺服器環境變數。
- 實際 API 名稱、欄位與費率應依開發時的 Google 官方文件確認。

#### 模式 B：Chrome 擴充功能操作 Google Maps 網頁

- 優點：沿用現行「網站＋擴充功能」概念，不需要把 API 金鑰放在前端。
- 缺點：Google Maps 是動態頁面與無限捲動，DOM 變更時需要維護；結果數量也不保證達標。
- 必須遵守 Google 服務條款與所在地法律。
- 遇到登入、真人驗證或限制頁時，系統應暫停並讓使用者處理，不得嘗試繞過驗證。

使用者指定要搜尋 Google 地圖網頁版，因此第一版可以先做模式 B；若要長期提供多人正式使用，建議評估模式 A。

---

## 12. Google 地圖新系統輸入欄位

| 欄位 | 規格 |
|---|---|
| 搜尋國家 | 固定為越南，不提供其他國家選項 |
| 關鍵字 | 每行一個，必須可輸入中文或越南文，地點直接寫在關鍵字中 |
| 搜尋中心 | 從關鍵字中的越南城市、郡、縣或區域解析；無法解析時提示使用者補充地點 |
| 半徑 | 公里數，預設 30，可設定合理上下限 |
| 目標數量 | 使用者希望取得的店家數量 |

### 12.1 越南地點與多語言關鍵字

系統不得限制只能輸入中文。所有輸入、訊息、儲存與 Excel 都必須使用 UTF-8／Unicode，正確保留越南文變音符號。

有效範例：

```text
胡志明市第1郡當鋪
tiệm cầm đồ Quận 1 Thành phố Hồ Chí Minh
河內還劍郡咖啡廳
quán cà phê Hoàn Kiếm Hà Nội
峴港海州郡房地產公司
công ty bất động sản Hải Châu Đà Nẵng
```

程式應將使用者輸入的整行文字原樣交給 Google Maps 搜尋，不得翻譯、刪除越南文符號或只取其中一部分。半徑中心可由 Google Maps 的地點結果、地圖中心或地理編碼服務解析。若關鍵字沒有明確越南地點，應提示使用者補充城市、郡、縣或區域，不可自行假設位置。

---

## 13. Google Maps 網頁自動化邏輯

### 13.1 建立查詢

概念查詢文字：

```text
{越南地點＋店家／行業關鍵字原文}
```

例如：

```text
胡志明市第1郡當鋪
tiệm cầm đồ Quận 1 TP.HCM
```

擴充功能將每一行關鍵字原樣建立 Google Maps 搜尋，不進行中文限定。Google Maps 定位到越南地點後，系統取得該地點中心座標並套用使用者設定的公里半徑。

### 13.2 擷取流程

1. 開啟或重用一個 Google Maps 搜尋分頁。
2. 等待地圖與搜尋結果清單出現。
3. 尋找結果清單容器，通常是具有 `role="feed"` 的可捲動區域；選擇器應集中在 `maps-collector.js`，方便日後維護。
4. 逐步向下捲動結果清單。
5. 收集每個店家的 Google Maps 詳情連結或 place ID。
6. 依序開啟店家詳情面板。
7. 擷取：店家名稱、類別、地址、電話、網址、座標、Google Maps URL。
8. 正規化電話、地址與網址。
9. 以 place ID 優先去重；沒有 place ID 時使用名稱＋地址或名稱＋電話去重。
10. 計算店家座標與搜尋中心的直線距離。
11. 只保留距離小於或等於設定半徑的店家。
12. 達到目標數量、結果到底或連續多次捲動沒有新店家時停止。

### 13.3 距離計算

使用 Haversine 公式計算兩個經緯度座標之間的距離：

```text
distanceKm = haversine(centerLat, centerLng, shopLat, shopLng)
```

半徑判斷：

```text
distanceKm <= radiusKm
```

注意：這是直線距離，不是道路行車距離。介面與報告必須清楚標示「直線距離」。如果需要行車距離，必須另外使用路線服務。

---

## 14. Google 地圖店家資料模型

每筆結果建議使用以下格式：

```json
{
  "rank": 1,
  "keyword": "tiệm cầm đồ Quận 1 TP.HCM",
  "name": "越南店家名稱原文",
  "category": "店家行業原文",
  "address": "越南完整地址原文",
  "phone": "+84 ...",
  "country": "Việt Nam",
  "city": "Thành phố Hồ Chí Minh",
  "district": "Quận 1",
  "latitude": 10.776,
  "longitude": 106.700,
  "distanceKm": 2.45,
  "mapsUrl": "https://www.google.com/maps/...",
  "placeId": "可取得時保存",
  "collectedAt": "2026-08-17T10:00:00+07:00"
}
```

### 14.1 缺少資料的處理

- 沒有電話：空字串或「未提供」。
- 沒有類別：空字串，不推測。
- 無法取得座標：標示「無法計算距離」，不要納入嚴格半徑結果，或放入待確認清單。
- 地址不完整：保留 Google Maps 顯示的原文。
- 每一筆都要保留 `mapsUrl`。

---

## 15. Google 地圖新系統狀態機

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> validating: 按開始搜尋
    validating --> opening_map: 條件有效
    validating --> error: 條件錯誤
    opening_map --> collecting_list
    collecting_list --> collecting_detail
    collecting_detail --> filtering_radius
    filtering_radius --> collecting_list: 尚未達標
    filtering_radius --> completed: 達標或沒有更多結果
    collecting_list --> blocked: 真人驗證或限制
    collecting_detail --> blocked: 真人驗證或限制
    blocked --> collecting_list: 使用者完成後繼續
    idle --> [*]
    completed --> idle: 重新搜尋
    error --> idle: 修正條件
```

應保存的中斷點：

```json
{
  "keywordIndex": 0,
  "currentKeyword": "咖啡廳",
  "scrollCount": 12,
  "nextPlaceIndex": 28,
  "center": { "lat": 25.033, "lng": 121.566 },
  "radiusKm": 30,
  "results": [],
  "visitedPlaceIds": [],
  "status": "collecting"
}
```

---

## 16. Google 地圖新專案資料夾建議

```text
tongbalance-maps-business-finder/
├─ .github/
│  └─ workflows/
│     └─ deploy-pages.yml
├─ site/
│  ├─ index.html
│  ├─ system.html
│  ├─ script.js
│  ├─ data/
│  │  └─ taiwan-district-centers.json
│  └─ assets/
├─ chrome-extension/
│  ├─ manifest.json
│  ├─ background.js
│  ├─ site-bridge.js
│  ├─ maps-collector.js
│  ├─ popup.html
│  ├─ popup.css
│  └─ popup.js
├─ docs/
│  ├─ architecture.md
│  └─ testing.md
├─ tests/
├─ chrome-extension.zip
├─ README.md
└─ .gitignore
```

若使用正式 Places API，另外增加：

```text
worker/
├─ src/index.js
├─ wrangler.jsonc
└─ package.json
```

---

## 17. Google 地圖新系統建議權限

網頁自動化版本的 Manifest V3 概念：

```json
{
  "permissions": ["tabs", "storage", "scripting", "activeTab"],
  "host_permissions": [
    "https://www.google.com/maps/*",
    "https://tsai525275-svg.github.io/tongbalance-maps-business-finder/*"
  ]
}
```

權限應採最小化原則，不要使用與功能無關的網站或瀏覽器權限。

---

## 18. Google 地圖新系統 Excel 規格

建議欄位順序：

1. 排名
2. 搜尋關鍵字
3. 店家名稱
4. 店家行業／類別
5. 地址
6. 電話
7. 越南城市／省
8. 郡／縣／區域
9. 距離（公里，直線距離）
10. 緯度
11. 經度
12. Google Maps 網址
13. 擷取時間

格式要求：

- 第一列凍結。
- 啟用篩選。
- 地址與店名自動換行。
- 電話欄設為文字格式，避免前置零消失。
- Google Maps 網址為可點擊超連結。
- 距離顯示至小數點後兩位。
- 缺少電話時顯示「未提供」。

---

## 19. 驗收標準

### 19.1 基本功能

- 網站能正確判斷擴充功能已連線或未連線。
- 搜尋範圍固定為越南。
- 不使用台灣縣市或行政區下拉選單。
- 中文與越南文關鍵字都能完整送往 Google Maps 搜尋。
- 越南文變音符號不得遺失或變成亂碼。
- 可設定半徑公里數。
- 可輸入多個關鍵字。
- 可設定目標店家數量。
- 按開始後確實開啟 Google Maps 網頁搜尋。
- 系統不顯示任何預先寫死或生成的假店家。

### 19.2 資料正確性

- 店家名稱、地址、電話與類別必須來自 Google Maps 實際頁面或正式 API。
- 每筆都有可驗證的 Google Maps 網址。
- 重複 place ID 不可重複列入。
- 半徑篩選有單元測試。
- 電話缺少時留白或標示未提供。

### 19.3 穩定性

- 地圖清單尚未載入時不可直接判定完成。
- 捲動沒有新資料時應重試有限次數，而不是無限循環。
- 真人驗證時必須暫停並保存進度。
- 擴充功能重新載入後，可以從保存的中斷點恢復。
- 使用者按重新搜尋後，舊的結果與進度必須清除。

### 19.4 匯出

- Excel 能用 Microsoft Excel 正常開啟。
- 中文不亂碼。
- 電話前置零不消失。
- 超連結可點擊。
- 匯出筆數與畫面結果一致。

---

## 20. 建議開發順序

### 第一階段：建立獨立專案

- 新建 `tongbalance-maps-business-finder`。
- 建立獨立 Git 儲存庫。
- 不複製 AIAA 的 `.git`、部署設定或應用程式程式碼。
- 只參考社團搜尋系統的通訊架構與管理介面概念。

### 第二階段：網站輸入介面

- 完成多語言關鍵字、半徑與數量欄位；不建立台灣縣市下拉選單。
- 完成連線狀態、結果表格與重新搜尋。

### 第三階段：Chrome 擴充功能通訊

- 完成 PING／READY。
- 完成開始、重設、續搜與狀態訊息。

### 第四階段：Google Maps 擷取

- 先完成單一越南地點＋行業關鍵字的前 10 筆。
- 再加入無限捲動、詳情資料、去重、半徑篩選。
- 最後加入多關鍵字、目標數量與續搜。

### 第五階段：Excel 與完整測試

- 加入 ExcelJS。
- 測試中文、電話、地址、超連結與大量資料。
- 使用胡志明市、河內與峴港等越南地點，分別以中文及越南文產業關鍵字驗證。

### 第六階段：獨立部署

- 建立新的 GitHub Pages 網址。
- 擴充功能只允許新網站網址與 Google Maps 網址。
- 產生獨立的擴充功能 ZIP。
- 不修改 AIAA 與社團搜尋系統的 GitHub Pages 設定。

---

## 21. 可直接交給新專案的開發指令摘要

請建立一個完全獨立的 `tongbalance-maps-business-finder` 專案，不得放入 AIAA 或 `tongbalance-group-finder`。系統採「GitHub Pages 管理網站＋Chrome Extension Manifest V3」架構，搜尋國家固定為越南，不建立台灣縣市或行政區下拉選單。使用者直接輸入包含越南地點與行業的完整關鍵字，例如「胡志明市第1郡當鋪」或 `tiệm cầm đồ Quận 1 TP.HCM`；必須同時支援中文、越南文與越南文變音符號。使用者另可設定半徑公里數與目標數量。按開始後，擴充功能將每一行關鍵字原樣交給 Google Maps 網頁版搜尋，取得真實店家名稱、地址、公開電話、店家類別、經緯度與 Google Maps 來源網址，去除重複資料，使用 Haversine 公式只保留指定半徑內的結果，並回傳網站顯示及匯出格式化 Excel。不得產生假資料；缺少電話或類別必須留白或標示未提供。遇到真人驗證必須暫停、保存進度，完成驗證後可以續搜。每一筆結果都必須包含可驗證的 Google Maps 網址。

---

## 22. 最終建議

社團搜尋系統適合做為「網站與 Chrome 擴充功能如何通訊、如何保存進度、如何整理結果及匯出 Excel」的架構範本；Google Maps 的頁面結構與搜尋方式和一般 Google 網頁搜尋差異很大，不能只把 `site:facebook.com/groups` 換成店家關鍵字。Google Maps 新系統必須重寫地圖清單捲動、店家詳情擷取、座標取得、半徑計算與 place ID 去重模組。

新系統應優先確保資料真實、來源可驗證、缺少資料不造假，以及與其他產品完全分離。
