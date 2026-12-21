# TramSpace · Bàn giao local M6

**Chọn một chế độ tại một thời điểm.** Cả hai dùng [web](http://localhost:5173), [API readiness](http://localhost:3000/ready), [Swagger](http://localhost:3000/docs) và [OpenAPI](http://localhost:3000/api/v1/openapi.json). Dùng đúng localhost để cookie và OAuth cùng origin đã cấu hình. Đây là môi trường cá nhân, HTTP trên loopback, không mở ra Internet.

| Thành phần | Từ Windows | Từ Compose | Lưu trữ |
|---|---|---|---|
| PostgreSQL 18 | localhost:5433 | postgres:5432 | tramspace_data, DB tram_space |
| Redis 7 | localhost:6379 | redis:6379 | backend_redis-data, snapshot RDB |
| API | localhost:3000 | api:3000 | Dev chạy chung worker, Docker tách riêng |
| Frontend | localhost:5173 | frontend:80 | Vite khi phát triển, Nginx tĩnh khi dùng Docker |

Trên máy bàn giao, PostgreSQL Windows ở 5432 là bản trước chuyển đổi. Không ghi vào đó hoặc chuyển qua lại bằng cách đổi URL. Trong DBeaver chọn PostgreSQL, localhost, 5433, tram_space, user postgres và mật khẩu trong cấu hình riêng. Không cần Neon hay Upstash.

## Cài lần đầu

Cần Docker Desktop dùng Linux containers, Compose v2 có include và --wait. Dùng Node 22 và npm khi phát triển. Full Docker không cần Node trên host. Lệnh PowerShell bắt đầu từ thư mục gốc, giữ nguyên tên project và volume.

1. Nếu chưa có, tạo backend/.env từ backend/.env.example, frontend/.env từ frontend/.env.example. Không ghi đè file đã có. Đổi CHANGE_ME thành mật khẩu ngẫu nhiên dài (dùng chữ, số, dấu chấm, gạch ngang, gạch dưới hoặc dấu ~). Giữ đúng mẫu DATABASE_URL, một dòng, localhost:5433/tram_space. Đặt hai JWT secret ngẫu nhiên độc lập, tối thiểu 32 byte mỗi khóa. Giữ NODE_ENV=development, không đặt PROCESS_ROLE hoặc PROXY_HOPS trên host.
2. Dùng CLIENT_URL=http://localhost:5173, API_PUBLIC_URL=http://localhost:3000, VITE_API_URL=http://localhost:3000. Google callback http://localhost:3000/api/v1/auth/oauth/google/callback. Cấu hình Google, Cloudinary và SMTP_URL, MAIL_FROM của Mailtrap Sandbox trong backend/.env. Thiếu SMTP sẽ không nhận OTP. GitHub để trống đến khi được cấu hình. Không đưa bí mật vào VITE_*, Git, ảnh hoặc log.
3. Tạo volume Redis một lần nếu chưa có. Lệnh tạo với tên hiện hữu giữ dữ liệu. Không dùng chung với dự án khác.

~~~powershell
docker volume create backend_redis-data
docker compose up -d postgres redis
docker compose ps
~~~

Postgres đọc thông tin khởi tạo từ file gắn chỉ đọc ở /root/tram.env. API, migrate và worker đọc cùng file ở /app/.env lúc chạy. Không đổi mật khẩu DB chỉ bằng sửa file khi volume đã có dữ liệu. Chỉ dùng image tin cậy. Không chia sẻ kết quả inspect hay log thô.

## Development

Trong hai terminal riêng. Chỉ chạy npm ci lần đầu hoặc khi dependency/lockfile thay đổi. Sau sửa mã thông thường, Vite cập nhật giao diện, nodemon khởi động lại API và worker. Dừng bằng Ctrl+C ở cả hai cửa sổ trước khi đổi chế độ.

~~~powershell
cd backend
npm ci
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
npm run dev
~~~

~~~powershell
cd frontend
npm ci
npm run dev
~~~

Các lần sau chỉ khởi động postgres và redis rồi npm run dev tại mỗi thư mục. Khi cập nhật schema, sao lưu trước, chạy lại generate và migrate deploy trong backend. Không dùng migrate reset hay db push trên DB chính. Với dữ liệu bài viết cũ cần lập lại hashtag, xem script backfill:tags, thực hiện riêng sau backup.

## Full Docker và chuyển chế độ

Từ Dev, dừng hẳn hai terminal ứng dụng, xác nhận 3000 và 5173 rảnh. Giữ postgres và redis. Từ thư mục gốc chạy

~~~powershell
docker compose up -d --build
docker compose ps -a
docker compose logs --tail 30 api worker
~~~

Migrate kết thúc mã 0 là bình thường. Chờ API, worker và frontend healthy rồi mở web. Trình duyệt gọi API trực tiếp qua cổng 3000. Khi sửa riêng frontend hoặc backend trong chế độ Docker, build phần tương ứng rồi up để áp dụng image mới. API, worker và migrate dùng cùng image.

~~~powershell
docker compose build frontend
docker compose build api
docker compose up -d
~~~

Từ Docker quay lại Dev, hoặc dừng hệ thống rồi chạy lại

~~~powershell
docker compose stop
docker compose up -d postgres redis
~~~

Sau đó chạy hai terminal Dev. Muốn ở lại Docker, chạy lệnh Full Docker thay cho hai terminal. Dừng toàn bộ bằng docker compose stop sau khi đã dừng npm. Không dùng down -v, prune hoặc chạy worker riêng trong Dev. Không bật cả stack Docker Desktop khi Dev đang chạy. Nếu lỗi cổng, kiểm tra tiến trình cũ. Nếu /ready trả 503, kiểm tra Postgres, bảng Session và Redis, migration, sau đó tải lại trang. Worker phải duy trì TTL dương.

~~~powershell
docker compose exec -T postgres pg_isready -U postgres -d tram_space
docker compose exec -T redis redis-cli ping
docker compose exec -T redis redis-cli TTL worker:alive
curl.exe -fsS http://localhost:3000/ready
~~~

## Sao lưu và thử phục hồi

Giữ Docker DB chạy, dừng ghi dữ liệu khi cần đối chiếu chính xác. Đặt tên file mới mỗi lần. Tránh chuyển file nhị phân qua redirect PowerShell. Ví dụ sau dùng thư mục riêng ngoài Git.

~~~powershell
$dir = Join-Path $env:LOCALAPPDATA 'TramSpace\Backups'
New-Item -ItemType Directory -Force $dir | Out-Null
$file = Join-Path $dir ("tram-" + [guid]::NewGuid() + ".dump")
docker compose exec -T postgres pg_dump -U postgres -Fc -d tram_space -f /tmp/final.dump
docker compose cp postgres:/tmp/final.dump $file
docker compose exec -T postgres pg_restore --list /tmp/final.dump
docker compose exec -T postgres unlink /tmp/final.dump
~~~

Kiểm tra từng lệnh thành công trước khi tiếp tục. Chỉ phục hồi vào instance trống cô lập. Cổng thử 55581 và 56581 không được dùng bởi ứng dụng chính. Dừng nếu project regression đang có phiên kiểm thử khác.

~~~powershell
$env:TEST_DB_PASSWORD = [guid]::NewGuid().ToString('N')
docker compose -f compose.test.yaml up -d --wait postgres
docker compose -f compose.test.yaml cp $file postgres:/tmp/check.dump
docker compose -f compose.test.yaml exec -T postgres pg_restore -U m1lab --no-owner --no-privileges -1 -d m1_fresh /tmp/check.dump
docker compose -f compose.test.yaml exec -T postgres psql -U m1lab -d m1_fresh -Atc "select count(*) from users"
docker compose -f compose.test.yaml down
~~~

Đối chiếu ID, nội dung, migration trước khi down vì DB test trên tmpfs. Để phục hồi sử dụng lâu dài, dừng ghi, sao lưu hiện trạng, phục hồi tương tự vào volume mới trống với đúng role, xác minh và chỉ chuyển cấu hình sau phê duyệt. Không ghi đè nguồn cũ. PostgreSQL dump không chứa tệp Cloudinary, Redis hay bí mật. Redis dùng RDB trên volume bền, vẫn có thể mất cập nhật gần nhất nếu crash.

## Regression và lab HTTPS

Bộ kiểm thử backend chỉ dùng compose.test.yaml trống, không dùng bản phục hồi hoặc DB chính. Mở terminal riêng, đóng sau khi chạy để không mang biến test sang Dev. Theo .github/workflows cho kiểm thử nâng cấp từ migration cũ.

~~~powershell
$env:TEST_DB_PASSWORD = [guid]::NewGuid().ToString('N')
docker compose -f compose.test.yaml up -d --wait
$env:DATABASE_URL = "postgresql://m1lab:$($env:TEST_DB_PASSWORD)@127.0.0.1:55581/m1_fresh"
$env:REDIS_URL = 'redis://127.0.0.1:56581/12'
$env:NODE_ENV = 'test'
cd backend
npx prisma migrate deploy
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
npm test -- --testTimeout=45000
$env:V1_MATRIX = '1'
npm test -- test/integration.test.js -t PRIVACY --testTimeout=45000
cd ..
docker compose -f compose.test.yaml down
~~~

Trong frontend chạy npm run lint, npm run test:privacy và npm run build.

Lab tùy chọn độc lập. Tạo .env.local theo .env.local.example với DB_PASSWORD và hai khóa JWT ngẫu nhiên riêng, dùng RELEASE=lab, không truyền provider thật. Không dùng project, volume hoặc khóa của hệ chính. Cổng 8443 dùng chứng chỉ tự ký, Mailpit ở http://127.0.0.1:8025 chỉ nhận thư thử. Nginx kết thúc TLS, PROXY_HOPS=1 chỉ áp dụng với proxy lab. Dừng khi thử xong.

~~~powershell
docker compose --env-file .env.local -f compose.local.yaml config --services
docker compose --env-file .env.local -f compose.local.yaml up -d --build
docker compose --env-file .env.local -f compose.local.yaml ps
docker compose --env-file .env.local -f compose.local.yaml stop
~~~

## Trước production

Tách secrets, DB, Redis và media, dùng TLS tin cậy, origin chính xác, cookie Secure, hạn chế mạng, webhook công khai đã xác minh, SMTP production, giám sát hàng đợi và cảnh báo. Cần backup ngoài host, lưu WAL, diễn tập RPO/RTO, UAT, thiết bị thật và rà soát pháp lý. Không có admin mặc định. Cấp quyền theo quy trình hai người có kiểm toán. Giữ DESIGN_SYSTEM.md, migration, lockfile, test và tài liệu kỹ thuật. reports/ là bằng chứng local, không thuộc Git hay build context.
