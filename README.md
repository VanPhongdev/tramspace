# TramSpace · Chạy local

Chọn đúng môi trường. **Development dùng PostgreSQL Windows và chỉ chạy Redis bằng Docker. Full Docker dành cho bản clone riêng, có dữ liệu độc lập.** Không chạy hai bản trên cùng cổng. Dùng Docker Desktop với Linux containers và Compose v2 hỗ trợ include. Các lệnh PowerShell bắt đầu từ thư mục gốc dự án.

- [Ứng dụng](http://localhost:5173) · [Readiness](http://localhost:3000/ready) · [API docs](http://localhost:3000/docs)
- CLIENT_URL=http://localhost:5173, API_PUBLIC_URL=http://localhost:3000, VITE_API_URL=http://localhost:3000. Dùng đúng localhost cho cookie và CORS. Google callback http://localhost:3000/api/v1/auth/oauth/google/callback.
- Các khóa JWT, Google, SMTP và Cloudinary chỉ đặt trong backend/.env. GitHub để trống khi chưa cấu hình. Không có SMTP thì không nhận OTP thật. Không đưa bí mật vào VITE_*, Git, ảnh hoặc log. HTTP local chỉ dùng trên máy cá nhân.

## Development · máy Windows của chủ dự án

Dùng Node 22, npm, dịch vụ PostgreSQL 18 của Windows và Docker Desktop. Trên máy bàn giao, giữ nguyên backend/.env, frontend/.env và .env tại gốc. Không tạo lại DB hoặc chạy Full Docker tại đây.

| DBeaver → PostgreSQL | Giá trị |
|---|---|
| Host | localhost |
| Port | 5432 |
| Database | tram_space |
| Username | postgres |
| Password | dùng thông tin cá nhân đã cấu hình, không chia sẻ |

Sau Test Connection, mở Databases → tram_space → Schemas → public → Tables. Kiểm tra bằng SELECT current_database(), inet_server_port(). DB tram_space_test cùng cổng chỉ dùng để kiểm thử. Bản trước chuyển đổi được giữ tên tram_space_pre_fabd293, không dùng để chạy ứng dụng. Kết nối 5433 trước đây thuộc Docker. Hai bản không đồng bộ tự động.

Khi khôi phục cấu hình Dev, dùng DATABASE_URL theo mẫu postgresql://postgres:CHANGE_ME@localhost:5432/tram_space, REDIS_URL=redis://127.0.0.1:6379. Không đặt PROCESS_ROLE hay PROXY_HOPS. Nếu cần tạo lại .env tại **gốc** để nối volume Redis có sẵn, dùng đúng hai dòng sau sau khi xác minh volume. Không sao chép file này sang máy clone.

~~~dotenv
TRAM_REDIS_VOLUME=backend_redis-data
TRAM_REDIS_EXTERNAL=true
~~~

### Hằng ngày

Bật PostgreSQL Windows và Docker Desktop. Chỉ chạy Redis, không cần build image ứng dụng.

~~~powershell
docker compose up -d redis
docker compose exec -T redis redis-cli ping
~~~

Terminal backend

~~~powershell
cd backend
npm run dev
~~~

Terminal frontend

~~~powershell
cd frontend
npm run dev
~~~

Vite tự cập nhật UI. Nodemon chạy API và worker chung, tự khởi động lại khi sửa code. Chờ /ready trả true. Kiểm tra worker bằng docker compose exec -T redis redis-cli TTL worker:alive (giá trị dương). Dừng bằng Ctrl+C tại cả hai terminal rồi docker compose stop redis. Không tắt dịch vụ PostgreSQL nếu dự án khác đang dùng.

### Lần đầu, thay đổi dependency hoặc migration

Chỉ npm ci trong thư mục tương ứng khi cài lần đầu hoặc dependency/lockfile thay đổi. Nếu cài mới Dev, tạo DB riêng trống trước và thiết lập file .env từ mẫu nếu chưa có. Không ghi đè file hiện hữu. Sau khi sao lưu, chạy trong backend khi khởi tạo hoặc cập nhật schema

~~~powershell
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
~~~

Không dùng reset/db push trên dữ liệu thật. Để sao lưu và thử phục hồi trong PowerShell, dừng ghi trước, nhập mật khẩu khi PostgreSQL hỏi. Dùng tên DB kiểm tra chưa tồn tại. Dừng ngay khi một bước báo lỗi.

~~~powershell
$bin = Join-Path $env:ProgramFiles 'PostgreSQL\18\bin'
$file = Join-Path $env:LOCALAPPDATA ("tram-" + [guid]::NewGuid() + ".dump")
& "$bin\pg_dump.exe" -h localhost -p 5432 -U postgres -Fc -d tram_space -f $file
if ($LASTEXITCODE) { throw 'Backup failed' }
$check = 'tram_check_' + [guid]::NewGuid().ToString('N')
& "$bin\createdb.exe" --maintenance-db=template1 -h localhost -p 5432 -U postgres -T template0 $check
if ($LASTEXITCODE) { throw 'Create failed' }
& "$bin\pg_restore.exe" -h localhost -p 5432 -U postgres --exit-on-error -1 -d $check $file
~~~

## Full Docker · bản clone độc lập

~~~powershell
git clone https://github.com/VanPhongdev/tramspace.git
cd tramspace
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
~~~

Trước khi nhánh này được tích hợp, chọn chore/simplify-local-runtime trong bản clone. Thay CHANGE_ME bằng mật khẩu ngẫu nhiên dài chỉ gồm chữ, số, dấu chấm, gạch ngang, gạch dưới hoặc dấu ~. Giữ mẫu URL localhost:5433/tram_space trong backend/.env. Điền hai khóa JWT độc lập, ngẫu nhiên ít nhất 32 byte mỗi khóa. Không cần Node/npm trên host. Không đặt biến Redis external của chủ dự án. Không dùng project name hay volume của một stack đang có dữ liệu. Nếu thử trên cùng máy, dùng thư mục riêng, dừng dịch vụ chiếm cổng và đặt $env:COMPOSE_PROJECT_NAME='tramclone' trong terminal riêng cho tất cả lệnh Docker.

~~~powershell
docker compose up -d --build
docker compose ps -a
docker compose logs --tail 30 api worker
~~~

Compose tạo volume data và cache theo tên project. PostgreSQL 18 dùng /var/lib/postgresql, Redis dùng /data. 5433 chỉ là cổng PostgreSQL công bố cho host. Trong mạng Compose, backend/local.mjs đổi đích thành postgres:5432 và redis:6379. Migrate chạy tự động, exit 0 là đúng. Chỉ API build image backend, worker và migrate dùng lại. Worker chờ API healthy. Nginx phục vụ web ở 5173, trình duyệt gọi API ở 3000. Thông tin runtime được gắn chỉ đọc, không nằm trong image. Đổi mật khẩu file không thay mật khẩu trong volume đã khởi tạo.

Sau khi sửa code, build lại bằng lệnh Full Docker hoặc build riêng thành phần đã sửa rồi up. Dừng bằng stop, chạy lại bằng up -d. Không dùng down -v trên dữ liệu cần giữ.

~~~powershell
docker compose build frontend
docker compose build api
docker compose up -d
docker compose stop
~~~

### Full Docker · sao lưu và thử phục hồi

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
docker compose -f compose.test.yaml exec -T postgres pg_restore -U m1lab --no-owner --no-privileges -1 -d tram_space_test /tmp/check.dump
docker compose -f compose.test.yaml exec -T postgres psql -U m1lab -d tram_space_test -Atc "select count(*) from users"
docker compose -f compose.test.yaml down
~~~

Đối chiếu ID, nội dung, migration trước khi down vì DB test trên tmpfs. Để phục hồi sử dụng lâu dài, dừng ghi, sao lưu hiện trạng, phục hồi tương tự vào volume mới trống với đúng role, xác minh và chỉ chuyển cấu hình sau phê duyệt. Không ghi đè nguồn cũ. PostgreSQL dump không chứa tệp Cloudinary, Redis hay bí mật. Redis dùng RDB trên volume bền, vẫn có thể mất cập nhật gần nhất nếu crash.

## Testing · PostgreSQL Windows và Redis tách biệt

DBeaver dùng thêm một kết nối localhost:5432, database tram_space_test, role tram_test. Database Dev và test dùng cùng migrations, không chia sẻ dữ liệu. Bản cài máy chủ dự án đã được tạo sẵn. Không đưa dữ liệu thật vào DB test. Không dùng Redis 6379 cho test kể cả khi đổi số DB.

Khi dựng mới, chạy từng câu sau trong một database quản trị đang có (ví dụ template1) bằng tài khoản có quyền tạo DB, ngoài transaction. Đặt mật khẩu ngẫu nhiên riêng bằng giao diện quản lý role của PostgreSQL hoặc DBeaver, không dùng mật khẩu Development.

~~~sql
CREATE ROLE tram_test LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE DATABASE tram_space_test OWNER tram_test TEMPLATE template0;
~~~

Tạo backend/.env.test từ backend/.env.test.example nếu chưa có. Thay CHANGE_ME bằng mật khẩu test dạng hex. Không ghi vào .env của Dev. Không truyền biến DATABASE_URL hoặc REDIS_URL ở shell Windows khi muốn dùng file này. Khi shell cấp cả hai biến thì chúng được ưu tiên để hỗ trợ CI. Nếu chỉ có một hoặc đích không an toàn, lệnh dừng trước khi gọi Prisma hoặc Vitest.

~~~powershell
docker compose -f compose.test.yaml up -d --wait redis
cd backend
npm run test:migrate
npm test -- --testTimeout=45000
cd ..
docker compose -f compose.test.yaml down
~~~

Redis test nằm trên tmpfs tại 127.0.0.1:56581/12. Chỉ cần khởi động khi test. Cấu hình này không bật PostgreSQL Docker. Chạy test:migrate sau khi migration thay đổi, không chạy npx prisma trực tiếp nếu muốn dùng .env.test. Giữ Development chạy được với Redis riêng trên 6379. Không chạy hai bộ test đồng thời.

## Testing · phương án Docker cho bản clone



Ở chế độ này dùng hai service test trống. Không chạy trên dữ liệu phục hồi. TEST_DB_PASSWORD là bắt buộc khi bật postgres. Mở terminal riêng, đóng sau khi chạy để không mang biến test sang Dev. Theo .github/workflows cho kiểm thử nâng cấp từ migration cũ.

~~~powershell
$env:TEST_DB_PASSWORD = [guid]::NewGuid().ToString('N')
docker compose -f compose.test.yaml up -d --wait
$env:DATABASE_URL = "postgresql://m1lab:$($env:TEST_DB_PASSWORD)@127.0.0.1:55581/tram_space_test"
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

## Lab HTTPS

Lab tùy chọn độc lập. Tạo .env.local theo .env.local.example với DB_PASSWORD và hai khóa JWT ngẫu nhiên riêng, dùng RELEASE=lab, không truyền provider thật. Không dùng project, volume hoặc khóa của hệ chính. Cổng 8443 dùng chứng chỉ tự ký, Mailpit ở http://127.0.0.1:8025 chỉ nhận thư thử. Nginx kết thúc TLS, PROXY_HOPS=1 chỉ áp dụng với proxy lab. Dừng khi thử xong.

~~~powershell
docker compose --env-file .env.local -f compose.local.yaml config --services
docker compose --env-file .env.local -f compose.local.yaml up -d --build
docker compose --env-file .env.local -f compose.local.yaml ps
docker compose --env-file .env.local -f compose.local.yaml stop
~~~

## Trước production

Tách secrets, DB, Redis và media, dùng TLS tin cậy, origin chính xác, cookie Secure, hạn chế mạng, webhook công khai đã xác minh, SMTP production, giám sát hàng đợi và cảnh báo. Cần backup ngoài host, lưu WAL, diễn tập RPO/RTO, UAT, thiết bị thật và rà soát pháp lý. Không có admin mặc định. Cấp quyền theo quy trình hai người có kiểm toán. Giữ DESIGN_SYSTEM.md, migration, lockfile, test và tài liệu kỹ thuật. reports/ là bằng chứng local, không thuộc Git hay build context.
