# f1lehub

![f1lehub 操作示範](f1lehub-demo-20s-v3.gif)

[English](README.md)

f1lehub 是一套自行架設、以 Telegram 私人頻道為儲存後端的暫存檔案交換服務。它和 cl1p.net 一樣，讓使用者以自行選擇的簡單網址在裝置間交換資料；f1lehub 交換的是檔案，而非文字。

## 專案範圍

- 每個交換區名稱同一時間保存一個檔案。名稱長度為 1–64 個字元，只能包含英文字母、數字、底線或連字號。
- 可使用瀏覽器上傳及下載，也可透過命令列以 `curl` 上傳、`wget` 下載。
- 可選擇首次完整下載後刪除（預設），或在一分鐘、一小時、24 小時後刪除。
- 服務管理員登入 Telegram 一次即可；交換檔案的使用者不需要帳號，也不需要登入 Telegram。
- 檔案內容存放在管理員的 Telegram 私人頻道；SQLite 保存交換區中繼資料，包括 Telegram 訊息 ID 和刪除時間。
- 提供 Docker Compose 設定，可部署在 HTTPS 反向代理或 Cloudflare Tunnel 後方。

交換區名稱不是密碼。任何知道或猜到名稱的人都能檢視及下載檔案，任何人也都能使用尚未占用的名稱。服務目前沒有使用者帳號、私人交換區，或讓使用者刪除、取代檔案的介面；已使用的交換區不可覆寫。目前不支援空檔案。

## 使用瀏覽器

1. 開啟交換區網址，例如 `https://files.example.com/112233`。
2. 如果名稱尚未使用，先選擇刪除期限，再按 **Upload** 並選擇檔案；選定檔案後會立即開始上傳。
3. 分享相同網址。名稱已使用時，頁面會顯示檔案資訊及 **Download** 按鈕。

也可在首頁輸入交換區名稱並按 **Open**。已開啟交換區網址時，名稱欄位及 **Open** 按鈕會隱藏。

檔案刪除後，名稱即可再次使用。上傳進行期間，名稱會暫時保留，避免同時上傳造成覆寫。

## 使用命令列

使用預設的「下載後刪除」方式上傳：

```sh
curl --fail --upload-file ./report.pdf https://files.example.com/aabbcc
```

`curl --upload-file` 的原始 PUT 請求不會提供本機檔名，因此 f1lehub 預設以交換區名稱作為儲存的檔名。需要時，可透過標頭指定經 URL 編碼的檔名及刪除期限：

```sh
curl --fail --upload-file ./report.pdf \
  -H 'X-F1lehub-Filename: report.pdf' \
  -H 'X-F1lehub-Expiry: 1h' \
  https://files.example.com/aabbcc
```

`X-F1lehub-Expiry` 可設為 `download`（預設）、`1m`、`1h` 或 `24h`。檔名標頭中的非 ASCII 字元需先進行 URL 編碼。

使用相同的交換區網址下載：

```sh
wget https://files.example.com/aabbcc
```

`wget` 預設以網址最後一段作為本機檔名。可使用 `wget --content-disposition URL` 採用儲存的檔名，或使用 `wget -O report.pdf URL` 自行指定本機檔名。其他 HTTP 用戶端可使用明確的下載網址 `https://files.example.com/download/aabbcc`。

## 保存期限與下載

限時保存的期限從 Telegram 確認上傳完成時計算，與下載時間無關。例如「After 1 minute」會在上傳完成一分鐘後到期，不論是否有人下載。到期前可以多次下載，並支援 HTTP Range 區段請求；到期後檔案即無法下載，若 Telegram 刪除失敗，服務會定期重試。下方的七天上限僅適用於「下載後刪除」模式。

「下載後刪除」模式同一時間只允許一次下載。伺服器完整送出回應後便會刪除檔案，但無法確認接收端是否已將資料保存至磁碟。下載中斷時，檔案會保留供重試；此模式不支援 Range 區段下載。若始終無人下載，檔案最多保存七天。

## 新管理員的帳號設定

若要建立全新、獨立的 f1lehub 安裝，管理員應使用自己的 Telegram 帳號、應用程式憑證，以及**獨立且空白的資料磁碟區**：

