import { describe, expect, it } from 'vitest';
import {
  calculateWakeUpPlan,
  evaluateCatchStatus,
  formatHHMM,
  fromBishkekDateTime,
  optimizeHomeDeparture,
  predictCrowding,
  rankCommuteOptions,
  resolveDayPhase,
  type BusArrival,
  type CrowdingFeedbackSample,
  type RoutineModule,
  type ScheduleDay,
  type StopConfig,
  type TrafficSnapshot,
  type WeatherSnapshot,
} from '../index.js';

const baseWeather: WeatherSnapshot = {
  tempC: 12,
  precipitationMm: 0,
  windKmh: 8,
  isSnowOrIce: false,
  condition: 'CLEAR',
  descriptionRu: 'Ясно',
  source: 'simulator',
  updatedAt: '2026-03-10T01:00:00.000Z',
};

const snowWeather: WeatherSnapshot = {
  tempC: -6,
  precipitationMm: 1.8,
  windKmh: 16,
  isSnowOrIce: true,
  condition: 'SNOW',
  descriptionRu: 'Снег и гололёд',
  source: 'live',
  updatedAt: '2026-03-10T01:00:00.000Z',
};

const baseTraffic: TrafficSnapshot = {
  index: 5,
  trend: 'STABLE',
  forecastRideMin: 28,
  source: 'simulator',
  updatedAt: '2026-03-10T01:00:00.000Z',
};

const sampleRoutines: RoutineModule[] = [
  { id: 'r1', key: 'shower', title: 'Душ', durationMin: 12, isEnabled: true, sortOrder: 1 },
  { id: 'r2', key: 'hair_wash', title: 'Голова', durationMin: 15, isEnabled: false, sortOrder: 2 },
  { id: 'r3', key: 'breakfast', title: 'Завтрак', durationMin: 15, isEnabled: true, sortOrder: 3 },
];

const sampleStops: StopConfig[] = [
  {
    id: 'stop-akhunbaeva',
    name: 'Ахунбаева / Советская',
    lat: 42.8427,
    lng: 74.6097,
    walkFromHomeMin: 5,
    walkFromCollegeMin: 4,
    routeNumbers: ['38', '42', '100'],
    direction: 'TO_COLLEGE',
  },
  {
    id: 'stop-med',
    name: 'Медакадемия',
    lat: 42.8439,
    lng: 74.6021,
    walkFromHomeMin: 8,
    walkFromCollegeMin: 5,
    routeNumbers: ['7', '38'],
    direction: 'TO_COLLEGE',
  },
];

const tuesdaySchedule: ScheduleDay = {
  id: 'sched-tue',
  dayOfWeek: 2,
  isClassDay: true,
  firstClassTime: '08:30',
  lastClassTime: '16:10',
  campusWalkMin: 4,
  arriveEarlyMarginMin: 8,
};

