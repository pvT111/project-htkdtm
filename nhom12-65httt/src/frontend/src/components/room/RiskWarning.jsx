
import {
  TriangleAlert,
  ShieldAlert,
  Info
} from 'lucide-react';

export default function RiskWarning({ listing }) {
  const riskScore = listing.risk_score;

  const validRiskScore =
    typeof riskScore === 'number' &&
    Number.isFinite(riskScore) &&
    riskScore >= 0;

  const unavailableStatuses = [
    'da_thue',
    'het_phong',
    'het_han',
    'da_go',
    'ngung_dang',
    'ngung'
  ];

  const warnings = [];

  if (listing.is_verified_seller !== true) {
    warnings.push(
      'Người đăng chưa được hệ thống xác minh.'
    );
  }

  if (
    listing.is_active === false ||
    unavailableStatuses.includes(listing.room_status)
  ) {
    warnings.push(
      'Tin đăng không còn khả dụng theo dữ liệu hiện tại.'
    );
  }

  if (
    typeof listing.price !== 'number' ||
    !Number.isFinite(listing.price) ||
    listing.price <= 0
  ) {
    warnings.push(
      'Thông tin giá thuê chưa rõ ràng.'
    );
  }

  if (
    !Array.isArray(listing.images) ||
    listing.images.length === 0
  ) {
    warnings.push(
      'Tin đăng chưa cung cấp hình ảnh phòng.'
    );
  }

  return (
    <section className="rounded-3xl border border-amber-200 bg-amber-50 p-5 sm:p-6">

      <div className="flex items-center gap-2">

        <TriangleAlert className="h-6 w-6 shrink-0 text-amber-600" />

        <h2 className="text-lg font-bold text-amber-900">
          Đánh giá và lưu ý rủi ro
        </h2>

      </div>

      <div className="mt-4 rounded-2xl bg-white/80 p-4">

        <p className="text-sm text-slate-600">
          Điểm rủi ro từ hệ thống
        </p>

        <p className="mt-2 text-3xl font-bold text-amber-800">
          {validRiskScore
            ? riskScore.toFixed(1)
            : '—'}
        </p>

        <p className="mt-2 text-xs text-slate-500">
          Điểm số không phải kết luận tin đăng
          có dấu hiệu lừa đảo.
        </p>

      </div>

      {warnings.length > 0 && (
        <div className="mt-4 space-y-3">

          {warnings.map(warning => (
            <div
              key={warning}
              className="flex items-start gap-3 rounded-xl bg-white/70 p-3 text-sm text-amber-900"
            >
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />

              {warning}
            </div>
          ))}

        </div>
      )}

      <div className="mt-4 flex items-start gap-2">

        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />

        <p className="text-xs leading-5 text-amber-800">
          Hãy xem phòng thực tế, kiểm tra giấy tờ
          và hợp đồng trước khi thanh toán hoặc đặt cọc.
          Không nên chỉ dựa vào điểm đánh giá của hệ thống.
        </p>

      </div>
    </section>
  );
}
