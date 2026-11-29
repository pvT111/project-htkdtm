import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  BarChart3,
  Download,
  LineChart as LineChartIcon,
  PieChart as PieChartIcon,
  Table as TableIcon,
} from 'lucide-react';
import { formatExactVND } from '../../utils/formatters';

const CHART_COLORS = [
  '#0F766E', // teal-700
  '#0369A1', // sky-700
  '#D97706', // amber-600
  '#7C3AED', // violet-600
  '#E11D48', // rose-600
  '#059669', // emerald-600
  '#EA580C', // orange-600
  '#4F46E5', // indigo-600
];

function formatValue(key, val) {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'number') {
    if (key.includes('price') || key.includes('cost')) {
      return formatExactVND(val);
    }
    return val.toLocaleString('vi-VN');
  }
  return String(val);
}

const TIME_KEYS = ['full_date', 'month_label', 'month_name', 'date', 'period', 'month', 'quarter', 'year'];

function detectKeys(columns, rows) {
  if (!rows || rows.length === 0) return { labelKey: '', valueKeys: [] };

  const first = rows[0];
  const timeKey = columns.find((c) => TIME_KEYS.includes(c.toLowerCase()));
  const labelKey =
    timeKey || columns.find((c) => typeof first[c] === 'string') || columns[0];
  const valueKeys = columns.filter(
    (c) =>
      c !== labelKey &&
      !TIME_KEYS.includes(c.toLowerCase()) &&
      typeof first[c] === 'number'
  );

  return { labelKey, valueKeys: valueKeys.length > 0 ? valueKeys : columns.filter((c) => c !== labelKey) };
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadRowsAsCsv(columns, rows) {
  if (!columns.length || !rows.length) return;
  const headerLine = columns.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => columns.map((col) => escapeCsvCell(row[col])).join(','));
  const csvContent = `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `chatbot-bi-result-${Date.now()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ChatbotChartRenderer({ chartType = 'table', columns = [], rows = [] }) {
  const validInitial = ['bar', 'line', 'pie', 'table'].includes(chartType) ? chartType : 'table';
  const [activeChart, setActiveChart] = useState(validInitial);

  if (!rows || rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-teal-200 bg-teal-50/50 p-4 text-center text-xs text-[#475569]">
        Không có dữ liệu trả về cho biểu đồ.
      </div>
    );
  }

  const { labelKey, valueKeys } = detectKeys(columns, rows);
  const canVisualize = valueKeys.length > 0 && rows.length > 1;
  const effectiveMode = canVisualize ? activeChart : 'table';

  const chartOptions = [
    { id: 'bar', label: 'Cột', icon: BarChart3 },
    { id: 'line', label: 'Đường', icon: LineChartIcon },
    { id: 'pie', label: 'Tròn', icon: PieChartIcon },
    { id: 'table', label: 'Bảng', icon: TableIcon },
  ];

  return (
    <div className="mt-2.5 overflow-hidden rounded-xl border border-teal-100 bg-white shadow-xs">
      {/* Thanh chuyển loại biểu đồ & Tải CSV */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 bg-slate-50/80 px-3 py-1.5 text-xs text-[#475569]">
        <span className="font-medium">
          Dữ liệu ({rows.length} kết quả)
        </span>
        <div className="flex items-center gap-1">
          {canVisualize && (
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
              {chartOptions.map((opt) => {
                const Icon = opt.icon;
                const isActive = effectiveMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setActiveChart(opt.id)}
                    title={`Hiển thị dạng ${opt.label}`}
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'bg-[#0F766E] text-white'
                        : 'text-slate-600 hover:bg-teal-50 hover:text-[#0F766E]'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span className="hidden sm:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            onClick={() => downloadRowsAsCsv(columns, rows)}
            title="Tải dữ liệu kết quả dạng CSV (mở bằng Excel)"
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-200/70 hover:text-[#0F766E] transition-colors"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>
      </div>

      <div className="p-2 sm:p-3">
        {effectiveMode === 'table' ? (
          <div className="max-h-60 overflow-x-auto overflow-y-auto text-xs">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[#134E4A]">
                  {columns.map((col) => (
                    <th key={col} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-teal-50/40">
                    {columns.map((col) => (
                      <td key={col} className="px-2.5 py-1.5 whitespace-nowrap text-[#334155]">
                        {formatValue(col, row[col])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-60 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              {effectiveMode === 'line' ? (
                <LineChart data={rows} margin={{ top: 10, right: 10, left: -15, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis
                    dataKey={labelKey}
                    tick={{ fontSize: 11 }}
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val, name) => [formatValue(name, val), name]}
                    contentStyle={{ borderRadius: 8, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {valueKeys.map((vk, i) => (
                    <Line
                      key={vk}
                      type="monotone"
                      dataKey={vk}
                      stroke={CHART_COLORS[i % CHART_COLORS.length]}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  ))}
                </LineChart>
              ) : effectiveMode === 'pie' ? (
                <PieChart>
                  <Tooltip
                    formatter={(val, name) => [formatValue(valueKeys[0], val), name]}
                    contentStyle={{ borderRadius: 8, fontSize: 12, maxWidth: 260, whiteSpace: 'normal' }}
                  />
                  <Pie
                    data={rows}
                    dataKey={valueKeys[0]}
                    nameKey={labelKey}
                    cx="50%"
                    cy="50%"
                    outerRadius={86}
                    innerRadius={38}
                    paddingAngle={2}
                    label={({ percent }) => (percent >= 0.05 ? `${(percent * 100).toFixed(0)}%` : '')}
                    labelLine={false}
                  >
                    {rows.map((_, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                </PieChart>
              ) : (
                /* Mặc định là bar chart */
                <BarChart data={rows} margin={{ top: 10, right: 10, left: -15, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis
                    dataKey={labelKey}
                    tick={{ fontSize: 11 }}
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val, name) => [formatValue(name, val), name]}
                    contentStyle={{ borderRadius: 8, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {valueKeys.map((vk, i) => (
                    <Bar
                      key={vk}
                      dataKey={vk}
                      fill={CHART_COLORS[i % CHART_COLORS.length]}
                      radius={[4, 4, 0, 0]}
                    />
                  ))}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