1. 使用 Telegram 官方應用程式建立帳號，並確保能在手機上存取該帳號。
2. 登入 [my.telegram.org](https://my.telegram.org)，開啟 **API development tools**，填寫表單以取得自己的 `api_id` 和 `api_hash`。可參考 [Telegram 官方說明](https://core.telegram.org/api/obtaining_api_id)。這些是應用程式憑證，不是機器人 token 或帳號登入驗證碼。
3. 取得本專案副本，為自己的安裝設定主機位址和 HTTPS 網域，並依下方 Docker 步驟使用自己的憑證部署。請使用新的空白 Docker 磁碟區。如果同一台主機已有其他安裝，請為新的 Compose 專案指定不同的專案名稱，並使用不同的主機位址或連接埠。不要為了切換帳號而刪除或重用既有安裝的資料磁碟區；其中包含原安裝的登入工作階段、頻道資訊及檔案索引。
4. 啟動服務後，開啟日誌中的完整管理員設定網址，輸入 Telegram 帳號所使用的電話號碼。Telegram 可能會將驗證碼傳送到手機上的 Telegram 應用程式；請在設定頁輸入驗證碼，若系統要求，再輸入兩步驟驗證密碼。
5. 登入成功後，f1lehub 會建立私人儲存頻道並啟用檔案交換。之後訪客可直接使用交換區網址，不需要登入 Telegram。請妥善保管 API 憑證、登入工作階段及管理員設定網址。

設定頁目前不支援 Telegram 的電子郵件驗證流程。以上步驟適用於新安裝，不是將既有安裝遷移至另一個 Telegram 帳號的流程。

## 使用 Docker Compose 部署

需要 Docker 和 Compose、Telegram 使用者帳號、Telegram 應用程式 API 憑證，以及足夠的持久化磁碟空間供暫存上傳使用。請將範例中的 `files.example.com` 換成自己的網域。預設僅綁定 `127.0.0.1:9000`，不預設公開網域。

1. 複製設定範例，填入自己的 Telegram API 憑證：

   ```sh
   cp .env.example .env
   # 編輯 .env，設定 TELEGRAM_API_ID 和 TELEGRAM_API_HASH。
   ```

   `.env` 中的選填項目可調整主機綁定位址與管理員設定頁的公開來源。若要使用公開設定網址，請將 `PUBLIC_BASE_URL=https://files.example.com` 改為實際的 HTTPS 網域，不要加入路徑。

2. 拉取 GHCR 預建映像並啟動服務：

   ```sh
   docker compose pull
   docker compose up -d
   ```

   映像名稱為 `ghcr.io/sabgkang/f1lehub:latest`。若要自行建置，改用 `docker compose -f compose.yaml -f compose.build.yaml up -d --build`。預建映像由版本庫的 GitHub Actions 工作流程建置，支援 Linux `amd64` 與 `arm64`。

3. 查看管理員設定網址：

   ```sh
   docker compose logs f1lehub
   ```

   開啟包含 `#` 後方憑證的完整本機網址，輸入國際格式電話號碼及 Telegram 驗證碼；若系統要求，也請輸入兩步驟驗證密碼。成功後，服務會視需要建立私人頻道並啟用檔案交換。請勿分享此設定網址；若變更主機綁定位址或連接埠，也需相應調整本機網址。目前網頁設定流程尚不支援 Telegram 的電子郵件驗證。

4. 為自己的公開主機名稱設定 HTTPS。例如，在同一台主機執行的 Cloudflare Tunnel 可將 `files.example.com` 導向 `http://127.0.0.1:9000`。若要使用公開的管理員設定網址，請設定 `PUBLIC_BASE_URL`，並讓代理保留公開的 Host、轉送 `X-Forwarded-Proto: https`。請依預期檔案大小調整代理與 Cloudflare 的上傳限制及逾時設定。如果 Tunnel 位於另一台主機，請將 `BIND_ADDRESS` 改為可連線的介面並限制網路存取；只有需要透過該區域網路主機存取設定頁時，才需設定 `SETUP_ALLOWED_HOST`。

### 從其他電腦存取

若反向代理或 Tunnel 與服務位於同一台主機，可以使用 `127.0.0.1:9000`；提供公開網站本身不一定需要更改綁定位址。若代理、Tunnel 或用戶端需要從其他電腦連入，請先查詢這台主機的位址：

```sh
ip -4 addr show
```

選擇其他電腦能連到的網路介面，其 `inet` 位址不要使用 `127.0.0.1`。例如位址為 `192.168.1.10` 時，可在 `.env` 設定：

```dotenv
BIND_ADDRESS=192.168.1.10
# 只有需要透過此區域網路位址開啟管理員設定頁時才需要：
SETUP_ALLOWED_HOST=192.168.1.10
```

請將範例換成自己的實際位址，然後執行 `docker compose up -d` 套用變更。`ip addr` 顯示的位址可能是私人位址；綁定該位址並不代表網際網路可以直接連入。公開存取仍需要適當設定 Tunnel 或路由、防火牆及 HTTPS。管理員設定頁會處理 Telegram 登入資料，請使用 HTTPS 存取。

Telegram API ID 與 hash 用來識別應用程式；管理員登入則用來授權存取儲存帳號。保存的登入工作階段通常可跨重啟使用；若遭撤銷或遺失，管理員需要重新登入。Compose 的 `f1lehub-data` 磁碟區包含登入工作階段、頻道資訊、SQLite 索引及暫存上傳檔案。請備份並保護該磁碟區及 `.env`，避免未經授權的人存取；不要提交憑證或登入資料至版本庫。

### 設定變數

| 變數 | 預設值 | 用途 |
|---|---|---|
| `TELEGRAM_API_ID`、`TELEGRAM_API_HASH` | 必填 | Telegram 應用程式憑證。 |
| `MAX_FILE_BYTES` | 1900 MiB | 單一檔案上限，單位為位元組；必須為小於 2 GiB 的正整數。 |
| `DATA_DIR` | 本機為 `./data`；Docker 為 `/data` | 持久化資料及上傳暫存目錄。 |
| `PORT` | `9000` | 服務監聽的連接埠；Compose 固定使用 `9000`。 |
| `HOST` | 本機為 `127.0.0.1`；Docker 為 `0.0.0.0` | 服務在各自環境內的監聽位址。 |
| `BIND_ADDRESS`、`HOST_PORT` | `127.0.0.1`、`9000` | Compose 在主機端綁定的位址與連接埠。 |
| `PUBLIC_BASE_URL` | 未設定 | 為指定的 HTTPS 主機啟用公開管理員設定網址。 |
| `SETUP_ALLOWED_HOST` | Compose 未設定；本機依 `HOST` 決定 | 管理員設定頁額外接受的主機名稱或位址。 |

完整檔案會先暫存在資料目錄，再上傳至 Telegram；同時進行的上傳各自需要磁碟空間。若變更 Docker 的資料路徑或連接埠，也需同步調整磁碟區或連接埠映射。

## 本機開發與測試

```sh
npm ci
npm start
npm test
```

本機服務預設監聽 `127.0.0.1:9000`，資料寫入 `./data`。啟動後請開啟終端機顯示的完整管理員設定網址。本機資料目錄與 Docker 磁碟區彼此獨立，因此各自需要登入。若要監聽其他本機介面，請將 `HOST` 設為該電腦實際使用的位址。

自動測試使用模擬儲存後端，涵蓋 HTTP、`curl`、`wget` 及管理員設定流程，不會連線 Telegram。實際 Telegram 測試已涵蓋文字檔、最大 11 MiB 的二進位檔、區段下載與限時清理；本機建置的 Docker 映像也已使用現有 Telegram 工作階段，測試 64 KiB 二進位檔的上傳與下載。從 GHCR 全新安裝的完整流程，以及接近檔案大小上限的檔案，尚未完成端到端驗證。

## 目前限制

本專案仍處於初期階段。目前沒有速率限制、整體磁碟配額或濫用管理功能；公開服務前應加入適當保護。如果 Telegram 已接受上傳，但服務在保存訊息 ID 前恰好崩潰，可能留下無法自動清理的 Telegram 訊息。若 SQLite 索引遺失，服務將無法正常尋找及清理相應的 Telegram 訊息。專案不包含反向代理及 TLS 設定；Cloudflare 或其他代理的上傳大小限制及逾時設定也可能比應用程式更嚴格。

## 授權與製作說明

f1lehub 採用 [MIT 授權](LICENSE)。本專案由 AI 程式設計代理 OpenAI Codex 在人類指示下建立。
