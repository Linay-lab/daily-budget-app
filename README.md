# 每日預算帳本（PWA）

iPhone、Android、電腦都能用的記帳 App。用瀏覽器打開後「加入主畫面」就像一般 App 一樣使用。開放註冊，每個人的資料互相隔離。

## 功能
- **首頁**：今天還可以花多少、記一筆、出示手機條碼載具、掃紙本發票 QR Code 入帳
- **每日預算自動生成**：(月預算 − 固定支出 − 已花 − 手動指定日) ÷ 剩餘天數，可單日手動修改
- **分類預算**：每類每月上限，用到 80% 首頁提醒
- **固定支出**：房租、訂閱每月自動入帳，先從月預算扣除，不擠壓單日額度
- **統計**：每日花費 vs 自動預算、分類支出（含上月與分類預算對照）、近 6 個月
- **載具匯入**：財政部平台 CSV（M|D 格式或一般 CSV），重複發票自動略過，已記過的同一筆自動配對補店名
- **排除／刪除規則**：關鍵字自動排除預算或不匯入
- **帳戶**：銀行／信用卡／現金餘額、對帳校正、ATM 提款、繳卡費
- **付款後自動入帳**：iPhone 捷徑（Apple Pay 交易）或 Android MacroDroid（讀通知）呼叫 `/api/ingest`

## 先試玩（不需要任何設定）
```bash
npm install
npm run dev
```
打開 http://localhost:3000 。沒設定 Supabase 時會自動進入「試玩模式」，資料存在瀏覽器裡。

## 正式上線（約 15 分鐘）
所有資料表都放在獨立的 `budget` schema，可以和其他 App 共用同一個 Supabase 專案，不會動到 `public` 的資料表，也不會在 `auth.users` 加觸發器。

1. **Supabase**（新專案或既有專案都可以）
   - SQL Editor → 貼上 `supabase/schema.sql` 執行。
   - Project Settings → Data API（或 API）→ **Exposed schemas** 加入 `budget`，儲存。原本的 `public` 等項目保留不要刪。
   - Authentication → URL Configuration → **Redirect URLs** 加入記帳 App 的網址（例如 `https://your-app.vercel.app/**`）。
     與其他 App 共用專案時**不要改 Site URL**，那是另一個 App 在用的。
2. **GitHub**：程式在 `Linay-lab/daily-budget-app`。
3. **Vercel**：Import 該 repo，Environment Variables 填入：
   - `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`（Supabase → Project Settings → API）
   - `SUPABASE_SERVICE_ROLE_KEY`（同一頁的 service_role，只給伺服器用，不要外流）
4. 部署完成後用手機打開網址：
   - iPhone：Safari → 分享 → 加入主畫面
   - Android：Chrome → ⋮ → 安裝應用程式／加到主畫面

共用專案時要知道：登入帳號是同一套，另一個 App 的使用者可以用同一組 Email 登入記帳 App，但兩邊的資料彼此看不到；註冊確認信也會用該專案的信件範本。

## 自動入帳 API
`POST /api/ingest`，JSON：
```json
{ "token": "設定頁的金鑰", "amount": "NT$120", "merchant": "全家", "card": "國泰CUBE" }
```
或傳 `text`（整段通知文字），伺服器會自動找出金額。`card` 若與帳戶名稱相符會自動對應付款方式。設定步驟寫在 App 的「設定 → 付款後自動入帳」。

## 測試
```bash
npm test     # 預算計算、餘額、CSV、發票 QR、金額解析、固定支出
npm run build
```

## 之後想上架 App Store / Google Play
可用 Capacitor 把同一套程式包成原生 App；Android 版可再加上直接讀取通知的功能，不必另裝 MacroDroid。
