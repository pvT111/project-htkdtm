import React, { useState } from 'react';
import { Link } from 'react-router-dom';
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
  ExternalLink,
  GraduationCap,
  Home,
  LineChart as LineChartIcon,
  MapPin,
  Maximize2,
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

function formatAxisNumber(val) {
  if (typeof val !== 'number') return val;
  if (Math.abs(val) >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`;
  }
  if (Math.abs(val) >= 1_000) {
    return `${Math.round(val / 1_000)}k`;
  }
  return String(val);
}

const TIME_KEYS = ['full_date', 'month_label', 'month_name', 'date', 'period', 'month', 'quarter', 'year'];
const PREFERRED_LABEL_KEYS = [
  'room_name',
  'title',
  'nearest_university',
  'district',
  'type_name',
  'price_segment',
  'poster_type',
  'ward',
  'source',
];

function detectKeys(columns, rows) {
  if (!rows || rows.length === 0) return { labelKey: '', valueKeys: [] };

  const timeKey = columns.find((c) => TIME_KEYS.includes(c.toLowerCase()));
  let labelKey = timeKey;

  if (!labelKey) {
    const stringCols = columns.filter((c) => rows.some((r) => typeof r[c] === 'string' && r[c].trim() !== ''));
    if (stringCols.length > 0) {
      // Ưu tiên cột chuỗi có nhiều giá trị phân biệt nhất (tránh chọn cột district lặp lại 10 lần giống nhau)
      const scored = stringCols.map((c) => {
        const uniqueCount = new Set(rows.map((r) => String(r[c] ?? ''))).size;
        const prefIdx = PREFERRED_LABEL_KEYS.indexOf(c.toLowerCase());
        const prefScore = prefIdx === -1 ? 0 : PREFERRED_LABEL_KEYS.length - prefIdx;
        return { col: c, uniqueCount, prefScore };
      });
      scored.sort((a, b) => b.uniqueCount - a.uniqueCount || b.prefScore - a.prefScore);
      labelKey = scored[0].col;
    } else {
      labelKey = columns[0];
    }
  }

  const numericCols = columns.filter(
    (c) =>
      c !== labelKey &&
      !TIME_KEYS.includes(c.toLowerCase()) &&
      rows.some((r) => typeof r[c] === 'number' && !Number.isNaN(r[c]))
  );

  // Nếu có cột giá tiền (hàng trăm nghìn - triệu), ưu tiên vẽ các cột tiền để không bị lệch trục Y với diện tích/số lượng nhỏ
  const priceCols = numericCols.filter((c) => c.toLowerCase().includes('price') || c.toLowerCase().includes('cost'));
  const valueKeys = priceCols.length > 0 ? priceCols : numericCols;

  return { labelKey, valueKeys: valueKeys.length > 0 ? valueKeys : columns.filter((c) => c !== labelKey) };
}

function buildUniqueChartData(rows, labelKey) {
  const seen = new Map();
  return rows.map((row, idx) => {
    const raw = row[labelKey];
    const baseLabel = raw !== null && raw !== undefined && String(raw).trim() !== '' ? String(raw).trim() : `#${idx + 1}`;
    const count = (seen.get(baseLabel) || 0) + 1;
    seen.set(baseLabel, count);
    const uniqueLabel = count > 1 ? `${baseLabel} (#${count})` : baseLabel;
    return {
      ...row,
      _xLabel: uniqueLabel,
    };
  });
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

const AMENITY_LABELS = [
  ['has_air_conditioner', 'Điều hòa'],
  ['has_water_heater', 'Nóng lạnh'],
  ['has_washing_machine', 'Máy giặt'],
  ['has_elevator', 'Thang máy'],
  ['has_private_bathroom', 'WC riêng'],
  ['has_kitchen', 'Bếp'],
  ['has_balcony', 'Ban công'],
];

const POSTER_LABELS = {
  chinh_chu: 'Chính chủ',
  moi_gioi: 'Môi giới',
};

