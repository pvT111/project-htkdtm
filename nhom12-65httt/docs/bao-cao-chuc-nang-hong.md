# BÁO CÁO CHỨC NĂNG TÌM KIẾM VÀ QUẢN LÝ TIN QUAN TÂM

## Thông tin thực hiện

| Nội dung | Thông tin |
|---|---|
| Học phần | Hệ thống Kinh doanh Thông minh |
| Đề tài | Hệ thống tìm kiếm nhà thuê thông minh tại Hà Nội |
| Sinh viên phụ trách | Vũ Thị Hồng – 2351160524 – 65HTTT |
| Phạm vi | Tìm kiếm, lọc, sắp xếp, Wishlist, lịch sử và đề xuất phòng |

## 1. Giới thiệu

### 1.1. Bối cảnh

Tin cho thuê thường xuất hiện trên nhiều nguồn, có cách mô tả và mức độ đầy đủ khác nhau. Người tìm phòng phải tự đối chiếu giá, diện tích, vị trí, loại phòng và tiện nghi; đồng thời cần một cách lưu lại tin phù hợp và tìm phương án thay thế khi tin đã hết hiệu lực. Chức năng này cung cấp một quy trình thống nhất từ tìm kiếm đến lưu tin và khám phá lựa chọn tương tự.

### 1.2. Mục tiêu

- Tìm phòng bằng bộ lọc đa tiêu chí hoặc câu tiếng Việt tự nhiên.
- Sắp xếp và xem kết quả theo cách phù hợp; hỗ trợ chuyển trang.
- Quản lý tin yêu thích và lịch sử tìm kiếm.
- Đề xuất phòng tương tự hoặc phòng thay thế còn khả dụng.
- Dùng Gemini để diễn giải câu tìm kiếm, trong khi backend truy vấn dữ liệu tin đăng thực tế.

## 2. Kiến trúc tổng quan

```mermaid
flowchart LR
    U[Người dùng] --> FE[React: tìm kiếm, Wishlist, lịch sử]
    FE --> API[FastAPI]
    API -->|Câu tự nhiên| GM[Gemini: chuyển câu thành bộ lọc]
    GM --> API
    API -->|Truy vấn, lọc, xếp hạng| DB[(Supabase PostgreSQL)]
    DB --> API --> FE
    FE -->|Lưu tạm khi chưa đăng nhập| LS[(localStorage)]
```

Gemini chỉ trả về bộ lọc có cấu trúc. Backend mới truy vấn bảng tin đăng, kiểm tra trạng thái, lọc và tính điểm. Gemini không tạo phòng, giá, địa chỉ hoặc trạng thái khả dụng.

| Thành phần | Vai trò |
|---|---|
| `HomePage.jsx` | Nhập câu tự nhiên, chỉnh bộ lọc, xem kết quả, Grid/List, sắp xếp và phân trang |
| `natural_search_service.py` | Gọi Gemini, kiểm tra bộ lọc, chuyển sang parser cục bộ khi cần |
| `listing_service.py` | Lọc và xếp hạng tin; tính điểm tương đồng/thay thế |
| `interaction_service.py` | Ghi nhận tương tác, quản lý Wishlist và lịch sử |
| `DetailPage.jsx` | Chi tiết tin và đề xuất tương tự/thay thế |
| `WishlistPage.jsx` | Tin đã lưu, tình trạng tin, gợi ý và lịch sử tìm kiếm |
| Supabase | Lưu tin đăng, tương tác, Wishlist và lịch sử |

## 3. Tìm kiếm và lọc

### 3.1. Lọc đa tiêu chí

Người dùng có thể kết hợp từ khóa, quận/huyện, phường/xã, loại phòng, giá tối thiểu/tối đa, diện tích tối thiểu/tối đa, tiện nghi, và bán kính quanh một tọa độ. Các điều kiện lọc được áp dụng đồng thời; tin không hoạt động hoặc bị đánh dấu trùng lặp không xuất hiện trong danh sách kết quả.

Các tiện nghi hiện hỗ trợ gồm điều hòa, bình nóng lạnh, máy giặt, WC riêng, thang máy và giờ giấc tự do. Khi lọc theo bán kính, backend tính khoảng cách địa lý bằng công thức Haversine; tin thiếu tọa độ không thỏa điều kiện khoảng cách.

### 3.2. Tìm kiếm ngôn ngữ tự nhiên với Gemini

Ví dụ đầu vào: “Phòng dưới 5 triệu ở Cầu Giấy, có điều hòa và WC riêng”. API `/api/search/natural` gửi yêu cầu đến Gemini với JSON Schema giới hạn trường đầu ra; kết quả có thể gồm khu vực, loại phòng, ngưỡng giá/diện tích và tiện nghi. Backend kiểm tra khóa được phép, kiểu dữ liệu, mã tiện nghi/loại phòng và căn cứ của tiêu chí trong câu gốc trước khi chuyển các bộ lọc tới API danh sách.

