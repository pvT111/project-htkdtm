
// Dinh muc tieu thu tham khao tu ETL cua nhom
export const REFERENCE_USAGE = Object.freeze({
  electricity: 70,
  water: 3
});

/**
 * Chuyen du lieu nhap thanh so khong am.
 * Tra ve null neu du lieu khong hop le.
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

  return Number.isFinite(number) &&
  number >= 0 &&
  number <= Number.MAX_SAFE_INTEGER
    ? number
    : null;
}

/**
 * Lam tron so tien theo don vi VND.
 */
function money(value) {
  const number = readAmount(value);

  if (number === null) {
    return null;
  }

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
 * Tinh chi phi dien nuoc theo phuong thuc.
 *
 * usage: Theo muc tieu thu
 * monthly: Co dinh hang thang
 * person: Theo so nguoi
 */
export function calculateUtilityCost(
  rate,
  quantity,
  mode = 'usage'
) {
  // Tinh phi co dinh hang thang
  if (mode === 'monthly') {
    return money(rate);
  }

  // Tinh phi theo so nguoi
  if (mode === 'person') {
    const people = readAmount(quantity);

    if (
      people === null ||
      people < 1 ||
      !Number.isSafeInteger(people)
    ) {
      return null;
    }

    return calculateUsageCost(people, rate);
  }

  // Tinh phi theo muc tieu thu
  if (mode === 'usage') {
    return calculateUsageCost(quantity, rate);
  }

  // Phuong thuc khong hop le
  return null;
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
      amount: ['usage', 'monthly'].includes(
        values.electricityMode ?? 'usage'
      )
        ? calculateUtilityCost(
            values.electricityRate,
            values.electricityUsage,
            values.electricityMode ?? 'usage'
          )
        : null
    },
    {
      id: 'water',
      label: 'Tiền nước',
      amount: calculateUtilityCost(
        values.waterRate,
        values.waterUsage,
        values.waterMode ?? 'usage'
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

  // Danh sach cac khoan phi chua xac dinh
  const incomplete = items
    .filter(item => item.amount === null)
    .map(item => item.label);

  // Tong cac khoan phi da xac dinh
  const subtotal = money(
    items.reduce(
      (sum, item) => sum + (item.amount ?? 0),
      0
    )
  );

  // Chi co tong khi tat ca khoan phi hop le
  const total =
    incomplete.length === 0
      ? subtotal
      : null;

  return {
    items,
    incomplete,
    subtotal,
    total
  };
}

/**
 * Tinh so tien can chuan bi thang dau.
 */
export function calculateFirstMonthCost(
  monthlyTotal,
  deposit
) {
  const monthly = money(monthlyTotal);
  const depositAmount = money(deposit);

  if (
    monthly === null ||
    depositAmount === null
  ) {
    return null;
  }

  return money(monthly + depositAmount);
}
