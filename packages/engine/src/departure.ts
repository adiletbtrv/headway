import { scoreToCrowdingLevel } from './crowding.js';
import type {
  DepartureOptimizationResult,
  DepartureSlot,
  TrafficSnapshot,
  WeatherSnapshot,
} from './schemas.js';
import { addMinutes, formatHHMM, toBishkekParts } from './time.js';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const DEFAULT_BISHKEK_HOURLY_TRAFFIC: Record<number, number> = {
  0: 1.5,
  1: 1.2,
  2: 1.1,
  3: 1.1,
  4: 1.2,
  5: 1.8,
  6: 3.1,
  7: 6.4,
  8: 8.6,
  9: 6.8,
  10: 5.1,
  11: 4.8,
  12: 5.4,
  13: 5.6,
  14: 5.2,
  15: 5.5,
  16: 6.4,
  17: 8.4,
  18: 8.9,
  19: 6.6,
  20: 4.2,
  21: 3.0,
  22: 2.3,
  23: 1.8,
};

function interpolateHourlyTraffic(
  curve: Record<number, number>,
  hour: number,
  minute: number
): number {
  const current = curve[hour] ?? DEFAULT_BISHKEK_HOURLY_TRAFFIC[hour] ?? 5.0;
  const nextHour = (hour + 1) % 24;
  const next = curve[nextHour] ?? DEFAULT_BISHKEK_HOURLY_TRAFFIC[nextHour] ?? 5.0;
  const fraction = minute / 60;
  return current + (next - current) * fraction;
}

export interface OptimizeHomeDepartureInput {
  now: Date;
  currentTraffic: TrafficSnapshot;
  hourlyTrafficCurve: Record<number, number>;
  baseFreeFlowRideMin: number;
  weather: WeatherSnapshot;
}

export function optimizeHomeDeparture(
  input: OptimizeHomeDepartureInput
): DepartureOptimizationResult {
  const nowParts = toBishkekParts(input.now);
  const histAtNow =
    input.hourlyTrafficCurve[nowParts.hour] ??
    DEFAULT_BISHKEK_HOURLY_TRAFFIC[nowParts.hour] ??
    5.0;
  const anomalyRatio = clamp(input.currentTraffic.index / Math.max(1, histAtNow), 0.6, 1.6);

  const weatherRideExtra = input.weather.isSnowOrIce
    ? 4
    : input.weather.precipitationMm > 0.2
      ? 2
      : 0;
  const effectiveBaseRide = Math.max(10, input.baseFreeFlowRideMin + weatherRideExtra);
  const minutesPerIndexUnit =
    input.currentTraffic.index > 1.5
      ? Math.max(
          0.5,
          (input.currentTraffic.forecastRideMin - effectiveBaseRide) /
            (input.currentTraffic.index - 1)
        )
      : effectiveBaseRide * 0.16;

  const weatherCrowdingBoost =
    input.weather.isSnowOrIce || input.weather.precipitationMm > 0.2 ? 10 : 0;

  const slots: DepartureSlot[] = [];

  for (let k = 0; k <= 10; k++) {
    const offsetMin = k * 15;
    const departureDate = addMinutes(input.now, offsetMin);
    const parts = toBishkekParts(departureDate);

    const predictedTrafficIndex =
      k === 0
        ? input.currentTraffic.index
        : Math.round(
            clamp(
              interpolateHourlyTraffic(input.hourlyTrafficCurve, parts.hour, parts.minute) *
                anomalyRatio,
              1,
              10
            ) * 10
          ) / 10;

    const predictedRideMin =
      k === 0
        ? input.currentTraffic.forecastRideMin
        : Math.max(
            10,
            Math.round(effectiveBaseRide + (predictedTrafficIndex - 1) * minutesPerIndexUnit)
          );

    const predictedCrowdingScore = Math.round(
      clamp(predictedTrafficIndex * 8.5 + weatherCrowdingBoost, 12, 98)
    );
    const predictedCrowdingLevel = scoreToCrowdingLevel(predictedCrowdingScore);

    const arrivalDate = addMinutes(departureDate, predictedRideMin);
    const minutesSavedVsNow = input.currentTraffic.forecastRideMin - predictedRideMin;

    slots.push({
      offsetMin,
      departureTime: formatHHMM(departureDate),
      departureIso: departureDate.toISOString(),
      predictedTrafficIndex,
      predictedRideMin,
      predictedCrowdingScore,
      predictedCrowdingLevel,
      arrivalHomeTime: formatHHMM(arrivalDate),
      minutesSavedVsNow,
      isRecommended: false,
    });
  }

  const immediateSlot = slots[0]!;
  let bestSlot = immediateSlot;
  let bestUtility = 0;

  for (const slot of slots) {
    if (slot.offsetMin === 0) continue;

    const qualifiesByTime = slot.minutesSavedVsNow >= 0.45 * slot.offsetMin && slot.minutesSavedVsNow >= 6;
    const qualifiesByCrowdingRelief =
      immediateSlot.predictedCrowdingLevel === 'PACKED' &&
      slot.predictedCrowdingLevel !== 'PACKED' &&
      slot.minutesSavedVsNow >= 8 &&
      slot.offsetMin <= 90;

    if (!qualifiesByTime && !qualifiesByCrowdingRelief) {
      continue;
    }

    const crowdingBonus =
      immediateSlot.predictedCrowdingLevel === 'PACKED' && slot.predictedCrowdingLevel !== 'PACKED'
        ? 14
        : 0;
    const freeSeatBonus = slot.predictedCrowdingLevel === 'FREE' ? 6 : 0;
    const utility =
      slot.minutesSavedVsNow * 1.8 - slot.offsetMin * 0.25 + crowdingBonus + freeSeatBonus;

    if (utility > bestUtility) {
      bestUtility = utility;
      bestSlot = slot;
    }
  }

  bestSlot.isRecommended = true;
  const waitTradeoffWorthIt = bestSlot.offsetMin > 0;

  let verdictText: string;
  if (waitTradeoffWorthIt) {
    const seatHint =
      bestSlot.predictedCrowdingLevel === 'FREE'
        ? ' и поедешь в свободном салоне'
        : immediateSlot.predictedCrowdingLevel === 'PACKED'
          ? ' и минуешь самую давку'
          : '';
    verdictText = `Задержись на ${bestSlot.offsetMin} мин (выход в ${bestSlot.departureTime}) → сэкономишь ${bestSlot.minutesSavedVsNow} мин в пробке${seatHint}.`;
  } else {
    verdictText = `Можно выходить сразу в ${bestSlot.departureTime}: пробки умеренные (${immediateSlot.predictedTrafficIndex}/10), ожидание не даст выигрыша.`;
  }

  return {
    recommendedOffsetMin: bestSlot.offsetMin,
    recommendedDepartureTime: bestSlot.departureTime,
    recommendedArrivalTime: bestSlot.arrivalHomeTime,
    minutesSaved: Math.max(0, bestSlot.minutesSavedVsNow),
    waitTradeoffWorthIt,
    verdictText,
    slots,
  };
}