| Trường hợp | Xử lý |
|---|---|
| Chỉ nhập một phần tiêu chí | Tìm theo các tiêu chí nhận diện được, không bắt buộc nhập đầy đủ |
| Gõ sai khu vực | Gemini hỗ trợ diễn giải; backend chỉ nhận khu vực ánh xạ được tới khu vực hợp lệ và có căn cứ trong câu nhập |
| Câu chưa rõ | Giữ yêu cầu làm từ khóa, báo cần làm rõ và cho phép sửa bộ lọc thủ công |
| Thiếu khóa, lỗi kết nối hoặc hết hạn mức | Tự dùng parser cục bộ và báo trạng thái dự phòng |
| Đầu ra không hợp lệ | Loại trường không hợp lệ; truy vấn tin thật vẫn thuộc backend |

Khóa API được đọc ở backend từ `GEMINI_API_KEY`, model cấu hình qua `GEMINI_MODEL`. Khóa không được đặt trong mã frontend. Nếu Gemini không khả dụng, parser cục bộ vẫn hỗ trợ các mẫu phổ biến và bộ lọc thủ công vẫn dùng được.

### 3.3. Sắp xếp, hiển thị và phân trang

Kết quả hỗ trợ sắp xếp theo giá tăng/giảm, tổng chi phí ước tính, đơn giá/m² và Matching Score; đồng thời có tùy chọn mới đăng, độ tin cậy và khoảng cách. Khi thiếu tổng chi phí, giá thuê được dùng làm giá trị thay thế; tin thiếu đơn giá/m² được đưa xuống cuối khi sắp xếp theo đơn giá.

Giao diện chuyển đổi Grid/List. API nhận `page` và `limit`, trả về danh sách của trang hiện tại cùng tổng số kết quả và tổng số trang. Khi đổi bộ lọc hoặc cách sắp xếp, trang kết quả được đưa về trang đầu.

Matching Score trong danh sách kết hợp điểm đáp ứng các tiêu chí người dùng nêu (70%) với chất lượng tin (30%). Chất lượng tin gồm độ đầy đủ, độ tin cậy người đăng, trạng thái xác minh và rủi ro. Điểm cuối được giới hạn trong thang 100 và sắp xếp giảm dần.

## 4. Wishlist và lịch sử tìm kiếm

### 4.1. Wishlist

Người đăng nhập đồng bộ Wishlist trên tài khoản. Cặp khóa `(user_id, fact_id_snapshot)` trong bảng `user_wishlist` ngăn lưu trùng một phòng trên cùng tài khoản; backend cũng xử lý trường hợp bản ghi đã tồn tại. Khách chưa đăng nhập có thể lưu tạm bằng `localStorage` theo phiên trình duyệt. Khi đăng nhập, các mục khách được đồng bộ và loại trùng theo mã tin.

Khi bỏ lưu, giao diện cập nhật danh sách và ghi nhận thao tác. Nếu tin đã bị xóa khỏi kho, snapshot được dùng để hiển thị mục không khả dụng thay vì làm lỗi Wishlist. Các trạng thái đã thuê, hết phòng, hết hạn, đã gỡ hoặc ngừng đăng được thể hiện bằng nhãn phù hợp.

### 4.2. Lịch sử tìm kiếm

Hệ thống lưu câu tìm kiếm gốc, bộ lọc đã phân tích, số kết quả và thời điểm tìm. Người dùng có thể khôi phục bộ lọc để tìm lại hoặc xóa một mục sau bước xác nhận. API xóa giới hạn theo `search_id` và `session_id`. Nếu API lưu lịch sử tạm thời không hoạt động, frontend có phương án lưu cục bộ trong trình duyệt.

## 5. Đề xuất phòng tương tự và phòng thay thế

### 5.1. Phòng tương tự

Ở trang chi tiết tin còn hoạt động, backend so sánh tin gốc với các tin đang hoạt động, không trùng lặp. Tối đa sáu phòng được sắp xếp theo điểm phù hợp giảm dần.

| Tiêu chí | Trọng số |
|---|---:|
| Độ gần nhau về giá | 25% |
| Độ gần nhau về diện tích | 20% |
| Khu vực | 20% |
| Cùng loại phòng | 20% |
| Tương đồng tiện nghi | 15% |

Điểm khu vực kết hợp quận (80%) và phường (20%). Điểm tiện nghi dùng Jaccard: số tiện nghi chung chia cho tổng số tiện nghi khác nhau giữa hai tin; nếu cả hai tin không có tiện nghi ghi nhận thì dùng điểm trung tính 0,5. Điểm giá và diện tích giảm khi độ lệch so với tin gốc tăng.

### 5.2. Phòng thay thế

