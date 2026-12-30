# 飛越屏東市 YouBike 2.0 地圖

以真實街廓重建的屏東市 3D 地景，搭配空中飛越語音導覽，介紹 YouBike 2.0／2.0E 路網、PBike 轉型、借還車操作與 TPASS 跨區通勤。

**線上網站**：<https://buddhaists.github.io/pingtung-youbike-3d/>

純靜態網站，不需建置步驟，把整個資料夾放上 GitHub Pages 即可使用。安裝成 App 後可離線瀏覽。

> 教育用途作品，並非 YouBike 或屏東縣政府的官方網站。費率與站點請以官方公告為準。

## 專案介紹

| 主題 | 內容 |
| --- | --- |
| 3D 地景 | 屏東市道路、鐵路、河川、公園與建物輪廓取自 OpenStreetMap，含日夜光影、水面反射與車流人流 |
| 站點 | 屏東市 77 站，連線時顯示即時可借車輛與空位，離線時顯示內建快照 |
| 導覽 | 11 章：市區全景、屏東火車站、屏東夜市、勝利星村、屏東公園阿猴城門、屏東總圖、屏東演藝廳、縣民公園、復興公園、萬年溪、跨區串聯 |
| 學習 | 認知（演進、費率、TPASS）、信念（減碳與公共精神）、行動（承諾清單）與 6 題測驗 |

### 功能

- **三種模式**：自動巡航、自由飛越、站點導覽，可隨時切換。
- **語音導覽**：預設 zh-TW 語音，字幕與鏡頭同步，可暫停、跳章、調整語速。
- **騎乘模擬**：選擇起訖站後計算路線、時間、車資與減碳量，走完靠卡／掃碼、取車、騎乘、還車、靠卡扣款的完整流程。
- **可點選物件**：人物（學生、市民、旅客、調度維護人員）、車柱、站點圖標。
- **儀表**：高度、經緯度、速度與羅盤、城市車況、個人里程與減碳統計。
- **音景**：以 Tone.js 即時合成風聲、水聲、鳥鳴、蟲鳴與車機提示音，可一鍵靜音。

## 操作說明

| 動作 | 電腦 | 手機 |
| --- | --- | --- |
| 旋轉視角 | 左鍵拖曳 | 單指拖曳 |
| 平移 | 右鍵拖曳 | 雙指拖曳 |
| 縮放 | 滾輪 | 雙指開合 |
| 自由飛越 | `W A S D` 移動、`Q E` 升降、方向鍵轉向、`Shift` 加速 | 左下搖桿、右下升降鈕 |
| 暫停／播放導覽 | `空白鍵`（自動巡航時） | 下方播放鈕 |
| 回到屏東市全景 | `H` 或「全景」 | 地圖圖示 |
| 靜音 | `M` 或喇叭圖示 | 喇叭圖示 |
| 關閉面板 | `Esc` | 面板右上角 |

「飛往站點」可用站名或路名搜尋。設定選單可調整場景時刻、語音、音量與畫質。裝置較慢時，把畫質改為「低」。

## 技術架構

| 層級 | 技術 |
| --- | --- |
| 3D | Three.js 0.188（WebGL） |
| 鏡頭動畫 | GSAP 3.15 |
| 音效 | Tone.js 15.1 |
| 語音 | Web Speech API |
| 離線 | Service Worker、Web App Manifest |
| 程式 | 原生 ES Modules 與 import map，無打包工具 |

```text
index.html            首頁
manifest.json  sw.js  PWA 設定與離線快取
css/style.css         版面、日夜主題、RWD
js/
  main.js             啟動、模式切換、介面綁定
  world.js            地形、道路、建築、水面、天空
  landmarks.js        地標模型
  actors.js           站點、車柱、車輛、人物、點選
  camera.js  tour.js  鏡頭與導覽流程
  audio.js            音景、音效、語音
  router.js  fare.js  路線計算與車資
  live.js             即時站點資料
  panels.js           站點、騎乘、儀表、學習面板
  content.js          導覽稿、人物故事、學習內容
data/                 城市幾何與站點快照
vendor/               第三方函式庫（本機副本）
assets/icons/         App 圖示
tools/                本機伺服器、資料與圖示產生工具
```

