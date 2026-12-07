
/**
 * Chuyen du lieu nhap thanh so khong am.
 * Du lieu rong hoac khong hop le tra ve null.
 */
export function readAmount(value) {
  if (
    value === null ||
    value === undefined ||
    !['number', 'string'].includes(typeof value) ||
    String(value).trim() === ''
  ) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) && number >= 0
    ? number
    : null;
}

/**
 * Lam tron so tien theo don vi VND.
 */
function money(value) {
  const number = readAmount(value);

  if (number === null) return null;

  const rounded = Math.round(number);

  return Number.isSafeInteger(rounded)
    ? rounded
    : null;
}

/**
 * Tinh chi phi theo muc tieu thu.
 */
export function calculateUsageCost(usage, rate) {
  const quantity = readAmount(usage);
  const unitPrice = readAmount(rate);

  if (quantity === null || unitPrice === null) {
    return null;
  }

  return money(quantity * unitPrice);
}

/**
 * Tinh tong chi phi thue phong hang thang.
 */
export function calculateMonthlyCost(values = {}) {
  const items = [
    {
      id: 'rent',
      label: 'Tiền thuê phòng',
      amount: money(values.rent)
    },
    {
      id: 'electricity',
      label: 'Tiền điện',
      amount: calculateUsageCost(
        values.electricityUsage,
        values.electricityRate
      )
    },
    {
      id: 'water',
      label: 'Tiền nước',
      amount: calculateUsageCost(
        values.waterUsage,
        values.waterRate
      )
    },
    {
      id: 'service',
      label: 'Phí dịch vụ',
      amount: money(values.service)
    },
    {
      id: 'internet',
      label: 'Phí Internet',
      amount: money(values.internet)
    },
    {
      id: 'parking',
      label: 'Phí gửi xe',
      amount: money(values.parking)
    },
    {
      id: 'other',
      label: 'Chi phí khác',
      amount: money(values.other)
    }
    ];

  const incomplete = items
    .filter(item => item.amount === null)
    .map(item => item.label);

  const subtotal = money(
    items.reduce(
      (sum, item) => sum + (item.amount ?? 0),
      0
    )
  );

  const total = incomplete.length === 0
    ? subtotal
    : null;

  return {
    items,
    incomplete,
    subtotal,
    total
  };
}
