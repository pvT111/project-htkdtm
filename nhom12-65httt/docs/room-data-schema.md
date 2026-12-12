
# ĐẶC TẢ DỮ LIỆU MODULE CHI TIẾT PHÒNG TRỌ

## 1. Thông tin chung

- Đề tài: Hệ thống tìm kiếm nhà thuê thông minh.
- Nhóm: 12 - 65HTTT.
- Người thực hiện: Nguyễn Tài Tân.
- Mã sinh viên: 2351160550.
- Module: Chi tiết phòng và công cụ tính phí.

## 2. Mục đích

Đặc tả cấu trúc dữ liệu phục vụ các chức năng:

- Hiển thị chi tiết phòng trọ.
- Hiển thị hình ảnh và tiện nghi.
- Hiển thị thông tin người đăng.
- Hiển thị độ tin cậy và cảnh báo rủi ro.
- Tính tổng chi phí thuê hàng tháng.
- So sánh từ 2 đến 3 phòng trọ.
- Checklist đi xem phòng.
- Báo cáo tin đăng sai sự thật.

## 3. Nguồn dữ liệu

Dữ liệu được truy xuất từ bảng fact_rental_listings
trong cơ sở dữ liệu Supabase PostgreSQL.

Các bảng Dimension liên quan:

- dim_time
- dim_location
- dim_property_type
- dim_amenities
- dim_landlord

Backend thực hiện làm phẳng dữ liệu bằng hàm
flatten_fact_row và trả về ListingDetailDTO.

## 4. API lấy chi tiết phòng trọ

- Method: GET
- Endpoint: /api/listings/{fact_id}
- Parameter: fact_id
- Kiểu dữ liệu: string (UUID)
- Response Model: ListingDetailDTO
- Response Format: JSON

ListingDetailDTO kế thừa ListingCardDTO.

## 5. Cấu trúc dữ liệu

### 5.1. Thông tin cơ bản

| Thuộc tính | Kiểu dữ liệu | Mô tả |
|---|---|---|
| fact_id | string | Mã định danh UUID |
| source | string | Nguồn tin đăng |
| external_id | string | Mã tin trên nền tảng gốc |
| title | string | Tiêu đề phòng trọ |
| description | string/null | Mô tả chi tiết |
| original_url | string/null | Đường dẫn tin gốc |
| images | array | Danh sách URL hình ảnh |
| videos | array | Danh sách dữ liệu video |
| type_code | string | Mã loại hình phòng |
| type_name | string | Tên loại hình phòng |
| room_status | string | Trạng thái phòng |
| is_active | boolean | Trạng thái hoạt động |
| created_at | string/null | Thời gian tạo tin |

### 5.2. Thông tin giá và chi phí

| Thuộc tính | Kiểu dữ liệu | Mô tả |
|---|---|---|
| price | number | Giá thuê |
| original_price | number/null | Giá thuê ban đầu |
| area | number/null | Diện tích |
| price_per_m2 | number/null | Giá thuê trên m2 |
| deposit_amount | number | Tiền đặt cọc |
| electricity_cost | number/null | Chi phí điện |
| water_cost | number/null | Chi phí nước |
| service_cost | number | Phí dịch vụ |
| estimated_total_cost | number/null | Tổng chi phí ước tính |
| price_diff_rate | number | Tỷ lệ chênh lệch giá |
| price_segment | string | Phân khúc giá |

### 5.3. Thông tin vị trí

| Thuộc tính | Kiểu dữ liệu | Mô tả |
|---|---|---|
| district | string | Quận hoặc huyện |
| ward | string | Phường hoặc xã |
| street | string | Tên đường |
| latitude | number/null | Vĩ độ |
| longitude | number/null | Kinh độ |
| nearest_university | string/null | Trường gần nhất |
| distance_to_university_km | number/null | Khoảng cách tới trường |

### 5.4. Thông tin người đăng

| Thuộc tính | Kiểu dữ liệu | Mô tả |
|---|---|---|
| poster_name | string | Tên người đăng |
| poster_type | string | Loại người đăng |
| phone_masked | string/null | Số điện thoại đã che |
| landlord_trust_score | number | Điểm tin cậy người đăng |
| is_verified_seller | boolean | Trạng thái xác minh |
| sold_ads_count | number | Số tin đã bán hoặc cho thuê theo hệ thống |

### 5.5. Các chỉ số đánh giá

| Thuộc tính | Kiểu dữ liệu | Mô tả |
|---|---|---|
| risk_score | number | Điểm rủi ro |
| completeness_score | number | Điểm đầy đủ thông tin |
| matching_score | number | Điểm phù hợp |
| view_count | number | Số lượt xem |
| wishlist_count | number | Số lượt quan tâm |
| days_on_market | number/null | Số ngày trên thị trường |

