# TramSpace · Design System V2

Quy chuẩn chính thức M3. Nguồn token tại frontend/src/tokens.css. Thư viện mô tả cả mẫu thiết kế dành cho M4/M5. Chỉ hiển thị nghiệp vụ có API hoặc tác dụng cục bộ thực tế.

## 1. Nhận diện

Giữ nguyên vector V1 chữ T nghiêng, chấm coral, không nền hộp. Xem frontend/public/{light,dark,mono}.svg. Ghép chữ TramSpace Be Vietnam Pro 700 cỡ 23 desktop và 20 mobile. Light và Dark dùng màu primary. Giữ khoảng trống 1/4 chiều cao biểu tượng. Dùng đường nối và hai chấm Trạm dừng tại phân chia thời gian hoặc xác thực.

## 2. Nền tảng dùng chung

Token gốc p-* lưu mẫu màu, semantic đặt tên theo chức năng, component ánh xạ theo mục đích. Ví dụ p-00776c → primary → button-bg. Đổi bảng semantic khi đổi theme. Luôn đổi on cùng primary. Màu trong SVG chỉ thuộc asset nhận diện. CSS dùng giá trị cục bộ cho kích thước hình học và một số khoảng cách theo thang, cần chuyển hết alias kích thước khi phát hành thư viện độc lập.

| Semantic | Sáng | Tối |
|---|---|---|
| canvas | #f5f6f5 | #10191d |
| surface | #ffffff | #19262c |
| raised | #ffffff | #223239 |
| hover | #f0f3f2 | #25353d |
| ink | #172831 | #eef6f6 |
| muted | #52636b | #abbcc4 |
| primary | #00776c | #65dec8 |
| on | #ffffff | #102e2a |
| selected | #e3f3ef | #17423f |
| line | #e0e7e5 | #314349 |
| edge | #798984 | #81999f |
| over | #00685e | #8bead8 |
| press | #005950 | #50cdb8 |
| success | #146844 | #88dfb0 |
| warning | #864800 | #ffc66e |
| error | #b32738 | #ffa8ae |
| info | #195fa6 | #9ccfff |
| disabled | #e6ebea | #32444b |
| brand | #14b8a6 | #14b8a6 |
| coral | #fc845d | #fc845d |
| white | #ffffff | #ffffff |
| black | #091013 | #091013 |
| overlay | #091013aa | #091013aa |
| shade | #091013cf | #091013cf |
| shadow | #09101324 | #09101324 |

raised là nền nổi, ink là chữ chính, muted là chữ phụ, edge là viền điều khiển, line chỉ phân vùng. over và press đi với on. link và focus theo primary, reaction theo error khi có icon trái tim kèm nhãn, unread theo selected, online theo success, offline theo muted, skeleton theo disabled. Không diễn đạt lỗi hay trạng thái đọc bằng màu đơn độc. Thành phần dùng button-bg/fg, post-bg, menu-bg/shadow, modal-shadow và gap. Kiểm tương phản theo WCAG 2.2 AA.

Be Vietnam Pro cục bộ, Latin, Latin Extended và Vietnamese. Body 15/1.52 regular, trường nhập 16, phụ 14/400–500, caption 13/400–500, meta 12/400–500, tiêu đề vùng 18/600, trang 24/700, display 30/700 dành cho trang giới thiệu. Số tabular, lượng theo locale. Không cắt dấu trên tên. Cho chuỗi dài xuống dòng, tab cuộn ngang. Dùng vi và en độc lập Light, Dark, System. Bản thật lưu hai lựa chọn riêng theo thiết bị, đọc trước paint, chỉ theo dõi OS khi System. Lưu lựa chọn trên thiết bị. Dữ liệu người viết giữ nguyên.

Nhịp 2, 4, 8, 12, 16, 20, 24, 32, 40, 48. Cho phép 6 và 10 để căn icon, 14/18 cho padding giữa cỡ. Feed gap 16 hoặc 12 mobile, nhóm 24–32. Radius 6 badge, 10 ảnh nhỏ, 12 control, 14 story, 16 card, 18 overlay, full cho avatar và icon tròn. Card viền 1, không shadow CTA. Menu bóng trung tính 0/6/28, modal 0/16/48 có backdrop. Không làm mờ nền khi mở panel. Micro và menu 150ms, dialog 200ms, chuyển lớn tối đa 250ms. Opacity và scale nhẹ khi mở, không dịch nút. Reduced motion tắt animation và transition, vẫn cần điều khiển dừng nội dung tự chạy.

