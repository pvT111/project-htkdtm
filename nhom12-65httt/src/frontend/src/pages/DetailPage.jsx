import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BedDouble, CheckCircle2, Flag, MapPin, Sparkles, X } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../components/common/EmptyState';
import { ListingCard } from '../components/listing/ListingCard';
import { useSession } from '../contexts/SessionContext';
import { trackInteraction } from '../services/interactionService';
import { fetchListingRecommendations } from '../services/listingService';
import { submitListingReport } from '../services/reportService';
import { getRoomDetail } from '../services/roomService';
import { formatPricePerM2, formatVND } from '../utils/formatters';
import RoomGallery from '../components/room/RoomGallery';
import RoomInformation from '../components/room/RoomInformation';
import RoomAmenities from '../components/room/RoomAmenities';
import RentalConditions from '../components/room/RentalConditions';
import LandlordInfo from '../components/room/LandlordInfo';
import TrustScore from '../components/room/TrustScore';
import RiskWarning from '../components/room/RiskWarning';
import CostCalculator from '../components/room/CostCalculator';

const unavailableStatuses = new Set(['da_thue', 'het_phong', 'het_han', 'da_go', 'ngung_dang', 'ngung']);
const amenityLabels = [
  ['has_air_conditioner', 'Điều hòa'], ['has_water_heater', 'Nóng lạnh'],
  ['has_washing_machine', 'Máy giặt'], ['has_private_bathroom', 'WC riêng'],
  ['has_elevator', 'Thang máy'], ['has_flexible_hours', 'Giờ giấc tự do'],
  ['has_refrigerator', 'Tủ lạnh'], ['has_kitchen', 'Bếp'], ['has_balcony', 'Ban công'],
  ['has_parking', 'Chỗ để xe'], ['has_security', 'An ninh'], ['has_mezzanine', 'Gác lửng'],
];

const REPORT_REASONS = [
  'Tin mồi / Giá thuê sai thực tế',
  'Phòng đã cho thuê nhưng chưa gỡ',
  'Nghi ngờ lừa đảo / Yêu cầu đặt cọc bất thường',
  'Ảnh hoặc địa chỉ không đúng sự thật',
  'Thông tin sai lệch khác',
];

