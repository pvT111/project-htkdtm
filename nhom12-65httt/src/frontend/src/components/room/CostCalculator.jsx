
import { useState } from 'react';
import CostBreakdownChart from './CostBreakdownChart';
import {
  Calculator,
  RotateCcw
} from 'lucide-react';

import {
  REFERENCE_USAGE,
  readAmount,
  calculateMonthlyCost,
  calculateFirstMonthCost
} from '../../utils/calculateCost';

import {
  formatExactVND as formatVND
} from '../../utils/formatters';

// Danh sach cac truong nhap lieu
const FIELDS = [
  ['rent', 'Giá thuê phòng (đ/tháng)'],
  ['electricityUsage', 'Điện sử dụng (kWh/tháng)'],
  ['electricityRate', 'Đơn giá điện (đ/kWh)'],
  ['waterUsage', 'Nước sử dụng (m³/tháng)'],
  ['waterRate', 'Đơn giá nước (đ/m³)'],
  ['service', 'Phí dịch vụ (đ/tháng)'],
  ['internet', 'Phí Internet (đ/tháng)'],
  ['parking', 'Phí gửi xe (đ/tháng)'],
  ['other', 'Chi phí khác (đ/tháng)'],
  ['deposit', 'Tiền đặt cọc (đ)']
];

// Khoi tao gia tri ban dau
function createInitialValues(listing) {
  return {
    rent:
      typeof listing.price === 'number' &&
      Number.isFinite(listing.price) &&
      listing.price > 0
        ? String(listing.price)
        : '',

    electricityMode: 'usage',
    electricityUsage: '',
    electricityRate: '',

    waterMode: 'usage',
    waterUsage: '',
    waterRate: '',

    service: '',
    internet: '',
    parking: '',
    other: '',
    deposit: ''
  };
}

// Hien thi cac khoan phi tham khao
function displayReferenceFee(value) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return 'Chưa cập nhật';
  }

  if (value === 0) {
    return '0 đ - cần xác nhận';
  }

  return formatVND(value);
}

