import {
  CrowdingLevelSchema,
  DayPhaseSchema,
  DirectionSchema,
  ProviderModeSchema,
  SimulatorScenarioSchema,
  type CrowdingFeedbackSample,
  type RoutineModule,
  type ScheduleDay,
  type StopConfig,
  type UserSettings,
} from '@headway/engine';
import type {
  CommuteFeedback,
  PrismaClient,
  RoutineModule as PrismaRoutineModule,
  ScheduleDay as PrismaScheduleDay,
  StopConfig as PrismaStopConfig,
  UserProfile,
} from '@prisma/client';

export interface HydratedUser {
  profile: UserProfile;
  schedule: ScheduleDay[];
  routines: RoutineModule[];
  stops: StopConfig[];
  feedback: CrowdingFeedbackSample[];
}

export function mapStop(row: PrismaStopConfig): StopConfig {
  const direction = DirectionSchema.catch('TO_COLLEGE').parse(row.direction);
  const routeNumbers = row.routeNumbers
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    id: row.id,
    name: row.name,
    lat: row.lat,
    lng: row.lng,
    walkFromHomeMin: row.walkFromHomeMin,
    walkFromCollegeMin: row.walkFromCollegeMin,
    routeNumbers: routeNumbers.length > 0 ? routeNumbers : ['38'],
    direction,
  };
}

export function mapRoutine(row: PrismaRoutineModule): RoutineModule {
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    durationMin: row.durationMin,
    isEnabled: row.isEnabled,
    sortOrder: row.sortOrder,
  };
}

export function mapSchedule(row: PrismaScheduleDay): ScheduleDay {
  return {
    id: row.id,
    dayOfWeek: row.dayOfWeek,
    isClassDay: row.isClassDay,
    firstClassTime: row.firstClassTime,
    lastClassTime: row.lastClassTime,
    campusWalkMin: row.campusWalkMin,
    arriveEarlyMarginMin: row.arriveEarlyMarginMin,
  };
}

export function mapFeedback(row: CommuteFeedback): CrowdingFeedbackSample {
  return {
    id: row.id,
    routeNumber: row.routeNumber,
    stopId: row.stopId,
    dayOfWeek: row.dayOfWeek,
    timeBucket30: row.timeBucket30,
    crowdingLevel: CrowdingLevelSchema.catch('MODERATE').parse(row.crowdingLevel),
    recordedAt: row.recordedAt.toISOString(),
  };
}

export function mapUserSettings(row: UserProfile): UserSettings {
  return {
    id: row.id,
    telegramUserId: row.telegramUserId,
    firstName: row.firstName,
    basePrepMin: row.basePrepMin,
    safetyMarginMin: row.safetyMarginMin,
    eveningCheckinTime: row.eveningCheckinTime,
    morningLeadMin: row.morningLeadMin,
    autoAlarmTagEnabled: row.autoAlarmTagEnabled,
    providerMode: ProviderModeSchema.catch('AUTO').parse(row.providerMode),
    simulatorScenario: SimulatorScenarioSchema.catch('BUS_BUNCHING').parse(row.simulatorScenario),
    phaseOverride: row.phaseOverride ? DayPhaseSchema.catch('MORNING_COUNTDOWN').parse(row.phaseOverride) : null,
    collegeName: row.collegeName,
    collegeLat: row.collegeLat,
    collegeLng: row.collegeLng,
    homeLat: row.homeLat,
    homeLng: row.homeLng,
  };
}

