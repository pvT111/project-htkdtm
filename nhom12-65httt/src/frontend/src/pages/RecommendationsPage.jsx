import { Wand2 } from 'lucide-react';
import { SmartRecommendationSection } from '../components/recommendation/SmartRecommendationSection';

export function RecommendationsPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-gradient-to-r from-[#134E4A] via-[#0F766E] to-[#0369A1] p-6 text-white shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
            <Wand2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-100">
              Cá nhân hóa · pgvector
            </p>
            <h1 className="text-2xl font-bold sm:text-3xl">Gợi ý phòng thông minh</h1>
          </div>
        </div>
        <p className="mt-3 max-w-2xl text-sm text-teal-50">
          Hệ thống tự động học từ lịch sử xem, phòng đã lưu, ngữ nghĩa mô tả và mức giá hời so với khu vực để đề xuất lựa chọn phù hợp nhất cho bạn.
        </p>
      </section>

      <SmartRecommendationSection limit={6} collapsible={false} />
    </div>
  );
}
