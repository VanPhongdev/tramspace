# TramSpace - Không gian dành cho mọi người

TramSpace là mạng xã hội web với bảng tin, hồ sơ, ảnh và video, tin ngắn, chat, khám phá, cộng đồng, sự kiện và các không gian quản trị có phân quyền.

<img width="1918" height="1078" alt="image" src="https://github.com/user-attachments/assets/bbffa77e-7dcb-4317-91ae-6bc970f97f58" />

# Tính năng nổi bật đã hoàn thiện

- **Xác thực & Bảo mật:**
  - Đăng nhập và đăng ký tài khoản an toàn.
  - Sử dụng JSON Web Token (JWT) và Redis để xác thực.
- **Hồ sơ cá nhân (Profile):**
  - Quản lý thông tin cá nhân cơ bản.
  - Tải lên và thay đổi ảnh đại diện (Avatar), ảnh bìa (Cover).
- **Bài viết (Posts):**
  - Đăng bài viết mới trên bảng tin.
  - Hỗ trợ tải lên hình ảnh đa phương tiện kèm theo bài đăng.
- **Trang chủ (Home Feed):**
  - Hiển thị danh sách các bài viết mới nhất từ người dùng.

# Công nghệ sử dụng

# Frontend
- **Core:** React 19, Vite
- **Styling:** Pure CSS
- **Animation:** Framer Motion
- **Routing:** React Router DOM v7
- **HTTP Client:** Axios

# Backend
- **Core:** Node.js, Express.js
- **Cơ sở dữ liệu:** PostgreSQL với Prisma ORM
- **Lưu trữ đa phương tiện:** Cloudinary (kết hợp với Multer để xử lý file)
- **Caching & Phiên đăng nhập:** Redis
- **Bảo mật:** JSON Web Token (JWT), bcryptjs, helmet, cors
- **Validation:** Zod

# Cấu trúc thư mục

```text
TramSpace/
├── backend/          # Chứa logic máy chủ, API và cấu hình database
│   ├── prisma/       # Cấu hình kết nối DB và định nghĩa lược đồ (schema.prisma)
│   ├── src/          # Mã nguồn backend (routes, controllers, services, middlewares)
│   └── server.js     # Điểm khởi chạy của backend
│
└── frontend/         # Chứa mã nguồn giao diện React
    ├── src/
    │   ├── components/ # Các thành phần giao diện tái sử dụng
    │   ├── pages/      # Các trang hiển thị (Home, Login, Register, Profile)
    │   └── lib/        # Cấu hình thư viện (axios instance, ...)
    └── index.html    # File gốc của ứng dụng frontend
```

## Chạy bản build trên máy cá nhân

Cần Docker Compose v2, cổng 8443 và 8025 còn trống. Chép .env.local.example thành .env.local tại thư mục gốc nếu chưa có. Điền ba giá trị ngẫu nhiên khác nhau bằng trình quản lý mật khẩu, mỗi giá trị 32 byte dạng hex. Không dùng lại khóa hoặc database thật. Các biến môi trường trong shell có thể ghi đè tệp, hãy dùng shell sạch.

    docker compose --env-file .env.local -f compose.local.yaml build api web
    docker compose --env-file .env.local -f compose.local.yaml up -d --no-build
    docker compose --env-file .env.local -f compose.local.yaml ps

Mở [TramSpace](https://localhost:8443). Chứng chỉ tự ký chỉ dành cho máy cá nhân. Kiểm tra [Mailpit](http://127.0.0.1:8025) để lấy mã thử bằng địa chỉ thuộc example.invalid. SMTP nội bộ không phát thư ra Internet. Không đặt khóa Cloudinary hay OAuth nếu chỉ cần kiểm thử luồng nội bộ. Khi không có provider media, tải tệp thật sẽ không hoạt động. Không có tài khoản quản trị mặc định.

PostgreSQL 18 và Redis 7 dùng volume riêng, không có cổng host. Migration chạy trước API và worker. Nginx kết thúc TLS và ghi lại địa chỉ nguồn từ kết nối trực tiếp. Chỉ dùng PROXY_HOPS=1 với topology này. Kiểm tra /health và /ready, theo dõi log health của cả hai tiến trình, đặc biệt worker=false, dead và stale. Dừng bằng lệnh sau để giữ volume.

    docker compose --env-file .env.local -f compose.local.yaml stop

## Phát triển

Dùng Node 22, PostgreSQL và Redis riêng cho phát triển. Trong backend, chép .env.example thành .env nếu chưa có, cấu hình DATABASE_URL, REDIS_URL, hai khóa JWT khác nhau, SMTP nội bộ và địa chỉ máy khách. Đối chiếu đúng database trước khi migrate. Trong frontend, dùng .env.example làm mẫu .env. Chỉ đặt URL công khai phía Vite.

    cd backend
    npm ci
    npx prisma generate
    npx prisma migrate deploy
    npm run dev

Trong terminal thứ hai chạy các lệnh sau từ thư mục dự án.

    cd frontend
    npm ci
    npm run dev

Mặc định backend chạy chung worker ngoài Compose. Chạy npm run backfill:tags trong backend sau migration để bổ sung liên kết hashtag lịch sử theo lô 500 bài. Có thể chạy lại. Sao lưu trước khi thực hiện trên dữ liệu cần giữ.

## Kiểm tra và vận hành

Frontend có npm run lint, npm run test:privacy và npm run build. Backend có npm run test:unit. Bộ integration chỉ dùng PostgreSQL và Redis thử cô lập theo .github/workflows/m1.yml. Không trỏ bộ kiểm thử vào database đang dùng. Xem /docs ở development.

Để chuyển sang môi trường khác cần chứng chỉ tin cậy, giới hạn mạng, bí mật độc lập, SMTP có xác thực với miền gửi được xác minh, callback theo đúng API_PUBLIC_URL, snapshot và lưu WAL độc lập, giám sát cùng diễn tập phục hồi. Không mở trực tiếp bản Compose local ra Internet. Chỉ cấp GRANT_ADMIN/SYSTEM ngoài ứng dụng qua quy trình phê duyệt có kiểm toán. Hai người khác nhau đề xuất và duyệt quyền có hạn. Không tự cấp hoặc cấu hình quyền mặc định.
