# Báo cáo chức năng Hồng – Tìm kiếm thông minh và quản lý phòng quan tâm

## 1. Mục tiêu và phạm vi

Chức năng giúp người thuê tìm phòng bằng bộ lọc hoặc câu mô tả tiếng Việt; so sánh kết quả theo mức phù hợp; lưu phòng yêu thích, mở lại/xóa lịch sử tìm kiếm; nhận gợi ý tương tự và thay thế ngay trong luồng xem phòng.

Gemini chỉ chuyển câu lệnh thành bộ lọc. Backend mới truy vấn dữ liệu tin đăng, kiểm tra trạng thái, tính điểm và trả kết quả. Vì vậy AI không tạo tin phòng, giá, địa chỉ hay trạng thái không tồn tại.

## 2. Luồng tìm kiếm và xem kết quả

1. Người dùng nhập điều kiện trực tiếp hoặc câu mô tả tự nhiên trên trang tìm phòng.
2. Frontend gọi `POST /api/search/natural`. Backend thử Gemini nếu đã cấu hình; phản hồi được giới hạn ở các bộ lọc cho phép và kiểm tra kiểu dữ liệu, loại phòng, tiện nghi, địa danh.
3. Nếu Gemini lỗi, hết hạn mức hoặc trả dữ liệu sai, parser cục bộ tiếp tục xử lý phần nhận diện được. Trường hợp không đủ rõ, hệ thống giữ câu làm từ khóa và báo người dùng bổ sung yêu cầu hoặc chỉnh bộ lọc.
4. Frontend chuyển bộ lọc vào `GET /api/listings`. Backend truy vấn tin thật, lọc, chấm điểm, sắp xếp và phân trang.
5. Kết quả hiển thị dạng lưới hoặc danh sách. Người dùng có thể đổi cách sắp xếp, mở chi tiết hoặc lưu tin bằng biểu tượng trái tim.

Các tiêu chí gồm từ khóa, quận/huyện, phường, loại phòng, giá, diện tích, tiện nghi và bán kính tọa độ. Khoảng cách bán kính tính bằng Haversine. Giao diện kiểm tra khoảng giá/diện tích hợp lệ và yêu cầu nhập đủ vĩ độ, kinh độ, bán kính nếu dùng lọc bản đồ.

Thứ tự sắp xếp gồm mới đăng, giá tăng/giảm, tổng chi phí, giá/m², Matching Score, độ tin cậy và khoảng cách. Matching Score của kết quả tìm kiếm nằm trong thang 0–100, kết hợp tiêu chí tìm kiếm và chất lượng dữ liệu tin; điểm chỉ hỗ trợ xếp hạng, không thay cho giá hoặc cam kết chất lượng.

## 3. Đề xuất phòng tương tự và phòng thay thế

### 3.1. Phòng tương tự (Similar Rooms)

Ở cuối trang chi tiết, hệ thống hiển thị tối đa 6 tin khác phòng gốc, đang hoạt động và còn khả dụng. Backend so sánh theo giá, diện tích, khu vực, loại phòng và tiện nghi, sau đó sắp xếp giảm dần theo điểm:

`Điểm tương tự = 25% × giá + 20% × diện tích + 20% × khu vực + 20% × loại phòng + 15% × tiện nghi`

Điểm giá và diện tích giảm khi khoảng cách tương đối tới phòng gốc tăng. Khu vực xét quận và phường; loại phòng so mã loại; tiện nghi so tập thuộc tính theo Jaccard. Người dùng có thể mở chi tiết hoặc lưu tin đề xuất ngay trên thẻ.

### 3.2. Phòng thay thế (Alternative Rooms)

Khi mở chi tiết hoặc xem Wishlist, hệ thống kiểm tra `is_active` và `room_status`. Các trạng thái đã thuê, hết phòng, hết hạn hoặc ngừng đăng được thông báo rõ. Với phòng không khả dụng, hệ thống tìm tin khác còn hoạt động và xếp hạng theo:

`Điểm thay thế = 25% × giá + 20% × diện tích + 25% × khu vực + 15% × loại phòng + 15% × tiện nghi`

Với tin bị xóa vật lý, Wishlist lưu snapshot thuộc tính hiển thị để backend vẫn có tiêu chí tham chiếu. Snapshot chỉ dùng tính độ phù hợp, không được xem là tin còn đăng. Các thẻ phòng thay thế cho phép mở trang chi tiết và lưu vào Wishlist.

