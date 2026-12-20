# TramSpace — Design System

Mạng xã hội chia sẻ khoảnh khắc cá nhân. Tông: tối giản, tinh tế, nhiều khoảng
trắng. Tài liệu này là nguồn sự thật duy nhất — mọi component mới (kể cả do AI
sinh) phải tuân theo đây, không tự chế giá trị mới.

---

## 1. Color

```css
--color-ink:         #16191C;  /* text chính */
--color-ink-soft:     #6B7280;  /* text phụ, meta, timestamp */
--color-surface:      #FCFCFB;  /* nền chính — trắng mát */
--color-surface-alt:  #F3F4F2;  /* nền card/hover nhẹ */
--color-accent:       #14B8A6;  /* teal — màu thương hiệu */
--color-accent-ink:   #0B7A70;  /* teal đậm — hover/pressed */

/* Semantic */
--color-success:      #059669;
--color-success-bg:   #d1fae5;
--color-warning:      #d97706;
--color-warning-bg:   #fef3c7;
--color-error:        #ba1a1a;
--color-error-bg:     #ffebee;
```

Quy tắc: KHÔNG hardcode mã hex mới ở bất kỳ component nào. Nếu thấy thiếu 1 sắc
độ, thêm vào bảng này trước, rồi mới dùng trong code.

## 2. Typography

Một họ font duy nhất: **Inter** (hỗ trợ dấu tiếng Việt tốt). Không pair thêm
display face — kỷ luật bằng scale, không bằng việc trộn font.

```css
--font-family-base: 'Inter', sans-serif;

--text-xs:   12px;
--text-sm:   14px;
--text-base: 16px;
--text-lg:   18px;
--text-xl:   20px;
--text-2xl:  24px;

--font-weight-regular:  400;  /* body text */
--font-weight-medium:   500;  /* emphasis inline: tên user, số liệu */
--font-weight-semibold: 600;  /* button label, heading */
--font-weight-bold:     700;  /* KHÔNG dùng trừ khi có lý do cụ thể */
```

Điểm nhấn tùy chọn: font serif italic (vd. Instrument Serif) chỉ dùng cho số
liệu thống kê (lượt thích, follower count) — vì số không có dấu nên an toàn,
tạo 1 khoảnh khắc có cá tính giữa giao diện kỷ luật. Không bắt buộc, không lạm
dụng ở nơi khác.

## 3. Spacing (bội số của 4)

```css
--space-2:  2px;
--space-4:  4px;
--space-8:  8px;
--space-12: 12px;
--space-16: 16px;
--space-20: 20px;
--space-24: 24px;
--space-32: 32px;
```

## 4. Radius

```css
--radius-sm:   6px;    /* tags, badges nhỏ */
--radius-md:   10px;   /* inputs, dropdown nhỏ */
--radius-lg:   14px;   /* buttons, cards, modals */
--radius-full: 9999px; /* pill buttons, avatars */
```

## 5. Shadow / Elevation

```css
--shadow-sm:      0 1px 2px rgba(0, 0, 0, 0.05);   /* card tĩnh */
--shadow-md:      0 4px 12px rgba(0, 0, 0, 0.08);  /* dropdown */
--shadow-lg:      0 12px 32px rgba(0, 0, 0, 0.12); /* modal */
--shadow-primary: 0 4px 16px rgba(20, 184, 166, 0.25); /* nút chính */
```

Ưu tiên dùng khoảng trắng để phân tách thay vì shadow/border khi có thể (đúng
tinh thần tối giản). Card feed KHÔNG viền — phân tách bằng `--space-32`.

## 6. Transitions

```css
--transition-fast: 0.15s ease; /* input, micro-interaction */
--transition-base: 0.2s ease;  /* button, hover state */
```

## 7. Layout

Feed 1 cột, căn giữa, `max-width: 600px`. Card không viền, phân tách bằng
khoảng trắng lớn (`--space-32`). Border/hairline chỉ dùng trong modal hoặc nơi
thực sự cần phân vùng rõ (form, settings).

## 8. Signature element — "Trạm dừng"

Lấy cảm hứng từ tên TramSpace: đường nối mảnh + chấm tròn nhỏ `--color-accent`
nối giữa các avatar story đầu feed, gợi hình các trạm dừng nối tiếp. Motif lặp
lại nhẹ ở chỗ chia ngày trong feed (chấm + đường kẻ ngắn thay vì divider ngang
thường). Đây là chi tiết "có cá tính" duy nhất — không thêm animation/gradient
trang trí khác ngoài chỗ này.

---

## 9. Component rules (bắt buộc)

### Button
- radius: `--radius-lg`
- shadow: `--shadow-primary` (chỉ variant primary)
- font-weight: `--font-weight-semibold`
- transition: `--transition-base`
- hover: `translateY(-2px)`
- **bắt buộc** `:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }`
- Variants tối thiểu: `primary`, `secondary`, `danger`, `ghost`

### Input
- radius: `--radius-md`
- border: `1.5px solid var(--color-ink-soft)` opacity thấp (chuẩn hóa, bỏ kiểu
  border-transparent cũ)
- error state: border + text dùng `--color-error`, nền `--color-error-bg`
- transition: `--transition-fast`
- **bắt buộc** `:focus-visible` rõ ràng, không chỉ đổi border-color

### Modal
```css
.modal-header { padding: var(--space-24) var(--space-24) var(--space-16); }
.modal-body   { padding: 0 var(--space-24) var(--space-16); }
.modal-footer { padding: var(--space-16) var(--space-24) var(--space-24); }
```

### Media grid
1 class `.media-grid` duy nhất cho mọi nơi hiển thị lưới ảnh (feed post, create
post, profile photos). `gap: var(--space-4)` cố định. KHÔNG tạo class riêng
theo tên feature (cấm kiểu `.cp-grid-1`, `.fp-images-1`).

---

## 10. Cấm

- Không thêm mã hex ngoài bảng màu ở mục 1
- Không thêm font-size ngoài 6 mức ở mục 2
- Không thêm gradient trang trí ngoài signature element ở mục 8
- Không tạo class CSS riêng cho từng feature nếu component chung (Button,
  Input, Modal, MediaGrid) đã giải quyết được nhu cầu
- Không bỏ qua `:focus-visible` cho bất kỳ phần tử tương tác nào