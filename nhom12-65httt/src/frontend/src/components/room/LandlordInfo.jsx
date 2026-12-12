
import {
  UserRound,
  Phone,
  ShieldCheck,
  ShieldAlert
} from 'lucide-react';

const posterTypes = {
  owner: 'Chính chủ',
  broker: 'Môi giới',
  chinh_chu: 'Chính chủ',
  moi_gioi: 'Môi giới',
  unknown: 'Chưa xác định'
};

export default function LandlordInfo({ listing }) {
  const verified = listing.is_verified_seller === true;

  const posterType =
    posterTypes[listing.poster_type] ||
    listing.poster_type ||
    'Chưa xác định';

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">

      <h2 className="text-lg font-bold text-[#134E4A]">
        Thông tin người đăng
      </h2>

      <div className="mt-5 flex items-center gap-4">

        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-teal-50">
          <UserRound className="h-7 w-7 text-teal-700" />
        </div>

        <div className="min-w-0">
          <h3 className="break-words font-bold text-slate-800">
            {listing.poster_name || 'Chưa cập nhật'}
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            {posterType}
          </p>
        </div>

      </div>

      <div className="mt-5 space-y-4">

        <div className="flex items-center gap-3">
          <Phone className="h-5 w-5 shrink-0 text-teal-700" />

          <span className="text-sm text-slate-600">
            {listing.phone_masked || 'Chưa cung cấp số điện thoại'}
          </span>
        </div>

        <div className={`flex items-center gap-3 rounded-xl p-3 text-sm ${
          verified
            ? 'bg-emerald-50 text-emerald-800'
            : 'bg-amber-50 text-amber-800'
        }`}>

          {verified ? (
            <ShieldCheck className="h-5 w-5 shrink-0" />
          ) : (
            <ShieldAlert className="h-5 w-5 shrink-0" />
          )}

          {verified
            ? 'Được hệ thống đánh dấu đã xác minh'
            : 'Chưa được hệ thống xác minh'}

        </div>

        <p className="text-xs leading-5 text-slate-500">
          Thông tin được tổng hợp từ nguồn tin đăng.
          Người thuê nên xác minh người cho thuê
          trước khi chuyển tiền đặt cọc.
        </p>

      </div>
    </section>
  );
}
