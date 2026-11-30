import { apiClient } from './apiClient';

export async function fetchListings(params = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );
  const { data } = await apiClient.get('/api/listings', { params: cleanParams });
  return data;
}

export async function fetchListingDetail(factId) {
  const { data } = await apiClient.get(`/api/listings/${factId}`);
  return data;
}

export async function fetchListingRecommendations(factId, kind = 'similar', limit = 6) {
  const { data } = await apiClient.get(`/api/listings/${factId}/recommendations`, { params: { kind, limit } });
  return data;
}

export async function fetchReplacementRecommendations(listing, limit = 4) {
  try {
    return await fetchListingRecommendations(listing.fact_id, 'alternative', limit);
  } catch {
    const { data } = await apiClient.post('/api/listings/recommendations', listing, { params: { kind: 'alternative', limit } });
    return data;
  }
}

export async function fetchComparedListings(ids = []) {
  const { data } = await apiClient.get('/api/listings/compare', {
    params: { ids: ids.join(',') },
  });
  return data;
}

export async function fetchDistrictStats() {
  const { data } = await apiClient.get('/api/listings/stats/districts');
  return data;
}

export async function parseNaturalSearch(query) {
  const { data } = await apiClient.post('/api/search/natural', { query });
  return data;
}

export async function fetchSmartRecommendations(payload = {}) {
  const { data } = await apiClient.post('/api/recommendations', payload);
  return data;
}
