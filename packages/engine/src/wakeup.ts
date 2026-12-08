import type {
  CatchStatus,
  RoutineModule,
  ScheduleDay,
  StopConfig,
  TimeBudgetItem,
  WakeUpPlan,
  WeatherSnapshot,
} from './schemas.js';
import { addMinutes, formatHHMM, fromBishkekDateTime, parseHHMM, toBishkekParts } from './time.js';

export function computeWeatherBuffer(weather: WeatherSnapshot): {
  weatherBufferMin: number;
  walkFactor: number;
} {
  const rainOrSnowExtra = weather.precipitationMm > 0.2 ? 8 : 0;
  const freezeOrIceExtra = weather.isSnowOrIce || weather.tempC <= -5 ? 5 : 0;
  const weatherBufferMin = rainOrSnowExtra + freezeOrIceExtra;

  const walkFactor = weather.isSnowOrIce
    ? 1.25
    : weather.precipitationMm > 0.2
      ? 1.15
      : 1.0;

  return { weatherBufferMin, walkFactor };
}

export function computeAdjustedWalkMinutes(baseWalkMin: number, weather: WeatherSnapshot): number {
  const { walkFactor } = computeWeatherBuffer(weather);
  return Math.max(1, Math.ceil(baseWalkMin * walkFactor));
}

export interface CalculateWakeUpPlanInput {
  targetDate: Date;
  schedule: ScheduleDay;
  basePrepMin: number;
  routineModules: RoutineModule[];
  stop: StopConfig;
  weather: WeatherSnapshot;
  forecastRideMin: number;
  expectedWaitMin?: number;
  delayOffsetMin?: number;
}

export function calculateWakeUpPlan(input: CalculateWakeUpPlanInput): WakeUpPlan {
  const expectedWaitMin = input.expectedWaitMin ?? 5;
  const delayOffsetMin = input.delayOffsetMin ?? 0;

  const { weatherBufferMin } = computeWeatherBuffer(input.weather);
  const adjustedWalkMin = computeAdjustedWalkMinutes(input.stop.walkFromHomeMin, input.weather);

  const enabledModules = input.routineModules.filter((m) => m.isEnabled);
  const modulesDurationMin = enabledModules.reduce((acc, m) => acc + m.durationMin, 0);
  const prepTotalMin = input.basePrepMin + modulesDurationMin;

  const parts = toBishkekParts(input.targetDate);
  const classParsed = parseHHMM(input.schedule.firstClassTime);
  const classDateTime = fromBishkekDateTime(
    parts.year,
    parts.month,
    parts.day,
    classParsed.hour,
    classParsed.minute
  );

  const totalDoorToDoorMin =
    adjustedWalkMin +
    expectedWaitMin +
    input.forecastRideMin +
    weatherBufferMin +
    input.schedule.campusWalkMin +
    input.schedule.arriveEarlyMarginMin;

  const plannedLeaveDateTime = addMinutes(classDateTime, -totalDoorToDoorMin + delayOffsetMin);
  const alarmDateTime = addMinutes(plannedLeaveDateTime, -prepTotalMin);

  const breakdown: TimeBudgetItem[] = [
    { key: 'prep', labelRu: 'Сборы и рутина', minutes: prepTotalMin, kind: 'prep' },
    { key: 'walk', labelRu: 'Пешком до остановки', minutes: adjustedWalkMin, kind: 'walk' },
    { key: 'wait', labelRu: 'Ожидание на остановке', minutes: expectedWaitMin, kind: 'wait' },
    { key: 'ride', labelRu: 'Поездка в автобусе', minutes: input.forecastRideMin, kind: 'ride' },
    ...(weatherBufferMin > 0
      ? [{ key: 'weather', labelRu: 'Погодный буфер', minutes: weatherBufferMin, kind: 'buffer' as const }]
      : []),
    { key: 'campus', labelRu: 'До аудитории', minutes: input.schedule.campusWalkMin, kind: 'walk' },
    ...(input.schedule.arriveEarlyMarginMin > 0
      ? [
          {
            key: 'margin',
            labelRu: 'Запас до пары',
            minutes: input.schedule.arriveEarlyMarginMin,
            kind: 'margin' as const,
          },
        ]
      : []),
  ];

  return {
    targetClassTime: input.schedule.firstClassTime,
    alarmTime: formatHHMM(alarmDateTime),
    alarmDateTimeIso: alarmDateTime.toISOString(),
    plannedLeaveTime: formatHHMM(plannedLeaveDateTime),
    plannedLeaveDateTimeIso: plannedLeaveDateTime.toISOString(),
    prepTotalMin,
    adjustedWalkMin,
    weatherBufferMin,
    expectedWaitMin,
    forecastRideMin: input.forecastRideMin,
    campusWalkMin: input.schedule.campusWalkMin,
    arriveEarlyMarginMin: input.schedule.arriveEarlyMarginMin,
    totalDoorToDoorMin,
    breakdown,
  };
}

export function evaluateCatchStatus(liveLeaveInMin: number): {
  liveLeaveInMin: number;
  catchStatus: CatchStatus;
} {
  const rounded = Math.round(liveLeaveInMin * 10) / 10;
  if (rounded >= 0) {
    return { liveLeaveInMin: rounded, catchStatus: 'CATCHABLE' };
  }
  if (rounded >= -1.5) {
    return { liveLeaveInMin: rounded, catchStatus: 'SPRINT_RISK' };
  }
  return { liveLeaveInMin: rounded, catchStatus: 'MISSED' };
}
