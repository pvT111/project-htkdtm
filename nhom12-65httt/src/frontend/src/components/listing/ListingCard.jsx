import { GraduationCap, Heart, MapPin } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useSession } from '../../contexts/SessionContext';
import { fetchWishlist, trackInteraction } from '../../services/interactionService';
import { formatPricePerM2, formatVND } from '../../utils/formatters';

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80';

export function ListingCard({ listing, layout = 'grid', badgePrefix = 'Phù hợp' }) {
  const coverImage = listing.images?.[0] || FALLBACK_IMAGE;
  const { sessionId, user } = useSession();
  const queryClient = useQueryClient();
  const wishlistKey = ['wishlist', user?.user_id || sessionId];
  const { data: wishlist = [] } = useQuery({ queryKey: wishlistKey, queryFn: () => fetchWishlist(sessionId, user?.user_id), staleTime: 30_000 });
  const isSaved = wishlist.some((item) => item.fact_id === listing.fact_id);
  const wishlistMutation = useMutation({
    mutationFn: () => trackInteraction({ sessionId, userId: user?.user_id, factId: listing.fact_id, actionType: isSaved ? 'unwishlist' : 'wishlist', listing }),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: wishlistKey });
      const previous = queryClient.getQueryData(wishlistKey) || [];
      queryClient.setQueryData(wishlistKey, isSaved
        ? previous.filter((item) => item.fact_id !== listing.fact_id)
        : [listing, ...previous]);
      return { previous };
    },
    onError: (_error, _variables, context) => queryClient.setQueryData(wishlistKey, context?.previous || []),
    onSettled: () => queryClient.invalidateQueries({ queryKey: wishlistKey }),
  });
  const compact = layout === 'list';
  const amenities = [
    listing.has_air_conditioner && 'Điều hòa',
    listing.has_private_bathroom && 'WC riêng',
    listing.has_water_heater && 'Nóng lạnh',
    listing.has_washing_machine && 'Máy giặt',
    listing.has_elevator && 'Thang máy',
    listing.has_flexible_hours && 'Giờ tự do',
  ].filter(Boolean).slice(0, 3);

  return (
    <article className={`group relative flex overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-lg ${compact ? 'flex-row' : 'flex-col'}`}>
      <Link to={`/listings/${listing.fact_id}`} className={`relative block shrink-0 overflow-hidden bg-[#E8F0F3] ${compact ? 'h-36 w-28 sm:h-48 sm:w-60' : 'h-52 w-full'}`}>
        <img
          src={coverImage}
          alt={listing.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <span className="absolute left-3 top-3 max-w-[75%] truncate rounded-full bg-[#134E4A]/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm backdrop-blur-xs">
          {listing.type_name}
        </span>
      </Link>

      <button type="button" title={!user ? "L\u01b0u t\u1ea1m tr\u00ean tr\u00ecnh duy\u1ec7t n\u00e0y" : "\u0110\u1ed3ng b\u1ed9 wishlist tr\u00ean t\u00e0i kho\u1ea3n"} aria-label={isSaved ? 'Xóa khỏi yêu thích' : 'Lưu vào yêu thích'} aria-pressed={isSaved} disabled={wishlistMutation.isPending} onClick={() => wishlistMutation.mutate()} className={`absolute z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 shadow-sm transition hover:scale-105 ${compact ? 'left-[5.5rem] top-2 sm:left-52' : 'right-3 top-3'} ${isSaved ? 'text-rose-600' : 'text-slate-600'}`}><Heart className={`h-5 w-5 ${isSaved ? 'fill-current' : ''}`} /></button>
      <div className="flex min-w-0 flex-1 flex-col justify-between p-4 sm:p-5">
        <div>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="text-xl font-extrabold tracking-tight text-[#0F766E] tabular-nums-data">
              {formatVND(listing.price)}
            </span>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums-data">
              {listing.area ? `${listing.area} m²` : 'Chưa rõ diện tích'} · {formatPricePerM2(listing.price_per_m2)}
            </span>
          </div>

          <Link
            to={`/listings/${listing.fact_id}`}
            className="line-clamp-2 text-[15px] font-bold leading-snug text-[#134E4A] transition-colors hover:text-[#0369A1]"
          >
            {listing.title}
          </Link>

          {Number(listing.matching_score) > 0 && (
            <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {badgePrefix} {Math.round(listing.matching_score)}%
            </span>
          )}

          {Array.isArray(listing.reasons) && listing.reasons.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {listing.reasons.slice(0, 2).map((reason) => (
                <span key={reason} className="rounded-md bg-teal-50/90 px-2 py-0.5 text-[10px] font-semibold text-[#134E4A] ring-1 ring-teal-200/70">
                  {reason}
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 space-y-1.5 text-xs text-slate-500">
            <p className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" aria-hidden="true" />
              <span className="truncate">
                {[listing.street, listing.ward, listing.district].filter(Boolean).join(', ')}
              </span>
            </p>
            {listing.nearest_university && (
              <p className="flex items-center gap-1.5">
                <GraduationCap className="h-3.5 w-3.5 shrink-0 text-[#0369A1]" aria-hidden="true" />
                <span className="truncate">
                  Cách {listing.nearest_university} ~{listing.distance_to_university_km} km
                </span>
              </p>
            )}
          </div>
          {amenities.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{amenities.map((amenity) => <span key={amenity} className="rounded-lg bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-600">{amenity}</span>)}</div>}
        </div>
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div><p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Tổng chi phí ước tính</p><p className="mt-0.5 text-xs font-bold text-slate-700">{formatVND(listing.estimated_total_cost || listing.price)}</p></div>
          <Link to={`/listings/${listing.fact_id}`} className="inline-flex min-h-9 items-center rounded-lg bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 transition hover:bg-teal-100">Xem chi tiết</Link>
        </div>
      </div>
    </article>
  );
}