export default function CostCalculator({ listing }) {

  // 1. Quan ly du lieu nhap
  const [values, setValues] = useState(
    () => createInitialValues(listing)
  );

  // 2. Tinh tong chi phi hang thang
  const result = calculateMonthlyCost(values);

  // 3. Tinh chi phi thang dau
  const firstMonthCost = calculateFirstMonthCost(
    result.total,
    values.deposit
  );

  // 4. Lay chi phi uoc tinh tu Backend
  const estimatedCost = listing.estimated_total_cost;

  const hasEstimatedCost =
    typeof estimatedCost === 'number' &&
    Number.isFinite(estimatedCost) &&
    estimatedCost > 0;

  // 5. Tinh chenh lech so voi ETL
  const costDifference =
    result.total !== null && hasEstimatedCost
      ? result.total - estimatedCost
      : null;

  // 6. Cap nhat truong nhap lieu
  function updateField(key, value) {
    setValues(previous => ({
      ...previous,
      [key]: value
    }));
  }

  // 7. Thay doi phuong thuc tinh dien nuoc
  function changeUtilityMode(utility, mode) {
    setValues(previous => ({
      ...previous,
      [`${utility}Mode`]: mode,
      [`${utility}Usage`]: '',
      [`${utility}Rate`]: ''
    }));
  }

  // 8. Dat lai toan bo thong so
  function resetValues() {
    setValues(createInitialValues(listing));
  }

  // 9. Ap dung dinh muc tham khao cua ETL
  function applyReferenceUsage() {
    setValues(previous => ({
      ...previous,

      electricityUsage:
        previous.electricityMode === 'usage'
          ? String(REFERENCE_USAGE.electricity)
          : previous.electricityUsage,

      waterUsage:
        previous.waterMode === 'usage'
          ? String(REFERENCE_USAGE.water)
          : previous.waterUsage
    }));
  }

  // 10. Danh sach chi phi tham khao tu API
  const referenceFees = [
    ['Chi phí điện', listing.electricity_cost],
    ['Chi phí nước', listing.water_cost],
    ['Phí dịch vụ', listing.service_cost],
    ['Tiền đặt cọc', listing.deposit_amount]
  ];

  // 11. Dieu chinh truong nhap theo phuong thuc
  const visibleFields = FIELDS
    .filter(([key]) => {

      if (
        key === 'electricityUsage' &&
        values.electricityMode === 'monthly'
      ) {
        return false;
      }

      if (
        key === 'waterUsage' &&
        values.waterMode === 'monthly'
      ) {
        return false;
      }

      return true;
    })
    .map(([key, label]) => {

      if (
        key === 'electricityRate' &&
        values.electricityMode === 'monthly'
      ) {
        return [
          key,
          'Tiền điện cố định (đ/tháng)'
        ];
      }

      if (key === 'waterRate') {

        if (values.waterMode === 'monthly') {
          return [
            key,
            'Tiền nước cố định (đ/tháng)'
          ];
        }

        if (values.waterMode === 'person') {
          return [
            key,
            'Đơn giá nước (đ/người/tháng)'
          ];
        }
      }

      if (
        key === 'waterUsage' &&
        values.waterMode === 'person'
      ) {
        return [key, 'Số người sử dụng'];
      }

      return [key, label];
    });

  return (
    <section className="rounded-3xl border border-teal-100 bg-white p-5 sm:p-6">

      {/* Tieu de cong cu */}

      <div className="flex items-center gap-3">

        <Calculator className="h-6 w-6 shrink-0 text-teal-700" />

        <h2 className="text-lg font-bold text-[#134E4A]">
          Công cụ tính chi phí thuê phòng
        </h2>

      </div>

      <p className="mt-3 text-sm leading-6 text-slate-500">
        Điều chỉnh mức sử dụng điện, nước và các khoản phí
        để dự toán ngân sách thuê phòng phù hợp với nhu cầu
        sinh hoạt của bạn.
      </p>

      {/* Chi phi tham khao tu he thong ETL */}

      <div className="mt-4 rounded-2xl border border-teal-100 bg-teal-50 p-4">

        <p className="text-sm font-medium text-teal-800">
          Chi phí tham khảo của hệ thống
        </p>

        <p className="mt-2 text-2xl font-bold text-teal-900">
          {hasEstimatedCost
            ? formatVND(estimatedCost)
            : 'Chưa có dữ liệu'}
        </p>

        <p className="mt-2 text-xs leading-5 text-slate-600">
          Hệ thống sử dụng định mức tham khảo 70 kWh điện
          và 3 m³ nước mỗi tháng đối với các khoản tính
          theo mức tiêu thụ được suy đoán từ tin đăng.
          Chi phí thực tế có thể khác.
        </p>

        <button
          type="button"
          onClick={applyReferenceUsage}
          disabled={
            values.electricityMode !== 'usage' &&
            values.waterMode !== 'usage'
          }
          className="mt-4 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Sử dụng mức tiêu thụ tham khảo
        </button>

      </div>

      {/* Thong tin chi phi tu tin dang */}

      <div className="mt-4 rounded-xl border border-amber-100 bg-amber-50 p-4">

        <h3 className="text-sm font-semibold text-amber-900">
          Thông tin chi phí từ tin đăng
        </h3>

        <dl className="mt-3 space-y-3">

          {referenceFees.map(([label, value]) => (
            <div
              key={label}
              className="flex flex-wrap justify-between gap-2 text-sm text-amber-900"
            >
              <dt>{label}</dt>

              <dd className="font-medium">
                {displayReferenceFee(value)}
              </dd>
            </div>
          ))}

        </dl>

        <p className="mt-3 text-xs leading-5 text-amber-800">
          Các giá trị trên được lấy từ dữ liệu hệ thống.
          Hãy xác nhận đơn vị tính và các khoản phí với
          người cho thuê trước khi nhập vào công cụ.
        </p>

      </div>

      {/* Lua chon phuong thuc tinh dien nuoc */}

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">

        <label className="block">

          <span className="mb-2 block text-sm font-medium text-slate-700">
            Phương thức tính tiền điện
          </span>

          <select
            value={values.electricityMode}
            onChange={event =>
              changeUtilityMode(
                'electricity',
                event.target.value
              )
            }
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
          >
            <option value="usage">
              Theo kWh sử dụng
            </option>

            <option value="monthly">
              Cố định theo tháng
            </option>
          </select>

        </label>

        <label className="block">

          <span className="mb-2 block text-sm font-medium text-slate-700">
            Phương thức tính tiền nước
          </span>

          <select
            value={values.waterMode}
            onChange={event =>
              changeUtilityMode(
                'water',
                event.target.value
              )
            }
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
          >
            <option value="usage">
              Theo m³ sử dụng
            </option>

            <option value="person">
              Theo số người
            </option>

            <option value="monthly">
              Cố định theo tháng
            </option>
          </select>

        </label>

      </div>

      <p className="mt-3 text-xs text-slate-500">
        Phương thức tính ban đầu là lựa chọn tham khảo,
        không phải đơn vị đã được xác nhận của tin đăng.
      </p>

      {/* Cac truong nhap lieu */}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">

        {visibleFields.map(([key, label]) => {
          const value = values[key];
          const parsed = readAmount(value);

          const isPeople =
            key === 'waterUsage' &&
            values.waterMode === 'person';

          const invalid =
            value !== '' &&
            (
              parsed === null ||
              parsed > Number.MAX_SAFE_INTEGER ||
              (
                isPeople &&
                (
                  parsed < 1 ||
                  !Number.isSafeInteger(parsed)
                )
              )
            );

          return (
            <label key={key} className="block">

              <span className="mb-2 block text-sm font-medium text-slate-700">
                {label}
              </span>

              <input
                type="number"
                min={isPeople ? 1 : 0}
                step={isPeople ? 1 : 'any'}
                max={Number.MAX_SAFE_INTEGER}
                value={value}
                aria-invalid={invalid}
                placeholder="Nhập giá trị"
                onChange={event =>
                  updateField(key, event.target.value)
                }
                className={`w-full rounded-xl border px-4 py-3 text-sm outline-none ${
                  invalid
                    ? 'border-red-500 focus:ring-2 focus:ring-red-100'
                    : 'border-slate-200 focus:border-teal-600 focus:ring-2 focus:ring-teal-100'
                }`}
              />

              {invalid && (
                <span className="mt-1 block text-xs text-red-600">
                  {isPeople
                    ? 'Số người phải là số nguyên dương hợp lệ.'
                    : 'Vui lòng nhập số không âm trong giới hạn cho phép.'}
                </span>
              )}

            </label>
          );
        })}

      </div>

      {/* Luu y nhap lieu */}

      <div className="mt-4 space-y-2 text-xs leading-5 text-slate-500">

        <p>
          Nhập 0 nếu đã xác nhận không phát sinh khoản phí.
          Để trống nếu chưa xác định.
        </p>

        <p>
          Nếu phí dịch vụ đã bao gồm Internet hoặc gửi xe,
          hãy nhập 0 ở các khoản tương ứng để tránh tính trùng.
        </p>

      </div>

      {/* Nut dat lai */}

      <button
        type="button"
        onClick={resetValues}
        className="mt-5 inline-flex items-center gap-2 rounded-xl border border-teal-200 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50"
      >
        <RotateCcw className="h-4 w-4" />

        Đặt lại thông số
      </button>

      {/* Bang du toan chi phi */}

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

          <p className="mt-2 break-words text-2xl font-extrabold text-teal-800 sm:text-3xl">
            {result.total === null
              ? 'Chưa đủ dữ liệu'
              : formatVND(result.total)}
          </p>

          {/* Hien thi cac khoan phi con thieu */}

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
                  Cần bổ sung hoặc kiểm tra:
                  {' '}{result.incomplete.join(', ')}
                </p>
              )}

              {result.subtotal === null && (
                <p>
                  Giá trị chi phí vượt giới hạn tính toán.
                </p>
              )}

            </div>
          )}

          {/* So sanh chi phi voi ETL */}

          {costDifference !== null && (
            <div className="mt-4 rounded-xl bg-white p-4">

              <p className="text-xs text-slate-500">
                Chênh lệch so với dự toán hệ thống
              </p>

              <p className={`mt-2 text-lg font-bold ${
                costDifference > 0
                  ? 'text-amber-700'
                  : 'text-teal-700'
              }`}>

                {costDifference > 0
                  ? '+'
                  : costDifference < 0
                    ? '-'
                    : ''}

                {formatVND(Math.abs(costDifference))}

              </p>

              <p className="mt-2 text-xs leading-5 text-slate-500">

                {costDifference > 0
                  ? 'Dự toán cá nhân cao hơn mức tham khảo của hệ thống.'
                  : costDifference < 0
                    ? 'Dự toán cá nhân thấp hơn mức tham khảo của hệ thống.'
                    : 'Dự toán cá nhân bằng mức tham khảo của hệ thống.'}

              </p>

              <p className="mt-2 text-xs text-slate-500">
                Chênh lệch có thể đến từ mức tiêu thụ,
                phương thức tính và các khoản phí bổ sung.
              </p>

            </div>
          )}

        </div>

      </div>
      <CostBreakdownChart result={result} />

      {/* Chi phi thang dau */}

      <div className="mt-4 rounded-2xl bg-slate-50 p-5">

        <p className="text-sm font-medium text-slate-600">
          Số tiền cần chuẩn bị tháng đầu
        </p>

        <p className="mt-2 break-words text-2xl font-bold text-slate-800">
          {firstMonthCost === null
            ? 'Chưa đủ dữ liệu'
            : formatVND(firstMonthCost)}
        </p>

        <p className="mt-3 text-xs leading-5 text-slate-500">
          Bao gồm tổng chi phí một tháng và tiền đặt cọc.
          Chưa bao gồm khoản thanh toán trước nhiều tháng
          hoặc chi phí chuyển nhà một lần.
        </p>

      </div>

    </section>
  );
}