API đề xuất dùng `GET /api/listings/{fact_id}/recommendations?kind=similar|alternative`. Khi tin gốc đã bị xóa, frontend gửi snapshot tới `POST /api/listings/recommendations`; backend vẫn chỉ chấm các tin đang có thật trong kho.

## 4. Wishlist và lịch sử tìm kiếm

- Khách chưa đăng nhập lưu Wishlist trên trình duyệt. Khi đăng nhập, ứng dụng thử đồng bộ tin khách đã lưu lên tài khoản.
- Wishlist tài khoản dùng khóa chính `(user_id, fact_id_snapshot)` để ngăn lưu trùng một phòng. Tin ngừng đăng được đánh dấu; tin xóa vật lý giữ snapshot và hiển thị trạng thái phù hợp.
- Trang Wishlist chia rõ tin còn hoạt động, gợi ý tương tự, gợi ý thay thế và lịch sử tìm kiếm. Phòng đề xuất dùng chung thẻ kết quả để thao tác xem/lưu nhất quán.
- Lịch sử lưu câu tìm kiếm, bộ lọc, số kết quả; hỗ trợ tìm lại và xóa từng mục. Khi API không sẵn sàng, lịch sử có bản lưu cục bộ.

## 5. Thành phần triển khai

| Tệp/thành phần | Trách nhiệm |
|---|---|
| `src/frontend/src/pages/HomePage.jsx` | Bộ lọc, tìm ngôn ngữ tự nhiên, validation, kết quả, sắp xếp và phân trang |
| `src/frontend/src/pages/DetailPage.jsx` | Thông tin phòng, trạng thái khả dụng, Similar Rooms và Alternative Rooms |
| `src/frontend/src/pages/WishlistPage.jsx` | Wishlist, trạng thái tin cũ, gợi ý và lịch sử tìm kiếm |
| `src/frontend/src/components/listing/ListingCard.jsx` | Thẻ kết quả dùng thống nhất cho tìm kiếm, chi tiết và gợi ý; thao tác lưu tin |
| `src/backend/api/services/natural_search_service.py` | Gemini, parser dự phòng và chuẩn hóa bộ lọc |
| `src/backend/api/services/listing_service.py` | Truy vấn tin, lọc, Matching Score, thuật toán gợi ý và phân trang |
| `src/backend/api/services/interaction_service.py` | Wishlist tài khoản, snapshot tin, tương tác và lịch sử |
| `src/backend/database/schema.sql` | Bảng Wishlist, snapshot tin và ràng buộc duy nhất |

## 6. Tiêu chí nghiệm thu

| Tình huống | Kết quả |
|---|---|
| Nhập thiếu tiêu chí | Tìm theo các tiêu chí nhận diện được |
| Sai chính tả địa danh phổ biến | Thử chuẩn hóa; nếu không chắc thì cho chỉnh bộ lọc |
| Yêu cầu chưa rõ | Hiện hướng dẫn bổ sung/chỉnh điều kiện |
| Gemini lỗi hoặc hết hạn mức | Parser cục bộ tiếp tục xử lý |
| Tìm kiếm, Similar hoặc Alternative | Chỉ trả tin thực từ kho; tin không khả dụng không được đề xuất |
| Tin gốc có điểm tương đồng cao | Hiển thị tối đa 6 tin, sắp theo điểm giảm dần |
| Tin gốc bị thuê/gỡ/xóa | Báo trạng thái và đưa ra tin thay thế còn hoạt động nếu có |
| Người dùng lưu cùng tin nhiều lần | Wishlist tài khoản chỉ có một mục cho tin đó |
| Khách chưa đăng nhập | Wishlist lưu cục bộ; có thể thử đồng bộ sau khi đăng nhập |
| Lịch sử tìm kiếm | Xem, tìm lại và xóa từng mục |

## 7. Cấu hình và triển khai

Gemini là tùy chọn. Cấu hình `GEMINI_API_KEY` và `GEMINI_MODEL` để bật diễn giải AI; parser cục bộ vẫn hoạt động khi không có khóa. Trước khi triển khai backend trên Supabase hiện hữu, cần áp dụng phần cập nhật trong `src/backend/database/schema.sql` để tạo/cập nhật `user_wishlist` và cột `listing_snapshot`. Chỉnh sửa schema trong mã nguồn không tự áp dụng lên cơ sở dữ liệu từ xa.
