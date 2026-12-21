<h1 align="center"><img src="frontend/public/light.svg" alt="" width="36"> TramSpace</h1>

<p align="center"><strong>Mạng xã hội kết nối bạn bè, cộng đồng và sự kiện</strong></p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-202e40?logo=react">
  <img alt="Node.js 22" src="https://img.shields.io/badge/Node.js-22-417e38?logo=nodedotjs&amp;logoColor=white">
  <img alt="Express 5" src="https://img.shields.io/badge/Express-5-333333?logo=express">
  <img alt="PostgreSQL 18" src="https://img.shields.io/badge/PostgreSQL-18-336791?logo=postgresql&amp;logoColor=white">
  <img alt="Redis 7" src="https://img.shields.io/badge/Redis-7-a32c22?logo=redis&amp;logoColor=white">
  <img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-1769aa?logo=docker&amp;logoColor=white">
</p>

<p align="center">
  <a href="#start">Chạy nhanh</a> ·
  <a href="#tour">Giao diện</a> ·
  <a href="#architecture">Kiến trúc</a> ·
  <a href="#setup">Cài đặt</a> ·
  <a href="#services">Tích hợp</a> ·
  <a href="#qa">Kiểm thử</a> ·
  <a href="#fix">Xử lý lỗi</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/login-dark.jpg">
    <img src="docs/images/login-light.jpg" alt="Trang đăng nhập TramSpace với minh họa cộng đồng và biểu mẫu đăng nhập" width="100%">
  </picture>
</p>

**Từ một bài viết đến cuộc trò chuyện riêng.** Bạn có thể chọn người được xem bài, trả lời bình luận, lưu nội dung hoặc gửi bài viết vào một cuộc trò chuyện. Cộng đồng tập hợp những người cùng sở thích. Sự kiện giúp thành viên xem thời gian, địa điểm và xác nhận tham dự.

<a id="start"></a>
## Chạy nhanh với Docker

Dùng Git và Docker Desktop chạy Linux containers, với Docker Compose v2 hỗ trợ `include`. Bản clone mới có PostgreSQL và Redis riêng. Các lệnh PowerShell bên dưới bắt đầu ở thư mục gốc sau khi clone.

```powershell
git clone https://github.com/VanPhongdev/tramspace.git
cd tramspace
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

Mở `backend/.env`. Giữ tên tài khoản `postgres`, cổng **5433** và database `tram_space` trong `DATABASE_URL`. Thay `CHANGE_ME` bằng chuỗi ngẫu nhiên chỉ dùng chữ, số và các ký tự `._~-`. Điền `JWT_ACCESS_SECRET` và `JWT_REFRESH_SECRET` bằng **hai giá trị độc lập**, mỗi giá trị tạo từ ít nhất 32 byte ngẫu nhiên. Không cần cài Node.js hay PostgreSQL trên máy host cho cách chạy này.

```powershell
docker compose config -q
docker compose up -d --build
docker compose ps -a
Invoke-RestMethod http://localhost:3000/ready
```

Mở [TramSpace](http://localhost:5173) khi `ready` trả về `true`. Trên bản cài mới, [cấu hình gửi thư](#services) trước khi đăng ký để nhận mã xác minh. Không có tài khoản đăng nhập mặc định.

| Dịch vụ | Vai trò và cách kiểm tra |
|---|---|
| `postgres` và `redis` | Compose tạo volume dữ liệu. Cổng trên máy host lần lượt là 5433 và 6379. |
| `migrate` | Chạy Prisma migrations trước khi API khởi động. Trạng thái `Exited (0)` là bình thường. |
| `api` và `worker` | Dùng chung image backend. [Health](http://localhost:3000/health) kiểm tra tiến trình, [Ready](http://localhost:3000/ready) kiểm tra cả database và Redis. |
| `frontend` | Nginx phục vụ bản React đã build trên cổng 5173. Trình duyệt gọi API qua cổng 3000. |

`backend/local.mjs` đọc cấu hình được gắn chỉ đọc, chuyển đích kết nối nội bộ sang `postgres:5432` và `redis:6379`. Khi sửa mã nguồn, chạy lại `docker compose up -d --build`. Xem log bằng `docker compose logs --tail 50 api worker`. Dừng bằng `docker compose stop` và chạy lại bằng `docker compose up -d`. Giữ nguyên tên project và volume. Tùy chọn `-v` khi hạ stack có thể xóa dữ liệu.

<a id="tour"></a>
## Từ bảng tin đến cộng đồng

| Khu vực | Thao tác |
|---|---|
| Bảng tin | Đăng văn bản, ảnh, chọn phạm vi hiển thị, bày tỏ cảm xúc, bình luận, trả lời và chia sẻ. |
| Story và Reels | Xem tin theo thời gian, tạm dừng, chuyển tin và khám phá video ngắn. |
| Hồ sơ và kết nối | Chỉnh sửa hồ sơ, tìm thành viên, gửi lời mời kết bạn, theo dõi hoặc chặn. |
| Tin nhắn | Tìm hội thoại, gửi tin và bài viết, xem trạng thái đọc, tải thêm lịch sử hoặc thử gửi lại. |
| Khám phá | Tìm cộng đồng, tham gia nhóm, xem sự kiện và phản hồi lời mời. |
| Tài khoản | Quản lý phiên, quyền riêng tư, giao diện sáng/tối và ngôn ngữ Việt/Anh. |
| Kiểm duyệt | Thành viên gửi báo cáo. Hàng đợi xử lý và công cụ quản trị được giới hạn theo quyền. |

Ảnh đầu trang chụp giao diện đăng nhập với dữ liệu minh họa. [Bản sáng](docs/images/login-light.jpg) · [Bản tối](docs/images/login-dark.jpg). Nút đăng nhập bên ngoài phụ thuộc cấu hình của máy chủ.

<a id="architecture"></a>
## Kiến trúc hệ thống

```mermaid
flowchart LR
  Web["React · Vite"] -->|HTTP /api/v1| API["Express · Node.js"]
  Web <-->|Socket.IO| API
  API -->|Prisma| PG[(PostgreSQL)]
  API --> R[(Redis)]
  W["Worker"] --> PG
  W --> R
  W --> Mail["SMTP"]
  API --> Auth["Google / GitHub OAuth"]
  API --> Media["Cloudinary"]
  W --> Media
