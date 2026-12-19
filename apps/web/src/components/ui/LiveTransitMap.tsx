import type { CommuteSnapshotResponse, LiveMapVehicle } from '@headway/engine';
import L from 'leaflet';
import { memo, useEffect, useRef } from 'react';

export interface MapFocusPoint {
  lat: number;
  lng: number;
  zoom?: number;
  nonce: number;
}

interface LiveTransitMapProps {
  snapshot: CommuteSnapshotResponse;
  routeFilter?: string | null;
  showAllBuses?: boolean;
  selectedVehicleId?: string | null;
  onSelectVehicle?: (vehicle: LiveMapVehicle) => void;
  focusPoint?: MapFocusPoint | null;
  compact?: boolean;
  className?: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function createPlaceIcon(label: string, accent: 'home' | 'college', compact = false): L.DivIcon {
  const isCollege = accent === 'college';
  const bg = isCollege ? '#F5A623' : '#FFFFFF';
  const fg = '#000000';
  const glyph = isCollege
    ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 2 3 3 6 3s6-1 6-3v-5"/></svg>'
    : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
  const shortLabel = compact && label.length > 14 ? `${label.slice(0, 12)}…` : label;

  return L.divIcon({
    className: 'headway-place-marker',
    html: `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;transform:translate(-50%,-100%);white-space:nowrap;">
      <span style="background:rgba(14,14,17,0.92);color:#fff;font-size:10px;font-weight:600;padding:2px 7px;border-radius:9999px;border:1px solid rgba(255,255,255,0.14);box-shadow:0 2px 10px rgba(0,0,0,0.65);">${escapeHtml(shortLabel)}</span>
      <div style="width:28px;height:28px;border-radius:9999px;background:${bg};color:${fg};display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,0,0,0.65);border:2px solid rgba(0,0,0,0.65);">${glyph}</div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createStopIcon(name: string, isRecommended: boolean): L.DivIcon {
  const dotBg = isRecommended ? '#F5A623' : '#1E1F24';
  const ring = isRecommended ? '0 0 0 4px rgba(245,166,35,0.28)' : '0 2px 8px rgba(0,0,0,0.6)';
  const border = isRecommended ? '#000' : 'rgba(255,255,255,0.45)';
  return L.divIcon({
    className: 'headway-stop-marker',
    html: `<div style="display:flex;align-items:center;gap:5px;transform:translate(-7px,-7px);white-space:nowrap;">
      <div style="width:14px;height:14px;border-radius:9999px;background:${dotBg};border:2px solid ${border};box-shadow:${ring};"></div>
      ${
        isRecommended
          ? `<span style="background:rgba(20,20,24,0.92);color:#F5A623;font-size:10px;font-weight:600;padding:2px 6px;border-radius:8px;border:1px solid rgba(245,166,35,0.35);">${escapeHtml(name)}</span>`
          : ''
      }
    </div>`,
    iconSize: [14, 14],
    iconAnchor: [0, 0],
  });
}

function createBusIcon(vehicle: LiveMapVehicle, isSelected: boolean): L.DivIcon {
  const bg = isSelected
    ? '#FFFFFF'
    : vehicle.isTrackedRoute
      ? '#F5A623'
      : 'rgba(34,36,42,0.92)';
  const fg = isSelected || vehicle.isTrackedRoute ? '#000000' : '#D1D1D6';
  const border = isSelected
    ? '2px solid #F5A623'
    : vehicle.isTrackedRoute
      ? '1.5px solid rgba(0,0,0,0.75)'
      : '1px solid rgba(255,255,255,0.16)';
  const scale = isSelected ? 'scale(1.12)' : 'scale(1)';
  const arrowColor = isSelected || vehicle.isTrackedRoute ? '#000000' : '#8E8E93';

  return L.divIcon({
    className: 'headway-bus-marker',
    html: `<div style="transform:translate(-50%,-50%) ${scale};display:inline-flex;align-items:center;gap:3px;background:${bg};color:${fg};border:${border};border-radius:9999px;padding:3px 7px;font-size:11px;font-weight:700;font-variant-numeric:tabular-nums;box-shadow:0 4px 12px rgba(0,0,0,0.65);white-space:nowrap;cursor:pointer;">
      <span>${escapeHtml(vehicle.routeNumber)}</span>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="${arrowColor}" style="transform:rotate(${vehicle.azimuth}deg);flex-shrink:0;"><path d="M12 2L19 21L12 17L5 21L12 2Z"/></svg>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export const LiveTransitMap = memo(function LiveTransitMap({
  snapshot,
  routeFilter = null,
  showAllBuses = false,
  selectedVehicleId = null,
  onSelectVehicle,
  focusPoint = null,
  compact = false,
  className = '',
}: LiveTransitMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef(false);
  const onSelectRef = useRef(onSelectVehicle);
  onSelectRef.current = onSelectVehicle;

  // Initialize Leaflet instance once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [snapshot.user.homeLat, snapshot.user.homeLng],
      zoom: compact ? 13 : 13,
      zoomControl: false,
      attributionControl: !compact,
      dragging: !compact,
      scrollWheelZoom: !compact,
      doubleClickZoom: !compact,
      touchZoom: !compact,
      boxZoom: false,
      keyboard: !compact,
    });

    map.attributionControl?.setPrefix(false);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      fittedRef.current = false;
    };
  }, [compact]);

