import { Bike, Bus, Car, Footprints, Hospital, Navigation, ShoppingBag, Trees } from 'lucide-react';

const PROFILES = [
  { key: 'driving', label: 'Xe máy / Ô tô', icon: Car },
  { key: 'cycling', label: 'Xe đạp', icon: Bike },
  { key: 'foot', label: 'Đi bộ', icon: Footprints },
];

const CATEGORY_META = {
  bus_stop: { label: 'Trạm xe buýt', icon: Bus, badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  healthcare: { label: 'Y tế / Nhà thuốc', icon: Hospital, badge: 'bg-red-50 text-red-700 border-red-200' },
  shopping: { label: 'Siêu thị / Cửa hàng', icon: ShoppingBag, badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  leisure: { label: 'Công viên / Thể thao', icon: Trees, badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export function RouteAndAmenitiesPanel({
  selectedListing,
  targetLocation,
  routeData,
  routeLoading,
  routeProfile,
  onChangeProfile,
  amenitiesData,
  amenitiesLoading,
  amenitiesCenterLabel,
}) {
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      {/* Khối tính toán khoảng cách & thời gian di chuyển OSRM */}
      <div className="rounded-2xl border border-teal-100 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#134E4A]">
              <Navigation className="h-4 w-4 text-[#0369A1]" />
              Ước tính lộ trình di chuyển (OSRM)
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              {selectedListing
                ? `Từ "${selectedListing.title}" → ${targetLocation?.label || 'Điểm mốc'}`
                : 'Chọn một phòng trọ và nhấn "Chỉ đường" để tính khoảng cách & thời gian di chuyển.'}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            {PROFILES.map((p) => {
              const Icon = p.icon;
              const active = routeProfile === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => onChangeProfile(p.key)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    active ? 'bg-[#0369A1] text-white' : 'text-[#475569] hover:text-[#134E4A]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{p.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {routeLoading ? (
          <div className="mt-3 h-16 animate-pulse rounded-xl bg-slate-100" />
        ) : routeData ? (
          <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-sky-100 bg-sky-50/70 p-3">
            <div>
              <span className="block text-[11px] font-medium text-[#475569]">Quãng đường thực tế</span>
              <span className="tabular-nums-data text-lg font-bold text-[#0369A1]">
                {routeData.distance_km} km
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#475569]">Thời gian dự kiến</span>
              <span className="tabular-nums-data text-lg font-bold text-[#0F766E]">
                {routeData.duration_minutes} phút
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#475569]">Nguồn định tuyến</span>
              <span className="mt-1 inline-block rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-[#134E4A] uppercase">
                {routeData.source === 'haversine_fallback' ? 'Ước tính Haversine' : routeData.source}
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-[#475569]">
            Chưa có tuyến đường nào được chọn. Nhấn nút <strong>Chỉ đường</strong> trên thẻ phòng trọ để hiển thị lộ trình trên bản đồ.
          </div>
        )}
      </div>

      {/* Khối tiện ích xung quanh từ OpenStreetMap */}
      <div className="rounded-2xl border border-teal-100 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#134E4A]">
              Tiện ích xung quanh từ OpenStreetMap (bán kính 1 km)
            </h2>
            <p className="mt-0.5 text-xs text-[#475569]">
              Khu vực: <strong>{amenitiesCenterLabel || targetLocation?.label || 'Hà Nội'}</strong>
            </p>
          </div>
          {amenitiesData && (
            <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-[#0F766E]">
              {amenitiesData.total} tiện ích
            </span>
          )}
        </div>

        {amenitiesLoading ? (
          <div className="mt-3 h-16 animate-pulse rounded-xl bg-slate-100" />
        ) : amenitiesData ? (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(CATEGORY_META).map(([key, meta]) => {
                const Icon = meta.icon;
                const count = amenitiesData.counts?.[key] || 0;
                return (
                  <span
                    key={key}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-semibold ${meta.badge}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {meta.label}: {count}
                  </span>
                );
              })}
            </div>

            {amenitiesData.items?.length > 0 ? (
              <div className="mt-3 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                {amenitiesData.items.slice(0, 12).map((am) => (
                  <span
                    key={am.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-[#134E4A]"
                  >
                    {am.name} · <strong>{am.distance_km} km</strong>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-[#475569]">
                Không có dữ liệu tiện ích OSM trả về trong bán kính này hoặc máy chủ Overpass đang bận.
              </p>
            )}
          </>
        ) : (
          <p className="mt-3 text-xs text-[#475569]">
            Chọn trường học, địa điểm hoặc nhấn "Tiện ích" trên thẻ phòng để xem các điểm xe buýt, siêu thị, y tế gần nhất.
          </p>
        )}
      </div>
    </section>
  );
}