### 本機執行

ES Modules 不能直接用 `file://` 開啟，請啟動本機伺服器（需 Node.js 18 以上）：

```powershell
node tools/serve.mjs
```

開啟 <http://localhost:8080>。

### 修改內容

- 導覽稿、人物台詞與測驗題都在 `js/content.js`。
- 縣府補助期限為 `js/content.js` 的 `SUBSIDY_END`。過期後「前 30 分鐘補助」預設不勾選。
- 每次發布新版前，請更新 `sw.js` 的 `VERSION`，否則已造訪過的裝置會繼續使用舊快取。

## 部署到 GitHub Pages

1. 在 GitHub 建立新的 repository。
2. 上傳本資料夾的全部內容，讓 `index.html` 位於根目錄，並保留 `.nojekyll`。

   ```powershell
   git init -b main
   git add .
   git commit -m "Publish site"
   git remote add origin https://github.com/<帳號>/<repository>.git
   git push -u origin main
   ```

3. 到 repository 的 **Settings → Pages**，Source 選 **Deploy from a branch**，Branch 選 `main` 與 `/ (root)`，按 **Save**。
4. 約一兩分鐘後開啟 `https://<帳號>.github.io/<repository>/`。

所有路徑都是相對路徑，放在子目錄也能運作。離線與安裝功能需要 HTTPS，GitHub Pages 已預設提供。

## 哪些是真實資料，哪些是示意

- **真實資料**：道路、鐵路、河川、公園與已測繪建物的位置，以及站點座標、車柱數與可借車輛數。
- **程式生成**：OpenStreetMap 未測繪的沿街房屋依道路自動補上，不代表實際建物。行道樹、人物與車流亦同。
- **風格化模型**：地標依公開資料簡化重建，尺寸與細節並非測量成果。
- **放大比例**：人物、自行車與車柱放大 1.8 倍以便辨識。每站最多畫出 28 支車柱，實際數量以看板為準。
- **模擬內容**：車機燈號顏色與票卡餘額為教學示意，人物故事為虛構。
- **估計值**：減碳量依 YouBike 公布的每次 1.709 公里、0.178 kgCO₂e 換算。路線未考慮單行道與即時路況。

## 資料來源

- 地圖資料：© [OpenStreetMap](https://www.openstreetmap.org/copyright) 貢獻者，依 [ODbL](https://opendatacommons.org/licenses/odbl/) 授權。`data/city.json` 為衍生資料庫，再散布時須沿用 ODbL 並保留標示。
- 站點與即時車輛：[YouBike 公開站點資訊](https://www.youbike.com.tw/region/pthg/stations/)
- 費率：[YouBike 屏東縣收費說明](https://www.youbike.com.tw/region/pthg/rate/)
- 借還步驟：[會員租借方式](https://www.youbike.com.tw/region/main/rent-way/member/)、[常見問題](https://www.youbike.com.tw/region/pthg/faq/)
- PBike 與 YouBike 沿革：[維基百科](https://zh.wikipedia.org/wiki/屏東縣公共自行車租賃系統)、[中央社 2023-02-01](https://www.cna.com.tw/news/aloc/202302010208.aspx)、[自由時報](https://news.ltn.com.tw/news/life/breakingnews/5285964)

站點快照與費率查核日期：2026-12-30。

## 第三方授權

- Three.js、Tone.js：MIT，授權文字在 `vendor/licenses/`。
- GSAP：[GSAP Standard License](https://gsap.com/standard-license)，可免費使用，授權聲明保留在檔頭。
- YouBike 名稱屬其權利人所有。
