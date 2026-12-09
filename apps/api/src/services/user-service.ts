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
          collegeName: 'IT&Business College',
          collegeLat: 42.856652,
          collegeLng: 74.681345,
          homeLat: 42.845971,
          homeLng: 74.633908,
        },
      });

      const defaultDays = [
        { dayOfWeek: 0, isClassDay: false, first: '08:30', last: '12:10' },
        { dayOfWeek: 1, isClassDay: false, first: '08:30', last: '12:10' },
        { dayOfWeek: 2, isClassDay: false, first: '08:30', last: '12:10' },
        { dayOfWeek: 3, isClassDay: true, first: '10:00', last: '15:55' },
        { dayOfWeek: 4, isClassDay: true, first: '08:30', last: '11:25' },
        { dayOfWeek: 5, isClassDay: true, first: '08:30', last: '12:10' },
        { dayOfWeek: 6, isClassDay: false, first: '08:30', last: '12:10' },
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
            name: 'Улан микрорайон',
            lat: 42.8427,
            lng: 74.6345,
            walkFromHomeMin: 5,
            walkFromCollegeMin: 4,
            routeNumbers: '105',
            direction: 'TO_COLLEGE',
          },
          {
            name: 'Микрорайон Улан (Ахунбаева)',
            lat: 42.8415,
            lng: 74.6395,
            walkFromHomeMin: 8,
            walkFromCollegeMin: 4,
            routeNumbers: '6',
            direction: 'TO_COLLEGE',
          },
          {
            name: 'ТЦ Технопарк',
            lat: 42.856,
            lng: 74.6366,
            walkFromHomeMin: 15,
            walkFromCollegeMin: 4,
            routeNumbers: '57,7Т,102,33,5',
            direction: 'TO_COLLEGE',
          },
          {
            name: 'Лицей №18 (Анкара)',
            lat: 42.8569,
            lng: 74.6774,
            walkFromHomeMin: 5,
            walkFromCollegeMin: 4,
            routeNumbers: '105,6,57,7Т,102,33,5',
            direction: 'TO_HOME',
          },
          {
            name: 'Университет Ала-Тоо (Тунгуч)',
            lat: 42.8559,
            lng: 74.6808,
            walkFromHomeMin: 6,
            walkFromCollegeMin: 6,
            routeNumbers: '105,6,57,7Т,102',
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
