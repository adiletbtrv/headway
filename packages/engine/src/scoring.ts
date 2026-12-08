import { predictCrowding } from './crowding.js';
import type {
  BusArrival,
  CrowdingFeedbackSample,
  Direction,
  RankedStop,
  ReasonCode,
  ScheduleDay,
  ScoredBusOption,
  StopConfig,
  TrafficSnapshot,
  WeatherSnapshot,
} from './schemas.js';
import { addMinutes, formatHHMM, fromBishkekDateTime, parseHHMM, toBishkekParts } from './time.js';
import { computeAdjustedWalkMinutes, evaluateCatchStatus } from './wakeup.js';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function buildYandexGoUrl(
  destination: { lat: number; lng: number },
  origin?: { lat: number; lng: number }
): string {
  const params = new URLSearchParams({
    'end-lat': destination.lat.toFixed(6),
    'end-lon': destination.lng.toFixed(6),
    appmetrica_tracking_id: '1178268795219780156',
  });
  if (origin) {
    params.set('start-lat', origin.lat.toFixed(6));
    params.set('start-lon', origin.lng.toFixed(6));
  }
  return `https://3.redirect.appmetrica.yandex.com/route?${params.toString()}`;
}

export interface RankCommuteOptionsInput {
  now: Date;
  direction: Direction;
  stops: StopConfig[];
  arrivals: BusArrival[];
  weather: WeatherSnapshot;
  traffic: TrafficSnapshot;
  schedule: ScheduleDay | null;
  feedback: CrowdingFeedbackSample[];
  safetyMarginMin: number;
  delayOffsetMin?: number;
  skippedVehicleKeys?: string[];
  collegeCoords: { lat: number; lng: number };
  homeCoords: { lat: number; lng: number };
}

export interface RankCommuteResult {
  bestOption: ScoredBusOption | null;
  alternatives: ScoredBusOption[];
  rankedStops: RankedStop[];
  yandexGoUrl: string;
}

function buildReasonForWinner(
  winner: ScoredBusOption,
  allOptions: ScoredBusOption[],
  skippedCount: number
): { reasonCode: ReasonCode; reasonText: string } {
  if (skippedCount > 0) {
    return {
      reasonCode: 'PLAN_B_NEXT_BUS',
      reasonText: `План Б: следующий №${winner.routeNumber} от ост. «${winner.stopName}» через ${Math.round(winner.etaMinutes)} мин.`,
    };
  }

  const crowdedEarlier = allOptions.find(
    (opt) =>
      opt.vehicleKey !== winner.vehicleKey &&
      opt.catchStatus !== 'MISSED' &&
      opt.crowdingLevel === 'PACKED' &&
      opt.etaMinutes <= winner.etaMinutes
  );

  if (
    crowdedEarlier &&
    winner.crowdingLevel === 'FREE' &&
    winner.headwayGapMin !== null &&
    winner.headwayGapMin <= 4.0
  ) {
    const gapText =
      crowdedEarlier.headwayGapMin !== null
        ? `${Math.round(crowdedEarlier.headwayGapMin)} мин`
        : 'долго';
    return {
      reasonCode: 'TRAILING_FREE_BUS',
      reasonText: `Перед №${crowdedEarlier.routeNumber} не было машин ${gapText} — придёт битком. Берём №${winner.routeNumber} следом: он идёт вторым и будет свободным.`,
    };
  }

  if (crowdedEarlier && winner.crowdingLevel !== 'PACKED') {
    return {
      reasonCode: 'AVOID_PACKED_LEAD',
      reasonText: `№${crowdedEarlier.routeNumber} идёт переполненным, поэтому №${winner.routeNumber} с ост. «${winner.stopName}» комфортнее по посадке.`,
    };
  }

  if (winner.isLate) {
    return {
      reasonCode: 'LAST_CATCHABLE_BEFORE_CLASS',
      reasonText: `Ближайший доступный рейс — №${winner.routeNumber} (опоздание ~${winner.lateByMin} мин). Если критично успеть вовремя, рассмотрите Яндекс Go.`,
    };
  }

  if (allOptions.length <= 1) {
    return {
      reasonCode: 'ONLY_AVAILABLE_OPTION',
      reasonText: `Единственный удобный рейс сейчас — №${winner.routeNumber} через ${Math.round(winner.etaMinutes)} мин от ост. «${winner.stopName}».`,
    };
  }

  return {
    reasonCode: 'FASTEST_DOOR_TO_DOOR',
    reasonText: `Оптимально по времени и посадке: пешком ${winner.adjustedWalkMin} мин до «${winner.stopName}», автобус №${winner.routeNumber} через ${Math.round(winner.etaMinutes)} мин.`,
  };
}

