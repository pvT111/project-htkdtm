import { useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock3, Heart, Search, Sparkles, Trash2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EmptyState } from '../components/common/EmptyState';
import { ListingSkeleton } from '../components/common/ListingSkeleton';
import { ListingCard } from '../components/listing/ListingCard';
import { useSession } from '../contexts/SessionContext';
import { deleteSearchHistory, fetchSearchHistory, fetchWishlist, trackInteraction } from '../services/interactionService';
import { fetchListingRecommendations, fetchReplacementRecommendations } from '../services/listingService';
import { formatVND } from '../utils/formatters';

function formatDate(value) {
  if (!value) return 'Vừa tìm kiếm';
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

const isUnavailableListing = (item) => item.is_active === false
  || ['da_go', 'ngung_dang', 'ngung', 'da_thue', 'het_phong', 'het_han'].includes(String(item.room_status || '').toLowerCase());

const unavailableLabel = (item) => ({
  da_thue: 'Phòng đã được cho thuê',
  het_phong: 'Phòng hiện đã hết',
  het_han: 'Tin đăng đã hết hạn',
  da_go: 'Tin đăng không còn tồn tại',
}[String(item.room_status || '').toLowerCase()] || 'Tin đăng đã ngừng hoạt động');

function UnavailableListing({ item, sessionId, userId, onRemoved }) {
  const remove = useMutation({
    mutationFn: () => trackInteraction({ sessionId, userId, factId: item.fact_id, actionType: 'unwishlist' }),
    onSuccess: onRemoved,
  });
  return (
    <article className="flex items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <div className="min-w-0">
        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900">{unavailableLabel(item)}</span>
        <h3 className="mt-2 truncate font-semibold text-slate-700">{item.title || 'Tin đăng không còn tồn tại'}</h3>
        <p className="mt-1 text-xs text-slate-500">Tin này đã bị gỡ hoặc không còn khả dụng.</p>
      </div>
      <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className="shrink-0 rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50">Xóa khỏi wishlist</button>
    </article>
  );
}

export function WishlistPage() {
  const { sessionId, user } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const deleteHistory = useMutation({
    mutationFn: (searchId) => deleteSearchHistory({ sessionId, searchId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['search-history', sessionId] }),
  });
  const wishlistKey = ['wishlist', user?.user_id || sessionId];
  const wishlistQuery = useQuery({ queryKey: wishlistKey, queryFn: () => fetchWishlist(sessionId, user?.user_id) });
  const historyQuery = useQuery({ queryKey: ['search-history', sessionId], queryFn: () => fetchSearchHistory(sessionId) });
  const favorite = wishlistQuery.data || [];
  const sample = favorite.find((item) => !isUnavailableListing(item));
  const unavailableItems = favorite.filter(isUnavailableListing);
  const alternativeSources = [...unavailableItems, ...(sample ? [sample] : [])];
  const recommendations = useQuery({
    queryKey: ['wishlist-recommendations', sample?.fact_id],
    queryFn: () => fetchListingRecommendations(sample.fact_id, 'similar', 6),
    enabled: Boolean(sample),
  });
  const alternativeQueries = useQueries({ queries: alternativeSources.map((item) => ({
    queryKey: ['wishlist-alternatives', item.fact_id],
    queryFn: () => fetchReplacementRecommendations(item, 4),
  })) });
  const similarItems = (recommendations.data || [])
    .filter((item) => !favorite.some((saved) => saved.fact_id === item.fact_id))
    .slice(0, 6);
  const similarIds = new Set(similarItems.map((item) => item.fact_id));
  const replacementItems = alternativeQueries.flatMap((query) => query.data || [])
    .filter((item) => !favorite.some((saved) => saved.fact_id === item.fact_id)
      && !similarIds.has(item.fact_id))
    .filter((item, index, items) => items.findIndex((candidate) => candidate.fact_id === item.fact_id) === index)
    .slice(0, 6);
  const alternativesLoading = alternativeQueries.some((query) => query.isLoading);

  const applyHistory = (entry) => {
    const filters = entry.parsed_filters || {};
    const amenities = typeof filters.amenities === 'string' ? filters.amenities.split(',').filter(Boolean) : [];
    navigate('/', { state: { filters: { ...filters, amenities } } });
  };

  return (
    <div className="space-y-7">
      <section className="rounded-3xl bg-gradient-to-r from-[#134E4A] to-[#0F766E] p-6 text-white sm:p-8">
        <div className="flex items-center gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15"><Heart className="h-6 w-6" /></div><div><p className="text-xs font-semibold uppercase tracking-wide text-teal-100">Không gian của bạn</p><h1 className="text-2xl font-bold">Phòng quan tâm & lịch sử tìm kiếm</h1></div></div>
        <p className="mt-3 max-w-2xl text-sm text-teal-50">Lưu lại lựa chọn phù hợp, mở lại tiêu chí đã tìm và khám phá những căn phòng tương tự.</p>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between"><div><h2 className="flex items-center gap-2 text-lg font-bold text-[#134E4A]"><Heart className="h-5 w-5 text-rose-500" /> Danh sách yêu thích</h2><p className="text-xs text-slate-500">{favorite.length} phòng đã lưu</p></div></div>
        <p className="mb-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">{user ? `Wishlist \u0111\u01b0\u1ee3c \u0111\u1ed3ng b\u1ed9 v\u1edbi t\u00e0i kho\u1ea3n ${user.full_name || user.email}.` : 'Kh\u00e1ch ch\u01b0a \u0111\u0103ng nh\u1eadp: danh s\u00e1ch \u0111\u01b0\u1ee3c l\u01b0u t\u1ea1m tr\u00ean tr\u00ecnh duy\u1ec7t n\u00e0y.'}</p>
        {wishlistQuery.isLoading ? <ListingSkeleton count={3} /> : wishlistQuery.isError ? <EmptyState title="Chưa tải được danh sách yêu thích" description="Kiểm tra kết nối máy chủ rồi thử tải lại trang." /> : favorite.length === 0 ? <EmptyState title="Chưa có phòng yêu thích" description="Nhấn biểu tượng trái tim trên một tin đăng để lưu phòng vào đây." /> : <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{favorite.map((item) => isUnavailableListing(item) ? <UnavailableListing key={item.fact_id} item={item} sessionId={sessionId} userId={user?.user_id} onRemoved={() => queryClient.invalidateQueries({ queryKey: wishlistKey })} /> : <ListingCard key={item.fact_id} listing={item} />)}</div>}
      </section>

      {(sample || unavailableItems.length > 0) && <section className="rounded-3xl border border-teal-100 bg-white p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-lg font-bold text-[#134E4A]"><Sparkles className="h-5 w-5 text-amber-500" /> Gợi ý dành cho bạn</h2><p className="text-xs text-slate-500">Xếp hạng theo giá, diện tích, khu vực, loại phòng và tiện nghi</p></div><span className="hidden rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800 sm:inline-flex">Cá nhân hóa</span></div>
        {similarItems.length > 0 && <div className="mb-6"><h3 className="mb-3 text-sm font-semibold text-[#134E4A]">Phòng tương tự · xếp hạng theo mức độ phù hợp</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{similarItems.map((item) => <ListingCard key={item.fact_id} listing={item} />)}</div></div>}
        {replacementItems.length > 0 && <div><h3 className="mb-3 text-sm font-semibold text-[#134E4A]">{unavailableItems.length ? 'Phòng thay thế cho tin không còn khả dụng' : 'Lựa chọn thay thế phù hợp'}</h3><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{replacementItems.map((item) => <ListingCard key={item.fact_id} listing={item} />)}</div></div>}
        {(recommendations.isLoading || alternativesLoading) && <p className="text-sm text-slate-500">Đang tìm phòng phù hợp…</p>}
        {!recommendations.isLoading && !alternativesLoading && similarItems.length === 0 && replacementItems.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Chưa có phòng đang hoạt động phù hợp để đề xuất.</p>}
      </section>}

      <section>
        <div className="mb-4"><h2 className="flex items-center gap-2 text-lg font-bold text-[#134E4A]"><Clock3 className="h-5 w-5 text-[#0369A1]" /> Lịch sử tìm kiếm</h2><p className="text-xs text-slate-500">Các tiêu chí tìm gần đây của bạn</p></div>
        {historyQuery.isLoading ? <div className="rounded-2xl bg-white p-6 text-sm text-slate-500">Đang tải lịch sử…</div> : historyQuery.isError ? <EmptyState title="Chưa tải được lịch sử tìm kiếm" description="Bạn vẫn có thể tìm phòng và lịch sử sẽ được lưu khi kết nối trở lại." /> : !historyQuery.data?.length ? <EmptyState title="Lịch sử tìm kiếm đang trống" description="Những bộ lọc bạn áp dụng sẽ xuất hiện tại đây." /> : <div className="space-y-3">{historyQuery.data.map((entry) => { const f = entry.parsed_filters || {}; const chips = [f.district, f.property_type?.replaceAll('_', ' '), f.min_price && `Từ ${formatVND(f.min_price)}`, f.max_price && `Đến ${formatVND(f.max_price)}`, f.min_area && `Từ ${f.min_area} m²`, f.max_area && `Đến ${f.max_area} m²`].filter(Boolean); return <article key={entry.search_id} className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"><div className="min-w-0"><h3 className="truncate font-semibold text-[#134E4A]">{entry.raw_query || 'Tìm kiếm phòng trọ'}</h3><p className="mt-1 text-xs text-slate-500">{formatDate(entry.created_at)} · {entry.results_count} kết quả</p><div className="mt-2 flex flex-wrap gap-1.5">{chips.length ? chips.map((chip, i) => <span key={`${entry.search_id}-${i}`} className="rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-medium text-teal-800">{chip}</span>) : <span className="text-xs text-slate-400">Không có bộ lọc bổ sung</span>}</div></div><div className="flex shrink-0 items-center gap-2">{confirmDeleteId === entry.search_id ? <><button type="button" onClick={() => { deleteHistory.mutate(entry.search_id); setConfirmDeleteId(null); }} disabled={deleteHistory.isPending} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"><Trash2 className="h-4 w-4" /> Xác nhận xóa</button><button type="button" onClick={() => setConfirmDeleteId(null)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"><X className="h-4 w-4" /> Hủy</button></> : <><button type="button" onClick={() => applyHistory(entry)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-teal-200 px-3 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50"><Search className="h-4 w-4" /> Tìm lại</button><button type="button" aria-label="Xóa lịch sử tìm kiếm" title="Xóa lịch sử tìm kiếm" onClick={() => setConfirmDeleteId(entry.search_id)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-rose-100 text-rose-600 transition hover:border-rose-200 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button></>}</div></article>; })}</div>}
      </section>
    </div>
  );
}
