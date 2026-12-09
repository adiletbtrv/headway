import { PrismaClient } from '@prisma/client';
import {
  DEFAULT_BISHKEK_HOURLY_TRAFFIC,
  getBishkekDayOfWeek,
  getTimeBucket30,
} from '@headway/engine';

const prisma = new PrismaClient();

const TELEGRAM_USER_ID = process.env.DEV_TELEGRAM_USER_ID ?? '100001';

// Small deterministic jitter so the seeded curve is not perfectly smooth.
function jitter(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) - 0.5;
}

async function seedUser() {
  const user = await prisma.userProfile.upsert({
    where: { telegramUserId: TELEGRAM_USER_ID },
    update: {},
    create: {
      telegramUserId: TELEGRAM_USER_ID,
      firstName: 'Адилет',
      collegeName: 'Колледж',
      collegeLat: 42.8759,
      collegeLng: 74.5998,
      homeLat: 42.8388,
      homeLng: 74.611,
    },
  });

  const existingSchedule = await prisma.scheduleDay.count({ where: { userId: user.id } });
  if (existingSchedule === 0) {
    const days = [
      { dayOfWeek: 0, isClassDay: false, first: '09:00', last: '14:00' },
      { dayOfWeek: 1, isClassDay: true, first: '08:30', last: '16:10' },
      { dayOfWeek: 2, isClassDay: true, first: '08:30', last: '17:30' },
      { dayOfWeek: 3, isClassDay: true, first: '09:50', last: '16:10' },
      { dayOfWeek: 4, isClassDay: true, first: '08:30', last: '15:00' },
      { dayOfWeek: 5, isClassDay: true, first: '08:30', last: '14:30' },
      { dayOfWeek: 6, isClassDay: true, first: '09:50', last: '13:10' },
    ];
    await prisma.scheduleDay.createMany({
      data: days.map((d) => ({
        userId: user.id,
        dayOfWeek: d.dayOfWeek,
        isClassDay: d.isClassDay,
        firstClassTime: d.first,
        lastClassTime: d.last,
        campusWalkMin: 4,
        arriveEarlyMarginMin: 8,
      })),
    });
  }

  const existingRoutines = await prisma.routineModule.count({ where: { userId: user.id } });
  if (existingRoutines === 0) {
    await prisma.routineModule.createMany({
      data: [
        { key: 'shower', title: 'Душ', durationMin: 12, isEnabled: true, sortOrder: 1 },
        { key: 'hair_wash', title: 'Голова', durationMin: 15, isEnabled: false, sortOrder: 2 },
        { key: 'shave', title: 'Бритьё', durationMin: 7, isEnabled: false, sortOrder: 3 },
        { key: 'breakfast', title: 'Завтрак', durationMin: 15, isEnabled: true, sortOrder: 4 },
        { key: 'quick', title: 'Быстрый сбор', durationMin: 0, isEnabled: false, sortOrder: 5 },
      ].map((m) => ({ ...m, userId: user.id })),
    });
  }

  const existingStops = await prisma.stopConfig.count({ where: { userId: user.id } });
  if (existingStops === 0) {
    await prisma.stopConfig.createMany({
      data: [
        {
          name: 'Ахунбаева / Советская',
          lat: 42.8427,
          lng: 74.6097,
          walkFromHomeMin: 5,
          walkFromCollegeMin: 4,
          routeNumbers: '10,12,38,42,100',
          direction: 'TO_COLLEGE',
        },
        {
          name: 'Медакадемия',
          lat: 42.8439,
          lng: 74.6021,
          walkFromHomeMin: 8,
          walkFromCollegeMin: 5,
          routeNumbers: '7,10,18,38',
          direction: 'TO_COLLEGE',
        },
        {
          name: '6-й микрорайон',
          lat: 42.8355,
          lng: 74.6169,
          walkFromHomeMin: 11,
          walkFromCollegeMin: 6,
          routeNumbers: '12,21,135,152',
          direction: 'TO_COLLEGE',
        },
        {
          name: 'ЦУМ / Чуй',
          lat: 42.8767,
          lng: 74.6101,
          walkFromHomeMin: 6,
          walkFromCollegeMin: 5,
          routeNumbers: '8,12,17,21,38,42',
          direction: 'TO_HOME',
        },
        {
          name: 'Моссовет',
          lat: 42.8731,
          lng: 74.6003,
          walkFromHomeMin: 9,
          walkFromCollegeMin: 7,
          routeNumbers: '10,17,18,100,152',
          direction: 'TO_HOME',
        },
      ].map((s) => ({ ...s, userId: user.id })),
    });
  }

  return user;
}

