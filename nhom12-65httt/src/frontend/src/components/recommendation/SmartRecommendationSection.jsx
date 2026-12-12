import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, RefreshCw, Sliders, Sparkles, Wand2 } from 'lucide-react';
import { ListingSkeleton } from '../common/ListingSkeleton';
import { ListingCard } from '../listing/ListingCard';
import { useSession } from '../../contexts/SessionContext';
import { fetchSmartRecommendations } from '../../services/listingService';
import { formatVND } from '../../utils/formatters';

const PRIORITY_OPTIONS = [
  ['balanced', 'Cân bằng tổng thể'],
  ['best_value', 'Ưu tiên giá hời'],
  ['low_risk', 'An toàn · ít rủi ro'],
  ['near_university', 'Gần trường học'],
  ['full_amenities', 'Đầy đủ tiện nghi'],
];

const STRATEGY_LABELS = {
  hybrid_behavior_vector: 'Hành vi + AI Vector',
  vector_context: 'AI Vector + Ngữ cảnh',
  behavior_profile: 'Theo lịch sử xem & lưu',
  context_profile: 'Theo nhu cầu cá nhân',
  cold_start_value_trust: 'Giá tốt & An toàn nổi bật',
};

const DEFAULT_PREFS = {
  target_university: '',
  preferred_districts_text: '',
  max_budget: '',
  priority: 'balanced',
  context_note: '',
};

function loadSavedPrefs(sessionId) {
  try {
    const raw = localStorage.getItem(`smartrent_pref_${sessionId}`);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function SmartRecommendationSection({ limit = 6, collapsible = true }) {
  const { sessionId, user } = useSession();
  const [expanded, setExpanded] = useState(true);
  const [showCustomize, setShowCustomize] = useState(false);
  const [prefs, setPrefs] = useState(() => loadSavedPrefs(sessionId));
  const [draft, setDraft] = useState(() => loadSavedPrefs(sessionId));

  const payload = {
    session_id: sessionId,
    target_university: prefs.target_university.trim() || null,
    preferred_districts: prefs.preferred_districts_text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    max_budget: prefs.max_budget ? Number(prefs.max_budget) : null,
    priority: prefs.priority || 'balanced',
    context_note: prefs.context_note.trim() || null,
    limit,
  };

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['smart-recommendations', sessionId, user?.user_id, prefs, limit],
    queryFn: () => fetchSmartRecommendations(payload),
    staleTime: 60_000,
  });

  const savePrefs = (event) => {
    event.preventDefault();
    setPrefs(draft);
    try {
      localStorage.setItem(`smartrent_pref_${sessionId}`, JSON.stringify(draft));
    } catch {
      /* Storage may be unavailable. */
    }
    setShowCustomize(false);
  };

  const resetPrefs = () => {
    setDraft(DEFAULT_PREFS);
    setPrefs(DEFAULT_PREFS);
    try {
      localStorage.removeItem(`smartrent_pref_${sessionId}`);
    } catch {
      /* Ignore storage error. */
    }
  };

  const items = data?.items || [];
  const strategyLabel = STRATEGY_LABELS[data?.strategy] || 'Gợi ý thông minh';
  const budgetHint = data?.profile_summary?.target_budget;

  return (
    <section
      aria-label="Gợi ý thông minh dành riêng cho bạn"
      className="rounded-3xl border border-teal-200/80 bg-gradient-to-br from-white via-[#F0FDFA] to-sky-50/60 p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#134E4A] px-3 py-1 text-[11px] font-bold text-white">
              <Wand2 className="h-3.5 w-3.5" /> GỢI Ý THÔNG MINH
            </span>
            <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] ring-1 ring-teal-200">
              {strategyLabel}
            </span>
            {data?.vector_enabled && (
              <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] ring-1 ring-sky-200">
                pgvector 768d
              </span>
            )}
          </div>
          <h2 className="mt-2.5 text-lg font-bold text-[#134E4A] sm:text-xl">
            Đề xuất chủ động dành riêng cho bạn
          </h2>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Tổng hợp từ lịch sử xem, phòng đã lưu, ngữ nghĩa mô tả và mức giá tốt — không cần nhập lại bộ lọc tìm kiếm.
            {budgetHint ? ` Ngân sách tham chiếu: ~${formatVND(budgetHint)}.` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCustomize((v) => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-teal-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#134E4A] transition hover:bg-teal-50 sm:text-sm"
          >
            <Sliders className="h-4 w-4 text-[#0F766E]" />
            Tùy chỉnh
          </button>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Làm mới gợi ý thông minh"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          {collapsible && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Thu gọn gợi ý' : 'Mở rộng gợi ý'}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {showCustomize && (
        <form onSubmit={savePrefs} className="mt-4 rounded-2xl border border-teal-100 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#134E4A]">
            <Sparkles className="h-4 w-4 text-amber-500" /> Thiết lập nhu cầu cá nhân hóa (lưu cho các lần sau)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-semibold text-slate-600">
              Trường ĐH / nơi làm việc
              <input
                value={draft.target_university}
                onChange={(e) => setDraft((c) => ({ ...c, target_university: e.target.value }))}
                placeholder="Vd: Đại học Thủy Lợi"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal outline-none focus:border-teal-600"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Quận ưu tiên (cách bởi dấu phẩy)
              <input
                value={draft.preferred_districts_text}
                onChange={(e) => setDraft((c) => ({ ...c, preferred_districts_text: e.target.value }))}
                placeholder="Vd: Đống Đa, Cầu Giấy"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal outline-none focus:border-teal-600"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Ngân sách tối đa (₫/tháng)
              <input
                type="number"
                min="0"
                step="100000"
                value={draft.max_budget}
                onChange={(e) => setDraft((c) => ({ ...c, max_budget: e.target.value }))}
                placeholder="Vd: 4500000"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal outline-none focus:border-teal-600"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Ưu tiên xếp hạng
              <select
                value={draft.priority}
                onChange={(e) => setDraft((c) => ({ ...c, priority: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-teal-600"
              >
                {PRIORITY_OPTIONS.map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-3 block text-xs font-semibold text-slate-600">
            Ngữ cảnh /Mong muốn
            <input
              value={draft.context_note}
              onChange={(e) => setDraft((c) => ({ ...c, context_note: e.target.value }))}
              placeholder="Vd: yên tĩnh học tập, có ban công thoáng, giờ giấc tự do, không chung chủ"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal outline-none focus:border-teal-600"
            />
          </label>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetPrefs}
              className="min-h-10 rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"
            >
              Đặt lại mặc định
            </button>
            <button
              type="submit"
              className="min-h-10 rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-bold text-white hover:bg-[#115E59]"
            >
              Áp dụng
            </button>
          </div>
        </form>
      )}

      {expanded && (
        <div className="mt-5">
          {isLoading ? (
            <ListingSkeleton count={3} />
          ) : isError ? (
            <p className="rounded-2xl bg-white/80 p-4 text-sm text-slate-500">
              Chưa tải được gợi ý thông minh. Bạn vẫn có thể sử dụng bộ lọc tìm kiếm bên dưới.
            </p>
          ) : items.length === 0 ? (
            <p className="rounded-2xl bg-white/80 p-4 text-sm text-slate-500">
              Chưa có phòng phù hợp với gu hiện tại. Thử điều chỉnh ngân sách hoặc khu vực ưu tiên.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <ListingCard key={item.fact_id} listing={item} badgePrefix="Gợi ý" />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