describe('time helpers & DayPhase resolution (Asia/Bishkek UTC+6)', () => {
  it('resolves all 5 day phases accurately in Bishkek time', () => {
    const tuesdaySchedules: ScheduleDay[] = [
      tuesdaySchedule,
      {
        id: 'sched-wed',
        dayOfWeek: 3,
        isClassDay: true,
        firstClassTime: '08:30',
        lastClassTime: '15:30',
        campusWalkMin: 4,
        arriveEarlyMarginMin: 8,
      },
      {
        id: 'sched-sun',
        dayOfWeek: 0,
        isClassDay: false,
        firstClassTime: '08:30',
        lastClassTime: '15:30',
        campusWalkMin: 4,
        arriveEarlyMarginMin: 8,
      },
    ];

    // 22:30 Tuesday (UTC 16:30) -> NIGHT_PREP for Wednesday class
    const night = fromBishkekDateTime(2026, 3, 10, 22, 30);
    expect(
      resolveDayPhase({
        now: night,
        todaySchedule: tuesdaySchedules[0]!,
        tomorrowSchedule: tuesdaySchedules[1]!,
        plannedLeaveMinOfDay: 7 * 60 + 40,
        tripStartedAt: null,
      })
    ).toBe('NIGHT_PREP');

    // 07:15 Tuesday (UTC 01:15) -> MORNING_COUNTDOWN (within 90m before 07:40 leave)
    const morning = fromBishkekDateTime(2026, 3, 10, 7, 15);
    expect(
      resolveDayPhase({
        now: morning,
        todaySchedule: tuesdaySchedules[0]!,
        tomorrowSchedule: tuesdaySchedules[1]!,
        plannedLeaveMinOfDay: 7 * 60 + 40,
        tripStartedAt: null,
      })
    ).toBe('MORNING_COUNTDOWN');

    // Active trip -> ON_THE_WAY
    expect(
      resolveDayPhase({
        now: morning,
        todaySchedule: tuesdaySchedules[0]!,
        tomorrowSchedule: tuesdaySchedules[1]!,
        plannedLeaveMinOfDay: 7 * 60 + 40,
        tripStartedAt: morning,
      })
    ).toBe('ON_THE_WAY');

    // 15:50 Tuesday -> AT_COLLEGE_EXIT
    const collegeExit = fromBishkekDateTime(2026, 3, 10, 15, 50);
    expect(
      resolveDayPhase({
        now: collegeExit,
        todaySchedule: tuesdaySchedules[0]!,
        tomorrowSchedule: tuesdaySchedules[1]!,
        plannedLeaveMinOfDay: 7 * 60 + 40,
        tripStartedAt: null,
      })
    ).toBe('AT_COLLEGE_EXIT');

    // Sunday afternoon with no class today and Monday off in this subset -> DAY_OFF
    const sundayAfternoon = fromBishkekDateTime(2026, 3, 8, 13, 0);
    expect(
      resolveDayPhase({
        now: sundayAfternoon,
        todaySchedule: tuesdaySchedules[2]!,
        tomorrowSchedule: { ...tuesdaySchedules[2]!, dayOfWeek: 1 },
        plannedLeaveMinOfDay: null,
        tripStartedAt: null,
      })
    ).toBe('DAY_OFF');
  });
});

describe('reverse wake-up calculator', () => {
  it('computes exact alarm and leave times for standard morning', () => {
    // 2026-03-10 06:30 Bishkek
    const targetDate = fromBishkekDateTime(2026, 3, 10, 0, 0);
    const plan = calculateWakeUpPlan({
      targetDate,
      schedule: tuesdaySchedule,
      basePrepMin: 18,
      routineModules: sampleRoutines,
      stop: sampleStops[0]!,
      weather: baseWeather,
      forecastRideMin: 28,
      expectedWaitMin: 5,
    });

    // Class 08:30 - campus 4 - early 8 - ride 28 - weather 0 - wait 5 - walk 5 = 07:40
    // Prep = 18 + (12 + 15) = 45 -> Alarm = 06:55
    expect(plan.weatherBufferMin).toBe(0);
    expect(plan.adjustedWalkMin).toBe(5);
    expect(plan.prepTotalMin).toBe(45);
    expect(plan.plannedLeaveTime).toBe('07:40');
    expect(plan.alarmTime).toBe('06:55');
    expect(plan.breakdown.reduce((sum, item) => sum + item.minutes, 0)).toBe(
      45 + 5 + 5 + 28 + 4 + 8
    );
  });

  it('adds snow/ice weather buffer (+13m) and 1.25x walk factor', () => {
    const targetDate = fromBishkekDateTime(2026, 3, 10, 0, 0);
    const plan = calculateWakeUpPlan({
      targetDate,
      schedule: tuesdaySchedule,
      basePrepMin: 18,
      routineModules: sampleRoutines,
      stop: sampleStops[0]!, // 5m * 1.25 = ceil(6.25) = 7m
      weather: snowWeather,
      forecastRideMin: 30,
      expectedWaitMin: 5,
    });

    expect(plan.weatherBufferMin).toBe(13);
    expect(plan.adjustedWalkMin).toBe(7);
    // 08:30 - 4 - 8 - 30 - 13 - 5 - 7 = 07:23
    expect(plan.plannedLeaveTime).toBe('07:23');
    // 07:23 - 45 = 06:38
    expect(plan.alarmTime).toBe('06:38');
  });

  it('evaluates catch status thresholds accurately', () => {
    expect(evaluateCatchStatus(2.0)).toEqual({ liveLeaveInMin: 2, catchStatus: 'CATCHABLE' });
    expect(evaluateCatchStatus(0)).toEqual({ liveLeaveInMin: 0, catchStatus: 'CATCHABLE' });
    expect(evaluateCatchStatus(-1.0)).toEqual({ liveLeaveInMin: -1, catchStatus: 'SPRINT_RISK' });
    expect(evaluateCatchStatus(-1.5)).toEqual({ liveLeaveInMin: -1.5, catchStatus: 'SPRINT_RISK' });
    expect(evaluateCatchStatus(-1.6)).toEqual({ liveLeaveInMin: -1.6, catchStatus: 'MISSED' });
  });
});

