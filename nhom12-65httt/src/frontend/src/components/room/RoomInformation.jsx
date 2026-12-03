
import {
  formatVND,
  formatPricePerM2
} from '../../utils/formatters';

function isPositiveNumber(value) {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0
  );
}

export default function RoomInformation({ listing }) {
  const validPrice = isPositiveNumber(listing.price);
  const validArea = isPositiveNumber(listing.area);

  const pricePerM2 =
    isPositiveNumber(listing.price_per_m2)
      ? listing.price_per_m2
      : validPrice && validArea
        ? listing.price / listing.area
        : null;

  const hasEstimatedCost =
    isPositiveNumber(listing.estimated_total_cost);

  return (
    <div className="mt-6 space-y-3">

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

        <div className="rounded-2xl bg-teal-50 p-4">
          <p className="text-xs font-medium text-teal-900/70">
            Giá thuê
          </p>

          <p className="mt-1 text-xl font-extrabold text-teal-800">
            {validPrice
              ? formatVND(listing.price)
              : 'Chưa cập nhật'}
          </p>

          {validPrice && (
            <span className="text-xs text-teal-700">
              /tháng
            </span>
          )}
        </div>

        <div className="rounded-2xl bg-slate-50 p-4">
          <p className="text-xs font-medium text-slate-500">
            Diện tích · Đơn giá
          </p>

          <p className="mt-1 text-lg font-bold text-slate-800">
            {validArea
              ? `${listing.area} m²`
              : 'Chưa cập nhật'}
          </p>

          <p className="text-xs text-slate-500">
            {pricePerM2 !== null
              ? formatPricePerM2(pricePerM2)
              : 'Chưa xác định đơn giá'}
          </p>
        </div>

      </div>

      <div className="rounded-xl border border-teal-100 bg-teal-50/50 p-4">

        <p className="text-sm text-slate-600">
          Tổng chi phí ước tính từ hệ thống
        </p>

        <p className="mt-1 text-xl font-bold text-teal-800">
          {hasEstimatedCost
            ? formatVND(listing.estimated_total_cost)
            : 'Chưa có dữ liệu'}
        </p>

        <p className="mt-2 text-xs text-slate-500">
          Chi phí thực tế có thể thay đổi theo mức sử dụng
          điện, nước và các khoản phí phát sinh.
        </p>

      </div>

    </div>
  );
}
