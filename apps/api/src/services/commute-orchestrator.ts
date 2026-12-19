import {
  addMinutes,
  calculateWakeUpPlan,
  formatHHMM,
  fromBishkekDateTime,
  getBishkekDayOfWeek,
  optimizeHomeDeparture,
  parseHHMM,
  rankCommuteOptions,
  resolveDayPhase,
  toBishkekParts,
  type CalibrationStats,
  type CommuteSnapshotResponse,
  type CrowdingFeedbackSample,
  type Direction,
  type ScheduleDay,
} from '@headway/engine';
import type { PrismaClient } from '@prisma/client';
import type { ProviderRegistry } from '../providers/index.js';
import {
  ensureUserWithDefaults,
  mapUserSettings,
  parseSkippedVehicleKeys,
  type HydratedUser,
} from './user-service.js';

export interface SnapshotQueryOptions {
  direction?: Direction;
  targetArrivalTime?: string;
  now?: Date;
  hydrated?: HydratedUser;
}

function computeCalibrationStats(
  feedback: CrowdingFeedbackSample[],
  avgRideMin: number
): CalibrationStats {
  const totalReports = feedback.length;
  if (totalReports === 0) {
    return {
      totalReports: 0,
      freeSharePct: 0,
      bestRouteNumber: null,
      avgCommuteMin: avgRideMin,
    };
  }

  const freeCount = feedback.filter((f) => f.crowdingLevel === 'FREE').length;
  const routeScores = new Map<string, { scoreSum: number; count: number }>();

  for (const item of feedback) {
    const score = item.crowdingLevel === 'FREE' ? 100 : item.crowdingLevel === 'MODERATE' ? 55 : 15;
    const acc = routeScores.get(item.routeNumber) ?? { scoreSum: 0, count: 0 };
    acc.scoreSum += score;
    acc.count += 1;
    routeScores.set(item.routeNumber, acc);
  }

  let bestRouteNumber: string | null = null;
  let bestAvg = -1;
  for (const [route, stats] of routeScores.entries()) {
    const avg = stats.scoreSum / stats.count;
    if (avg > bestAvg) {
      bestAvg = avg;
      bestRouteNumber = route;
    }
  }

  return {
    totalReports,
    freeSharePct: Math.round((freeCount / totalReports) * 100),
    bestRouteNumber,
    avgCommuteMin: avgRideMin,
  };
}

export class CommuteOrchestrator {
  constructor(
    private readonly db: PrismaClient,
    private readonly providers: ProviderRegistry
  ) {}