describe('crowding predictor & composite stop/bus scoring', () => {
  it('models bus bunching headway gap and recency-weighted feedback', () => {
    const morningPeak = fromBishkekDateTime(2026, 3, 10, 7, 50);

    const trailingFree = predictCrowding({
      headwayGapMin: 2.5,
      routeNumber: '38',
      stopId: 'stop-akhunbaeva',
      now: morningPeak,
      weather: baseWeather,
      feedback: [],
    });

    const leadPacked = predictCrowding({
      headwayGapMin: 14.0,
      routeNumber: '42',
      stopId: 'stop-akhunbaeva',
      now: morningPeak,
      weather: baseWeather,
      feedback: [],
    });

    expect(trailingFree.crowdingLevel).toBe('FREE');
    expect(trailingFree.crowdingScore).toBeLessThanOrEqual(38);
    expect(leadPacked.crowdingLevel).toBe('PACKED');
    expect(leadPacked.crowdingScore).toBeGreaterThanOrEqual(71);

    // Recency weighting: recent FREE report outweighs stale PACKED report
    const feedback: CrowdingFeedbackSample[] = [
      {
        id: 'f-old',
        routeNumber: '7',
        stopId: 'stop-med',
        dayOfWeek: 2,
        timeBucket30: 15,
        crowdingLevel: 'PACKED',
        recordedAt: new Date(morningPeak.getTime() - 45 * 86_400_000).toISOString(),
      },
      {
        id: 'f-new',
        routeNumber: '7',
        stopId: 'stop-med',
        dayOfWeek: 2,
        timeBucket30: 15,
        crowdingLevel: 'FREE',
        recordedAt: new Date(morningPeak.getTime() - 1 * 86_400_000).toISOString(),
      },
    ];

    const unknownHeadway = predictCrowding({
      headwayGapMin: null,
      routeNumber: '7',
      stopId: 'stop-med',
      now: morningPeak,
      weather: baseWeather,
      feedback,
    });
    expect(unknownHeadway.crowdingLevel).toBe('MODERATE');
  });

  it('picks trailing free bus #38 over crowded lead bus #42 and explains in Russian', () => {
    const now = fromBishkekDateTime(2026, 3, 10, 7, 36);
    const arrivals: BusArrival[] = [
      {
        vehicleKey: '42-lead',
        routeNumber: '42',
        stopId: 'stop-akhunbaeva',
        direction: 'TO_COLLEGE',
        etaMinutes: 8,
        headwayGapMin: 14.5,
        isTrailingInBunch: false,
        source: 'simulator',
      },
      {
        vehicleKey: '38-trail',
        routeNumber: '38',
        stopId: 'stop-akhunbaeva',
        direction: 'TO_COLLEGE',
        etaMinutes: 10,
        headwayGapMin: 2.4,
        isTrailingInBunch: true,
        source: 'simulator',
      },
    ];

    const result = rankCommuteOptions({
      now,
      direction: 'TO_COLLEGE',
      stops: sampleStops,
      arrivals,
      weather: baseWeather,
      traffic: baseTraffic,
      schedule: tuesdaySchedule,
      feedback: [],
      safetyMarginMin: 2,
      collegeCoords: { lat: 42.8759, lng: 74.5998 },
      homeCoords: { lat: 42.8388, lng: 74.611 },
    });

    expect(result.bestOption?.routeNumber).toBe('38');
    expect(result.bestOption?.reasonCode).toBe('TRAILING_FREE_BUS');
    expect(result.bestOption?.reasonText).toMatch(/№42|№38/);
    expect(result.bestOption?.yandexGoUrl).toContain('42.8759');
  });

  it('handles +10 min running-late shift and skipped bus Plan B fallback', () => {
    const now = fromBishkekDateTime(2026, 3, 10, 7, 50);
    const arrivals: BusArrival[] = [
      {
        vehicleKey: '42-soon',
        routeNumber: '42',
        stopId: 'stop-akhunbaeva',
        direction: 'TO_COLLEGE',
        etaMinutes: 8,
        headwayGapMin: 12,
        isTrailingInBunch: false,
        source: 'simulator',
      },
      {
        vehicleKey: '38-next',
        routeNumber: '38',
        stopId: 'stop-akhunbaeva',
        direction: 'TO_COLLEGE',
        etaMinutes: 22,
        headwayGapMin: 3.0,
        isTrailingInBunch: true,
        source: 'simulator',
      },
    ];

    // With +10m delay, 42-soon (ETA 8m) cannot be caught (walk 5 + safety 2 + delay 10 = 17m needed)
    const delayed = rankCommuteOptions({
      now,
      direction: 'TO_COLLEGE',
      stops: sampleStops,
      arrivals,
      weather: baseWeather,
      traffic: baseTraffic,
      schedule: tuesdaySchedule,
      feedback: [],
      safetyMarginMin: 2,
      delayOffsetMin: 10,
      collegeCoords: { lat: 42.8759, lng: 74.5998 },
      homeCoords: { lat: 42.8388, lng: 74.611 },
    });

    expect(delayed.bestOption?.vehicleKey).toBe('38-next');
    expect(delayed.bestOption?.isLate).toBe(true);
    expect(delayed.bestOption?.lateByMin).toBeGreaterThan(0);

    // Skipping 42-soon explicitly yields 38-next as Plan B
    const planB = rankCommuteOptions({
      now,
      direction: 'TO_COLLEGE',
      stops: sampleStops,
      arrivals,
      weather: baseWeather,
      traffic: baseTraffic,
      schedule: tuesdaySchedule,
      feedback: [],
      safetyMarginMin: 2,
      skippedVehicleKeys: ['42-soon'],
      collegeCoords: { lat: 42.8759, lng: 74.5998 },
      homeCoords: { lat: 42.8388, lng: 74.611 },
    });

    expect(planB.bestOption?.vehicleKey).toBe('38-next');
  });
});

