
import { CheckCircle2 } from 'lucide-react';

const amenityLabels = [
  ['has_air_conditioner', 'Điều hòa'],
  ['has_water_heater', 'Bình nóng lạnh'],
  ['has_washing_machine', 'Máy giặt'],
  ['has_private_bathroom', 'WC riêng'],
  ['has_elevator', 'Thang máy'],
  ['has_flexible_hours', 'Giờ giấc tự do'],
  ['has_refrigerator', 'Tủ lạnh'],
  ['has_kitchen', 'Nhà bếp'],
  ['has_balcony', 'Ban công'],
  ['has_parking', 'Chỗ để xe'],
  ['has_security', 'An ninh'],
  ['has_mezzanine', 'Gác lửng']
];

function normalizeAmenity(value) {
  return value
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('vi-VN');
}

export default function RoomAmenities({ listing }) {
  const structuredAmenities = amenityLabels
    .filter(([key]) => listing[key] === true)
    .map(([, label]) => label);

  const rawAmenities = Array.isArray(listing.raw_amenities)
    ? listing.raw_amenities.filter(
        item =>
          typeof item === 'string' &&
          item.trim() !== ''
      )
    : [];

  const uniqueAmenities = new Map();

  [...structuredAmenities, ...rawAmenities]
    .forEach(item => {
      const key = normalizeAmenity(item);

      if (!uniqueAmenities.has(key)) {
        uniqueAmenities.set(key, item.trim());
      }
    });

  const amenities = [...uniqueAmenities.values()];

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">

      <h2 className="text-lg font-bold text-[#134E4A]">
        Tiện nghi phòng trọ
      </h2>

      {amenities.length > 0 ? (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">

          {amenities.map(amenity => (
            <div
              key={amenity}
              className="flex min-w-0 items-center gap-2 rounded-xl bg-teal-50 p-3 text-sm text-teal-900"
            >
              <CheckCircle2 className="h-5 w-5 shrink-0 text-teal-600" />

              <span className="break-words">
                {amenity}
              </span>
            </div>
          ))}

        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500">
          Chưa có thông tin về tiện nghi.
        </p>
      )}

      <p className="mt-4 text-xs text-slate-500">
        Thông tin tiện nghi được tổng hợp từ dữ liệu tin đăng.
        Người thuê nên kiểm tra lại khi đến xem phòng.
      </p>

    </section>
  );
}
