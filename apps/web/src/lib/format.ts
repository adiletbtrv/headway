import type {
  CatchStatus,
  CrowdingLevel,
  DayPhase,
  ScheduleDay,
  SimulatorScenario,
  TrafficTrend,
} from '@headway/engine';

export const DAY_NAMES_SHORT: Record<number, string> = {
  1: 'Пн',
  2: 'Вт',
  3: 'Ср',
  4: 'Чт',
  5: 'Пт',
  6: 'Сб',
  0: 'Вс',
};

export const DAY_NAMES_FULL: Record<number, string> = {
  1: 'Понедельник',
  2: 'Вторник',
  3: 'Среда',
  4: 'Четверг',
  5: 'Пятница',
  6: 'Суббота',
  0: 'Воскресенье',
};

export function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n)) % 100;
  const mod10 = abs % 10;
  if (abs > 10 && abs < 20) return `${n} ${many}`;
  if (mod10 === 1) return `${n} ${one}`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatScheduleSummary(schedule: ScheduleDay[]): string {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const active = order
    .map((dow) => schedule.find((d) => d.dayOfWeek === dow))
    .filter((d): d is ScheduleDay => Boolean(d?.isClassDay));
  if (active.length === 0) return 'Нет учебных дней';
  return active.map((d) => DAY_NAMES_SHORT[d.dayOfWeek]).join(', ');
}

export function findNextClassDay(
  schedule: ScheduleDay[],
  currentDow: number
): { dayName: string; firstClassTime: string } | null {
  for (let offset = 1; offset <= 7; offset++) {
    const dow = (currentDow + offset) % 7;
    const match = schedule.find((d) => d.dayOfWeek === dow && d.isClassDay);
    if (match) {
      return {
        dayName: (DAY_NAMES_FULL[dow] ?? '').toLowerCase(),
        firstClassTime: match.firstClassTime,
      };
    }
  }
  return null;
}

export function crowdingBadge(level: CrowdingLevel): {
  label: string;
  colorClass: string;
  dotClass: string;
} {
  switch (level) {
    case 'FREE':
      return {
        label: 'Свободно',
        colorClass: 'text-[#32D74B] bg-[#32D74B]/14',
        dotClass: 'bg-[#32D74B]',
      };
    case 'MODERATE':
      return {
        label: 'Средне',
        colorClass: 'text-[#F5A623] bg-[#F5A623]/14',
        dotClass: 'bg-[#F5A623]',
      };
    case 'PACKED':
      return {
        label: 'Тесно',
        colorClass: 'text-[#FF453A] bg-[#FF453A]/14',
        dotClass: 'bg-[#FF453A]',
      };
  }
}

export function catchStatusLabel(status: CatchStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'CATCHABLE':
      return { label: 'Успеваешь', className: 'text-[#32D74B] bg-[#32D74B]/12' };
    case 'SPRINT_RISK':
      return { label: 'Впритык', className: 'text-[#F5A623] bg-[#F5A623]/12' };
    case 'MISSED':
      return { label: 'Не успеть', className: 'text-[#FF453A] bg-[#FF453A]/12' };
  }
}

export function trafficTrendLabel(trend: TrafficTrend): string {
  switch (trend) {
    case 'FALLING':
      return 'спадают';
    case 'RISING':
      return 'усиливаются';
    case 'STABLE':
      return 'ровно';
  }
}

export function phaseLabel(phase: DayPhase | null): string {
  switch (phase) {
    case null:
      return 'Авто';
    case 'NIGHT_PREP':
      return 'Вечер';
    case 'MORNING_COUNTDOWN':
      return 'Утро';
    case 'ON_THE_WAY':
      return 'В пути';
    case 'AT_COLLEGE_EXIT':
      return 'После пар';
    case 'DAY_OFF':
      return 'Выходной';
  }
}

export function scenarioLabel(scenario: SimulatorScenario): string {
  switch (scenario) {
    case 'NORMAL_MORNING':
      return 'Обычное утро';
    case 'SNOW_TRAFFIC_JAM':
      return 'Снег и пробки 9/10';
    case 'BUS_BUNCHING':
      return 'Два автобуса подряд';
    case 'EVENING_PEAK':
      return 'Вечерний час пик';
  }
}