describe('post-class departure window optimizer', () => {
  it('recommends waiting during evening rush hour when ride savings justify delay', () => {
    const peakEvening = fromBishkekDateTime(2026, 3, 10, 17, 45);
    const hourlyCurve: Record<number, number> = {
      17: 8.8,
      18: 8.6,
      19: 5.2,
      20: 3.6,
      21: 2.8,
    };

    const result = optimizeHomeDeparture({
      now: peakEvening,
      currentTraffic: { ...baseTraffic, index: 9, forecastRideMin: 48 },
      hourlyTrafficCurve: hourlyCurve,
      baseFreeFlowRideMin: 20,
      weather: baseWeather,
    });

    expect(result.slots).toHaveLength(11);
    expect(result.waitTradeoffWorthIt).toBe(true);
    expect(result.recommendedOffsetMin).toBeGreaterThan(0);
    expect(result.minutesSaved).toBeGreaterThanOrEqual(10);
    expect(result.verdictText.length).toBeGreaterThan(10);
  });

  it('recommends leaving immediately when traffic is already light', () => {
    const quietAfternoon = fromBishkekDateTime(2026, 3, 10, 14, 0);
    const hourlyCurve: Record<number, number> = {
      14: 3.5,
      15: 4.2,
      16: 5.5,
      17: 8.5,
    };

    const result = optimizeHomeDeparture({
      now: quietAfternoon,
      currentTraffic: { ...baseTraffic, index: 3, forecastRideMin: 22 },
      hourlyTrafficCurve: hourlyCurve,
      baseFreeFlowRideMin: 18,
      weather: baseWeather,
    });

    expect(result.recommendedOffsetMin).toBe(0);
    expect(result.waitTradeoffWorthIt).toBe(false);
    expect(formatHHMM(quietAfternoon)).toBe('14:00');
  });
});