Khi tin không còn khả dụng, giao diện hiển thị cảnh báo và các lựa chọn thay thế còn hoạt động. Backend loại tin gốc và các tin có trạng thái đã thuê, hết phòng, hết hạn, đã gỡ hoặc ngừng đăng.

| Tiêu chí | Trọng số |
|---|---:|
| Độ gần nhau về giá | 25% |
| Độ gần nhau về diện tích | 20% |
| Khu vực | 25% |
| Cùng loại phòng | 15% |
| Tương đồng tiện nghi | 15% |

Phòng tương tự ưu tiên cân bằng giữa loại hình và tiện nghi; phòng thay thế tăng trọng số vị trí và giảm trọng số loại hình để có nhiều lựa chọn gần nhu cầu hơn. Nếu tin gốc không còn trong kho, snapshot trong Wishlist được dùng làm dữ liệu tham chiếu. Người dùng có thể mở tin đề xuất và thêm tin còn hoạt động vào Wishlist.

### 5.3. Vị trí đề xuất

- Trang chi tiết: tối đa sáu tin tương tự; nếu tin gốc không khả dụng, đổi nội dung sang phòng thay thế.
- Wishlist: đánh dấu tin không còn khả dụng, hiển thị đề xuất tương tự và gợi ý thay thế cho các tin đã ngừng.
- Không có ứng viên phù hợp: hiển thị trạng thái rỗng và thông báo rõ, không tạo dữ liệu giả.

## 6. API và dữ liệu liên quan

| API | Phương thức | Chức năng |
|---|---|---|
| `/api/search/natural` | POST | Chuyển câu tự nhiên thành bộ lọc |
| `/api/listings` | GET | Lọc, tính điểm, sắp xếp và phân trang |
| `/api/listings/{fact_id}/recommendations` | GET | Đề xuất tương tự hoặc thay thế |
| `/api/listings/recommendations` | POST | Đề xuất thay thế từ snapshot tin gốc |
| `/api/interactions` | POST | Lưu/bỏ lưu Wishlist và ghi nhận hành vi |
| `/api/wishlist` | GET | Lấy Wishlist đã đồng bộ cho tài khoản |
| `/api/search-history` | GET/POST | Đọc hoặc lưu lịch sử |
| `/api/search-history/{search_id}` | DELETE | Xóa lịch sử theo phiên |

Các bảng trọng tâm: `fact_rental_listings`, `fact_user_interactions`, `user_wishlist` và `search_history`. Dữ liệu snapshot giúp giữ thông tin tham chiếu khi bản ghi tin gốc bị xóa.

## 7. Kiểm chứng chức năng

| Hạng mục kiểm tra thủ công | Kết quả |
|---|---|
| Gọi Gemini bằng model cấu hình | Thành công, có phản hồi JSON |
| Gọi API tìm kiếm bằng câu tiếng Việt về giá, Cầu Giấy và điều hòa | HTTP 200; `provider=gemini`; bộ lọc giá, khu vực và tiện nghi được trả về |
| Gọi parser cục bộ | Nhận diện được các mẫu giá, khu vực và tiện nghi thông dụng |
| Lấy danh sách phòng tương tự từ dữ liệu | Endpoint trả về các ứng viên đang hoạt động kèm điểm phù hợp |
| Build frontend | `npm run build` thành công |

Các kết quả này là kiểm tra tích hợp thủ công tại thời điểm hoàn thiện phần chức năng. Khả năng gọi Gemini khi vận hành phụ thuộc kết nối mạng, khóa API và hạn mức tài khoản.

## 8. Kết luận

Nhóm chức năng tạo thành quy trình xuyên suốt: nhập tiêu chí, tìm và xếp hạng tin đăng thực, lưu tin yêu thích, xem lại lịch sử và nhận đề xuất khi cần. Việc tách Gemini khỏi bước truy vấn dữ liệu giúp giới hạn vai trò AI và giữ nguồn kết quả có thể kiểm chứng. Wishlist theo tài khoản, lưu tạm cho khách và snapshot tin đã xóa hỗ trợ nhiều trạng thái sử dụng; cơ chế đề xuất giúp người dùng tiếp tục tìm phòng khi lựa chọn ban đầu không còn khả dụng.

## Tệp mã nguồn tham chiếu

- Backend tìm kiếm tự nhiên: `src/backend/api/services/natural_search_service.py`
- Backend tìm kiếm và đề xuất: `src/backend/api/services/listing_service.py`
- Backend Wishlist và lịch sử: `src/backend/api/services/interaction_service.py`
- Giao diện tìm kiếm: `src/frontend/src/pages/HomePage.jsx`
- Giao diện Wishlist: `src/frontend/src/pages/WishlistPage.jsx`
- Giao diện chi tiết và đề xuất: `src/frontend/src/pages/DetailPage.jsx`
