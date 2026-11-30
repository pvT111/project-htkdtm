import { apiClient } from './apiClient';

export async function fetchUniversities() {
  const { data } = await apiClient.get('/api/map/universities');
  return data;
}

export async function geocodeLocation(q) {
  const { data } = await apiClient.get('/api/map/geocode', { params: { q } });
  return data;
}

export async function fetchNearbyAmenities(lat, lon, radiusM = 1000) {
  const { data } = await apiClient.get('/api/map/amenities', {
    params: { lat, lon, radius_m: radiusM },
  });
  return data;
}

export async function fetchRoute(fromLat, fromLon, toLat, toLon, profile = 'driving') {
  const { data } = await apiClient.get('/api/map/route', {
    params: {
      from_lat: fromLat,
      from_lon: fromLon,
      to_lat: toLat,
      to_lon: toLon,
      profile,
    },
  });
  return data;
}

export async function fetchMapListings(params = {}) {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined),
  );
  const { data } = await apiClient.get('/api/map/listings', { params: cleanParams });
  return data;
}