async function seedTraffic() {
  await prisma.trafficSnapshot.deleteMany({ where: { source: 'seed' } });

  const rows: {
    dayOfWeek: number;
    hour: number;
    trafficIndex: number;
    rideMin: number;
    source: string;
    recordedAt: Date;
  }[] = [];

  const now = Date.now();
  for (let dayBack = 14; dayBack >= 1; dayBack--) {
    for (let hour = 0; hour < 24; hour++) {
      const recordedAt = new Date(now - dayBack * 86_400_000);
      recordedAt.setUTCHours((hour - 6 + 24) % 24, 0, 0, 0);
      const dayOfWeek = getBishkekDayOfWeek(recordedAt);
      const weekendFactor = dayOfWeek === 0 ? 0.65 : dayOfWeek === 6 ? 0.85 : 1;
      const base = DEFAULT_BISHKEK_HOURLY_TRAFFIC[hour] ?? 5;
      const index = Math.min(
        10,
        Math.max(1, Math.round((base * weekendFactor + jitter(dayBack * 31 + hour) * 1.2) * 10) / 10)
      );
      rows.push({
        dayOfWeek,
        hour,
        trafficIndex: index,
        rideMin: Math.round(18 + (index - 1) * 3.4),
        source: 'seed',
        recordedAt,
      });
    }
  }

  await prisma.trafficSnapshot.createMany({ data: rows });
  return rows.length;
}

async function seedFeedback(userId: string) {
  const existing = await prisma.commuteFeedback.count({ where: { userId } });
  if (existing > 0) return 0;

  const stop = await prisma.stopConfig.findFirst({
    where: { userId, direction: 'TO_COLLEGE' },
    orderBy: { name: 'asc' },
  });
  if (!stop) return 0;

  const samples = [
    { route: '42', level: 'PACKED', daysBack: 2, hour: 7, minute: 40 },
    { route: '42', level: 'PACKED', daysBack: 5, hour: 7, minute: 45 },
    { route: '38', level: 'FREE', daysBack: 3, hour: 7, minute: 50 },
    { route: '38', level: 'FREE', daysBack: 6, hour: 7, minute: 48 },
    { route: '38', level: 'MODERATE', daysBack: 9, hour: 8, minute: 5 },
    { route: '100', level: 'MODERATE', daysBack: 4, hour: 7, minute: 55 },
  ];

  await prisma.commuteFeedback.createMany({
    data: samples.map((s) => {
      const recordedAt = new Date(Date.now() - s.daysBack * 86_400_000);
      recordedAt.setUTCHours(s.hour - 6, s.minute, 0, 0);
      return {
        userId,
        routeNumber: s.route,
        stopId: stop.id,
        dayOfWeek: getBishkekDayOfWeek(recordedAt),
        timeBucket30: getTimeBucket30(recordedAt),
        crowdingLevel: s.level,
        recordedAt,
      };
    }),
  });
  return samples.length;
}

async function main() {
  const user = await seedUser();
  const traffic = await seedTraffic();
  const feedback = await seedFeedback(user.id);
  console.log(`Seed complete: user ${user.telegramUserId}, ${traffic} traffic rows, ${feedback} feedback rows`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
