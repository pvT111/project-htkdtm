import { useQuery } from '@tanstack/react-query';
import { List, Map as MapIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LeafletMapCanvas } from '../components/map/LeafletMapCanvas';
import { MapFilterBar } from '../components/map/MapFilterBar';
import { MapListingPanel } from '../components/map/MapListingPanel';
import { RouteAndAmenitiesPanel } from '../components/map/RouteAndAmenitiesPanel';
import {
  fetchMapListings,
  fetchNearbyAmenities,
  fetchRoute,
  fetchUniversities,
  geocodeLocation,
} from '../services/mapService';

const DEFAULT_TARGET = {
  lat: 21.0076,
  lon: 105.8247,
  label: 'Đại học Thủy Lợi (TLU)',
};

export function MapPage() {
  const [searchParams] = useSearchParams();
  const initialLat = searchParams.get('lat');
  const initialLon = searchParams.get('lon');
  const initialRadius = searchParams.get('radius');
  const initialListingId = searchParams.get('listingId');

  const [selectedUniversityId, setSelectedUniversityId] = useState(
    initialLat && initialLon ? '' : 'dai-hoc-thuy-loi-tlu',
  );
  const [targetLocation, setTargetLocation] = useState(
    initialLat && initialLon
      ? {
          lat: Number(initialLat),
          lon: Number(initialLon),
          label: searchParams.get('label') || 'Vị trí đã chọn',
        }
      : DEFAULT_TARGET,
  );
  const [radiusKm, setRadiusKm] = useState(initialRadius ? Number(initialRadius) : 5);
  const [propertyType, setPropertyType] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  // Lớp hiển thị bản đồ
  const [showCluster, setShowCluster] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showAmenities, setShowAmenities] = useState(true);
  const [showUniversities, setShowUniversities] = useState(true);
  const [pickMode, setPickMode] = useState(false);
  const [mobileTab, setMobileTab] = useState('split'); // 'list' | 'map' | 'split'

  // Trạng thái đồng bộ Split View
  const [selectedListingId, setSelectedListingId] = useState(initialListingId || null);
  const [hoveredListingId, setHoveredListingId] = useState(null);

  // Trạng thái Geocode / OSRM Route / OSM Amenities
  const [geocoding, setGeocoding] = useState(false);
  const [geocodeError, setGeocodeError] = useState('');
  const [routeProfile, setRouteProfile] = useState('driving');
  const [routeTargetListing, setRouteTargetListing] = useState(null);
  const [routeData, setRouteData] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [amenitiesCenter, setAmenitiesCenter] = useState(targetLocation);

  const { data: universities = [] } = useQuery({
    queryKey: ['map-universities'],
    queryFn: fetchUniversities,
    staleTime: 1000 * 60 * 30,
  });

  const { data: mapData, isLoading: listingsLoading } = useQuery({
    queryKey: [
      'map-listings',
      targetLocation?.lat,
      targetLocation?.lon,
      radiusKm,
      propertyType,
      maxPrice,
    ],
    queryFn: () =>
      fetchMapListings({
        lat: radiusKm ? targetLocation?.lat : undefined,
        lon: radiusKm ? targetLocation?.lon : undefined,
        radius_km: radiusKm || undefined,
        property_type: propertyType || undefined,
        max_price: maxPrice || undefined,
        sort_by: radiusKm ? 'distance_asc' : 'newest',
        limit: 250,
      }),
  });

  const listings = mapData?.items || [];
  const heatmapPoints = mapData?.heatmap_points || [];

  const { data: amenitiesData, isLoading: amenitiesLoading } = useQuery({
    queryKey: ['map-amenities', amenitiesCenter?.lat, amenitiesCenter?.lon],
    queryFn: () => fetchNearbyAmenities(amenitiesCenter.lat, amenitiesCenter.lon, 1000),
    enabled: Boolean(showAmenities && amenitiesCenter?.lat && amenitiesCenter?.lon),
    staleTime: 1000 * 60 * 10,
  });

  const selectedListing = useMemo(
    () => listings.find((l) => l.fact_id === selectedListingId) || routeTargetListing || null,
    [listings, selectedListingId, routeTargetListing],
  );

  // Tính lại đường đi mỗi khi đổi phương tiện hoặc phòng đích
  useEffect(() => {
    if (!routeTargetListing || !targetLocation?.lat || !targetLocation?.lon) return;
    let cancelled = false;
    setRouteLoading(true);
    fetchRoute(
      routeTargetListing.latitude,
      routeTargetListing.longitude,
      targetLocation.lat,
      targetLocation.lon,
      routeProfile,
    )
      .then((res) => {
        if (!cancelled) setRouteData(res);
      })
      .catch(() => {
        if (!cancelled) setRouteData(null);
      })
      .finally(() => {
        if (!cancelled) setRouteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routeTargetListing, targetLocation, routeProfile]);

  const handleSelectUniversity = useCallback(
    (uniId) => {
      setSelectedUniversityId(uniId);
      setGeocodeError('');
      if (!uniId) return;
      const found = universities.find((u) => u.id === uniId);
      if (found) {
        const next = { lat: found.lat, lon: found.lon, label: found.name };
        setTargetLocation(next);
        setAmenitiesCenter(next);
        setRouteData(null);
      }
    },
    [universities],
  );

  const handleSearchAddress = useCallback(async (query) => {
    setGeocoding(true);
    setGeocodeError('');
    try {
      const res = await geocodeLocation(query);
      if (res.found && res.lat != null && res.lon != null) {
        setSelectedUniversityId('');
        const next = { lat: res.lat, lon: res.lon, label: res.display_name || query };
        setTargetLocation(next);
        setAmenitiesCenter(next);
        setRouteData(null);
      } else {
        setGeocodeError(`Không tìm thấy địa điểm "${query}" trong khu vực Hà Nội.`);
      }
    } catch {
      setGeocodeError('Không thể kết nối dịch vụ định vị địa điểm.');
    } finally {
      setGeocoding(false);
    }
  }, []);

  const handlePickLocation = useCallback((loc) => {
    setSelectedUniversityId('');
    setPickMode(false);
    setGeocodeError('');
    setTargetLocation(loc);
    setAmenitiesCenter(loc);
    setRouteData(null);
  }, []);

  const handleSelectListing = useCallback((item) => {
    setSelectedListingId(item.fact_id);
  }, []);

  const handleCalculateRoute = useCallback((item) => {
    setSelectedListingId(item.fact_id);
    setRouteTargetListing(item);
  }, []);

  const handleInspectAmenities = useCallback((item) => {
    setSelectedListingId(item.fact_id);
    setShowAmenities(true);
    setAmenitiesCenter({
      lat: item.latitude,
      lon: item.longitude,
      label: item.title,
    });
  }, []);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#134E4A]">Bản đồ & Phân tích vị trí</h1>
          <p className="mt-0.5 text-sm text-[#475569]">
            Trực quan hóa phòng trọ Hà Nội với Leaflet, tìm theo bán kính trường học, Heatmap giá thuê, tiện ích OSM và chỉ đường OSRM.
          </p>
        </div>

        {/* Chuyển chế độ xem trên màn hình nhỏ */}
        <div className="flex items-center gap-1 rounded-xl border border-teal-200 bg-white p-1 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileTab('list')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              mobileTab === 'list' ? 'bg-[#0F766E] text-white' : 'text-[#475569]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            Danh sách ({mapData?.total ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('map')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              mobileTab === 'map' || mobileTab === 'split' ? 'bg-[#0F766E] text-white' : 'text-[#475569]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            Bản đồ
          </button>
        </div>
      </header>

      <MapFilterBar
        universities={universities}
        selectedUniversityId={selectedUniversityId}
        onSelectUniversity={handleSelectUniversity}
        onSearchAddress={handleSearchAddress}
        geocoding={geocoding}
        pickMode={pickMode}
        onTogglePickMode={() => setPickMode((prev) => !prev)}
        radiusKm={radiusKm}
        onChangeRadius={setRadiusKm}
        propertyType={propertyType}
        onChangePropertyType={setPropertyType}
        maxPrice={maxPrice}
        onChangeMaxPrice={setMaxPrice}
        showCluster={showCluster}
        onToggleCluster={() => setShowCluster((prev) => !prev)}
        showHeatmap={showHeatmap}
        onToggleHeatmap={() => setShowHeatmap((prev) => !prev)}
        showAmenities={showAmenities}
        onToggleAmenities={() => setShowAmenities((prev) => !prev)}
        showUniversities={showUniversities}
        onToggleUniversities={() => setShowUniversities((prev) => !prev)}
        targetLocation={targetLocation}
      />

      {geocodeError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          {geocodeError}
        </div>
      )}

      {/* Giao diện Split View đồng bộ Danh sách <-> Bản đồ */}
      <section className="grid gap-4 lg:grid-cols-12">
        <div
          className={`h-[560px] overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-xs lg:col-span-5 ${
            mobileTab === 'map' ? 'hidden lg:block' : 'block'
          }`}
        >
          <MapListingPanel
            listings={listings}
            total={mapData?.total ?? 0}
            loading={listingsLoading}
            selectedListingId={selectedListingId}
            hoveredListingId={hoveredListingId}
            onSelectListing={handleSelectListing}
            onHoverListing={setHoveredListingId}
            onCalculateRoute={handleCalculateRoute}
            onInspectAmenities={handleInspectAmenities}
          />
        </div>

        <div
          className={`h-[560px] lg:col-span-7 ${
            mobileTab === 'list' ? 'hidden lg:block' : 'block'
          }`}
        >
          <LeafletMapCanvas
            listings={listings}
            heatmapPoints={heatmapPoints}
            universities={universities}
            targetLocation={targetLocation}
            radiusKm={radiusKm}
            selectedListingId={selectedListingId}
            hoveredListingId={hoveredListingId}
            showCluster={showCluster}
            showHeatmap={showHeatmap}
            showAmenities={showAmenities}
            showUniversities={showUniversities}
            pickMode={pickMode}
            amenities={amenitiesData?.items || []}
            routeData={routeData}
            onSelectListing={handleSelectListing}
            onHoverListing={setHoveredListingId}
            onPickLocation={handlePickLocation}
            onSelectUniversity={(uni) => handleSelectUniversity(uni.id)}
          />
        </div>
      </section>

      <RouteAndAmenitiesPanel
        selectedListing={selectedListing}
        targetLocation={targetLocation}
        routeData={routeData}
        routeLoading={routeLoading}
        routeProfile={routeProfile}
        onChangeProfile={setRouteProfile}
        amenitiesData={amenitiesData}
        amenitiesLoading={amenitiesLoading}
        amenitiesCenterLabel={amenitiesCenter?.label}
      />
    </div>
  );
}
