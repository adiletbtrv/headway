import type { BusArrival, SimulatorScenario, StopConfig } from '@headway/engine';
import type { ITransportProvider, ProviderStatusInfo, TransportContext } from '../types.js';

interface RouteCycleSpec {
  cycleMin: number;
  phaseOffsetMin: number;
  leadGapMin: number;
  trailingDeltaMin: number;
  trailingGapMin: number;
}

function getScenarioProfile(scenario: SimulatorScenario): {
  etaStretch: number;
  leadGapBoost: number;
  trailingGap: number;
} {
  switch (scenario) {
    case 'SNOW_TRAFFIC_JAM':
      return { etaStretch: 1.22, leadGapBoost: 2.0, trailingGap: 3.1 };
    case 'EVENING_PEAK':
      return { etaStretch: 1.15, leadGapBoost: 1.5, trailingGap: 2.9 };
    case 'NORMAL_MORNING':
      return { etaStretch: 0.95, leadGapBoost: -2.0, trailingGap: 3.3 };
    case 'BUS_BUNCHING':
    default:
      return { etaStretch: 1.0, leadGapBoost: 0, trailingGap: 2.4 };
  }
}

function buildRouteSpecs(routes: string[], stopIdx: number): Map<string, RouteCycleSpec> {
  const map = new Map<string, RouteCycleSpec>();
  routes.forEach((route, idx) => {
    map.set(route, {
      cycleMin: 16 + ((idx * 3 + stopIdx * 2) % 7),
      phaseOffsetMin: (idx * 4.5 + stopIdx * 3.2) % 14,
      leadGapMin: idx === 0 ? 14.5 : idx === 1 ? 11.2 : 8.4,
      trailingDeltaMin: 2.6,
      trailingGapMin: 2.4,
    });
  });
  return map;
}

export class BishkekSimulatorAdapter implements ITransportProvider {
  private lastUpdatedAt = new Date().toISOString();

  async getArrivals(ctx: TransportContext): Promise<BusArrival[]> {
    const profile = getScenarioProfile(ctx.scenario);
    const nowMin = ctx.now.getTime() / 60_000;
    const arrivals: BusArrival[] = [];

    ctx.stops.forEach((stop: StopConfig, stopIdx: number) => {
      const routes = stop.routeNumbers;
      if (routes.length === 0) return;

      // Keep the primary stop's bunching pair deterministic and catchable so the
      // trailing-bus advantage is always observable in live polling.
      if (stopIdx === 0 && routes.length >= 2) {
        const leadRoute = routes.includes('42') ? '42' : routes[1]!;
        const trailRoute = routes.includes('38') ? '38' : routes[0]!;
        const thirdRoute = routes.find((r) => r !== leadRoute && r !== trailRoute);

        const cyclePos = ((nowMin % 4) + 4) % 4;
        const baseLeadEta = Math.max(
          stop.walkFromHomeMin + 2.5,
          Math.round((11.5 - cyclePos * 0.8) * profile.etaStretch * 10) / 10
        );
        const trailEta = Math.round((baseLeadEta + 2.5) * 10) / 10;

        arrivals.push({
          vehicleKey: `${stop.id}-${leadRoute}-lead`,
          routeNumber: leadRoute,
          stopId: stop.id,
          direction: stop.direction,
          etaMinutes: baseLeadEta,
          headwayGapMin: Math.max(8, Math.round((14.5 + profile.leadGapBoost) * 10) / 10),
          isTrailingInBunch: false,
          source: 'simulator',
        });

        arrivals.push({
          vehicleKey: `${stop.id}-${trailRoute}-trail`,
          routeNumber: trailRoute,
          stopId: stop.id,
          direction: stop.direction,
          etaMinutes: trailEta,
          headwayGapMin: profile.trailingGap,
          isTrailingInBunch: true,
          source: 'simulator',
        });

        // Follow-up wave so +10/+15m delay shifts and Plan B skips have catchable options.
        arrivals.push({
          vehicleKey: `${stop.id}-${trailRoute}-next`,
          routeNumber: trailRoute,
          stopId: stop.id,
          direction: stop.direction,
          etaMinutes: Math.round((trailEta + 14) * 10) / 10,
          headwayGapMin: 6.5,
          isTrailingInBunch: false,
          source: 'simulator',
        });

        arrivals.push({
          vehicleKey: `${stop.id}-${leadRoute}-next`,
          routeNumber: leadRoute,
          stopId: stop.id,
          direction: stop.direction,
          etaMinutes: Math.round((baseLeadEta + 19) * 10) / 10,
          headwayGapMin: 9.0,
          isTrailingInBunch: false,
          source: 'simulator',
        });

        if (thirdRoute) {
          arrivals.push({
            vehicleKey: `${stop.id}-${thirdRoute}-wave1`,
            routeNumber: thirdRoute,
            stopId: stop.id,
            direction: stop.direction,
            etaMinutes: Math.round((baseLeadEta + 5.5) * 10) / 10,
            headwayGapMin: 7.8,
            isTrailingInBunch: false,
            source: 'simulator',
          });
        }
        return;
      }

      const specs = buildRouteSpecs(routes, stopIdx);
      for (const route of routes) {
        const spec = specs.get(route)!;
        const elapsed = ((nowMin + spec.phaseOffsetMin) % spec.cycleMin + spec.cycleMin) % spec.cycleMin;
        const firstEta = Math.max(
          2.0,
          Math.round((spec.cycleMin - elapsed) * profile.etaStretch * 10) / 10
        );
        const secondEta = Math.round((firstEta + spec.cycleMin * 0.75) * 10) / 10;

        arrivals.push({
          vehicleKey: `${stop.id}-${route}-a`,
          routeNumber: route,
          stopId: stop.id,
          direction: stop.direction,
          etaMinutes: firstEta,
          headwayGapMin: Math.max(3.0, Math.round((spec.leadGapMin + profile.leadGapBoost) * 10) / 10),
          isTrailingInBunch: false,
          source: 'simulator',
        });

        arrivals.push({
          vehicleKey: `${stop.id}-${route}-b`,
          routeNumber: route,
          stopId: stop.id,
          direction: stop.direction,
          etaMinutes: secondEta,
          headwayGapMin: Math.round((spec.trailingGapMin + 2.8) * 10) / 10,
          isTrailingInBunch: false,
          source: 'simulator',
        });
      }
    });

    this.lastUpdatedAt = ctx.now.toISOString();
    return arrivals;
  }

  status(): ProviderStatusInfo {
    return {
      source: 'simulator',
      configured: true,
      circuitState: 'CLOSED',
      lastUpdatedAt: this.lastUpdatedAt,
    };
  }
}