### 5.6. Thông tin tiện nghi

| Thuộc tính | Kiểu dữ liệu | Mô tả |
|---|---|---|
| has_air_conditioner | boolean | Điều hòa |
| has_water_heater | boolean | Bình nóng lạnh |
| has_washing_machine | boolean | Máy giặt |
| has_private_bathroom | boolean | WC khép kín |
| has_elevator | boolean | Thang máy |
| has_flexible_hours | boolean | Giờ giấc tự do |
| has_refrigerator | boolean | Tủ lạnh |
| has_kitchen | boolean | Nhà bếp |
| has_balcony | boolean | Ban công |
| has_parking | boolean | Chỗ để xe |
| has_security | boolean | An ninh |
| has_mezzanine | boolean | Gác xép |
| raw_amenities | array | Danh sách tiện nghi gốc |

## 6. API so sánh phòng trọ

- Method: GET
- Endpoint: /api/listings/compare
- Query Parameter: ids
- Response Model: CompareResponse

Tham số ids gồm các fact_id cách nhau bằng dấu phẩy.

Ví dụ cấu trúc request:

GET /api/listings/compare?ids=UUID_1,UUID_2,UUID_3

Cấu trúc response:

{
    "items": []
}

Mỗi phần tử trong items có cấu trúc ListingDetailDTO.

Frontend cần kiểm tra:

- Tối thiểu 2 phòng.
- Tối đa 3 phòng.
- Không chọn trùng fact_id.
- Xử lý trường hợp API không trả đủ các phòng đã chọn.

## 7. Nguyên tắc xử lý dữ liệu

- Sử dụng fact_id để định danh phòng trọ.
- Không sử dụng ID dạng số của dữ liệu mẫu để gọi API thật.
- Giá trị null thể hiện dữ liệu chưa được cung cấp.
- Không tự động thay thế chi phí chưa biết bằng 0.
- Không tự suy đoán đơn vị tính điện và nước.
- Chỉ tính chi phí theo mức tiêu thụ khi đã xác định đơn giá.
- Giữ nguyên trạng thái che số điện thoại từ Backend.
- Hiển thị điểm đánh giá theo dữ liệu Backend.
- Không tự tạo điểm tin cậy và rủi ro cho tin đăng thật.

Lưu ý:

Backend hiện sử dụng giá trị mặc định 0 cho deposit_amount
và service_cost. Vì vậy, chưa thể phân biệt trường hợp
miễn phí với trường hợp dữ liệu chưa được thu thập.

Backend cũng sử dụng giá trị mặc định false cho các
thuộc tính tiện nghi. False không nhất thiết chứng minh
phòng không có tiện nghi đó trong thực tế.

Cần xác nhận đơn vị tính điện, nước và thang điểm
rủi ro với thành viên phụ trách Backend và ETL.

## 8. Công thức tính chi phí

Khi đơn vị tính đã được xác nhận:

Tien dien = So dien su dung * Don gia dien

Tien nuoc = So nuoc su dung * Don gia nuoc

Tong chi phi thang = Tien thue + Tien dien
                   + Tien nuoc + Phi dich vu
                   + Cac khoan phi khac

Chi phi thang dau = Tong chi phi thang + Tien coc

Các khoản Internet, gửi xe hoặc chi phí khác có thể
được nhập bổ sung từ người dùng nếu chưa có dữ liệu API.

## 9. Xử lý lỗi API

- HTTP 200: Lấy dữ liệu thành công.
- HTTP 404: Không tìm thấy phòng trọ.
- HTTP 400/422: Xử lý yêu cầu không hợp lệ nếu API trả về.
- HTTP 500: Lỗi máy chủ.
- Network Error: Không thể kết nối Backend.

## 10. Tích hợp Frontend

Frontend sử dụng React, Vite và Axios.

API Client dùng chung:

src/frontend/src/services/apiClient.js

Biến môi trường:

VITE_API_BASE_URL

Service hiện có:

src/frontend/src/services/listingService.js

Module chi tiết phòng sẽ tận dụng service và API Client
hiện có để tránh trùng lặp mã nguồn.

## 11. Tài liệu mã nguồn tham chiếu

- backend/api/routers/listings.py
- backend/api/schemas/listing.py
- backend/api/services/listing_service.py
- frontend/src/services/apiClient.js
- frontend/.env.example
- frontend/vite.config.js

Phiên bản đặc tả: 1.0
