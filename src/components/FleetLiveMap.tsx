import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Navigation, MapPin, Truck, UserCheck, AlertTriangle } from 'lucide-react';
import type { CheckInRecord, ClientSite, DriverRoute } from '../types';

interface FleetLiveMapProps {
  apiKey: string;
  sites: ClientSite[];
  checkIns: CheckInRecord[];
  routes: DriverRoute[];
  selectedRouteId: string;
  playbackIndex: number | null;
  heightClass?: string;
}

function RoutePolylineLayer({
  selectedRoute,
  playbackIndex,
  onPlannedSummary,
}: {
  selectedRoute: DriverRoute | undefined;
  playbackIndex: number | null;
  onPlannedSummary: (summary: { distanceKm: number; durationMin: number } | null) => void;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const routesLib = useMapsLibrary('routes');
  const actualPolylineRef = useRef<google.maps.Polyline | null>(null);
  const plannedPolylinesRef = useRef<google.maps.Polyline[]>([]);

  // Render recorded full-day GPS breadcrumb trail
  useEffect(() => {
    if (!map || !mapsLib || !selectedRoute) return;

    if (actualPolylineRef.current) {
      actualPolylineRef.current.setMap(null);
      actualPolylineRef.current = null;
    }

    const visibleCrumbs =
      playbackIndex !== null
        ? selectedRoute.breadcrumbs.slice(0, Math.max(1, playbackIndex + 1))
        : selectedRoute.breadcrumbs;

    if (visibleCrumbs.length >= 2) {
      const polyline = new mapsLib.Polyline({
        path: visibleCrumbs.map((b) => ({ lat: b.lat, lng: b.lng })),
        geodesic: true,
        strokeColor: '#7C4D1E',
        strokeOpacity: 0.95,
        strokeWeight: 4,
      });
      polyline.setMap(map);
      actualPolylineRef.current = polyline;
    }

    return () => {
      if (actualPolylineRef.current) {
        actualPolylineRef.current.setMap(null);
        actualPolylineRef.current = null;
      }
    };
  }, [map, mapsLib, selectedRoute, playbackIndex]);

  // Compute planned road route using modern Route.computeRoutes (never DirectionsService)
  useEffect(() => {
    if (!map || !routesLib || !selectedRoute || selectedRoute.stops.length < 2) {
      onPlannedSummary(null);
      return;
    }

    plannedPolylinesRef.current.forEach((p) => p.setMap(null));
    plannedPolylinesRef.current = [];

    const originStop = selectedRoute.stops[0];
    const destStop = selectedRoute.stops[selectedRoute.stops.length - 1];
    const intermediates = selectedRoute.stops
      .slice(1, -1)
      .map((s) => ({ location: { lat: s.lat, lng: s.lng } }));

    let cancelled = false;
    const request: Record<string, unknown> = {
      origin: { lat: originStop.lat, lng: originStop.lng },
      destination: { lat: destStop.lat, lng: destStop.lng },
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    };
    if (intermediates.length > 0) {
      request.intermediates = intermediates;
    }

    const RouteCls = (routesLib as unknown as { Route?: { computeRoutes?: (req: unknown) => Promise<{ routes?: unknown[] }> } }).Route;
    if (!RouteCls?.computeRoutes) {
      return;
    }

    RouteCls.computeRoutes(request)
      .then((res) => {
        if (cancelled) return;
        const primaryRoute = res?.routes?.[0] as
          | {
              createPolylines?: () => google.maps.Polyline[];
              viewport?: google.maps.LatLngBounds;
              distanceMeters?: number;
              durationMillis?: number;
            }
          | undefined;

        if (!primaryRoute) return;

        if (primaryRoute.createPolylines) {
          const lines = primaryRoute.createPolylines();
          lines.forEach((line) => {
            line.setOptions({
              strokeColor: '#94A3B8',
              strokeOpacity: 0.55,
              strokeWeight: 5,
            });
            line.setMap(map);
          });
          plannedPolylinesRef.current = lines;
        }

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        onPlannedSummary({
          distanceKm: Number(((primaryRoute.distanceMeters ?? 0) / 1000).toFixed(1)),
          durationMin: Math.round((primaryRoute.durationMillis ?? 0) / 60000),
        });
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('QuotaExceededError') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      });

    return () => {
      cancelled = true;
      plannedPolylinesRef.current.forEach((p) => p.setMap(null));
      plannedPolylinesRef.current = [];
    };
  }, [map, routesLib, selectedRoute?.id]);

  return null;
}

function SiteMarker({
  site,
  selected,
  onSelect,
}: {
  site: ClientSite;
  selected: boolean;
  onSelect: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: site.lat, lng: site.lng }}
        onClick={onSelect}
        title={site.name}
      >
        <Pin background="#1C1917" borderColor="#7C4D1E" glyphColor="#FAF9F7" scale={0.95} />
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onSelect} maxWidth={260}>
          <div className="p-1 text-xs text-[#1C1917]">
            <p className="font-semibold">{site.name}</p>
            <p className="text-[#57504A] mt-0.5">{site.address}</p>
            <p className="text-[#6E655E] mt-1">
              {site.clientName} · Geofence {site.geofenceRadiusM}m
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function CheckInMarker({
  record,
  selected,
  onSelect,
}: {
  record: CheckInRecord;
  selected: boolean;
  onSelect: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: record.lat, lng: record.lng }}
        onClick={onSelect}
        title={`${record.staffName} — ${record.siteName}`}
      >
        <div
          className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border shadow-sm ${
            record.verifiedOnSite
              ? 'bg-emerald-700 text-white border-emerald-900'
              : 'bg-red-700 text-white border-red-900'
          }`}
        >
          {record.verifiedOnSite ? (
            <UserCheck className="w-3 h-3" />
          ) : (
            <AlertTriangle className="w-3 h-3" />
          )}
          <span className="whitespace-nowrap">{record.staffName.split(' ')[0]}</span>
        </div>
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onSelect} maxWidth={250}>
          <div className="p-1 text-xs text-[#1C1917]">
            <p className="font-semibold">{record.staffName}</p>
            <p className="text-[#57504A]">{record.siteName}</p>
            <p className="mt-1 font-mono text-[11px]">
              {record.verifiedOnSite ? 'Verified On-Site' : 'Location Alert'} · {record.distanceMeters}m
              from pin
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function LiveVehicleMarker({
  route,
  playbackIndex,
  selected,
  onSelect,
}: {
  route: DriverRoute;
  playbackIndex: number | null;
  selected: boolean;
  onSelect: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const idx =
    playbackIndex !== null
      ? Math.min(playbackIndex, Math.max(0, route.breadcrumbs.length - 1))
      : Math.max(0, route.breadcrumbs.length - 1);
  const current = route.breadcrumbs[idx];
  if (!current) return null;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: current.lat, lng: current.lng }}
        onClick={onSelect}
        title={`${route.driverName} (${route.vehiclePlate})`}
      >
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#7C4D1E] text-white border-2 border-white shadow-md text-xs font-semibold">
          <Truck className="w-3.5 h-3.5" />
          <span className="whitespace-nowrap">{route.vehiclePlate}</span>
        </div>
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onSelect} maxWidth={260}>
          <div className="p-1 text-xs text-[#1C1917]">
            <p className="font-semibold">
              {route.driverName} · {route.vehiclePlate}
            </p>
            <p className="text-[#57504A]">{route.vehicleModel}</p>
            <p className="mt-1 font-mono text-[11px]">
              Speed: {current.speedKmh} km/h · Total: {route.totalKm} km
            </p>
            {current.stopLabel && <p className="text-[#7C4D1E] mt-0.5">{current.stopLabel}</p>}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function FleetLiveMap({
  apiKey,
  sites,
  checkIns,
  routes,
  selectedRouteId,
  playbackIndex,
  heightClass = 'h-[460px]',
}: FleetLiveMapProps) {
  const [selectedMarkerKey, setSelectedMarkerKey] = useState<string | null>(null);
  const [plannedSummary, setPlannedSummary] = useState<{
    distanceKm: number;
    durationMin: number;
  } | null>(null);

  const selectedRoute = routes.find((r) => r.id === selectedRouteId) || routes[0];
  const latestCheckInsMap: Record<string, CheckInRecord> = {};
  for (const c of checkIns) {
    if (!latestCheckInsMap[c.staffId]) {
      latestCheckInsMap[c.staffId] = c;
    }
  }
  const latestCheckIns = Object.values(latestCheckInsMap);

  const defaultCenter = sites[0]
    ? { lat: sites[0].lat, lng: sites[0].lng }
    : { lat: 30.2672, lng: -97.7431 };

  if (!apiKey) {
    return (
      <div
        className={`${heightClass} w-full rounded-xl border border-[#E5E0DA] bg-[#F5F2ED] flex flex-col items-center justify-center p-6 text-center`}
      >
        <MapPin className="w-8 h-8 text-[#7C4D1E] mb-3" />
        <p className="text-sm font-semibold text-[#1C1917]">Google Maps API Key Not Loaded</p>
        <p className="text-xs text-[#6E655E] max-w-md mt-1">
          Configure <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span> in Secrets to render
          the live interactive fleet and geofence map.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#57504A]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#1C1917]" />
            <span>Client Sites ({sites.length})</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
            <span>Verified Check-Ins</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Truck className="w-3.5 h-3.5 text-[#7C4D1E]" />
            <span>Active Fleet Trail</span>
          </span>
        </div>
        {plannedSummary && (
          <div className="flex items-center gap-2 font-mono text-xs text-[#1C1917]">
            <Navigation className="w-3.5 h-3.5 text-[#7C4D1E]" />
            <span>
              Planned Loop: {plannedSummary.distanceKm} km · {plannedSummary.durationMin} min
            </span>
          </div>
        )}
      </div>

      <div className={`${heightClass} w-full rounded-xl overflow-hidden border border-[#E5E0DA]`}>
        <APIProvider apiKey={apiKey} libraries={['marker', 'routes', 'maps']} language="en" region="US">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={defaultCenter}
            defaultZoom={11}
            gestureHandling="greedy"
            disableDefaultUI={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            {sites.map((site) => (
              <SiteMarker
                key={site.id}
                site={site}
                selected={selectedMarkerKey === `site:${site.id}`}
                onSelect={() =>
                  setSelectedMarkerKey((prev) =>
                    prev === `site:${site.id}` ? null : `site:${site.id}`
                  )
                }
              />
            ))}

            {latestCheckIns.map((rec) => (
              <CheckInMarker
                key={rec.id}
                record={rec}
                selected={selectedMarkerKey === `chk:${rec.id}`}
                onSelect={() =>
                  setSelectedMarkerKey((prev) =>
                    prev === `chk:${rec.id}` ? null : `chk:${rec.id}`
                  )
                }
              />
            ))}

            {routes.map((route) => (
              <LiveVehicleMarker
                key={route.id}
                route={route}
                playbackIndex={selectedRoute?.id === route.id ? playbackIndex : null}
                selected={selectedMarkerKey === `rte:${route.id}`}
                onSelect={() =>
                  setSelectedMarkerKey((prev) =>
                    prev === `rte:${route.id}` ? null : `rte:${route.id}`
                  )
                }
              />
            ))}

            <RoutePolylineLayer
              selectedRoute={selectedRoute}
              playbackIndex={playbackIndex}
              onPlannedSummary={setPlannedSummary}
            />
          </GoogleMap>
        </APIProvider>
      </div>
    </div>
  );
}