function ListingDetailCards({ rows }) {
  return (
    <div className="mt-2.5 space-y-2.5">
      {rows.map((row, idx) => {
        const addressParts = [row.street, row.ward, row.district].filter(Boolean);
        const amenities = AMENITY_LABELS.filter(([key]) => Boolean(row[key])).map(([, label]) => label);
        const posterLabel = POSTER_LABELS[row.poster_type];

        return (
          <div
            key={row.fact_id || idx}
            className="rounded-xl border border-teal-100 bg-white p-3 shadow-xs transition-colors hover:border-teal-300"
          >
            <div className="flex items-start justify-between gap-2">
              <h4 className="text-xs sm:text-[13px] font-bold leading-snug text-[#134E4A]">
                {row.title || 'Phòng cho thuê'}
              </h4>
              {row.type_name && (
                <span className="shrink-0 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                  {row.type_name}
                </span>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {row.price !== null && row.price !== undefined && (
                <span className="text-sm font-extrabold text-[#0F766E]">
                  {formatExactVND(row.price)}
                  <span className="text-[11px] font-normal text-slate-500"> / tháng</span>
                </span>
              )}
              {row.area !== null && row.area !== undefined && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                  <Maximize2 className="h-3 w-3 text-slate-400" />
                  {row.area} m²
                </span>
              )}
              {row.price_per_m2 !== null && row.price_per_m2 !== undefined && (
                <span className="text-[11px] text-slate-500">
                  ({formatExactVND(row.price_per_m2)}/m²)
                </span>
              )}
              {posterLabel && (
                <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                  <Home className="h-2.5 w-2.5" />
                  {posterLabel}
                </span>
              )}
            </div>

            {addressParts.length > 0 && (
              <div className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-600">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                <span>{addressParts.join(', ')}</span>
              </div>
            )}

            {row.nearest_university && (
              <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                <GraduationCap className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span>
                  Gần <strong className="font-semibold text-slate-800">{row.nearest_university}</strong>
                  {row.distance_to_university_km !== null && row.distance_to_university_km !== undefined && (
                    <span className="ml-1 font-semibold text-[#0F766E]">
                      ({Number(row.distance_to_university_km).toFixed(2)} km)
                    </span>
                  )}
                </span>
              </div>
            )}

            {row.estimated_total_cost !== null && row.estimated_total_cost !== undefined && (
              <div className="mt-1 text-[11px] text-slate-500">
                Tổng chi phí ước tính (phòng + điện nước/dịch vụ):{' '}
                <strong className="text-slate-700">{formatExactVND(row.estimated_total_cost)}/tháng</strong>
              </div>
            )}

            {amenities.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {amenities.map((label) => (
                  <span
                    key={label}
                    className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                  >
                    {label}
                  </span>
                ))}
              </div>
            )}

            {row.fact_id && (
              <div className="mt-2.5 flex justify-end border-t border-slate-100 pt-2">
                <Link
                  to={`/listings/${row.fact_id}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#134E4A]"
                >
                  Xem chi tiết phòng
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ChatbotChartRenderer({ chartType = 'table', columns = [], rows = [] }) {
  const validInitial = ['bar', 'line', 'pie', 'table'].includes(chartType) ? chartType : 'table';
  const [activeChart, setActiveChart] = useState(validInitial);

  if (!rows || rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-teal-200 bg-teal-50/50 p-4 text-center text-xs text-[#475569]">
        Không có dữ liệu trả về cho câu hỏi này.
      </div>
    );
  }

  if (chartType === 'listing') {
    return <ListingDetailCards rows={rows} />;
  }

  const { labelKey, valueKeys } = detectKeys(columns, rows);
  const chartData = buildUniqueChartData(rows, labelKey);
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
          <div className="h-64 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              {effectiveMode === 'line' ? (
                <LineChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 32 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis
                    dataKey="_xLabel"
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v) => (typeof v === 'string' && v.length > 14 ? `${v.slice(0, 14)}…` : v)}
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis width={48} tick={{ fontSize: 10 }} tickFormatter={formatAxisNumber} />
                  <Tooltip
                    formatter={(val, name) => [formatValue(name, val), name]}
                    contentStyle={{ borderRadius: 8, fontSize: 12, maxWidth: 260, whiteSpace: 'normal' }}
                  />
                  <Legend verticalAlign="top" height={24} wrapperStyle={{ fontSize: 11 }} />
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
                    data={chartData}
                    dataKey={valueKeys[0]}
                    nameKey="_xLabel"
                    cx="50%"
                    cy="50%"
                    outerRadius={86}
                    innerRadius={38}
                    paddingAngle={2}
                    label={({ percent }) => (percent >= 0.05 ? `${(percent * 100).toFixed(0)}%` : '')}
                    labelLine={false}
                  >
                    {chartData.map((_, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                </PieChart>
              ) : (
                /* Mặc định là bar chart */
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 32 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis
                    dataKey="_xLabel"
                    tick={{ fontSize: 10 }}
                    tickFormatter={(v) => (typeof v === 'string' && v.length > 14 ? `${v.slice(0, 14)}…` : v)}
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis width={48} tick={{ fontSize: 10 }} tickFormatter={formatAxisNumber} />
                  <Tooltip
                    formatter={(val, name) => [formatValue(name, val), name]}
                    contentStyle={{ borderRadius: 8, fontSize: 12, maxWidth: 260, whiteSpace: 'normal' }}
                  />
                  <Legend verticalAlign="top" height={24} wrapperStyle={{ fontSize: 11 }} />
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
