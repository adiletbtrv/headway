import L from 'leaflet';
import { memo, useEffect, useRef } from 'react';

interface PlaceMapPickerProps {
  lat: number;
  lng: number;
  accent: 'home' | 'college';
  onPick: (lat: number, lng: number) => void;
}

export const PlaceMapPicker = memo(function PlaceMapPicker({
  lat,
  lng,
  accent,
  onPick,
}: PlaceMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 15,
      zoomControl: false,
      attributionControl: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    const marker = L.circleMarker([lat, lng], {
      radius: 9,
      color: '#000000',
      weight: 2.5,
      fillColor: accent === 'college' ? '#F5A623' : '#FFFFFF',
      fillOpacity: 1,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLng = Number(e.latlng.lng.toFixed(6));
      marker.setLatLng([nextLat, nextLng]);
      onPickRef.current(nextLat, nextLng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Ensure Leaflet measures size cleanly after BottomSheet finishes opening.
    const timer = setTimeout(() => map.invalidateSize(), 220);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    markerRef.current.setLatLng([lat, lng]);
    markerRef.current.setStyle({
      fillColor: accent === 'college' ? '#F5A623' : '#FFFFFF',
    });
    mapRef.current.panTo([lat, lng], { animate: true, duration: 0.35 });
  }, [lat, lng, accent]);

  return (
    <div className="relative h-[185px] w-full rounded-2xl overflow-hidden border border-white/[0.10]">
      <div ref={containerRef} className="headway-dark-map w-full h-full" />
      <span className="pointer-events-none absolute top-2.5 left-2.5 z-[400] rounded-full bg-black/75 border border-white/15 px-2.5 py-1 text-[11px] font-medium text-white/90">
        Нажми на карту, чтобы поставить точку
      </span>
    </div>
  );
});
