
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer
} from 'recharts';

import { formatExactVND } from '../../utils/formatters';

const COLORS = {
  rent: '#0f766e',
  electricity: '#f59e0b',
  water: '#0ea5e9',
  service: '#8b5cf6',
  internet: '#64748b',
  parking: '#14b8a6',
  other: '#94a3b8'
};

export default function CostBreakdownChart({ result }) {
  if (
    !result ||
    !Number.isFinite(result.total) ||
    result.total <= 0
  ) {
    return null;
  }

  const data = result.items.filter(
    item =>
      Number.isFinite(item.amount) &&
      item.amount > 0
  );

  if (data.length === 0) return null;

  return (
    <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5">

      <h3 className="text-base font-bold text-[#134E4A]">
        Cơ cấu chi phí hàng tháng
      </h3>

      <p className="mt-2 text-xs text-slate-500">
        Tỷ trọng từng khoản phí trong tổng ngân sách
        thuê phòng hàng tháng.
      </p>

      <div className="mt-4 grid grid-cols-1 items-center gap-5 lg:grid-cols-2">

        <div className="h-64 min-w-0">

          <ResponsiveContainer width="100%" height="100%">

            <PieChart>

              <Pie
                data={data}
                dataKey="amount"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius="45%"
                outerRadius="80%"
                paddingAngle={2}
              >

                {data.map(item => (
                  <Cell
                    key={item.id}
                    fill={COLORS[item.id] || '#94a3b8'}
                  />
                ))}

              </Pie>

              <Tooltip
                formatter={(value, name) => [
                  formatExactVND(Number(value)),
                  name
                ]}
              />

            </PieChart>

          </ResponsiveContainer>

        </div>

        <div className="min-w-0 space-y-4">

          {data.map(item => {
            const percentage =
              item.amount / result.total * 100;

            return (
              <div key={item.id}>

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">

                  <div className="flex items-center gap-2">

                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{
                        backgroundColor:
                          COLORS[item.id] || '#94a3b8'
                      }}
                    />

                    <span className="text-slate-600">
                      {item.label}
                    </span>

                  </div>

                  <span className="font-semibold text-slate-800">
                    {percentage.toFixed(1)}%
                  </span>

                </div>

                <div className="mt-1 pl-5 text-xs text-slate-500">
                  {formatExactVND(item.amount)}
                </div>

              </div>
            );
          })}

        </div>

      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">

        <p className="text-sm text-slate-500">
          Tổng chi phí hàng tháng
        </p>

        <p className="mt-1 text-2xl font-bold text-teal-800">
          {formatExactVND(result.total)}
        </p>

      </div>

    </section>
  );
}