export function rankCommuteOptions(input: RankCommuteOptionsInput): RankCommuteResult {
  const delayOffsetMin = input.delayOffsetMin ?? 0;
  const skipped = new Set(input.skippedVehicleKeys ?? []);
  const destinationCoords =
    input.direction === 'TO_COLLEGE' ? input.collegeCoords : input.homeCoords;
  const originCoords =
    input.direction === 'TO_COLLEGE' ? input.homeCoords : input.collegeCoords;
  const yandexGoUrl = buildYandexGoUrl(destinationCoords, originCoords);

  const directionStops = input.stops.filter((s) => s.direction === input.direction);
  const activeStops = directionStops.length > 0 ? directionStops : input.stops;

  const parts = toBishkekParts(input.now);
  const classDeadline =
    input.direction === 'TO_COLLEGE' && input.schedule?.isClassDay
      ? (() => {
          const parsed = parseHHMM(input.schedule.firstClassTime);
          return fromBishkekDateTime(parts.year, parts.month, parts.day, parsed.hour, parsed.minute);
        })()
      : null;

  const campusWalkMin =
    input.direction === 'TO_COLLEGE' ? (input.schedule?.campusWalkMin ?? 4) : 0;

  const allScored: ScoredBusOption[] = [];
  const stopMap = new Map<string, { stop: StopConfig; adjustedWalkMin: number; options: ScoredBusOption[] }>();

  for (const stop of activeStops) {
    const baseWalk =
      input.direction === 'TO_COLLEGE' ? stop.walkFromHomeMin : stop.walkFromCollegeMin;
    const adjustedWalkMin = computeAdjustedWalkMinutes(baseWalk, input.weather);
    stopMap.set(stop.id, { stop, adjustedWalkMin, options: [] });
  }

  for (const arrival of input.arrivals) {
    if (skipped.has(arrival.vehicleKey)) continue;
    const stopBucket = stopMap.get(arrival.stopId);
    if (!stopBucket) continue;

    const { stop, adjustedWalkMin } = stopBucket;
    const liveLeaveInRaw =
      arrival.etaMinutes - adjustedWalkMin - input.safetyMarginMin - delayOffsetMin;
    const { liveLeaveInMin, catchStatus } = evaluateCatchStatus(liveLeaveInRaw);

    const waitAtStopMin = Math.max(
      0,
      Math.round((arrival.etaMinutes - adjustedWalkMin - delayOffsetMin) * 10) / 10
    );

    const rideMin = input.traffic.forecastRideMin;
    const doorToDoorMin =
      Math.round((adjustedWalkMin + waitAtStopMin + rideMin + campusWalkMin) * 10) / 10;

    const predictedArrival = addMinutes(input.now, delayOffsetMin + doorToDoorMin);
    const predictedArrivalTime = formatHHMM(predictedArrival);

    let isLate = false;
    let lateByMin = 0;
    if (classDeadline) {
      const diffMin = Math.ceil((predictedArrival.getTime() - classDeadline.getTime()) / 60_000);
      if (diffMin > 0) {
        isLate = true;
        lateByMin = diffMin;
      }
    }

    const { crowdingScore, crowdingLevel } = predictCrowding({
      headwayGapMin: arrival.headwayGapMin,
      routeNumber: arrival.routeNumber,
      stopId: stop.id,
      now: input.now,
      weather: input.weather,
      feedback: input.feedback,
    });

    const crowdingPenalty = (crowdingScore / 100) * 14;
    const missRiskPenalty =
      liveLeaveInMin < 2 && liveLeaveInMin >= 0
        ? 10
        : liveLeaveInMin < 0 && liveLeaveInMin >= -1.5
          ? 90
          : liveLeaveInMin < -1.5
            ? 120
            : 0;
    const latePenalty = isLate ? lateByMin * 5 : 0;
    const multiRouteBonus = stop.routeNumbers.length >= 3 ? -2 : 0;

    const totalCost =
      Math.round(
        (doorToDoorMin + crowdingPenalty + missRiskPenalty + latePenalty + multiRouteBonus) * 10
      ) / 10;

    const rawStopScore =
      catchStatus === 'MISSED' ? clamp(65 - totalCost * 0.4, 8, 49) : clamp(118 - totalCost * 0.95, 25, 98);
    const stopScore = Math.round(rawStopScore);

    const option: ScoredBusOption = {
      vehicleKey: arrival.vehicleKey,
      routeNumber: arrival.routeNumber,
      stopId: stop.id,
      stopName: stop.name,
      etaMinutes: Math.round(arrival.etaMinutes * 10) / 10,
      headwayGapMin: arrival.headwayGapMin,
      adjustedWalkMin,
      waitAtStopMin,
      rideMin,
      campusWalkMin,
      doorToDoorMin,
      liveLeaveInMin,
      catchStatus,
      crowdingScore,
      crowdingLevel,
      predictedArrivalIso: predictedArrival.toISOString(),
      predictedArrivalTime,
      isLate,
      lateByMin,
      totalCost,
      stopScore,
      reasonCode: 'FASTEST_DOOR_TO_DOOR',
      reasonText: '',
      yandexGoUrl,
      source: arrival.source,
    };

    allScored.push(option);
    stopBucket.options.push(option);
  }

  allScored.sort((a, b) => a.totalCost - b.totalCost);

  const bestOption = allScored[0] ?? null;
  if (bestOption) {
    const reason = buildReasonForWinner(bestOption, allScored, skipped.size);
    bestOption.reasonCode = reason.reasonCode;
    bestOption.reasonText = reason.reasonText;
  }

  for (let i = 1; i < allScored.length; i++) {
    const alt = allScored[i]!;
    alt.reasonText =
      alt.catchStatus === 'MISSED'
        ? `Рейс №${alt.routeNumber} уже не успеть перехватить с этой остановки.`
        : `Альтернатива: №${alt.routeNumber} через ${Math.round(alt.etaMinutes)} мин, в пути ~${Math.round(alt.doorToDoorMin)} мин.`;
  }

  const rankedStops: RankedStop[] = Array.from(stopMap.values())
    .map((entry) => {
      entry.options.sort((a, b) => a.totalCost - b.totalCost);
      const bestForStop = entry.options[0] ?? null;
      return {
        stop: entry.stop,
        score: bestForStop ? bestForStop.stopScore : 20,
        adjustedWalkMin: entry.adjustedWalkMin,
        bestOption: bestForStop,
        arrivals: entry.options,
      };
    })
    .sort((a, b) => b.score - a.score);

  return {
    bestOption,
    alternatives: allScored.slice(1, 6),
    rankedStops,
    yandexGoUrl,
  };
}
