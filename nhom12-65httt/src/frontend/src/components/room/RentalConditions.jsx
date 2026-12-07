
import { formatVND } from '../../utils/formatters';
import {
  Wallet,
  Zap,
  Droplets,
  Receipt
} from 'lucide-react';

function displayFee(value, confirmZero = false) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return 'Chưa cập nhật';
  }

  if (value === 0 && confirmZero) {
    return '0 đ - cần xác nhận';
  }

  return formatVND(value);
}

export default function RentalConditions({ listing }) {
  const conditions = [
    {
      label: 'Tiền đặt cọc',
      value: displayFee(listing.deposit_amount, true),
      icon: Wallet
    },
    {
      label: 'Chi phí điện',
      value: displayFee(listing.electricity_cost),
      icon: Zap
    },
    {
      label: 'Chi phí nước',
      value: displayFee(listing.water_cost),
      icon: Droplets
    },
    {
      label: 'Phí dịch vụ',
      value: displayFee(listing.service_cost, true),
      icon: Receipt
    }
  ];

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">

      <h2 className="text-lg font-bold text-[#134E4A]">
        Điều kiện và chi phí thuê
      </h2>

      <dl className="mt-4 divide-y divide-slate-100">

        {conditions.map(item => {
          const Icon = item.icon;

          return (
            <div
              key={item.label}
              className="flex flex-wrap items-center justify-between gap-3 py-4"
            >
              <dt className="flex items-center gap-3 text-sm text-slate-600">

                <Icon className="h-5 w-5 text-teal-700" />

                {item.label}

              </dt>

              <dd className="text-sm font-semibold text-slate-800">
                {item.value}
              </dd>
            </div>
          );
        })}

      </dl>

      <div className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">

        Cần xác nhận đơn vị tính điện, nước,
        điều kiện hoàn cọc và các khoản phí
        với người cho thuê.

      </div>

    </section>
  );
}
