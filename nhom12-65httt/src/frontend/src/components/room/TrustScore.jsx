
import { ChartNoAxesCombined, ShieldCheck } from 'lucide-react';

export default function TrustScore({ listing }) {
  const completeness = listing.completeness_score;
  const trustScore = listing.landlord_trust_score;

  const validCompleteness =
    typeof completeness === 'number' &&
    Number.isFinite(completeness) &&
    completeness >= 0 &&
    completeness <= 100;

  const validTrustScore =
    typeof trustScore === 'number' &&
    Number.isFinite(trustScore) &&
    trustScore >= 0;

  return (
    <section className="rounded-3xl border border-teal-100 bg-white p-5 sm:p-6">

      <div className="flex items-center gap-2">

        <ChartNoAxesCombined className="h-5 w-5 text-teal-700" />

        <h2 className="text-lg font-bold text-[#134E4A]">
          Đánh giá chất lượng thông tin
        </h2>

      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">

        <div className="rounded-2xl bg-teal-50 p-4">

          <p className="text-sm font-medium text-teal-900">
            Độ đầy đủ thông tin
          </p>

          {validCompleteness ? (
            <>
              <p className="mt-2 text-3xl font-bold text-teal-800">
                {completeness}
                <span className="text-base">/100</span>
              </p>

              <progress
                value={completeness}
                max={100}
                aria-label="Độ đầy đủ thông tin"
                className="mt-4 h-3 w-full accent-teal-600"
              />

            </>
          ) : (
            <p className="mt-3 text-sm text-slate-500">
              Chưa có dữ liệu đánh giá
            </p>
          )}

        </div>

        <div className="rounded-2xl bg-slate-50 p-4">

          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-600">
              Điểm tin cậy người đăng
            </p>

            <ShieldCheck className="h-5 w-5 shrink-0 text-teal-700" />
          </div>

          <p className="mt-2 text-3xl font-bold text-slate-800">
            {validTrustScore
              ? trustScore.toFixed(1)
              : '—'}
          </p>

          <p className="mt-3 text-xs text-slate-500">
            Điểm do hệ thống cung cấp
          </p>

        </div>

      </div>

      <p className="mt-4 text-xs leading-5 text-slate-500">
        Các chỉ số chỉ có giá trị tham khảo.
        Một số điểm có thể là giá trị mặc định
        khi dữ liệu chưa đầy đủ.
      </p>

    </section>
  );
}
