# CreateAI 加長錄音版

這是 micro:bit 基金會開源專案 [CreateAI（ml-trainer）](https://github.com/microbit-foundation/ml-trainer) 的修改版（MIT 授權）。

## 改了什麼

- 「設定」（右上齒輪 → 設置）多了 **錄音長度**：1.0、1.1、1.2 … 2.0 秒（每 0.1 秒一檔），預設 **2.0 秒**。
- 錄音長度只套用在 **還沒有錄音** 的專案。一個專案裡所有錄音必須一樣長，所以已經有錄音的專案會維持原本長度（設定裡會顯示目前長度）。要換長度請開新專案，或刪掉所有錄音。
- 匯入舊專案時，會依錄音記錄的長度（或樣本數）自動判斷，之前做的 3 秒等專案照常可用。
- 下載到 micro:bit 的模型也會使用同樣的長度，micro:bit 端不需要改韌體。
- 只支援 micro:bit V2（和原版相同）。

## 本地端執行

需要 Node.js 24 以上。

```bash
npm ci
npm run build
npx vite preview --port 4173
```

用 Chrome 或 Edge 打開 http://localhost:4173 。連接 micro:bit 用到的 WebUSB / Web Bluetooth 只在 `localhost` 或 `https` 網址下能用，所以請用 localhost，不要用電腦的區網 IP。

開發模式：`npm run dev`。

## GitHub Pages

`.github/workflows/pages.yml` 會在推送到 `main` 時自動建置並部署到 `https://<帳號>.github.io/<儲存庫名稱>/`。第一次需要在儲存庫 Settings → Pages 把 Source 設成 **GitHub Actions**。