Lucide stroke 1.85, 16 trong metadata, 20 điều khiển, 22 ở sidebar để cân hàng chữ 15, tối đa 24. Tên icon mô tả hành động. Mục tiêu chạm 44 CSS px, focus-visible outline 3 offset 2, bảo đảm không cắt vòng khi vùng cuộn. Tên không dựa vào tooltip. Native sau này ánh xạ semantic sang tài nguyên theo appearance, type sang cỡ co giãn hệ thống, đổi px theo mật độ và hướng dẫn vùng chạm từng nền tảng. Không triển khai native tại M3–M6.

## 3. Bố cục và tương tác

Desktop khung tối đa 1280, feed ba cột, panel chỉ khi có gợi ý người và lịch. Dưới 1241 thu thành rail, dưới 1100 bỏ panel, dưới 700 header 58 và năm đích đáy. Inbox chia danh sách và luồng, mobile chuyển màn. Quản trị có điều hướng riêng. Trang chỉnh sửa dùng vùng giữa tối đa 740. Dialog dùng dvh, safe area, cuộn riêng, kiểm lại bàn phím trên thiết bị trước triển khai.

Menu đo trigger, ưu tiên phía dưới, lật lên khi thiếu chỗ, chừa cạnh 8, giới hạn cao, cuộn nội bộ. Dùng nút và thứ tự focus tự nhiên, phím lên xuống, Home, End, Enter, Escape. Account có một cấp con, quay về mục cha rồi đóng về avatar. Click ngoài đóng, Tab được phép rời. Context menu chuột phải trên bài dùng cùng lệnh với nút ba chấm để có đường bàn phím. Search giữ focus khi gõ, xuống để chọn, Enter mở. Panel chuông dẫn đến danh sách. Tác vụ viết mở dialog có tên, giữ focus bằng dialog native, Escape kiểm nháp. Xóa, thoát tất cả và xử lý báo cáo có xác nhận riêng. Sheet chỉ dành cho tác vụ ngắn. Đóng viewer trả focus và vị trí ban đầu. Nút quay lại trong ứng dụng dùng stack cục bộ.

### Vòng đời dữ liệu đề xuất

Tách pending, thành công, rỗng, lỗi và mất quyền. Đọc chậm dùng skeleton. Khi ghi giữ dữ liệu nhập và chặn gửi trùng. Lỗi hiển thị gần trường hoặc nội dung, thử lại đúng mục, rollback kèm giải thích. Offline giữ nháp riêng theo người, cấm tự gửi lại thao tác nguy hiểm. Khi đổi tài khoản, thu hồi hoặc hết phiên, xóa cache nhạy cảm, bỏ kết quả cũ, yêu cầu xác thực trước khi tiếp tục. Chuẩn hóa state theo ID và quyền người xem giữa feed, chi tiết, saved và viewer. Mọi quyền do máy chủ xác nhận khi triển khai. Hàng đợi quản trị tách quyền đọc, quyết định và nhật ký. Đây là yêu cầu cho bản thật.

### Nội dung và tài sản

Viết động từ ngắn, lỗi cho biết việc cần sửa, trạng thái nêu nguyên nhân khi được phép. Giữ giấy phép font và icon khi phân phối. Không dùng dữ liệu minh họa trong sản phẩm. Ảnh lưới dùng cover, xem gốc dùng contain. Nội dung người dùng cần alt thay thế và video cần caption khi có pipeline thật.

## 4. Thư viện 53 thành phần

Kích thước theo CSS px. Trạng thái chung gồm mặc định, hover, focus-visible, active và disabled nếu có lệnh. Cột trạng thái bổ sung trường hợp riêng. Các biến thể có thể là hàm render, quy tắc CSS hoặc phần tử HTML gốc dùng chung. Đối chiếu các phân hệ tương lai với hồ sơ W06.

