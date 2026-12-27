# CAD 銲接點位匯入

將 `BKmatchImport.js` 與 `welding-tracker.html`（部署時亦為 `index.html`）放在同一層，保留既有 `welding-assets` 資料夾。直接開啟 HTML 或 GitHub Pages 均可使用，不需 API 或網路解析服務。

## 操作

1. 匯入並選取對應樓層的平面圖。
2. 按平面圖標題列的「匯入 CAD 銲接點位」，選取 JSON；也能拖曳 JSON 到平面圖或視窗中的檔案區。
3. 檢查預覽：藍點將新增、橘點重複略過、灰點為原有點位。顯示可匯入、重複及失敗數量。
4. 有 PDF 留白或旋轉時，展開座標校正，輸入有效區域的左／上位置、寬／高百分比及順時針角度。預覽即時更新，超出圖面的列不建立；不會偷偷截到邊界。校正只影響本次新增點位，已存在的點位不移動。
5. 按「確認匯入」才正式建立並自動儲存。新點沿用 P 編號及「預定電銲位置」。CAD `status` 先保留於來源資料，不會自動改變施工狀態。
6. 點選匯入點後，使用原本的狀態、日期、照片、尺寸與刪除功能。在「位置、日期與照片 → CAD 來源與點位位置」可調整 X／Y 百分比，再按原有儲存鈕；原始 CAD 座標保留。

## 座標與校正

網站本來就使用圖面相對座標，直接使用 JSON 的 `x`、`y`，不再次翻轉 Y。顯示位置是 `x × plan.width × scale`、`y × plan.height × scale`，不以瀏覽器寬高計算。

預設有效區為整張圖。旋轉先以標準化區域中心 `(0.5, 0.5)` 進行，再映射至有效區域。90° 時 `(x,y)` 變為 `(1-y,x)`。之後 `x' = 左位置/100 + 旋轉後x × 有效寬度/100`，Y 同理。左右／上下位置允許負值，方便處理裁切，但最終點位必須在圖內。確認成功後，該圖的校正值會作為下次匯入預設。

## 資料與重複判斷

- 範例見 `BKmatchImport-example.json`。要求 `coordinateSystem: normalized`、`origin: top-left`、正數 width／height 與 points 陣列；count 若提供必須符合陣列長度。
- 每列 id 必填（文字或有限數字）；x／y 必須為數值 0～1。cadX／cadY 若有提供，必須為有限數字。無效列會顯示失敗原因；其餘有效列可確認匯入。
- 重複鍵是「網站圖面 ID＋樓層＋CAD id」，同檔重複也會略過。不同圖面即使名稱相同、CAD id 相同仍可匯入。同一張圖、同一樓層同名 id 視為同一點；來源 CAD 應提供穩定且唯一的 id。
- 原生點位增加可選的 `cadImport` 欄位，包含版本、sourceId、floor、原始 source、文件資訊 document、校正值、檔名及匯入時間。member、section、floor、zone、weldType、weldSize、drawing、status 與未知擴充欄位均保留。member 如有提供會作為原生位置名稱，最多 160 字。
- 完整專案 ZIP 的 `project.json` 及本機 IndexedDB 會保存來源欄位；原有 CSV 欄位與格式不變，不另外塞入 CAD 欄位。標記 PNG、列印與篩選使用原生點位。
- 舊專案不需遷移；沒有 cadImport 不受影響。取消預覽不會修改專案；匯入儲存失敗會回復原資料，不保留半批點位。

## 載入與修改位置

HTML 開頭載入 `<script src="BKmatchImport.js"></script>`。主程式尾端以 `BKmatchImport.mount(host)` 提供目前專案、目前圖面、可否作業、訊息、原生提交及按鈕／拖曳容器；外掛不直接操作主程式的 state 或 IndexedDB。

主程式僅另加三個接點：openPoint 呼叫 editPoint；點位儲存合併 readPointPosition；專案驗證呼叫 validateRecord。匯入提交仍使用原有 newPoint、persist、renderStats、drawOverlay。外掛以一般 script 封裝，支援本機 file URL，不需 ES module 伺服器。

## 限制

- 尚未連接 AutoCAD 即時讀取，也不自動辨識 PDF 留白或 CAD 列印範圍；需自行對照預覽校正。CAD 與平面圖須對應同一列印範圍。
- 提供相對範圍／旋轉校正，沒有三點透視、局部變形或控制點自動配準。任意角度在標準化區域旋轉；不同長寬比的圖面建議先在 CAD／PDF 端校正旋轉，再設定有效範圍。
- 同次最多 20,000 點、JSON 最大 10 MB；檢查明細顯示前 300 筆，圖形預覽、總數與匯入處理全部資料。大量點位的原生 DOM 顯示速度仍受裝置效能影響。
- 改變 CAD id 會視為新點；重複匯入不更新已存在的點。需要移位可編輯原生位置；刪除後可重新匯入。請避免用同一網站圖面承載未標明 floor 的不同樓層。
- 實體手機／iPad 與現場 CAD 列印套圖仍需使用者核對；已在 Chrome 模擬解析度與觸控條件測試。
