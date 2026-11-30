import { Compass, ExternalLink, MapPin, Navigation, Ruler, ShieldAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { formatPricePerM2, formatVND, getRiskMeta } from '../../utils/formatters';

export function MapListingPanel({
  listings = [],
  total = 0,
  loading = false,
  selectedListingId,
  hoveredListingId,
  onSelectListing,
  onHoverListing,
  onCalculateRoute,
  onInspectAmenities,
}) {
  const cardRefs = useRef(new Map());

  // Tự động cuộn tới thẻ phòng tương ứng khi người dùng nhấn vào ghim trên bản đồ
  useEffect(() => {
    if (!selectedListingId) return;
    const node = cardRefs.current.get(selectedListingId);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedListingId]);

  if (loading) {
    return (
      <div className="space-y-3 p-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl border border-teal-100 bg-slate-100" />
        ))}
      </div>
    );
  }

  if (!listings.length) {
    return (
      <div className="flex h-full min-h-64 flex-col items-center justify-center p-6 text-center">
        <MapPin className="h-9 w-9 text-teal-600/60" />
        <p className="mt-2 text-sm font-semibold text-[#134E4A]">Không tìm thấy phòng phù hợp trong khu vực này</p>
        <p className="mt-1 text-xs text-[#475569]">
          Thử tăng bán kính tìm kiếm hoặc bỏ bớt bộ lọc giá / loại phòng.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
        <span className="text-xs font-semibold text-[#134E4A]">
          Tìm thấy <span className="text-[#0F766E]">{total}</span> phòng có tọa độ
        </span>
        <span className="text-[11px] text-[#475569]">Đồng bộ hai chiều với bản đồ</span>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {listings.map((item) => {
          const isSelected = item.fact_id === selectedListingId;
          const isHovered = item.fact_id === hoveredListingId;
          const risk = getRiskMeta(item.risk_score);

          return (
            <article
              key={item.fact_id}
              ref={(el) => {
                if (el) cardRefs.current.set(item.fact_id, el);
                else cardRefs.current.delete(item.fact_id);
              }}
              onClick={() => onSelectListing(item)}
              onMouseEnter={() => onHoverListing(item.fact_id)}
              onMouseLeave={() => onHoverListing(null)}
              className={`cursor-pointer rounded-2xl border p-3 transition-all ${
                isSelected
                  ? 'border-[#0369A1] bg-sky-50/70 shadow-sm ring-1 ring-[#0369A1]/30'
                  : isHovered
                    ? 'border-[#0F766E] bg-teal-50/40'
                    : 'border-slate-200 bg-white hover:border-teal-300'
              }`}
            >
              <div className="flex gap-3">
                <img
                  src={
                    item.images?.[0] ||
                    'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=400&q=75'
                  }
                  alt={item.title}
                  className="h-20 w-24 shrink-0 rounded-xl object-cover bg-slate-100"
                  loading="lazy"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-2 text-sm font-bold text-[#134E4A]">{item.title}</h3>
                  </div>

                  <div className="mt-1 flex flex-wrap items-baseline gap-2">
                    <span className="tabular-nums-data text-sm font-bold text-[#0F766E]">
                      {formatVND(item.price)}
                    </span>
                    {item.area && (
                      <span className="inline-flex items-center gap-0.5 text-xs text-[#475569]">
                        <Ruler className="h-3 w-3" /> {item.area} m²
                      </span>
                    )}
                    {item.price_per_m2 && (
                      <span className="text-[11px] text-[#475569]">({formatPricePerM2(item.price_per_m2)})</span>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                    <span className="truncate">
                      {[item.ward, item.district].filter(Boolean).join(', ')}
                    </span>
                    {item.distance_to_target_km != null && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                        <Compass className="h-3 w-3" />
                        {item.distance_to_target_km} km
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${risk.bgClass}`}>
                  <ShieldAlert className="h-3 w-3" />
                  {risk.label}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCalculateRoute(item);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0369A1] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#075985]"
                  >
                    <Navigation className="h-3 w-3" />
                    Chỉ đường
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectAmenities(item);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] hover:bg-teal-100"
                  >
                    Tiện ích
                  </button>
                  <Link
                    to={`/listings/${item.fact_id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#134E4A] hover:bg-slate-50"
                  >
                    Chi tiết
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
