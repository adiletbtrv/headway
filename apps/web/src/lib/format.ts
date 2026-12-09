import type {
  CatchStatus,
  CrowdingLevel,
  DayPhase,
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

export function crowdingBadge(level: CrowdingLevel): {
  label: string;
  colorClass: string;
  dotClass: string;
} {
  switch (level) {
    case 'FREE':
      return {
        label: 'ПУСТОЙ',
        colorClass: 'text-[#32D74B] bg-[#32D74B]/15',
        dotClass: 'bg-[#32D74B]',
      };
    case 'MODERATE':
      return {
        label: 'НОРМ',
        colorClass: 'text-[#F5A623] bg-[#F5A623]/15',
        dotClass: 'bg-[#F5A623]',
      };
    case 'PACKED':
      return {
        label: 'БИТКОМ',
        colorClass: 'text-[#FF453A] bg-[#FF453A]/15',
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
      return { label: 'Успеешь', className: 'text-[#32D74B] bg-[#32D74B]/12' };
    case 'SPRINT_RISK':
      return { label: 'Ускорься', className: 'text-[#F5A623] bg-[#F5A623]/12' };
    case 'MISSED':
      return { label: 'Не успеешь', className: 'text-[#FF453A] bg-[#FF453A]/12' };
  }
}

export function trafficTrendLabel(trend: TrafficTrend): string {
  switch (trend) {
    case 'FALLING':
      return '↓ спадают';
    case 'RISING':
      return '↑ растут';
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
      return 'В колледже';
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
      return 'Эффект паровозика';
    case 'EVENING_PEAK':
      return 'Вечерний час пик';
  }
}
