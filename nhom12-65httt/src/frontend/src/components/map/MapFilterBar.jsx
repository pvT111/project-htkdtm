import {
  Crosshair,
  Flame,
  GraduationCap,
  Layers,
  MapPin,
  Search,
  Trees,
} from 'lucide-react';
import { useState } from 'react';

const RADIUS_OPTIONS = [
  { value: 1, label: '1 km' },
  { value: 2, label: '2 km' },
  { value: 3, label: '3 km' },
  { value: 5, label: '5 km' },
  { value: 10, label: '10 km' },
  { value: '', label: 'Tất cả Hà Nội' },
];

const PROPERTY_TYPES = [
  { value: '', label: 'Tất cả loại hình' },
  { value: 'phong_tro', label: 'Phòng trọ' },
  { value: 'chung_cu_mini', label: 'Chung cư mini' },
  { value: 'nha_nguyen_can', label: 'Nhà nguyên căn' },
  { value: 'o_ghep', label: 'Ở ghép' },
];

export function MapFilterBar({
  universities = [],
  selectedUniversityId,
  onSelectUniversity,
  onSearchAddress,
  geocoding = false,
  pickMode,
  onTogglePickMode,
  radiusKm,
  onChangeRadius,
  propertyType,
  onChangePropertyType,
  maxPrice,
  onChangeMaxPrice,
  showCluster,
  onToggleCluster,
  showHeatmap,
  onToggleHeatmap,
  showAmenities,
  onToggleAmenities,
  showUniversities,
  onToggleUniversities,
  targetLocation,
}) {
  const [addressQuery, setAddressQuery] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (addressQuery.trim()) {
      onSearchAddress(addressQuery.trim());
    }
  };

  return (
    <section className="rounded-2xl border border-teal-100 bg-white p-4 shadow-xs">
      <div className="grid gap-3 lg:grid-cols-12">
        {/* Chọn trường đại học */}
        <div className="lg:col-span-4">
          <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#134E4A]">
            <GraduationCap className="h-3.5 w-3.5 text-[#0F766E]" />
            Tìm quanh trường Đại học
          </label>
          <select
            value={selectedUniversityId}
            onChange={(e) => onSelectUniversity(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#134E4A] focus:border-[#0F766E] focus:outline-none"
          >
            <option value="">-- Chọn trường đại học tại Hà Nội --</option>
            {universities.map((uni) => (
              <option key={uni.id} value={uni.id}>
                {uni.name}
              </option>
            ))}
          </select>
        </div>

        {/* Tìm địa điểm tùy chọn */}
        <form onSubmit={handleSubmit} className="lg:col-span-5">
          <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#134E4A]">
            <MapPin className="h-3.5 w-3.5 text-[#0369A1]" />
            Hoặc nhập địa điểm tùy chọn
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={addressQuery}
                onChange={(e) => setAddressQuery(e.target.value)}
                placeholder="VD: Ngã Tư Sở, Chùa Bộc, Cầu Giấy..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm text-[#134E4A] focus:border-[#0F766E] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={geocoding}
              className="h-10 shrink-0 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0D5F58] disabled:opacity-60"
            >
              {geocoding ? 'Đang tìm…' : 'Định vị'}
            </button>
            <button
              type="button"
              onClick={onTogglePickMode}
              title="Nhấn vào bản đồ để chọn tâm bán kính"
              className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition-colors ${
                pickMode
                  ? 'border-[#0369A1] bg-[#0369A1] text-white'
                  : 'border-slate-200 bg-white text-[#134E4A] hover:bg-teal-50'
              }`}
            >
              <Crosshair className="h-4 w-4" />
              <span className="hidden sm:inline">Chọn điểm</span>
            </button>
          </div>
        </form>

        {/* Loại hình & giá tối đa */}
        <div className="grid grid-cols-2 gap-2 lg:col-span-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#134E4A]">Loại phòng</label>
            <select
              value={propertyType}
              onChange={(e) => onChangePropertyType(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm text-[#134E4A]"
            >
              {PROPERTY_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#134E4A]">Giá tối đa</label>
            <select
              value={maxPrice}
              onChange={(e) => onChangeMaxPrice(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm text-[#134E4A]"
            >
              <option value="">Không giới hạn</option>
              <option value="2500000">≤ 2.5 triệu</option>
              <option value="3500000">≤ 3.5 triệu</option>
              <option value="5000000">≤ 5 triệu</option>
              <option value="7000000">≤ 7 triệu</option>
            </select>
          </div>
        </div>
      </div>

      {/* Hàng 2: Bán kính + Bật/tắt lớp bản đồ */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-[#475569]">
            Bán kính quanh {targetLocation?.label ? `"${targetLocation.label}"` : 'điểm mốc'}:
          </span>
          {RADIUS_OPTIONS.map((opt) => {
            const active = String(radiusKm ?? '') === String(opt.value);
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => onChangeRadius(opt.value)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#0369A1] text-white'
                    : 'bg-slate-100 text-[#475569] hover:bg-teal-50 hover:text-[#134E4A]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleCluster}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              showCluster
                ? 'border-[#0F766E] bg-teal-50 text-[#0F766E]'
                : 'border-slate-200 bg-white text-[#475569]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Gom cụm
          </button>

          <button
            type="button"
            onClick={onToggleHeatmap}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              showHeatmap
                ? 'border-amber-500 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-[#475569]'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            Heatmap giá
          </button>

          <button
            type="button"
            onClick={onToggleAmenities}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              showAmenities
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-[#475569]'
            }`}
          >
            <Trees className="h-3.5 w-3.5" />
            Tiện ích OSM
          </button>

          <button
            type="button"
            onClick={onToggleUniversities}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              showUniversities
                ? 'border-slate-700 bg-slate-100 text-slate-900'
                : 'border-slate-200 bg-white text-[#475569]'
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" />
            Trường ĐH
          </button>
        </div>
      </div>
    </section>
  );
}
