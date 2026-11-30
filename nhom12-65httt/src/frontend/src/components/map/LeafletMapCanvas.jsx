import L from 'leaflet';
import 'leaflet.heat';
import 'leaflet.markercluster';
import { useEffect, useRef, useState } from 'react';
import { formatVND } from '../../utils/formatters';

const HANOI_CENTER = [21.0285, 105.8542];

const TILE_LAYERS = {
  osm: {
    label: 'Bản đồ OSM',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
  clean: {
    label: 'Bản đồ Sáng',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
};

const AMENITY_COLORS = {
  bus_stop: { bg: '#0284C7', label: 'Xe buýt' },
  healthcare: { bg: '#DC2626', label: 'Y tế' },
  shopping: { bg: '#D97706', label: 'Siêu thị' },
  education: { bg: '#7C3AED', label: 'Trường học' },
  leisure: { bg: '#15803D', label: 'Công viên' },
};

function formatShortPrice(price) {
  const num = Number(price || 0);
  if (num >= 1_000_000) {
    const tr = num / 1_000_000;
    return `${Number.isInteger(tr) ? tr : tr.toFixed(1)}tr`;
  }
  if (num > 0) return `${Math.round(num / 1000)}k`;
  return 'Thỏa thuận';
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function LeafletMapCanvas({
  listings = [],
  heatmapPoints = [],
  universities = [],
  targetLocation,
  radiusKm,
  selectedListingId,
  hoveredListingId,
  showCluster = true,
  showHeatmap = false,
  showAmenities = true,
  showUniversities = true,
  pickMode = false,
  amenities = [],
  routeData = null,
  onSelectListing,
  onHoverListing,
  onPickLocation,
  onSelectUniversity,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const listingsLayerRef = useRef(null);
  const markersByIdRef = useRef(new Map());
  const targetLayerRef = useRef(null);
  const heatmapLayerRef = useRef(null);
  const amenitiesLayerRef = useRef(null);
  const universitiesLayerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const [baseStyle, setBaseStyle] = useState('osm');

  // Khởi tạo bản đồ Leaflet 1 lần
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: HANOI_CENTER,
      zoom: 12,
      zoomControl: true,
    });

    const tile = L.tileLayer(TILE_LAYERS.osm.url, {
      attribution: TILE_LAYERS.osm.attribution,
      maxZoom: 19,
    }).addTo(map);

    tileLayerRef.current = tile;
    targetLayerRef.current = L.layerGroup().addTo(map);
    universitiesLayerRef.current = L.layerGroup().addTo(map);
    amenitiesLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Đổi lớp bản đồ nền (OSM / Carto Light)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_LAYERS[baseStyle] || TILE_LAYERS.osm;
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(map);
  }, [baseStyle]);

  // Lắng nghe sự kiện click bản đồ để chọn tâm bán kính tùy chọn
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e) => {
      if (!pickMode) return;
      onPickLocation?.({
        lat: Number(e.latlng.lat.toFixed(6)),
        lon: Number(e.latlng.lng.toFixed(6)),
        label: `Vị trí đã chọn (${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)})`,
      });
    };

    map.on('click', handleClick);
    const el = map.getContainer();
    el.style.cursor = pickMode ? 'crosshair' : '';

    return () => {
      map.off('click', handleClick);
      el.style.cursor = '';
    };
  }, [pickMode, onPickLocation]);

  // Vẽ tâm tìm kiếm và vòng tròn bán kính
  useEffect(() => {
    const map = mapRef.current;
    const layer = targetLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (!targetLocation?.lat || !targetLocation?.lon) return;

    const center = [targetLocation.lat, targetLocation.lon];
    if (radiusKm) {
      L.circle(center, {
        radius: radiusKm * 1000,
        color: '#0369A1',
        weight: 2,
        dashArray: '6 6',
        fillColor: '#0EA5E9',
        fillOpacity: 0.09,
      }).addTo(layer);
    }

    const centerIcon = L.divIcon({
      className: 'smartrent-target-pin',
      html: `<div style="width:18px;height:18px;border-radius:9999px;background:#0369A1;border:3px solid #fff;box-shadow:0 2px 10px rgba(3,105,161,0.55);"></div>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });

    L.marker(center, { icon: centerIcon, zIndexOffset: 700 })
      .bindPopup(
        `<div style="font-size:13px;"><strong>Điểm mốc tìm kiếm</strong><br/>${escapeHtml(targetLocation.label || '')}${
          radiusKm ? `<br/><span style="color:#0369A1;">Bán kính: ${radiusKm} km</span>` : ''
        }</div>`,
      )
      .addTo(layer);

    map.setView(center, radiusKm && radiusKm <= 2 ? 14 : 13, { animate: true });
  }, [targetLocation, radiusKm]);

  // Vẽ các trường đại học trọng điểm tại Hà Nội
  useEffect(() => {
    const layer = universitiesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showUniversities || !universities.length) return;

    universities.forEach((uni) => {
      const icon = L.divIcon({
        className: 'smartrent-uni-pin',
        html: `<div title="${escapeHtml(uni.name)}" style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:8px;background:#1E293B;color:#fff;font-size:12px;border:2px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,0.35);">🎓</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const marker = L.marker([uni.lat, uni.lon], { icon, zIndexOffset: 400 });
      marker.bindPopup(
        `<div style="font-size:13px;max-width:220px;">
          <strong>${escapeHtml(uni.name)}</strong>
          <div style="color:#475569;margin-top:2px;">${escapeHtml(uni.address)}</div>
        </div>`,
      );
      marker.on('click', () => {
        onSelectUniversity?.(uni);
      });
      marker.addTo(layer);
    });
  }, [universities, showUniversities, onSelectUniversity]);

  // Vẽ danh sách ghim phòng trọ (hỗ trợ MarkerCluster)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (listingsLayerRef.current) {
      map.removeLayer(listingsLayerRef.current);
      listingsLayerRef.current = null;
    }
    markersByIdRef.current.clear();

    const group = showCluster
      ? L.markerClusterGroup({
          chunkedLoading: true,
          maxClusterRadius: 48,
          spiderfyOnMaxZoom: true,
          showCoverageOnHover: false,
        })
      : L.layerGroup();

    listings.forEach((item) => {
      if (item.latitude == null || item.longitude == null) return;

      const isSelected = item.fact_id === selectedListingId;
      const isHovered = item.fact_id === hoveredListingId;
      const isHighRisk = Number(item.risk_score || 0) >= 40;
      const pillClass = [
        'smartrent-pin-pill',
        isSelected ? 'is-selected' : '',
        isHovered ? 'is-hovered' : '',
        isHighRisk && !isSelected ? 'is-risk' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const icon = L.divIcon({
        className: 'smartrent-price-pin',
        html: `<div class="${pillClass}">${escapeHtml(formatShortPrice(item.price))}</div>`,
        iconSize: [58, 26],
        iconAnchor: [29, 13],
      });

      const marker = L.marker([item.latitude, item.longitude], {
        icon,
        zIndexOffset: isSelected || isHovered ? 900 : 200,
      });

      const thumb = item.images?.[0]
        ? `<img src="${escapeHtml(item.images[0])}" alt="" style="width:100%;height:96px;object-fit:cover;border-radius:8px;margin-bottom:6px;" />`
        : '';

      const distLine =
        item.distance_to_target_km != null
          ? `<div style="color:#0369A1;font-size:12px;margin-top:2px;">Cách điểm mốc: <strong>${item.distance_to_target_km} km</strong></div>`
          : '';

      marker.bindPopup(
        `<div style="width:220px;font-family:inherit;">
          ${thumb}
          <div style="font-weight:700;font-size:13px;color:#134E4A;line-height:1.3;">${escapeHtml(item.title)}</div>
          <div style="color:#0F766E;font-weight:700;font-size:14px;margin-top:4px;">${escapeHtml(formatVND(item.price))}</div>
          <div style="color:#475569;font-size:12px;margin-top:2px;">${escapeHtml(
            [item.district, item.area ? `${item.area} m²` : null].filter(Boolean).join(' · '),
          )}</div>
          ${distLine}
          <a href="/listings/${escapeHtml(item.fact_id)}" style="display:inline-block;margin-top:8px;padding:4px 10px;background:#0F766E;color:#fff;border-radius:8px;font-size:12px;font-weight:600;text-decoration:none;">Xem chi tiết</a>
        </div>`,
      );

      marker.on('click', () => {
        onSelectListing?.(item);
      });
      marker.on('mouseover', () => {
        onHoverListing?.(item.fact_id);
      });
      marker.on('mouseout', () => {
        onHoverListing?.(null);
      });

      markersByIdRef.current.set(item.fact_id, marker);
      group.addLayer(marker);
    });

    group.addTo(map);
    listingsLayerRef.current = group;
  }, [listings, showCluster, selectedListingId, hoveredListingId, onSelectListing, onHoverListing]);

  // Pan bản đồ khi người dùng chọn 1 phòng từ danh sách Split View
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedListingId) return;
    const item = listings.find((l) => l.fact_id === selectedListingId);
    if (!item || item.latitude == null || item.longitude == null) return;
    map.panTo([item.latitude, item.longitude], { animate: true });
  }, [selectedListingId, listings]);

  // Lớp Heatmap giá thuê
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (heatmapLayerRef.current) {
      map.removeLayer(heatmapLayerRef.current);
      heatmapLayerRef.current = null;
    }

    if (showHeatmap && heatmapPoints.length > 0 && typeof L.heatLayer === 'function') {
      heatmapLayerRef.current = L.heatLayer(heatmapPoints, {
        radius: 26,
        blur: 18,
        maxZoom: 16,
        gradient: { 0.25: '#14B8A6', 0.55: '#F59E0B', 0.85: '#DC2626' },
      }).addTo(map);
    }
  }, [showHeatmap, heatmapPoints]);

  // Lớp tiện ích OSM xung quanh
  useEffect(() => {
    const layer = amenitiesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showAmenities || !amenities.length) return;

    amenities.forEach((am) => {
      const cfg = AMENITY_COLORS[am.category] || { bg: '#64748B', label: 'Tiện ích' };
      const icon = L.divIcon({
        className: 'smartrent-amenity-pin',
        html: `<div style="width:12px;height:12px;border-radius:9999px;background:${cfg.bg};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></div>`,
        iconSize: [12, 12],
        iconAnchor: [6, 6],
      });

      L.marker([am.lat, am.lon], { icon, zIndexOffset: 300 })
        .bindPopup(
          `<div style="font-size:12px;">
            <strong style="color:${cfg.bg};">${escapeHtml(am.category_label)}</strong><br/>
            ${escapeHtml(am.name)}<br/>
            <span style="color:#475569;">Khoảng cách: ${am.distance_km} km</span>
          </div>`,
        )
        .addTo(layer);
    });
  }, [amenities, showAmenities]);

  // Vẽ tuyến đường OSRM / OpenRouteService
  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (!routeData?.geometry || routeData.geometry.length < 2) return;

    const polyline = L.polyline(routeData.geometry, {
      color: '#0369A1',
      weight: 5,
      opacity: 0.85,
      dashArray: routeData.source === 'haversine_fallback' ? '8 8' : undefined,
    }).addTo(layer);

    map.fitBounds(polyline.getBounds(), { padding: [48, 48], maxZoom: 15 });
  }, [routeData]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-teal-200 bg-white shadow-xs">
      <div ref={containerRef} className="h-full w-full min-h-[460px]" />

      {/* Bộ chuyển lớp nền & chú giải nhanh */}
      <div className="pointer-events-auto absolute top-3 right-3 z-[400] flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-sm backdrop-blur-xs">
        {Object.entries(TILE_LAYERS).map(([key, cfg]) => (
          <button
            key={key}
            type="button"
            onClick={() => setBaseStyle(key)}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              baseStyle === key ? 'bg-[#0F766E] text-white' : 'text-[#475569] hover:bg-teal-50'
            }`}
          >
            {cfg.label}
          </button>
        ))}
      </div>

      {pickMode && (
        <div className="pointer-events-none absolute top-3 left-14 z-[400] rounded-xl border border-sky-300 bg-sky-50/95 px-3 py-1.5 text-xs font-semibold text-[#0369A1] shadow-sm">
          Nhấn vào một điểm trên bản đồ để đặt tâm tìm kiếm
        </div>
      )}

      {/* Chú giải bản đồ */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] hidden flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] font-medium text-[#475569] shadow-sm sm:flex">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#0F766E]" /> Phòng trọ
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" /> Rủi ro cao
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#0369A1]" /> Điểm mốc / Tuyến đường
        </span>
        {showAmenities && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0284C7]" /> Xe buýt
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" /> Siêu thị
            </span>
          </>
        )}
      </div>
    </div>
  );
}
