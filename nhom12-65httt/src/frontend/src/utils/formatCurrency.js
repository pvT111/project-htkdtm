export function formatCurrency(value) {
    if (value == null || !Number.isFinite(Number(value))) {
        return "Chưa cập nhật";
    }

    return new Intl.NumberFormat("vi-VN", {
        style: "currency",
        currency: "VND"
    }).format(Number(value));
}