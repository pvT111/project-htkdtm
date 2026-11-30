import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkCheck, Grid2X2, List, MapPin, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { EmptyState } from '../components/common/EmptyState';
import { ListingSkeleton } from '../components/common/ListingSkeleton';
import { ListingCard } from '../components/listing/ListingCard';
import { useSession } from '../contexts/SessionContext';
import { fetchListings, parseNaturalSearch } from '../services/listingService';
import { saveSearchHistory } from '../services/interactionService';
import { formatVND } from '../utils/formatters';

const AMENITIES = [
  ['air_conditioner', 'Điều hòa'], ['water_heater', 'Nóng lạnh'], ['washing_machine', 'Máy giặt'],
  ['private_bathroom', 'WC riêng'], ['elevator', 'Thang máy'], ['flexible_hours', 'Giờ giấc tự do'],
];
const INITIAL = { q: '', district: '', property_type: '', min_price: '', max_price: '', min_area: '', max_area: '', amenities: [], lat: '', lon: '', radius_km: '' };

export function HomePage() {
  const { sessionId } = useSession();
  const queryClient = useQueryClient();
  const location = useLocation();
  const [draft, setDraft] = useState(INITIAL);
  const [filters, setFilters] = useState(INITIAL);
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [layout, setLayout] = useState('grid');
  const [naturalQuery, setNaturalQuery] = useState('');
  const [activeSearchLabel, setActiveSearchLabel] = useState('');
  const [naturalProvider, setNaturalProvider] = useState('');
  const [parsingNatural, setParsingNatural] = useState(false);
  const [naturalError, setNaturalError] = useState('');
  const [naturalNotice, setNaturalNotice] = useState('');
  const [filterError, setFilterError] = useState('');
  const lastHistoryKey = useRef('');
  useEffect(() => {
    const saved = location.state?.filters;
    if (!saved) return;
    const restored = { ...INITIAL, ...saved, amenities: Array.isArray(saved.amenities) ? saved.amenities : [] };
    setDraft(restored);
    setFilters(restored);
    setPage(1);
  }, [location.state]);
  const params = useMemo(() => ({
    ...filters, amenities: filters.amenities.join(','), sort_by: sortBy, page, limit: 9,
  }), [filters, sortBy, page]);
  const { data, isLoading, isFetching, isError } = useQuery({
    queryKey: ['listings-search', params], queryFn: () => fetchListings(params), placeholderData: (previous) => previous,
  });

  useEffect(() => {
    if (!data || isFetching) return;
    const { page: _page, ...searchFilters } = params;
    const historyKey = JSON.stringify([searchFilters, activeSearchLabel]);
    if (lastHistoryKey.current === historyKey) return;
    lastHistoryKey.current = historyKey;
    const rawQuery = activeSearchLabel || filters.q || [filters.district, filters.property_type].filter(Boolean).join(' · ') || 'Tất cả phòng trọ';
    saveSearchHistory({ sessionId, rawQuery, parsedFilters: searchFilters, resultsCount: data.total })
      .then(() => queryClient.invalidateQueries({ queryKey: ['search-history', sessionId] }))
      .catch(() => {});
  // Store one entry per criteria/sort combination, not while paging.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, isFetching, params, filters, sessionId, queryClient, activeSearchLabel]);

  const update = (key, value) => {
    setFilterError('');
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const apply = (event) => {
    event.preventDefault();
    const hasMapCriteria = Boolean(draft.lat || draft.lon || draft.radius_km);
    if (hasMapCriteria && (!draft.lat || !draft.lon || !draft.radius_km)) {
      setFilterError('Để lọc theo bán kính, hãy nhập đủ vĩ độ, kinh độ và bán kính.');
      return;
    }
    if (draft.min_price && draft.max_price && Number(draft.min_price) > Number(draft.max_price)) {
      setFilterError('Giá tối thiểu không thể lớn hơn giá tối đa.');
      return;
    }
    if (draft.min_area && draft.max_area && Number(draft.min_area) > Number(draft.max_area)) {
      setFilterError('Diện tích tối thiểu không thể lớn hơn diện tích tối đa.');
      return;
    }
    setFilterError('');
    setPage(1);
    setActiveSearchLabel('');
    setFilters({ ...draft, amenities: [...draft.amenities] });
  };
  const toggleAmenity = (key) => update('amenities', draft.amenities.includes(key) ? draft.amenities.filter((v) => v !== key) : [...draft.amenities, key]);
  const reset = () => { setDraft(INITIAL); setFilters(INITIAL); setActiveSearchLabel(''); setFilterError(''); setPage(1); };
  const activeFilters = [
    filters.q && ['Từ khóa', filters.q, 'q'],
    filters.district && ['Khu vực', filters.district, 'district'],
    filters.property_type && ['Loại phòng', filters.property_type.replaceAll('_', ' '), 'property_type'],
    filters.min_price && ['Giá từ', `${formatVND(filters.min_price)}`, 'min_price'],
    filters.max_price && ['Giá đến', `${formatVND(filters.max_price)}`, 'max_price'],
    filters.min_area && ['Diện tích từ', `${filters.min_area} m²`, 'min_area'],
    filters.max_area && ['Diện tích đến', `${filters.max_area} m²`, 'max_area'],
    filters.amenities.length && ['Tiện nghi', `${filters.amenities.length} tiêu chí`, 'amenities'],
    filters.radius_km && ['Bán kính', `${filters.radius_km} km`, 'radius_km'],
  ].filter(Boolean);
  const applyNaturalSearch = async (event) => {
    event.preventDefault();
    if (!naturalQuery.trim()) return;
    setParsingNatural(true);
    setNaturalError('');
    setNaturalNotice('');
    try {
      const result = await parseNaturalSearch(naturalQuery.trim());
      setNaturalProvider(result.provider || '');
      const parsed = result.filters || {};
      const next = {
        ...INITIAL,
        ...parsed,
        amenities: Array.isArray(parsed.amenities) ? parsed.amenities : typeof parsed.amenities === 'string' ? parsed.amenities.split(',').filter(Boolean) : [],
      };
      setDraft(next);
      setFilters(next);
      setPage(1);
      setActiveSearchLabel(naturalQuery.trim());
      const notices = [];
      if (result.provider !== 'gemini') notices.push('Gemini ch\u01b0a được cấu hình hoặc tạm thời không khả dụng; hệ thống đã dùng bộ phân tích cục bộ.');
      if (result.needs_clarification) notices.push('Y\u00eau c\u1ea7u ch\u01b0a r\u00f5 ti\u00eau ch\u00ed. B\u1ea1n c\u00f3 th\u1ec3 ch\u1ec9nh b\u1ed9 l\u1ecdc b\u00ean d\u01b0\u1edbi r\u1ed3i t\u00ecm l\u1ea1i.');
      setNaturalNotice(notices.join(' '));
    } catch {
      const fallback = { ...INITIAL, q: naturalQuery.trim() };
      setNaturalProvider('local');
      setDraft(fallback);
      setFilters(fallback);
      setPage(1);
      setActiveSearchLabel(naturalQuery.trim());
      setNaturalNotice('AI t\u1ea1m th\u1eddi kh\u00f4ng kh\u1ea3 d\u1ee5ng. H\u1ec7 th\u1ed1ng \u0111ang t\u00ecm theo t\u1eeb kh\u00f3a; b\u1ea1n c\u00f3 th\u1ec3 ch\u1ec9nh b\u1ed9 l\u1ecdc b\u00ean d\u01b0\u1edbi.');
    } finally {
      setParsingNatural(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#134E4A] via-[#0F766E] to-[#0369A1] px-6 py-8 text-white shadow-sm sm:px-9 sm:py-10">
        <div className="absolute -right-16 -top-24 h-72 w-72 rounded-full border-[36px] border-white/10" />
        <div className="relative max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold"><Search className="h-3.5 w-3.5" /> SMARTRENT · HÀ NỘI</span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Tìm nơi ở phù hợp với bạn</h1>
          <p className="mt-2 max-w-xl text-sm text-teal-50 sm:text-base">Lọc theo ngân sách, vị trí và tiện nghi. So sánh nhanh những căn phòng phù hợp nhất.</p>
        </div>
      </section>

      <form onSubmit={applyNaturalSearch} className="rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50 to-white p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white"><Sparkles className="h-4 w-4" /></div>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><label htmlFor="natural-search" className="text-sm font-bold text-[#134E4A]">Tìm bằng ngôn ngữ tự nhiên</label>{naturalProvider && <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-teal-800 ring-1 ring-teal-100">{naturalProvider === 'gemini' ? 'Gemini AI' : 'Phân tích thông minh'}</span>}</div><p className="mt-0.5 text-xs text-slate-500">Ví dụ: “Phòng dưới 5 triệu ở Cầu Giấy, có điều hòa và WC riêng”</p><div className="mt-3 flex flex-col gap-2 sm:flex-row"><input id="natural-search" value={naturalQuery} onChange={(e) => setNaturalQuery(e.target.value)} placeholder="Mô tả phòng bạn đang tìm..." className="min-h-11 min-w-0 flex-1 rounded-xl border border-teal-100 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-600" /><button type="submit" disabled={parsingNatural || !naturalQuery.trim()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-wait disabled:opacity-60"><Sparkles className="h-4 w-4" />{parsingNatural ? 'Đang phân tích…' : 'Phân tích & tìm'}</button></div>{naturalError && <p role="alert" className="mt-2 text-xs font-medium text-rose-700">{naturalError}</p>}{naturalNotice && <p role="status" className="mt-2 text-xs font-medium text-amber-800">{naturalNotice}</p>}</div>
        </div>
      </form>

      <form onSubmit={apply} className="rounded-3xl border border-teal-100 bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex items-center gap-2 text-sm font-bold text-[#134E4A]"><SlidersHorizontal className="h-4 w-4 text-[#0F766E]" /> Bộ lọc tìm kiếm</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="sm:col-span-2"><span className="mb-1 block text-xs font-semibold text-slate-600">Từ khóa</span><input value={draft.q} onChange={(e) => update('q', e.target.value)} placeholder="Tên phòng, đường, phường..." className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600" /></label>
          <label><span className="mb-1 block text-xs font-semibold text-slate-600">Quận / huyện</span><input value={draft.district} onChange={(e) => update('district', e.target.value)} placeholder="Ví dụ: Cầu Giấy" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600" /></label>
          <label><span className="mb-1 block text-xs font-semibold text-slate-600">Loại phòng</span><select value={draft.property_type} onChange={(e) => update('property_type', e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="">Tất cả loại phòng</option><option value="phong_tro">Phòng trọ / nhà trọ</option><option value="chung_cu_mini">Chung cư mini</option><option value="nha_nguyen_can">Nhà nguyên căn</option><option value="ktx_sleepbox">KTX / Sleepbox</option><option value="can_ho">Căn hộ</option></select></label>
          {[["min_price", "Giá từ (₫/tháng)"], ["max_price", "Giá đến (₫/tháng)"], ["min_area", "Diện tích từ (m²)"], ["max_area", "Diện tích đến (m²)"]].map(([key, label]) => <label key={key}><span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span><input type="number" min="0" value={draft[key]} onChange={(e) => update(key, e.target.value)} placeholder="Không giới hạn" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600" /></label>)}
        </div>
        <div className="mt-4"><span className="mb-2 block text-xs font-semibold text-slate-600">Tiện nghi</span><div className="flex flex-wrap gap-2">{AMENITIES.map(([key, label]) => <button key={key} type="button" onClick={() => toggleAmenity(key)} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${draft.amenities.includes(key) ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-200 text-slate-600 hover:border-teal-500'}`}>{label}</button>)}</div></div>
        <details className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-slate-600"><MapPin className="h-4 w-4 text-teal-700" /> Tìm trong bán kính quanh tọa độ</summary>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"><label className="text-xs text-slate-600">Vĩ độ<input type="number" step="any" value={draft.lat} onChange={(e) => update('lat', e.target.value)} placeholder="21.0285" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" /></label><label className="text-xs text-slate-600">Kinh độ<input type="number" step="any" value={draft.lon} onChange={(e) => update('lon', e.target.value)} placeholder="105.8542" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" /></label><label className="text-xs text-slate-600">Bán kính (km)<input type="number" min="0.1" max="50" step="0.1" value={draft.radius_km} onChange={(e) => update('radius_km', e.target.value)} placeholder="3" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" /></label></div>
          <button type="button" onClick={() => setDraft((current) => ({ ...current, lat: '21.0285', lon: '105.8542', radius_km: current.radius_km || '3' }))} className="mt-3 rounded-lg border border-teal-100 bg-white px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50">Dùng tâm Hà Nội · 3 km</button>
        </details>
        {filterError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{filterError}</p>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={reset} className="text-sm font-medium text-slate-500 hover:text-teal-700">Xóa bộ lọc</button><button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#115E59]"><Search className="h-4 w-4" /> Tìm phòng</button></div>
      </form>

      {activeFilters.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-teal-100 bg-white/80 px-4 py-3"><span className="mr-1 text-xs font-semibold text-slate-500">Đang lọc:</span>{activeFilters.map(([label, value, key]) => <button key={key} type="button" onClick={() => { const cleared = { ...filters, [key]: key === 'amenities' ? [] : '' }; setFilters(cleared); setDraft((current) => ({ ...current, [key]: key === 'amenities' ? [] : '' })); setActiveSearchLabel(''); setPage(1); }} className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-100"><span className="text-teal-600">{label}:</span><span>{value}</span><X className="h-3 w-3" /></button>)}</div>}

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold text-[#134E4A]">Phòng phù hợp</h2><p className="text-xs text-slate-500">{data?.total ?? 0} kết quả · Trang {data?.page ?? page}/{data?.total_pages ?? 1}</p><p className="mt-1 text-xs text-teal-800">Mở chi tiết một phòng để xem gợi ý tương tự; tin đã ngừng đăng sẽ có gợi ý thay thế trong Wishlist.</p></div>
          <div className="flex items-center gap-2"><select aria-label="Sắp xếp kết quả" value={sortBy} onChange={(e) => { setSortBy(e.target.value); setPage(1); }} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700"><option value="newest">Mới đăng</option><option value="price_asc">Giá thấp trước</option><option value="price_desc">Giá cao trước</option><option value="total_cost_asc">Tổng chi phí thấp</option><option value="price_per_m2_asc">Đơn giá/m² thấp</option><option value="matching_desc">Matching Score cao</option></select><div className="flex rounded-xl border border-slate-200 bg-white p-1"><button type="button" aria-label="Hiển thị dạng lưới" onClick={() => setLayout('grid')} className={`rounded-lg p-2 ${layout === 'grid' ? 'bg-teal-700 text-white' : 'text-slate-500'}`}><Grid2X2 className="h-4 w-4" /></button><button type="button" aria-label="Hiển thị dạng danh sách" onClick={() => setLayout('list')} className={`rounded-lg p-2 ${layout === 'list' ? 'bg-teal-700 text-white' : 'text-slate-500'}`}><List className="h-4 w-4" /></button></div></div>
        </div>
        {isLoading ? <ListingSkeleton count={6} /> : isError ? <EmptyState title="Không kết nối được tới máy chủ API" description="Hãy kiểm tra backend FastAPI tại cổng 8000." /> : !data?.items?.length ? <EmptyState title="Chưa tìm thấy phòng phù hợp" description="Thử nới rộng khoảng giá hoặc bỏ bớt một vài tiêu chí lọc." /> : <div className={layout === 'grid' ? 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3' : 'grid grid-cols-1 gap-4'}>{data.items.map((item) => <ListingCard key={item.fact_id} listing={item} layout={layout} />)}</div>}
        {data?.total_pages > 1 && <nav aria-label="Phân trang kết quả" className="mt-6 flex items-center justify-center gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-40">Trước</button><span className="px-2 text-sm text-slate-600">{page} / {data.total_pages}</span><button type="button" disabled={page >= data.total_pages} onClick={() => setPage((p) => p + 1)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-40">Tiếp</button></nav>}
      </section>
      <div className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-xs text-slate-500"><BookmarkCheck className="h-4 w-4 text-teal-700" /> Bộ lọc của bạn được lưu vào lịch sử tìm kiếm trên thiết bị này.</div>
    </div>
  );
}