| Thành phần | Nên dùng và cấu tạo | Biến thể | Cỡ | Trạng thái | Tương tác | Co giãn | Trợ năng | Tránh |
|---|---|---|---|---|---|---|---|---|
| Button | Gọi hành động • nhãn và icon tùy chọn | primary, soft, danger, ghost | 44+ | bận, tắt, nhấn | Enter hoặc Space một lần, khóa khi gửi | đặt CTA sau nội dung | nút thật có tên | tránh hai CTA chính |
| IconButton | Lệnh quen thuộc • Lucide và vùng nhấn | trơn, chọn | 44 / icon 20 | hover, focus, nhấn | click, gợi ý khi rê | giữ vùng nhấn | aria-label và title | không dùng icon lạ thay từ |
| Input | Nhập ngắn • nhãn, ô, trợ giúp | text, URL, email, OTP | 16 / 44 | trống, lỗi, chỉ đọc | kiểm tra lúc gửi, giữ giá trị | bàn phím theo loại | label và lỗi liên kết | không dùng placeholder thay nhãn |
| Textarea | Nhập dài • nhãn, vùng viết | bio, bài, mô tả | 16 / 110+ | nháp, lỗi | Enter xuống dòng | cuộn trong composer | tên rõ và giới hạn | tránh cho OTP |
| Select | Chọn một lý do • nhãn, danh sách | native | 44+ | chọn, tắt | phím mũi tên | picker hệ điều hành | label | không cho tìm kiếm dài |
| Checkbox | Chọn độc lập • ô và nhãn | đơn, nhóm | 20 trong 44 | có, không | Space đổi, lưu cùng form | nhấn nhãn | checked | tránh cho lệnh tức thì |
| Radio | Chọn loại trừ • chấm và nhãn | nhóm dọc | 20 trong 44 | chọn một | mũi tên trong nhóm | xếp dọc | fieldset và legend | không chọn nhiều |
| Switch | Đổi tùy chọn • nhãn và công tắc | bật hoặc tắt | 44+ | bật, tắt, chờ | Space, hoàn tác khi ghi lỗi | nhấn cả hàng | switch có tên ổn định | không thay hành động xóa |
| Avatar | Định danh • ảnh tròn | bài, header, hồ sơ | 34 / 40 / 100 | ảnh, dự phòng chữ đầu | mở hồ sơ khi là nút | thu nhỏ ở header | alt rỗng nếu kèm tên | không dùng chấm duy nhất báo online |
| Badge | Trạng thái • nhãn ngắn | chờ, xong | 12 / 4×8 | cập nhật | không độc lập nhận click | xuống dòng | chữ rõ nghĩa | tránh tín hiệu chỉ màu |
| Divider | Tách nhóm • nét | ngang, mốc thời gian | 1–2 | tĩnh | không nhận focus | co theo vùng | hr hoặc trang trí ẩn | tránh sau mọi hàng |
| Chip | Lọc nhanh • nhãn, dấu chọn | lọc, chủ đề | 44 | chọn, bỏ | đổi tập kết quả | cuộn ngang | pressed khi bật tắt | không lặp tab |
| Tabs | Đổi tập nội dung • nhãn, chỉ báo | nguồn, quan hệ, hồ sơ | 44 / 14–15 | chọn, focus | nút đổi nội dung, giữ nhóm | cuộn ngang | cần công bố mục hiện tại | không dùng cho hành động |
| Tooltip | Giải thích • tên ngắn | title gốc | theo UA | hiện, ẩn | hover, tên sẵn cho AT | không phụ thuộc hover | giữ tên nút riêng | không chứa link |
| Skeleton | Giữ chỗ • khối nền | dòng, khối | 80 | đang tải | thay khi có dữ liệu | đầy vùng | ẩn hình, thông báo chữ | không cho lỗi |
| EmptyState | Kết quả rỗng • lý do và đường ra | danh sách, lọc | pad 32 | rỗng | bỏ lọc hoặc quay lại | một cột | heading | không thay lỗi tải |
| ErrorState | Khôi phục • mô tả, nút | mạng, quyền | pad 32 | lỗi, offline, thu hồi | thử lại, xóa nội dung bị thu hồi | nút gần lỗi | alert cho lỗi phát sinh | không lộ chi tiết máy chủ |
| LoadingState | Tác vụ chưa xong • chữ, tiến độ | progress, skeleton | theo vùng | chờ, xong | khóa thao tác trùng | giữ nút trong tầm | progress có tên | không báo thành công sớm |
| Header | Điểm đến chung • logo, tìm, công cụ | đầy, gọn | 68 / 58 | thường, chưa đọc | sticky, mở panel | kính lúp thay ô | landmark header | ẩn trong viewer |
| Sidebar | Đổi phân hệ • hồ sơ và nhóm lệnh | đầy | 184–230 | hiện tại, focus | đi trang, tự cuộn | thành rail | nav có nhãn nút | không chèn công cụ quản trị |
| NavigationRail | Giữ điều hướng • icon | thu gọn | 60 / 48 | chọn, hover | click tới trang | ẩn dưới 700 | tên đủ dù ẩn chữ | không thu nhỏ vùng nhấn |
| BottomNavigation | Đổi đích cấp cao • năm nút | mobile | ≥56 | hiện tại | mở thêm qua Menu | safe area, ẩn khi nhập | tên kèm icon | không thêm đích thứ sáu |
| AccountPopover | Quản lý cá nhân • danh tính, nhóm, thoát | gốc, con | 328 / 312 | mở, cấp con | trở về theo cấp | co theo cạnh | Esc trả focus | không thành dialog |
| DropdownMenu | Lệnh bài • icon và nhãn | bài, bình luận, bộ lọc | 284 | theo chủ sở hữu | click hoặc chuột phải, mũi tên | đổi hướng neo | nút thật, Esc | không chứa form dài |
| SearchCombobox | Tìm nhanh • query, lịch sử, gợi ý | header, trang | 460 / 390 | gõ, rỗng | Down, Enter, Esc | trang kết quả riêng | combobox và listbox | không bật modal |
| NotificationPanel | Đọc nhanh • mục, trạng thái, tất cả | panel, danh sách | 390 | đọc, chưa đọc | đánh dấu, tới nguồn | trang riêng | nhãn chưa đọc bằng chữ | không chặn feed |
| Popover | Chọn cục bộ • neo và nội dung | đơn, nhiều cấp | ≤ viewport − 16 | đóng, mở | đổi hướng, ngoài đóng | cuộn nội bộ | không trap | không dùng cho biểu mẫu dài |
| Dialog | Tập trung • tiêu đề, nội dung, đóng | soạn, báo cáo | 530 / 92dvh | mở, bận | showModal, Esc | có thể đầy trang | tên và focus nội bộ | không dùng cho menu |
| ConfirmationDialog | Xác nhận rủi ro • hậu quả và hai nút | xóa, thoát, nháp | ≤530 | chờ, hủy | mặc định an toàn | nút không che | focus an toàn, Esc | không cho like |
| BottomSheet | Lệnh ngắn • tiêu đề, danh sách | chia sẻ | auto / 92dvh | mở, đóng | chọn hoặc đóng | neo đáy | modal có nút đóng | không cho tài khoản |
| Toast | Báo kết quả • câu ngắn | lưu, gửi | 2.4 giây | xuất hiện, ẩn | không lấy focus | trên thanh đáy | status | không thay lỗi cần sửa |
| StoryTray | Duyệt tin • tạo và danh sách | hàng ảnh | 5 ô desktop | mới, đã xem | cuộn ngang, mở | lộ ô tiếp theo | thứ tự DOM | không nối avatar gây nhiễu |
| StoryItem | Mở tin • ảnh, người, viền | tạo, xem | ≥94 / tỷ lệ 0.7 | mới, đã xem | vào viewer | snap theo ô | tên kèm trạng thái | không lẫn presence |
| PostCard | Đọc bài • đầu, nội dung, media, chân | chữ, link, ảnh | pad 12–18 | lưu, tương tác | thao tác tại chỗ | sát mép | article và nút | không thêm card lồng |
| PostHeader | Xác định nguồn • tác giả, giờ, quyền | của tôi, khác | avatar 40 | tùy quyền | hồ sơ hoặc menu | giữ nút cuối | quyền bằng chữ | không chỉ globe |
| PostComposer | Tạo bài • tác giả, phạm vi, nháp, ảnh | gọn, đầy | 530 / 100dvh | nháp, tải, lỗi | sắp xếp, gỡ, gửi lại | footer sticky | xác nhận mất nháp | không gửi trống |
| AudiencePicker | Chọn người xem • ba hàng | bài, mặc định | 284 | đã chọn | chọn rồi đóng | neo gần tác giả | dấu chọn và nhãn | không suy quyền máy chủ |
| ReactionPicker | Chọn cảm xúc • bốn icon | menu ngang | 200 | mở, chọn | mũi tên và Enter | nút mở riêng | tên từng cảm xúc | không yêu cầu rê chuột |
| ReactionSummary | Xem người thích • icon và số | gọn | 44 | có, trống | mở danh sách | số theo locale | cần nhãn tổng | không giả danh sách đầy đủ |
| CommentThread | Đọc trao đổi • tác giả, nội dung, trả lời | xem nhanh, mở rộng | 14 / pad 10 | mở, lỗi | reply, menu, thu gọn | tránh thụt nhiều cấp | giữ thứ tự đọc | không đổi lỗi thành rỗng |
| CommentComposer | Phản hồi • avatar, ô, gửi | bình luận, reply | 16 / 44 | nhập, trống | Enter gửi, giữ lỗi | một hàng | nút có tên | không mở dialog |
| MediaGrid | Sắp ảnh • ô theo thứ tự | single, album, preview | gap 4 | đủ, lỗi | mở hoặc đổi vị trí | 1–3 cột | alt, nút di chuyển | không tạo CSS riêng theo feature |
| MediaViewer | Xem gốc • ảnh, điều hướng, nguồn | toàn màn | contain | đang xem, lỗi | trái phải, Esc | thông tin dưới ảnh | trả focus và cuộn | không crop ảnh gốc |
| UserCard | Nhận biết người • ảnh, tên, quan hệ | gợi ý, danh sách | 40 / 48 | follow hoặc bỏ | cập nhật tại chỗ | co phần tên | CTA có nhãn | không gợi ý trên mọi trang |
| FriendRequestCard | Xử lý lời mời • danh tính và hai nút | yêu cầu | 44+ | chờ, đã xử lý | đồng ý hoặc từ chối | nút dưới tên | hai lệnh riêng | không gộp follow |
| ProfileHeader | Hồ sơ • cover, ảnh, bio, tab | tôi, khác | cover 3:1 | riêng tư, công khai | sửa hoặc liên hệ | xếp lại CTA | h1 và username | không lộ nội dung khóa |
| ConversationItem | Chọn luồng • tên, preview | danh sách | 48+ | mở, online | chọn người | đổi sang trang chat | online bằng chữ | không chỉ chấm |
| ChatBubble | Phân biệt người gửi • chữ, trạng thái | đến, đi | ≤82% | chờ, lỗi, gửi | thử lại đúng tin | wrap từ dài | đọc trạng thái gửi | không chỉ căn lề |
| MessageComposer | Gửi tin • ô và nút | chat | 16 / 44 | trống, nhập | Enter gửi | đáy flex theo dvh | nhãn ô và lệnh | không che timeline |
| GroupCard | Khám phá nhóm • ảnh, quyền, số thành viên | nhóm riêng | cover 2.15 | chờ, thành viên | mở chi tiết | toàn chiều rộng | nêu quyền | tránh lộ bài riêng trong sản phẩm |
| EventCard | Xem lịch • ảnh, ngày, nơi | aside, danh sách | cover 2.15 | tham gia, hủy | mở trang RSVP | ngày trên tên | chi tiết có múi giờ | không suy lịch thật |
| ReelViewer | Xem dọc • nội dung, tác giả, rail | mô phỏng tĩnh | 9:16 | dừng, chạy, lỗi | đổi khung và dừng | cao theo dvh | nút có tên, cần caption khi có video | không thay player thật |
| ReportForm | Gửi báo cáo • lý do, chi tiết, gửi | bài, bình luận | ≤530 | mở, gửi | chọn lý do và xác nhận gửi | cuộn dọc | label và phản hồi | không lộ hàng đợi |