```

| Thành phần | Công nghệ | Trách nhiệm |
|---|---|---|
| Web | React 19, React Router, TanStack Query, Axios, Lucide | Điều hướng, cache giao diện, biểu mẫu và tương tác trên desktop/mobile web. |
| API | Node.js 22, Express 5, Zod, Socket.IO | Xác thực, kiểm tra quyền, xử lý yêu cầu và cập nhật thời gian thực. |
| Dữ liệu | PostgreSQL 18, Prisma 6, Redis 7 | Lưu nội dung và quan hệ, quản lý migration, giới hạn tần suất và theo dõi worker. |
| Tác vụ nền | Worker, Nodemailer, Cloudinary | Đọc hàng đợi outbox, chuyển thư và đối soát media. |

<details>
<summary><strong>Cấu trúc mã nguồn</strong></summary>

```text
backend/
├── prisma/          Schema và lịch sử migration
├── src/             API, chính sách truy cập, Socket.IO và worker
├── scripts/         Công cụ kiểm thử và kiểm tra tích hợp
├── test/            Regression và kiểm tra cách ly môi trường
├── server.js        Điểm khởi động
└── local.mjs        Cầu nối cấu hình Compose
frontend/
├── public/          Logo và ảnh minh họa
├── src/             Trang, thành phần, API client, font và CSS
└── test/            Kiểm thử giao diện và API client
docs/images/         Ảnh giới thiệu sản phẩm
compose.yaml         Stack chạy trên máy cá nhân
compose.test.yaml    PostgreSQL và Redis tạm cho kiểm thử
compose.local.yaml   Môi trường HTTPS tùy chọn
DESIGN_SYSTEM.md     Quy chuẩn giao diện
```

</details>

<a id="setup"></a>
## Cài đặt và vận hành

| | Local Development | Full Docker |
|---|---|---|
| Phù hợp khi | Sửa code và xem thay đổi ngay | Muốn chạy từ bản clone mới |
| PostgreSQL | Dịch vụ Windows tại `localhost:5432` | Container, host truy cập tại `localhost:5433` |
| Redis | Chỉ khởi động service `redis` | Compose quản lý cùng stack |
| API và worker | Một tiến trình Node.js | Hai container riêng |
| Web | Vite với hot reload | Nginx phục vụ tệp tĩnh |

**Chọn một phương thức tại một thời điểm.** Hai phương thức dùng chung cổng web, API và Redis trên host. Hai PostgreSQL có dữ liệu độc lập. Dừng dịch vụ đang chiếm cổng trước khi đổi chế độ. Nếu đã có dữ liệu local, dùng thư mục clone và tên project Compose riêng cho bản Docker. Không chép `.env` cục bộ của máy khác.

### Local Development trên Windows

Cài Node.js 22, npm, PostgreSQL 18 và Docker Desktop. Dùng cùng URL `localhost` khi mở trình duyệt để cookie, CORS và OAuth khớp nhau.

1. Trong DBeaver hoặc psql, kết nối tới một database quản trị trên cổng 5432. Chỉ khi cài mới và chưa có database, chạy `CREATE DATABASE tram_space;` ngoài transaction.
2. Tạo các tệp cấu hình còn thiếu.

```powershell
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
```

3. Trong `backend/.env`, đặt `DATABASE_URL` trỏ đến `localhost:5432/tram_space` với tài khoản PostgreSQL của bạn. Điền hai khóa JWT như phần [Chạy nhanh](#start). Giữ `REDIS_URL=redis://127.0.0.1:6379`. Để trống cấu hình vai trò tiến trình và proxy cho môi trường này.
4. Cài dependency theo lockfile, khởi động Redis và áp dụng migration. Với database đã có dữ liệu, sao lưu trước khi cập nhật.