  // Render markers, walking path, and live bus positions whenever snapshot or filter changes.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const { user, stops, bestOption, direction } = snapshot;
    const origin: [number, number] =
      direction === 'TO_COLLEGE'
        ? [user.homeLat, user.homeLng]
        : [user.collegeLat, user.collegeLng];
    const bestStop = stops.find((s) => s.id === bestOption?.stopId) ?? stops[0] ?? null;

    // Subtle corridor line Home -> College and dotted walking line to recommended stop.
    L.polyline(
      [
        [user.homeLat, user.homeLng],
        [user.collegeLat, user.collegeLng],
      ],
      {
        color: 'rgba(255,255,255,0.14)',
        weight: 2,
        dashArray: '4 6',
      }
    ).addTo(layer);

    if (bestStop) {
      L.polyline([origin, [bestStop.lat, bestStop.lng]], {
        color: '#F5A623',
        weight: 2.5,
        dashArray: '5 5',
        opacity: 0.85,
      }).addTo(layer);
    }

    // Home & College pins.
    L.marker([user.homeLat, user.homeLng], {
      icon: createPlaceIcon('Дом', 'home', compact),
      zIndexOffset: 200,
    }).addTo(layer);

    L.marker([user.collegeLat, user.collegeLng], {
      icon: createPlaceIcon(user.collegeName, 'college', compact),
      zIndexOffset: 200,
    }).addTo(layer);

    // Configured stop markers.
    const activeStops = stops.filter((s) => s.direction === direction);
    for (const stop of activeStops.length > 0 ? activeStops : stops) {
      const isRec = stop.id === bestOption?.stopId;
      L.marker([stop.lat, stop.lng], {
        icon: createStopIcon(stop.name, isRec),
        zIndexOffset: isRec ? 300 : 120,
      }).addTo(layer);
    }

    // Live buses filtered by user preference (auto-falls back to all live buses when 0 tracked buses are active late at night).
    const allLive = snapshot.liveVehicles ?? [];
    const hasTracked = allLive.some((v) => v.isTrackedRoute);
    const vehicles = allLive.filter((v) => {
      if (routeFilter) return v.routeNumber === routeFilter;
      if (showAllBuses || !hasTracked) return true;
      return v.isTrackedRoute;
    });

    for (const veh of vehicles) {
      const isSelected = veh.id === selectedVehicleId;
      const marker = L.marker([veh.lat, veh.lng], {
        icon: createBusIcon(veh, isSelected),
        zIndexOffset: isSelected ? 600 : veh.isTrackedRoute ? 450 : 100,
      }).addTo(layer);

      if (!compact) {
        marker.on('click', () => {
          onSelectRef.current?.(veh);
        });
      }
    }

    // Fit map bounds once on initial load so both Home, College, and active stops are framed cleanly.
    if (!fittedRef.current) {
      const bounds = L.latLngBounds([
        [user.homeLat, user.homeLng],
        [user.collegeLat, user.collegeLng],
      ]);
      if (bestStop) bounds.extend([bestStop.lat, bestStop.lng]);
      map.fitBounds(bounds, {
        padding: compact ? [42, 42] : [56, 56],
        maxZoom: compact ? 13 : 14,
        animate: false,
      });
      fittedRef.current = true;
    }
  }, [snapshot, routeFilter, showAllBuses, selectedVehicleId, compact]);

  // Smooth pan when user taps "Дом", "Колледж", or a bus in the list.
  useEffect(() => {
    if (!focusPoint || !mapRef.current) return;
    mapRef.current.flyTo([focusPoint.lat, focusPoint.lng], focusPoint.zoom ?? 15, {
      duration: 0.45,
    });
  }, [focusPoint]);

  return (
    <div
      ref={containerRef}
      className={`headway-dark-map w-full h-full bg-[#0B0C0F] ${className}`}
      aria-label="Живая карта транспорта Бишкека"
    />
  );
});
