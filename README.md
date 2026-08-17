# TongBalance Technology 搜尋管理系統

這是從 AIAA 專案分離出的獨立搜尋管理網站，包含彼此獨立的「社團搜尋」與「Google 地圖店家搜尋」。

## 正式網站

部署後網址：

`https://tsai525275-svg.github.io/tongbalance-group-finder/`

## 專案內容

- `site/system.html`：原有社團搜尋（核心邏輯維持原樣）
- `site/maps-system.html`：Google 地圖店家搜尋
- `chrome-extension/`：原有社團搜尋擴充功能 1.9.0
- `maps-extension/`：獨立的 Google 地圖店家搜尋擴充功能
- `.github/workflows/deploy-pages.yml`：自動部署設定

## 安裝社團搜尋擴充功能

1. 開啟 `chrome://extensions/`。
2. 開啟右上角「開發人員模式」。
3. 按「載入未封裝項目」。
4. 選擇本專案的 `chrome-extension` 資料夾（不可改成 maps-extension）。
5. 開啟正式網站，右上角應顯示「已連線」。

## 安裝 Google 地圖店家搜尋擴充功能

1. 開啟 `chrome://extensions/` 並開啟「開發人員模式」。
2. 按「載入未封裝項目」。
3. 選擇本專案的 `maps-extension` 資料夾。
4. 重新整理 `maps-system.html`，右上角應顯示「已連線」。

兩個擴充功能各自使用不同程式與儲存空間，不會共用搜尋進度或結果。

## Google 地圖搜尋規則

- 支援任何國家、地區及 Unicode 關鍵字（包含中文與越南文）。
- 多個關鍵字共用一個合計目標，例如 3 個關鍵字合計搜尋 100 家。
- 結果會跨關鍵字去重，並以搜尋地區中心計算直線距離。
- 只保留設定半徑內、可由 Google Maps 實際頁面讀取的店家。
- 欄位包含店家名稱、行業、地址、電話、距離、Google Maps 網址及命中的關鍵字。
