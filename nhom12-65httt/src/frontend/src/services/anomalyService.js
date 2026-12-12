import { apiClient } from './apiClient';

/**
 * Lấy danh sách tin có dấu hiệu bất thường / rủi ro tin ảo (Dành cho Quản trị viên)
 * @param {object} params
 * @param {number} [params.minRiskScore=25.0]
 * @param {number} [params.limit=50]
 */
export async function fetchMarketAnomalies({ minRiskScore = 25.0, limit = 50 } = {}) {
  const { data } = await apiClient.get('/api/admin/anomalies', {
    params: {
      min_risk_score: minRiskScore,
      limit,
    },
  });
  return data;
}

/**
 * Kích hoạt backend rà soát và tính lại toàn bộ chỉ số bất thường trên thị trường
 */
export async function recalculateMarketAnomalies() {
  const { data } = await apiClient.post('/api/admin/anomalies/recalculate', null, {
    timeout: 60000,
  });
  return data;
}

/**
 * Tải xuống báo cáo danh sách tin bất thường dạng CSV (UTF-8 BOM)
 */
export async function exportMarketAnomaliesCsv({ minRiskScore = 25.0, limit = 200 } = {}) {
  const response = await apiClient.get('/api/admin/anomalies/export', {
    params: {
      min_risk_score: minRiskScore,
      limit,
    },
    responseType: 'blob',
  });
  const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `anomalies_report_${Date.now()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Quản trị viên ẩn hoặc khôi phục một tin đăng trực tiếp
 */
export async function updateAdminListingStatus(factId, isActive) {
  const { data } = await apiClient.patch(`/api/admin/listings/${factId}/status`, {
    is_active: isActive,
  });
  return data;
}