export function DetailPage() {
  const { id } = useParams();
  const { sessionId, user } = useSession();
  const viewedRef = useRef(new Set());
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDescription, setReportDescription] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportFeedback, setReportFeedback] = useState(null);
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


  const handleOpenReport = () => {
    setReportReason(REPORT_REASONS[0]);
    setReportDescription('');
    setReportFeedback(null);
    setReportModalOpen(true);
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    if (!listing?.fact_id || reportSubmitting) return;
    setReportSubmitting(true);
    setReportFeedback(null);
    try {
      await submitListingReport({
        factId: listing.fact_id,
        reporterSessionId: sessionId,
        reason: reportReason,
        description: reportDescription.trim() || undefined,
      });
      setReportFeedback({
        type: 'success',
        text: 'Đã gửi báo cáo vi phạm tới Quản trị viên. Cảm ơn bạn đã phản hồi!',
      });
      setReportDescription('');
    } catch (err) {
      setReportFeedback({
        type: 'error',
        text: err?.response?.data?.detail || 'Không thể gửi báo cáo lúc này. Vui lòng thử lại.',
      });
    } finally {
      setReportSubmitting(false);
    }
  };

  return (
    <div className="space-y-7">
      <nav aria-label="Đường dẫn trang" className="flex items-center gap-2 text-sm"><Link to="/" className="font-medium text-teal-800 hover:underline">Tìm phòng</Link><span className="text-slate-400">/</span><span className="truncate text-slate-500">Chi tiết phòng</span></nav>
      {unavailable && <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">Phòng này {listing.room_status === 'da_thue' ? 'đã được cho thuê' : listing.room_status === 'het_phong' ? 'hiện đã hết phòng' : 'không còn hoạt động'}. Bạn có thể tham khảo các phòng thay thế bên dưới.</div>}

      <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-0 lg:grid-cols-[1.15fr_0.85fr]">
                <RoomGallery
                key={listing.fact_id}
                images={listing.images}
                title={listing.title}
              />
          <div className="flex flex-col justify-between p-5 sm:p-8">
            <div>
              <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-900">{listing.type_name}</span><span className={`rounded-full px-3 py-1 text-xs font-semibold ${unavailable ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>{unavailable ? 'Không còn khả dụng' : 'Đang còn phòng'}</span></div>
              <h1 className="mt-4 text-2xl font-bold leading-tight text-[#134E4A] sm:text-3xl">{listing.title}</h1>
              <p className="mt-3 flex items-start gap-2 text-sm text-slate-600"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />{[listing.street, listing.ward, listing.district].filter(Boolean).join(', ') || 'Chưa cập nhật địa chỉ chi tiết'}</p>
              <RoomInformation listing={listing} />
              {listing.description && <div className="mt-5"><h2 className="font-semibold text-slate-800">Mô tả</h2><p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">{listing.description}</p></div>}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <span className="text-xs text-slate-500">Người đăng: {listing.poster_name || 'Chưa cập nhật'}</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenReport}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Báo cáo vi phạm
                </button>
                {listing.original_url && (
                  <a
                    href={listing.original_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-10 items-center rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                  >
                    Mở tin gốc
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </article>
      
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">

        <div className="min-w-0 space-y-6">

          <RoomAmenities listing={listing} />

          <RentalConditions listing={listing} />

        </div>

        <div className="min-w-0 space-y-6">

          <LandlordInfo listing={listing} />

          <TrustScore listing={listing} />

        </div>

      </div>

      <RiskWarning listing={listing} />


      <section className="rounded-3xl border border-teal-100 bg-white p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2"><Sparkles className="h-5 w-5 text-amber-500" /><div><h2 className="text-lg font-bold text-[#134E4A]">{unavailable ? 'Phòng thay thế phù hợp' : 'Phòng tương tự'}</h2><p className="text-xs text-slate-500">{unavailable ? 'Các tin còn hoạt động được xếp hạng theo mức độ phù hợp với phòng này.' : 'Xếp hạng theo giá, diện tích, khu vực, loại phòng và tiện nghi.'}</p></div></div>
        {recommendations.isLoading ? <p className="py-8 text-center text-sm text-slate-500">Đang tìm phòng phù hợp…</p> : recommendations.isError ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Chưa tải được danh sách gợi ý. Bạn vẫn có thể tiếp tục tìm phòng từ trang chủ.</p> : recommendations.data?.length ? <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{recommendations.data.map((item) => <ListingCard key={item.fact_id} listing={item} />)}</div> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Chưa có tin đang hoạt động đủ phù hợp để đề xuất.</p>}
      </section>
      {reportModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Báo cáo tin đăng vi phạm"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-[#134E4A]">
                  <Flag className="h-4 w-4 text-red-600" />
                  Báo cáo tin đăng vi phạm
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">{listing.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {reportFeedback?.type === 'success' ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <p>{reportFeedback.text}</p>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(false)}
                    className="rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#134E4A]"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport} className="mt-4 space-y-3.5">
                {reportFeedback?.type === 'error' && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {reportFeedback.text}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Lý do báo cáo</label>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#0F766E] focus:outline-none"
                  >
                    {REPORT_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Mô tả chi tiết (không bắt buộc)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={reportDescription}
                    onChange={(e) => setReportDescription(e.target.value)}
                    placeholder="Ví dụ: Gọi điện chủ nhà báo giá thực tế cao hơn 1 triệu so với tin đăng..."
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-[#0F766E] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={reportSubmitting}
                    className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {reportSubmitting ? 'Đang gửi...' : 'Gửi báo cáo'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