```powershell
npm --prefix backend ci
npm --prefix frontend ci
docker compose up -d redis
docker compose exec -T redis redis-cli ping
cd backend
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
```

5. Khi dùng hằng ngày, bật PostgreSQL, chạy `docker compose up -d redis` rồi mở hai terminal từ thư mục gốc.

| Terminal API và worker | Terminal web |
|---|---|
| `cd backend` | `cd frontend` |
| `npm run dev` | `npm run dev` |

Nodemon khởi động lại backend khi mã nguồn thay đổi. Vite cập nhật trang đang mở. Kiểm tra [API docs](http://localhost:3000/docs) ở chế độ development. Khi worker hoạt động, `docker compose exec -T redis redis-cli TTL worker:alive` trả về số dương. Dừng mỗi terminal bằng Ctrl+C. Nếu không cần Redis nữa, dùng `docker compose stop redis`.

<details>
<summary><strong>Volume Redis đã có và sao lưu PostgreSQL</strong></summary>

Mặc định Compose tạo volume cache theo tên project. Chỉ khi đã có volume Redis riêng và đã xác minh đúng dữ liệu, đặt `TRAM_REDIS_VOLUME` bằng tên volume và `TRAM_REDIS_EXTERNAL=true` trong `.env` ở gốc. Giữ nguyên cấu hình này khi khởi động lại. Bản clone mới không cần hai biến này.

Dừng các tiến trình ghi trước khi sao lưu. Ví dụ cho Windows với công cụ PostgreSQL 18 trong PATH, từ PowerShell. Dừng nếu bất kỳ bước nào báo lỗi.

```powershell
$file = Join-Path $env:LOCALAPPDATA ("tram-" + [guid]::NewGuid() + ".dump")
pg_dump -h localhost -p 5432 -U postgres -Fc -d tram_space -f $file
if ($LASTEXITCODE) { throw 'Backup failed' }
$check = 'tram_check_' + [guid]::NewGuid().ToString('N')
createdb --maintenance-db=template1 -h localhost -p 5432 -U postgres -T template0 $check
if ($LASTEXITCODE) { throw 'Create failed' }
pg_restore -h localhost -p 5432 -U postgres --exit-on-error -1 -d $check $file
```

Với Full Docker, dùng client PostgreSQL 18 tương thích và cổng 5433. Khôi phục vào database trống riêng, kiểm tra dữ liệu và migration trước khi chuyển kết nối. Bản dump PostgreSQL không bao gồm Redis, tệp Cloudinary hay khóa dịch vụ. Đổi mật khẩu trong tệp cấu hình không đổi mật khẩu của volume PostgreSQL đã khởi tạo.

</details>

<a id="services"></a>
## Biến môi trường và tích hợp

| Tệp | Biến | Cách dùng |
|---|---|---|
| `backend/.env` | `DATABASE_URL`, `REDIS_URL` | Chọn cổng database theo phương thức chạy. Giữ Redis cổng 6379 cho ứng dụng. |
| `backend/.env` | `PORT`, `CLIENT_URL`, `API_PUBLIC_URL` | Mặc định `3000`, `http://localhost:5173` và `http://localhost:3000`. |
| `backend/.env` | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Khóa ký riêng cho từng loại token. |
| `backend/.env` | `SMTP_URL`, `MAIL_FROM` | Thư xác minh và đặt lại mật khẩu. Mailtrap Sandbox nhận thư thử trong hộp thư sandbox. |
| `backend/.env` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Chỉ điền đủ cặp biến cho nhà cung cấp muốn bật. |
| `backend/.env` | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cấu hình tài khoản media cho các luồng tải ảnh và video. |
| `frontend/.env` | `VITE_API_URL` | Local dùng `http://localhost:3000`. Full Docker truyền giá trị khi build. |
| `backend/.env.test` | `NODE_ENV`, `DATABASE_URL`, `REDIS_URL` | Cấu hình riêng theo [mẫu test](backend/.env.test.example). |

Đăng ký callback tại nhà cung cấp tương ứng với origin công khai của API. Khi chạy local, dùng `http://localhost:3000/api/v1/auth/oauth/google/callback` hoặc `http://localhost:3000/api/v1/auth/oauth/github/callback`. Không đặt thông tin bí mật vào `VITE_*`. Chỉ lưu giá trị thật trong tệp cấu hình không được theo dõi bởi Git.

<details>
<summary><strong>Chạy thử HTTPS với Mailpit</strong></summary>

Đây là môi trường tùy chọn dùng volume riêng. Tạo `.env.local` từ `.env.local.example`, điền `DB_PASSWORD` và hai khóa JWT mới, không đưa cấu hình dịch vụ thật vào môi trường này.

```powershell
docker compose --env-file .env.local -f compose.local.yaml config --services
docker compose --env-file .env.local -f compose.local.yaml up -d --build
docker compose --env-file .env.local -f compose.local.yaml ps
docker compose --env-file .env.local -f compose.local.yaml stop
```

Web dùng chứng chỉ tự ký tại `https://localhost:8443`. Mailpit tại `http://127.0.0.1:8025` nhận thư thử. Cấu hình này chỉ dành cho máy cá nhân.

</details>

<a id="qa"></a>
### Đăng nhập và xác minh

Chọn **Google** trên trang đăng nhập. Lần đầu, nút Google xác nhận điều kiện đủ 13 tuổi và đồng ý điều khoản. TramSpace dùng tên và email từ Google, để trống ngày sinh và giới tính. Với Gmail hoặc Google Workspace đã xác minh, bạn vào thẳng bảng tin. Với địa chỉ cần kiểm tra thêm, nhập email tại trang xác minh để nhận mã, sau đó đăng nhập lại bằng Google. Nếu email đã có tài khoản, đăng nhập bằng mật khẩu rồi vào **Cài đặt → Liên kết Google** và xác nhận mật khẩu. Để đặt mật khẩu đầu tiên trước khi gỡ Google, dùng **Quên mật khẩu** và mở liên kết trong email.

Nếu cần xác minh email, nhập hoặc dán mã vào sáu ô rồi nhấn **Xác minh**. Mã có hiệu lực 10 phút. Sau 60 giây có thể xin mã mới. Liên kết đặt lại mật khẩu có hiệu lực 15 phút.

### Ảnh và video

Dùng Cloudinary với Dynamic Folder Mode. Trong Media Library, tìm ảnh và video dưới `tramspace/` theo mục đích (`avatars`, `covers`, `posts`, `stories`, `reels`, `videos`). Thư mục chỉ xuất hiện khi có upload tương ứng. Public ID độc lập với thư mục. Ảnh được chuyển sang WebP, video giữ định dạng video. API kiểm tra quyền trước khi trả nội dung `authenticated`.

Với database cũ, dừng ghi, sao lưu PostgreSQL và thử phục hồi trước. Từ `backend`, đặt `MEDIA_BACKUP_DIR` trỏ tới thư mục riêng đã tạo ngoài Git. Chạy `node scripts/migrate-media.js` để kiểm kê và lưu bản sao. Kiểm tra danh sách trước khi chạy lại với `--apply`. Script giữ nguyên nguồn, có thể chạy lại sau gián đoạn. Nếu cần khôi phục, dùng bản dump trước chuyển đổi và thông tin thư mục trong bản sao. Chỉ khôi phục ràng buộc mật khẩu bắt buộc sau khi mọi tài khoản Google đã thiết lập mật khẩu.

## Kiểm thử trên dữ liệu riêng

**Bộ test backend có ghi và dọn dữ liệu.** Chỉ dùng `tram_space_test` và Redis tạm `127.0.0.1:56581/12`. Cài dependency backend và chạy `npx prisma generate` trong `backend` trước lần đầu kiểm thử. [Trình chạy](backend/scripts/run-tests.js) kiểm tra cả hai đích trước khi gọi Prisma hoặc Vitest.

### PostgreSQL Windows

Nếu chưa có database kiểm thử, dùng tài khoản quản trị chạy từng câu ngoài transaction.

```sql
CREATE ROLE tram_test LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE DATABASE tram_space_test OWNER tram_test TEMPLATE template0;
```

Đặt mật khẩu ngẫu nhiên dạng hex cho role `tram_test` bằng công cụ quản lý PostgreSQL. Tạo `backend/.env.test` từ `backend/.env.test.example` và thay `CHANGE_ME`. Giữ host `127.0.0.1` và cổng `5432` trong tệp test. Mở terminal mới không có biến `DATABASE_URL` và `REDIS_URL` trong shell vì cặp biến shell được ưu tiên.

```powershell
docker compose -f compose.test.yaml up -d --wait redis
npm --prefix backend run test:migrate
npm --prefix backend test -- --testTimeout=45000
docker compose -f compose.test.yaml down
```

<details>
<summary><strong>Thay PostgreSQL Windows bằng database Docker tạm</strong></summary>

Mở một terminal PowerShell riêng và chạy từ gốc dự án. Không dùng chung phiên Compose với người đang chạy kiểm thử khác.

```powershell
$env:TEST_DB_PASSWORD = [guid]::NewGuid().ToString('N')
docker compose -f compose.test.yaml up -d --wait
$env:DATABASE_URL = "postgresql://m1lab:$($env:TEST_DB_PASSWORD)@127.0.0.1:55581/tram_space_test"
$env:REDIS_URL = 'redis://127.0.0.1:56581/12'
npm --prefix backend run test:migrate
npm --prefix backend test -- --testTimeout=45000
docker compose -f compose.test.yaml down
```

Đóng terminal sau khi chạy. Cả hai dịch vụ trong `compose.test.yaml` lưu dữ liệu trên tmpfs. Dữ liệu tạm mất khi container dừng.

</details>

### Frontend

```powershell
npm --prefix frontend ci
npm --prefix frontend run lint
npm --prefix frontend run test:privacy
node --test frontend/test/presentation.test.mjs
npm --prefix frontend run build
```

<a id="fix"></a>
## Xử lý lỗi thường gặp

| Hiện tượng | Kiểm tra |
|---|---|
| Container PostgreSQL dừng ngay | Kiểm tra URL trong `backend/.env` của bản clone. Full Docker yêu cầu `postgres`, `localhost:5433/tram_space` và mật khẩu đúng tập ký tự. |
| API chưa sẵn sàng | Kiểm tra PostgreSQL, `redis-cli ping`, trạng thái `migrate` và log API. Với Windows, xác nhận dịch vụ PostgreSQL đã chạy. |
| Không đăng nhập lại được sau khi đổi chế độ | Kiểm tra cổng database và origin. Dữ liệu Windows không tự đồng bộ với volume Docker. |
| Không có thư xác minh hoặc nút OAuth chưa bật | Kiểm tra SMTP, hộp thư sandbox, cặp biến provider và địa chỉ callback. Khởi động lại backend sau khi cập nhật cấu hình. |
| Test bị chặn | Kiểm tra đúng role, tên database, cổng và biến shell. Giữ nguyên [quy tắc cách ly](backend/test/targets.js). |

---

[Mã nguồn TramSpace](https://github.com/VanPhongdev/tramspace) · [Hệ thống thiết kế](DESIGN_SYSTEM.md) · [Cấu hình backend mẫu](backend/.env.example) · [Cấu hình frontend mẫu](frontend/.env.example)