  async getSnapshot(
    telegramUserId: string,
    firstName: string,
    options: SnapshotQueryOptions = {}
  ): Promise<CommuteSnapshotResponse> {
    const now = options.now ?? new Date();
    const hydrated =
      options.hydrated ?? (await ensureUserWithDefaults(this.db, telegramUserId, firstName));
    const user = mapUserSettings(hydrated.profile);

    const todayDow = getBishkekDayOfWeek(now);
    const tomorrowDate = addMinutes(now, 24 * 60);
    const tomorrowDow = getBishkekDayOfWeek(tomorrowDate);

    const todaySchedule = hydrated.schedule.find((s) => s.dayOfWeek === todayDow) ?? null;
    const tomorrowSchedule = hydrated.schedule.find((s) => s.dayOfWeek === tomorrowDow) ?? null;

    const providerCtx = {
      now,
      mode: user.providerMode,
      scenario: user.simulatorScenario,
      originCoords: { lat: user.homeLat, lng: user.homeLng },
      destCoords: { lat: user.collegeLat, lng: user.collegeLng },
    };

    // Fetch weather, traffic, historical curve, and live transport arrivals in parallel
    // so snapshot latency is bounded by the slowest single upstream call.
    const [weather, traffic, hourlyCurve, allArrivals] = await Promise.all([
      this.providers.weather.getWeather(providerCtx),
      this.providers.traffic.getTraffic(providerCtx),
      this.providers.traffic.getHourlyCurve(todayDow),
      this.providers.transport.getArrivals({
        ...providerCtx,
        stops: hydrated.stops,
      }),
    ]);

    const collegeStops = hydrated.stops.filter((s) => s.direction === 'TO_COLLEGE');
    const primaryCollegeStop = collegeStops[0] ?? hydrated.stops[0] ?? null;

    const todayWakePlan =
      todaySchedule?.isClassDay && primaryCollegeStop
        ? calculateWakeUpPlan({
            targetDate: now,
            schedule: todaySchedule,
            basePrepMin: user.basePrepMin,
            routineModules: hydrated.routines,
            stop: primaryCollegeStop,
            weather,
            forecastRideMin: traffic.forecastRideMin,
            expectedWaitMin: 5,
            delayOffsetMin: hydrated.profile.delayOffsetMin,
          })
        : null;

    const plannedLeaveMinOfDay = todayWakePlan
      ? parseHHMM(todayWakePlan.plannedLeaveTime).totalMinutes
      : null;

    const phase = resolveDayPhase({
      now,
      todaySchedule,
      tomorrowSchedule,
      plannedLeaveMinOfDay,
      tripStartedAt: hydrated.profile.tripStartedAt,
      phaseOverride: user.phaseOverride,
    });

    const direction: Direction =
      options.direction ?? (phase === 'AT_COLLEGE_EXIT' ? 'TO_HOME' : 'TO_COLLEGE');

    // Select the schedule target for wake-up calculation:
    // - one-off trip target arrival overrides schedule when explicitly requested
    // - NIGHT_PREP plans for tomorrow's first class (falling back to today if pre-morning)
    let wakeUpPlan = todayWakePlan;
    if (options.targetArrivalTime && primaryCollegeStop) {
      const syntheticSchedule: ScheduleDay = {
        id: 'one-off',
        dayOfWeek: todayDow,
        isClassDay: true,
        firstClassTime: options.targetArrivalTime,
        lastClassTime: options.targetArrivalTime,
        campusWalkMin: todaySchedule?.campusWalkMin ?? 4,
        arriveEarlyMarginMin: todaySchedule?.arriveEarlyMarginMin ?? 5,
      };
      wakeUpPlan = calculateWakeUpPlan({
        targetDate: now,
        schedule: syntheticSchedule,
        basePrepMin: user.basePrepMin,
        routineModules: hydrated.routines,
        stop: primaryCollegeStop,
        weather,
        forecastRideMin: traffic.forecastRideMin,
        expectedWaitMin: 5,
        delayOffsetMin: hydrated.profile.delayOffsetMin,
      });
    } else if (phase === 'NIGHT_PREP' && primaryCollegeStop) {
      const parts = toBishkekParts(now);
      const useTomorrow = parts.minutesOfDay >= 12 * 60;
      const targetSched = useTomorrow
        ? (tomorrowSchedule?.isClassDay ? tomorrowSchedule : todaySchedule)
        : (todaySchedule?.isClassDay ? todaySchedule : tomorrowSchedule);
      if (targetSched?.isClassDay) {
        wakeUpPlan = calculateWakeUpPlan({
          targetDate: useTomorrow ? tomorrowDate : now,
          schedule: targetSched,
          basePrepMin: user.basePrepMin,
          routineModules: hydrated.routines,
          stop: primaryCollegeStop,
          weather,
          forecastRideMin: traffic.forecastRideMin,
          expectedWaitMin: 5,
          delayOffsetMin: 0,
        });
      }
    }

    const directionStops = hydrated.stops.filter((s) => s.direction === direction);
    const activeStopIds = new Set(
      (directionStops.length > 0 ? directionStops : hydrated.stops).map((s) => s.id)
    );
    const arrivals = allArrivals.filter((a) => activeStopIds.has(a.stopId));

    const skippedVehicleKeys = parseSkippedVehicleKeys(hydrated.profile.skippedVehicleKeys);

    const ranking = rankCommuteOptions({
      now,
      direction,
      stops: hydrated.stops,
      arrivals,
      weather,
      traffic,
      schedule: todaySchedule,
      feedback: hydrated.feedback,
      safetyMarginMin: user.safetyMarginMin,
      delayOffsetMin: hydrated.profile.delayOffsetMin,
      skippedVehicleKeys,
      collegeCoords: { lat: user.collegeLat, lng: user.collegeLng },
      homeCoords: { lat: user.homeLat, lng: user.homeLng },
    });

    // When previewing EVENING_PEAK outside actual rush hours, anchor the
    // departure chart at 17:30 Bishkek so peak trade-offs remain demonstrable.
    const nowParts = toBishkekParts(now);
    const optimizerAnchor =
      user.simulatorScenario === 'EVENING_PEAK' && (nowParts.hour < 16 || nowParts.hour > 19)
        ? fromBishkekDateTime(nowParts.year, nowParts.month, nowParts.day, 17, 30)
        : now;

    const departureOptimizer = optimizeHomeDeparture({
      now: optimizerAnchor,
      currentTraffic: traffic,
      hourlyTrafficCurve: hourlyCurve,
      baseFreeFlowRideMin: 18,
      weather,
    });

    const calibrationStats = computeCalibrationStats(
      hydrated.feedback,
      Math.round(ranking.bestOption?.doorToDoorMin ?? traffic.forecastRideMin + 9)
    );

    const trackedRoutes = new Set(
      hydrated.stops.flatMap((s) => s.routeNumbers.map((r) => r.trim()))
    );
    const liveVehicles =
      this.providers.transport.getLiveVehicles?.(trackedRoutes, hydrated.stops, user.providerMode) ??
      [];

    return {
      generatedAt: now.toISOString(),
      bishkekTime: formatHHMM(now),
      phase,
      direction,
      delayOffsetMin: hydrated.profile.delayOffsetMin,
      alarmLocked: hydrated.profile.alarmLocked,
      tripStartedAt: hydrated.profile.tripStartedAt?.toISOString() ?? null,
      user,
      activeSchedule: todaySchedule,
      tomorrowSchedule,
      routineModules: hydrated.routines,
      stops: hydrated.stops,
      schedule: hydrated.schedule,
      weather,
      traffic,
      wakeUpPlan,
      bestOption: ranking.bestOption,
      alternatives: ranking.alternatives,
      rankedStops: ranking.rankedStops,
      liveVehicles,
      departureOptimizer,
      yandexGoUrl: ranking.yandexGoUrl,
      providerHealth: {
        mode: user.providerMode,
        weather: this.providers.weather.status(),
        transport: this.providers.transport.status(),
        traffic: this.providers.traffic.status(),
      },
      calibrationStats,
      recentFeedback: hydrated.feedback.slice(0, 12),
    };
  }
}
