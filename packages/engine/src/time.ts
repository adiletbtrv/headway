import type { DayPhase, ScheduleDay } from './schemas.js';

// Bishkek observes UTC+6 year-round without daylight saving transitions.
export const BISHKEK_OFFSET_MS = 6 * 60 * 60 * 1000;

export interface BishkekParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dayOfWeek: number;
  minutesOfDay: number;
}

export function toBishkekParts(date: Date): BishkekParts {
  const shifted = new Date(date.getTime() + BISHKEK_OFFSET_MS);
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour,
    minute,
    dayOfWeek: shifted.getUTCDay(),
    minutesOfDay: hour * 60 + minute,
  };
}

export function fromBishkekDateTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number
): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - BISHKEK_OFFSET_MS);
}

export function parseHHMM(hhmm: string): { hour: number; minute: number; totalMinutes: number } {
  const [hStr, mStr] = hhmm.split(':');
  const hour = Number(hStr ?? '0');
  const minute = Number(mStr ?? '0');
  return {
    hour,
    minute,
    totalMinutes: hour * 60 + minute,
  };
}

export function formatHHMM(date: Date): string {
  const parts = toBishkekParts(date);
  return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

export function formatMinutesAsHHMM(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getBishkekDayOfWeek(date: Date): number {
  return toBishkekParts(date).dayOfWeek;
}

export function getTimeBucket30(date: Date): number {
  const { minutesOfDay } = toBishkekParts(date);
  return Math.min(47, Math.max(0, Math.floor(minutesOfDay / 30)));
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function isSameBishkekDay(a: Date, b: Date): boolean {
  const pa = toBishkekParts(a);
  const pb = toBishkekParts(b);
  return pa.year === pb.year && pa.month === pb.month && pa.day === pb.day;
}

export interface ResolveDayPhaseInput {
  now: Date;
  todaySchedule: ScheduleDay | null;
  tomorrowSchedule: ScheduleDay | null;
  plannedLeaveMinOfDay: number | null;
  tripStartedAt: Date | null;
  phaseOverride?: DayPhase | null;
}

export function resolveDayPhase(input: ResolveDayPhaseInput): DayPhase {
  if (input.phaseOverride) {
    return input.phaseOverride;
  }

  if (input.tripStartedAt && isSameBishkekDay(input.tripStartedAt, input.now)) {
    return 'ON_THE_WAY';
  }

  const { minutesOfDay } = toBishkekParts(input.now);
  const today = input.todaySchedule;
  const tomorrow = input.tomorrowSchedule;

  if (today?.isClassDay) {
    const firstClassMin = parseHHMM(today.firstClassTime).totalMinutes;
    const lastClassMin = parseHHMM(today.lastClassTime).totalMinutes;
    const leaveRefMin = input.plannedLeaveMinOfDay ?? firstClassMin - 50;
    const morningStart = Math.max(0, leaveRefMin - 90);

    if (minutesOfDay < morningStart) {
      return 'NIGHT_PREP';
    }
    if (minutesOfDay < firstClassMin + 20) {
      return 'MORNING_COUNTDOWN';
    }
    if (minutesOfDay <= lastClassMin + 120) {
      return 'AT_COLLEGE_EXIT';
    }
    return tomorrow?.isClassDay ? 'NIGHT_PREP' : 'DAY_OFF';
  }

  // On non-class days, transition into evening prep once the user is planning for tomorrow.
  if (minutesOfDay >= 18 * 60 && tomorrow?.isClassDay) {
    return 'NIGHT_PREP';
  }

  return 'DAY_OFF';
}
