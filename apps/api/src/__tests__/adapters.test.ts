import type { StopConfig } from '@headway/engine';
import { describe, expect, it } from 'vitest';
import {
  computeBusRideMinutesFromOsrm,
  parseTwoGisJamScore,
} from '../providers/traffic/twogis-traffic.js';
import {
  parseEmeriaRoutesCatalog,
  parseTwoGisLiveDevices,
  projectLiveVehiclesToStopArrivals,
} from '../providers/transport/menin-shaarym.js';

describe('live Bishkek telemetry parsers (captured fixtures)', () => {
  it('parses e-meria.kg/getRoutesNumbersList catalog cleanly', () => {
    const fixture = {
      success: true,
      result: [
        { id: 30, route_number: '38', status: 1, populated_area_id: 1, type: 1, type_transport: 2 },
        { id: 701, route_number: '2', status: 1, populated_area_id: 1, type: 1, type_transport: 1 },
        { id: 53, route_number: '106', status: 1, populated_area_id: 1, type: 1, type_transport: 3 },
        { id: 425, route_number: '12', status: 1, populated_area_id: 1, type: 2, type_transport: 2 },
        { id: 999, route_number: '99', status: 0, populated_area_id: 1, type: 1, type_transport: 2 },
      ],
    };

    const routes = parseEmeriaRoutesCatalog(fixture);
    expect(routes).toHaveLength(4);
    expect(routes.find((r) => r.routeNumber === '2')?.transportType).toBe('ELECTROBUS');
    expect(routes.find((r) => r.routeNumber === '106')?.transportType).toBe('MINIBUS');
    expect(routes.find((r) => r.routeNumber === '12')?.isSuburban).toBe(true);
    expect(routes.find((r) => r.routeNumber === '99')).toBeUndefined();
  });

  it('parses 2GIS jam.api.2gis.com/scores and scales OSRM duration', () => {
    const jamFixture = {
      projects: [{ name: 'bishkek', score: 4, fetch_radius: 5000 }],
    };
    const score = parseTwoGisJamScore(jamFixture);
    expect(score).toBe(4);

    // 419s free-flow car (~7m) -> bus free-flow ~11.5m -> index 4 (~1.4x) -> ~16m
    const rideAt4 = computeBusRideMinutesFromOsrm(419.4, 4);
    const rideAt9 = computeBusRideMinutesFromOsrm(419.4, 9);
    expect(rideAt4).toBeGreaterThanOrEqual(14);
    expect(rideAt9).toBeGreaterThan(rideAt4);
  });

  it('projects live 2GIS GPS buses with bearing filtering and computes real headway gaps', () => {
    const stop: StopConfig = {
      id: 'stop-akhunbaeva',
      name: 'Ахунбаева / Советская',
      lat: 42.8427,
      lng: 74.6097,
      walkFromHomeMin: 5,
      walkFromCollegeMin: 4,
      routeNumbers: ['10', '12'],
      direction: 'TO_COLLEGE',
    };

    const etaFixture = {
      devices: [
        // Bus 10 west of stop heading East (azimuth 90) -> approaching
        {
          device_id: 'dev-10-lead',
          route_name: '10',
          direction_id: 'd1',
          azimuth: 90,
          geometries: [{ points: [{ x: 74.595, y: 42.8427 }] }],
          speeds: [{ speed: 5.5 }],
        },
        // Second Bus 10 slightly behind first -> trailing in bunch
        {
          device_id: 'dev-10-trail',
          route_name: '10',
          direction_id: 'd1',
          azimuth: 92,
          geometries: [{ points: [{ x: 74.588, y: 42.8427 }] }],
          speeds: [{ speed: 5.5 }],
        },
        // Bus 10 west of stop heading West (azimuth 270) -> moving away, must be filtered out
        {
          device_id: 'dev-10-away',
          route_name: '10',
          direction_id: 'd2',
          azimuth: 270,
          geometries: [{ points: [{ x: 74.595, y: 42.8427 }] }],
          speeds: [{ speed: 6.0 }],
        },
      ],
    };

    const devices = parseTwoGisLiveDevices(etaFixture);
    expect(devices).toHaveLength(3);

    const arrivals = projectLiveVehiclesToStopArrivals(devices, [stop]);
    expect(arrivals).toHaveLength(2);
    expect(arrivals[0]!.vehicleKey).toContain('dev-10-lead');
    expect(arrivals[1]!.vehicleKey).toContain('dev-10-trail');
    expect(arrivals[1]!.headwayGapMin).not.toBeNull();
    expect(arrivals[1]!.isTrailingInBunch).toBe(true);
  });
});
