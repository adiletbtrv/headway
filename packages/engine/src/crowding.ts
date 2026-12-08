import type { CrowdingFeedbackSample, CrowdingLevel, WeatherSnapshot } from './schemas.js';
import { getBishkekDayOfWeek, getTimeBucket30, toBishkekParts } from './time.js';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function scoreToCrowdingLevel(score: number): CrowdingLevel {
  if (score <= 38) return 'FREE';
  if (score <= 70) return 'MODERATE';
  return 'PACKED';
}

export function feedbackLevelToScore(level: CrowdingLevel): number {
  switch (level) {
    case 'FREE':
      return 20;
    case 'MODERATE':
      return 55;
    case 'PACKED':
      return 90;
  }
}

export function computeHeadwaySignal(headwayGapMin: number | null): number {
  if (headwayGapMin === null) return 55;
  if (headwayGapMin <= 3.5) return 15;
  if (headwayGapMin >= 12.0) return 90;
  const ratio = (headwayGapMin - 3.5) / (12.0 - 3.5);
  return 15 + ratio * (90 - 15);
}

export function computeHistoricalSignal(
  feedback: CrowdingFeedbackSample[],
  routeNumber: string,
  stopId: string,
  now: Date
): number {
  const dayOfWeek = getBishkekDayOfWeek(now);
  const currentBucket = getTimeBucket30(now);
  const nowMs = now.getTime();
  const halfLifeDays = 14;

  let weightedSum = 0;
  let totalWeight = 0;

  for (const sample of feedback) {
    if (sample.routeNumber !== routeNumber || sample.stopId !== stopId) continue;

    const bucketDiff = Math.abs(sample.timeBucket30 - currentBucket);
    const sameDay = sample.dayOfWeek === dayOfWeek;
    if (bucketDiff > 2) continue;

    const ageDays = Math.max(0, (nowMs - Date.parse(sample.recordedAt)) / 86_400_000);
    const recencyWeight = Math.exp((-Math.LN2 * ageDays) / halfLifeDays);
    const contextWeight = (sameDay ? 1.0 : 0.6) * (bucketDiff === 0 ? 1.0 : 0.65);
    const weight = recencyWeight * contextWeight;

    weightedSum += feedbackLevelToScore(sample.crowdingLevel) * weight;
    totalWeight += weight;
  }

  if (totalWeight <= 0) return 50;
  return weightedSum / totalWeight;
}

export function computePeakWeatherSignal(now: Date, weather: WeatherSnapshot): number {
  const { minutesOfDay } = toBishkekParts(now);

  // Bishkek morning and evening transit peaks: 07:30-09:00 and 17:15-19:15.
  const isMorningPeak = minutesOfDay >= 7 * 60 + 30 && minutesOfDay <= 9 * 60;
  const isEveningPeak = minutesOfDay >= 17 * 60 + 15 && minutesOfDay <= 19 * 60 + 15;
  const isShoulder =
    (minutesOfDay >= 7 * 60 && minutesOfDay < 7 * 60 + 30) ||
    (minutesOfDay > 9 * 60 && minutesOfDay <= 9 * 60 + 30) ||
    (minutesOfDay >= 16 * 60 + 45 && minutesOfDay < 17 * 60 + 15) ||
    (minutesOfDay > 19 * 60 + 15 && minutesOfDay <= 19 * 60 + 45);

  let base = isMorningPeak || isEveningPeak ? 78 : isShoulder ? 56 : 32;
  if (weather.isSnowOrIce || weather.precipitationMm > 0.2) {
    base += 12;
  }

  return clamp(base, 0, 100);
}

export interface PredictCrowdingInput {
  headwayGapMin: number | null;
  routeNumber: string;
  stopId: string;
  now: Date;
  weather: WeatherSnapshot;
  feedback: CrowdingFeedbackSample[];
}

export function predictCrowding(input: PredictCrowdingInput): {
  crowdingScore: number;
  crowdingLevel: CrowdingLevel;
} {
  const headwaySignal = computeHeadwaySignal(input.headwayGapMin);
  const historySignal = computeHistoricalSignal(
    input.feedback,
    input.routeNumber,
    input.stopId,
    input.now
  );
  const peakWeatherSignal = computePeakWeatherSignal(input.now, input.weather);

  const raw = 0.5 * headwaySignal + 0.3 * historySignal + 0.2 * peakWeatherSignal;
  const crowdingScore = Math.round(clamp(raw, 0, 100));

  return {
    crowdingScore,
    crowdingLevel: scoreToCrowdingLevel(crowdingScore),
  };
}
