import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BedDouble, MapPin, Sparkles } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../components/common/EmptyState';
import { ListingCard } from '../components/listing/ListingCard';
import { useSession } from '../contexts/SessionContext';
import { trackInteraction } from '../services/interactionService';
import { fetchListingRecommendations } from '../services/listingService';
import { getRoomDetail } from '../services/roomService';
import { formatPricePerM2, formatVND } from '../utils/formatters';

const unavailableStatuses = new Set(['da_thue', 'het_phong', 'het_han', 'da_go', 'ngung_dang', 'ngung']);
const amenityLabels = [
  ['has_air_conditioner', 'Điều hòa'], ['has_water_heater', 'Nóng lạnh'],
  ['has_washing_machine', 'Máy giặt'], ['has_private_bathroom', 'WC riêng'],
  ['has_elevator', 'Thang máy'], ['has_flexible_hours', 'Giờ giấc tự do'],
  ['has_refrigerator', 'Tủ lạnh'], ['has_kitchen', 'Bếp'], ['has_balcony', 'Ban công'],
  ['has_parking', 'Chỗ để xe'], ['has_security', 'An ninh'], ['has_mezzanine', 'Gác lửng'],
];

export function DetailPage() {
  const { id } = useParams();
  const { sessionId, user } = useSession();
  const viewedRef = useRef(new Set());
  const detail = useQuery({
      queryKey: ['listing-detail', id],
      queryFn: () => getRoomDetail(id),
      enabled: Boolean(id),
      retry: false
  });  
  const listing = detail.data;
  useEffect(() => {
    if (!listing?.fact_id || !sessionId || viewedRef.current.has(listing.fact_id)) return;
    viewedRef.current.add(listing.fact_id);
    trackInteraction({ sessionId, userId: user?.user_id, factId: listing.fact_id, actionType: 'view' }).catch(() => {});
  }, [listing?.fact_id, sessionId, user?.user_id]);
  const unavailable = Boolean(listing && (!listing.is_active || unavailableStatuses.has(listing.room_status)));
  const recommendations = useQuery({
    queryKey: ['listing-recommendations', id, unavailable ? 'alternative' : 'similar'],
    queryFn: () => fetchListingRecommendations(id, unavailable ? 'alternative' : 'similar', 6),
    enabled: Boolean(listing),
  });
  const amenities = amenityLabels.filter(([key]) => listing?.[key]).map(([, label]) => label);

  if (detail.isLoading) return <div className="rounded-2xl bg-white p-8 text-sm text-slate-500">Đang tải thông tin phòng…</div>;
  
  if (detail.isError || !listing) {
      return (
          <div className="space-y-4">
              <Link
                  to="/"
                  className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-teal-800"
              >
                  <ArrowLeft className="h-4 w-4" />
                  Quay lại tìm phòng
              </Link>

              <EmptyState
                  title="Không tải được tin đăng"
                  description={
                      detail.error?.message ||
                      "Không tìm thấy thông tin phòng trọ."
                  }
              />
          </div>
      );
  }


  return (
    <div className="space-y-7">
      <nav aria-label="Đường dẫn trang" className="flex items-center gap-2 text-sm"><Link to="/" className="font-medium text-teal-800 hover:underline">Tìm phòng</Link><span className="text-slate-400">/</span><span className="truncate text-slate-500">Chi tiết phòng</span></nav>
      {unavailable && <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">Phòng này {listing.room_status === 'da_thue' ? 'đã được cho thuê' : listing.room_status === 'het_phong' ? 'hiện đã hết phòng' : 'không còn hoạt động'}. Bạn có thể tham khảo các phòng thay thế bên dưới.</div>}

      <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-0 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="min-h-64 bg-slate-100 lg:min-h-[430px]">
            {listing.images?.[0] ? <img src={listing.images[0]} alt={listing.title} className="h-full max-h-[560px] w-full object-cover" /> : <div className="flex h-full min-h-64 items-center justify-center text-slate-400"><BedDouble className="h-14 w-14" /></div>}
          </div>
          <div className="flex flex-col justify-between p-5 sm:p-8">
            <div>
              <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-900">{listing.type_name}</span><span className={`rounded-full px-3 py-1 text-xs font-semibold ${unavailable ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>{unavailable ? 'Không còn khả dụng' : 'Đang còn phòng'}</span></div>
              <h1 className="mt-4 text-2xl font-bold leading-tight text-[#134E4A] sm:text-3xl">{listing.title}</h1>
              <p className="mt-3 flex items-start gap-2 text-sm text-slate-600"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />{[listing.street, listing.ward, listing.district].filter(Boolean).join(', ') || 'Chưa cập nhật địa chỉ chi tiết'}</p>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-teal-50 p-4"><p className="text-xs font-medium text-teal-900/70">Giá thuê</p><p className="mt-1 text-xl font-extrabold text-teal-800">{formatVND(listing.price)}<span className="text-xs font-semibold">/tháng</span></p></div>
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-medium text-slate-500">Diện tích · đơn giá</p><p className="mt-1 text-lg font-bold text-slate-800">{listing.area ? `${listing.area} m²` : 'Chưa rõ'}</p><p className="text-xs text-slate-500">{formatPricePerM2(listing.price_per_m2)}</p></div>
              </div>
              <p className="mt-3 rounded-xl border border-slate-100 px-4 py-3 text-sm text-slate-600">Tổng chi phí ước tính: <strong className="text-slate-900">{formatVND(listing.estimated_total_cost || listing.price)}</strong></p>
              {listing.description && <div className="mt-5"><h2 className="font-semibold text-slate-800">Mô tả</h2><p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">{listing.description}</p></div>}
              {amenities.length > 0 && <div className="mt-5"><h2 className="font-semibold text-slate-800">Tiện nghi</h2><div className="mt-2 flex flex-wrap gap-2">{amenities.map((label) => <span key={label} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">{label}</span>)}</div></div>}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4"><span className="text-xs text-slate-500">Người đăng: {listing.poster_name || 'Chưa cập nhật'}</span>{listing.original_url && <a href={listing.original_url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">Mở tin gốc</a>}</div>
          </div>
        </div>
      </article>

      <section className="rounded-3xl border border-teal-100 bg-white p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2"><Sparkles className="h-5 w-5 text-amber-500" /><div><h2 className="text-lg font-bold text-[#134E4A]">{unavailable ? 'Phòng thay thế phù hợp' : 'Phòng tương tự'}</h2><p className="text-xs text-slate-500">{unavailable ? 'Các tin còn hoạt động được xếp hạng theo mức độ phù hợp với phòng này.' : 'Xếp hạng theo giá, diện tích, khu vực, loại phòng và tiện nghi.'}</p></div></div>
        {recommendations.isLoading ? <p className="py-8 text-center text-sm text-slate-500">Đang tìm phòng phù hợp…</p> : recommendations.isError ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Chưa tải được danh sách gợi ý. Bạn vẫn có thể tiếp tục tìm phòng từ trang chủ.</p> : recommendations.data?.length ? <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{recommendations.data.map((item) => <ListingCard key={item.fact_id} listing={item} />)}</div> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Chưa có tin đang hoạt động đủ phù hợp để đề xuất.</p>}
      </section>
    </div>
  );
}
