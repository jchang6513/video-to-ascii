# 影片轉 ASCII

把影片變成會動的 ASCII 文字，下載成一個可離線播放的 HTML 檔。不使用 AI，影片只在你的裝置上處理，不會上傳。

**線上版：** https://jchang6513.github.io/video-to-ascii/

## 用法

1. 選擇或拖入一段影片，MP4（H.264）最穩。
2. 選片段（最長 30 秒），邊看預覽邊調整精細度、對比、顏色、字元。
3. 按「轉換成 HTML」，確認成品後下載。

開啟下載的檔案會自動循環播放；點一下畫面或按空白鍵可以暫停，文字可以選取複製。檔案不含聲音。

## 開發

純 HTML、Canvas 與 JavaScript，沒有相依套件，也不用建置。

```sh
python3 -m http.server 8000
npm test
```

原理見 [docs/design.md](docs/design.md)。