export function parseSkippedVehicleKeys(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function ensureUserWithDefaults(
  db: PrismaClient,
  telegramUserId: string,
  firstName = 'Адилет',
  chatId?: string
): Promise<HydratedUser> {
  let profile = await db.userProfile.findUnique({ where: { telegramUserId } });

  if (!profile) {
    profile = await db.$transaction(async (tx) => {
      const created = await tx.userProfile.create({
        data: {
          telegramUserId,
          firstName,
          chatId: chatId ?? null,
          collegeName: 'Колледж',
          collegeLat: 42.8759,
          collegeLng: 74.5998,
          homeLat: 42.8388,
          homeLng: 74.611,
        },
      });

      const defaultDays = [
        { dayOfWeek: 0, isClassDay: false, first: '09:00', last: '14:00' },
        { dayOfWeek: 1, isClassDay: true, first: '08:30', last: '16:10' },
        { dayOfWeek: 2, isClassDay: true, first: '08:30', last: '17:30' },
        { dayOfWeek: 3, isClassDay: true, first: '09:50', last: '16:10' },
        { dayOfWeek: 4, isClassDay: true, first: '08:30', last: '15:00' },
        { dayOfWeek: 5, isClassDay: true, first: '08:30', last: '14:30' },
        { dayOfWeek: 6, isClassDay: true, first: '09:50', last: '13:10' },
      ];
      await tx.scheduleDay.createMany({
        data: defaultDays.map((d) => ({
          userId: created.id,
          dayOfWeek: d.dayOfWeek,
          isClassDay: d.isClassDay,
          firstClassTime: d.first,
          lastClassTime: d.last,
          campusWalkMin: 4,
          arriveEarlyMarginMin: 8,
        })),
      });

      await tx.routineModule.createMany({
        data: [
          { key: 'shower', title: 'Душ', durationMin: 12, isEnabled: true, sortOrder: 1 },
          { key: 'hair_wash', title: 'Голова', durationMin: 15, isEnabled: false, sortOrder: 2 },
          { key: 'shave', title: 'Бритьё', durationMin: 7, isEnabled: false, sortOrder: 3 },
          { key: 'breakfast', title: 'Завтрак', durationMin: 15, isEnabled: true, sortOrder: 4 },
          { key: 'quick', title: 'Быстрый сбор', durationMin: 0, isEnabled: false, sortOrder: 5 },
        ].map((m) => ({ ...m, userId: created.id })),
      });

      await tx.stopConfig.createMany({
        data: [
          {
            name: 'Ахунбаева / Советская',
            lat: 42.8427,
            lng: 74.6097,
            walkFromHomeMin: 5,
            walkFromCollegeMin: 4,
            routeNumbers: '38,42,100',
            direction: 'TO_COLLEGE',
          },
          {
            name: 'Медакадемия',
            lat: 42.8439,
            lng: 74.6021,
            walkFromHomeMin: 8,
            walkFromCollegeMin: 5,
            routeNumbers: '7,38',
            direction: 'TO_COLLEGE',
          },
          {
            name: 'ЦУМ / Чуй',
            lat: 42.8767,
            lng: 74.6101,
            walkFromHomeMin: 6,
            walkFromCollegeMin: 5,
            routeNumbers: '38,42,7',
            direction: 'TO_HOME',
          },
        ].map((s) => ({ ...s, userId: created.id })),
      });

      return created;
    });
  } else if (chatId && profile.chatId !== chatId) {
    profile = await db.userProfile.update({
      where: { id: profile.id },
      data: { chatId },
    });
  }

  const [scheduleRows, routineRows, stopRows, feedbackRows] = await Promise.all([
    db.scheduleDay.findMany({ where: { userId: profile.id }, orderBy: { dayOfWeek: 'asc' } }),
    db.routineModule.findMany({ where: { userId: profile.id }, orderBy: { sortOrder: 'asc' } }),
    db.stopConfig.findMany({ where: { userId: profile.id }, orderBy: { walkFromHomeMin: 'asc' } }),
    db.commuteFeedback.findMany({
      where: { userId: profile.id },
      orderBy: { recordedAt: 'desc' },
      take: 80,
    }),
  ]);

  return {
    profile,
    schedule: scheduleRows.map(mapSchedule),
    routines: routineRows.map(mapRoutine),
    stops: stopRows.map(mapStop),
    feedback: feedbackRows.map(mapFeedback),
  };
}
