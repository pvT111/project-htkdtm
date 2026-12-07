
import { useState } from 'react';
import { Calculator, RotateCcw } from 'lucide-react';
import { calculateMonthlyCost } from '../../utils/calculateCost';
import { formatVND } from '../../utils/formatters';

const FIELDS = [
  ['rent', 'Giá thuê phòng (đ/tháng)'],
  ['electricityUsage', 'Điện sử dụng (kWh/tháng)'],
  ['electricityRate', 'Đơn giá điện (đ/kWh)'],
  ['waterUsage', 'Nước sử dụng (m³/tháng)'],
  ['waterRate', 'Đơn giá nước (đ/m³)'],
  ['service', 'Phí dịch vụ (đ/tháng)'],
  ['internet', 'Phí Internet (đ/tháng)'],
  ['parking', 'Phí gửi xe (đ/tháng)'],
  ['other', 'Chi phí khác (đ/tháng)']
];

function createInitialValues(listing) {
  return {
    rent: typeof listing.price === 'number' &&
      Number.isFinite(listing.price) &&
      listing.price > 0
        ? String(listing.price)
        : '',

    electricityUsage: '',
    electricityRate: '',
    waterUsage: '',
    waterRate: '',
    service: '',
    internet: '',
    parking: '',
    other: ''  };
}

export default function CostCalculator({ listing }) {
  const [values, setValues] = useState(
    () => createInitialValues(listing)
  );
  const result = calculateMonthlyCost(values);

  function updateField(key, value) {
    setValues(previous => ({
      ...previous,
      [key]: value
    }));
  }

  function resetValues() {
    setValues(createInitialValues(listing));
  }

  return (
    <section className="rounded-3xl border border-teal-100 bg-white p-5 sm:p-6">

      <div className="flex items-center gap-3">
        <Calculator className="h-6 w-6 text-teal-700" />

        <h2 className="text-lg font-bold text-[#134E4A]">
          Công cụ tính chi phí thuê phòng
        </h2>
      </div>

      <p className="mt-3 text-sm leading-6 text-slate-500">
        Nhập mức sử dụng và các khoản phí thực tế
        để dự toán ngân sách thuê phòng hàng tháng.
      </p>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">

        {FIELDS.map(([key, label]) => (
          <label key={key} className="block">

            <span className="mb-2 block text-sm font-medium text-slate-700">
              {label}
            </span>

            <input
              type="number"
              min="0"
              step="any"
              value={values[key]}
              placeholder="Nhập giá trị"
              onChange={event =>
                updateField(key, event.target.value)
              }
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            />

          </label>
        ))}

      </div>

      <p className="mt-4 text-xs leading-5 text-slate-500">
        Nhập 0 nếu đã xác nhận không phát sinh khoản phí.
        Để trống nếu chưa biết.
        Phiên bản này giả định điện và nước tính theo
        mức tiêu thụ.
      </p>
      <p className="mt-2 text-xs text-slate-500">
        Nếu phí dịch vụ đã bao gồm Internet hoặc gửi xe,
        không nhập lại các khoản này để tránh tính trùng.
        Hãy nhập 0 đối với khoản phí đã được bao gồm.
      </p>
      <button
        type="button"
        onClick={resetValues}
        className="mt-5 inline-flex items-center gap-2 rounded-xl border border-teal-200 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50"
      >
        <RotateCcw className="h-4 w-4" />
        Đặt lại thông số
      </button>

    <div
    aria-live="polite"
    className="mt-6 rounded-2xl border border-teal-100 bg-teal-50 p-5"
    >

    <h3 className="font-semibold text-teal-900">
        Bảng dự toán chi phí
    </h3>

    <dl className="mt-4 divide-y divide-teal-100">

        {result.items.map(item => (
        <div
            key={item.id}
            className="flex flex-wrap justify-between gap-2 py-3 text-sm"
        >
            <dt className="text-slate-600">
            {item.label}
            </dt>

            <dd className="font-semibold text-slate-800">
            {item.amount === null
                ? 'Chưa xác định'
                : formatVND(item.amount)}
            </dd>
        </div>
        ))}

    </dl>

    <div className="mt-4 border-t border-teal-200 pt-4">

        <p className="text-sm font-medium text-teal-900">
        Tổng chi phí hàng tháng
        </p>

        <p className="mt-2 text-3xl font-extrabold text-teal-800">
        {result.total === null
            ? 'Chưa đủ dữ liệu'
            : formatVND(result.total)}
        </p>

        {result.total === null && (
        <div className="mt-3 space-y-2 text-xs leading-5 text-slate-600">

            {result.subtotal !== null && (
            <p>
                Tạm tính các khoản đã xác định:
                {' '}{formatVND(result.subtotal)}
            </p>
            )}

            {result.incomplete.length > 0 && (
            <p>
                Cần bổ sung:
                {' '}{result.incomplete.join(', ')}
            </p>
            )}

            {result.subtotal === null && (
            <p>Giá trị chi phí vượt giới hạn tính toán.</p>
            )}

        </div>
        )}

    </div>
    </div>


    </section>
  );
}
