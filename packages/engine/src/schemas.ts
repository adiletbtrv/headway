import { z } from 'zod';

export const DayPhaseSchema = z.enum([
  'NIGHT_PREP',
  'MORNING_COUNTDOWN',
  'ON_THE_WAY',
  'AT_COLLEGE_EXIT',
  'DAY_OFF',
]);
export type DayPhase = z.infer<typeof DayPhaseSchema>;

export const DirectionSchema = z.enum(['TO_COLLEGE', 'TO_HOME']);
export type Direction = z.infer<typeof DirectionSchema>;

export const CrowdingLevelSchema = z.enum(['FREE', 'MODERATE', 'PACKED']);
export type CrowdingLevel = z.infer<typeof CrowdingLevelSchema>;

export const CatchStatusSchema = z.enum(['CATCHABLE', 'SPRINT_RISK', 'MISSED']);
export type CatchStatus = z.infer<typeof CatchStatusSchema>;

export const DataSourceSchema = z.enum(['live', 'simulator', 'cache']);
export type DataSource = z.infer<typeof DataSourceSchema>;

export const ProviderModeSchema = z.enum(['AUTO', 'SIMULATOR']);
export type ProviderMode = z.infer<typeof ProviderModeSchema>;

export const SimulatorScenarioSchema = z.enum([
  'NORMAL_MORNING',
  'SNOW_TRAFFIC_JAM',
  'BUS_BUNCHING',
  'EVENING_PEAK',
]);
export type SimulatorScenario = z.infer<typeof SimulatorScenarioSchema>;

export const WeatherConditionSchema = z.enum([
  'CLEAR',
  'CLOUDY',
  'RAIN',
  'SNOW',
  'ICE',
]);
export type WeatherCondition = z.infer<typeof WeatherConditionSchema>;

export const TrafficTrendSchema = z.enum(['FALLING', 'STABLE', 'RISING']);
export type TrafficTrend = z.infer<typeof TrafficTrendSchema>;

export const WeatherSnapshotSchema = z.object({
  tempC: z.number(),
  precipitationMm: z.number().min(0),
  windKmh: z.number().min(0),
  isSnowOrIce: z.boolean(),
  condition: WeatherConditionSchema,
  descriptionRu: z.string(),
  source: DataSourceSchema,
  updatedAt: z.string(),
});
export type WeatherSnapshot = z.infer<typeof WeatherSnapshotSchema>;

export const TrafficSnapshotSchema = z.object({
  index: z.number().int().min(1).max(10),
  trend: TrafficTrendSchema,
  forecastRideMin: z.number().int().min(5).max(180),
  source: DataSourceSchema,
  updatedAt: z.string(),
});
export type TrafficSnapshot = z.infer<typeof TrafficSnapshotSchema>;

export const BusArrivalSchema = z.object({
  vehicleKey: z.string(),
  routeNumber: z.string(),
  stopId: z.string(),
  direction: DirectionSchema,
  etaMinutes: z.number().min(0),
  headwayGapMin: z.number().min(0).nullable(),
  isTrailingInBunch: z.boolean(),
  source: DataSourceSchema,
});
export type BusArrival = z.infer<typeof BusArrivalSchema>;

export const StopConfigSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(80),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  walkFromHomeMin: z.number().int().min(1).max(60),
  walkFromCollegeMin: z.number().int().min(1).max(60),
  routeNumbers: z.array(z.string().min(1)).min(1),
  direction: DirectionSchema,
});
export type StopConfig = z.infer<typeof StopConfigSchema>;

export const RoutineModuleSchema = z.object({
  id: z.string(),
  key: z.string().min(1),
  title: z.string().min(1).max(50),
  durationMin: z.number().int().min(0).max(120),
  isEnabled: z.boolean(),
  sortOrder: z.number().int().min(0),
});
export type RoutineModule = z.infer<typeof RoutineModuleSchema>;

export const HHMMRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const ScheduleDaySchema = z.object({
  id: z.string(),
  dayOfWeek: z.number().int().min(0).max(6),
  isClassDay: z.boolean(),
  firstClassTime: z.string().regex(HHMMRegex),
  lastClassTime: z.string().regex(HHMMRegex),
  campusWalkMin: z.number().int().min(1).max(30),
  arriveEarlyMarginMin: z.number().int().min(0).max(30),
});
export type ScheduleDay = z.infer<typeof ScheduleDaySchema>;

export const CrowdingFeedbackSampleSchema = z.object({
  id: z.string(),
  routeNumber: z.string(),
  stopId: z.string(),
  dayOfWeek: z.number().int().min(0).max(6),
  timeBucket30: z.number().int().min(0).max(47),
  crowdingLevel: CrowdingLevelSchema,
  recordedAt: z.string(),
});
export type CrowdingFeedbackSample = z.infer<typeof CrowdingFeedbackSampleSchema>;

export const TimeBudgetItemSchema = z.object({
  key: z.string(),
  labelRu: z.string(),
  minutes: z.number().int(),
  kind: z.enum(['prep', 'walk', 'wait', 'ride', 'buffer', 'margin']),
});
export type TimeBudgetItem = z.infer<typeof TimeBudgetItemSchema>;

export const WakeUpPlanSchema = z.object({
  targetClassTime: z.string(),
  alarmTime: z.string(),
  alarmDateTimeIso: z.string(),
  plannedLeaveTime: z.string(),
  plannedLeaveDateTimeIso: z.string(),
  prepTotalMin: z.number().int().min(0),
  adjustedWalkMin: z.number().int().min(1),
  weatherBufferMin: z.number().int().min(0),
  expectedWaitMin: z.number().int().min(0),
  forecastRideMin: z.number().int().min(1),
  campusWalkMin: z.number().int().min(0),
  arriveEarlyMarginMin: z.number().int().min(0),
  totalDoorToDoorMin: z.number().int().min(1),
  breakdown: z.array(TimeBudgetItemSchema),
});
export type WakeUpPlan = z.infer<typeof WakeUpPlanSchema>;

export const ReasonCodeSchema = z.enum([
  'TRAILING_FREE_BUS',
  'FASTEST_DOOR_TO_DOOR',
  'AVOID_PACKED_LEAD',
  'LAST_CATCHABLE_BEFORE_CLASS',
  'ONLY_AVAILABLE_OPTION',
  'PLAN_B_NEXT_BUS',
]);
export type ReasonCode = z.infer<typeof ReasonCodeSchema>;

export const ScoredBusOptionSchema = z.object({
  vehicleKey: z.string(),
  routeNumber: z.string(),
  stopId: z.string(),
  stopName: z.string(),
  etaMinutes: z.number(),
  headwayGapMin: z.number().nullable(),
  adjustedWalkMin: z.number().int(),
  waitAtStopMin: z.number(),
  rideMin: z.number().int(),
  campusWalkMin: z.number().int(),
  doorToDoorMin: z.number(),
  liveLeaveInMin: z.number(),
  catchStatus: CatchStatusSchema,
  crowdingScore: z.number().min(0).max(100),
  crowdingLevel: CrowdingLevelSchema,
  predictedArrivalIso: z.string(),
  predictedArrivalTime: z.string(),
  isLate: z.boolean(),
  lateByMin: z.number().int().min(0),
  totalCost: z.number(),
  stopScore: z.number().int().min(0).max(100),
  reasonCode: ReasonCodeSchema,
  reasonText: z.string(),
  yandexGoUrl: z.string(),
  source: DataSourceSchema,
});
export type ScoredBusOption = z.infer<typeof ScoredBusOptionSchema>;

export const RankedStopSchema = z.object({
  stop: StopConfigSchema,
  score: z.number().int().min(0).max(100),
  adjustedWalkMin: z.number().int(),
  bestOption: ScoredBusOptionSchema.nullable(),
  arrivals: z.array(ScoredBusOptionSchema),
});
export type RankedStop = z.infer<typeof RankedStopSchema>;

export const DepartureSlotSchema = z.object({
  offsetMin: z.number().int().min(0),
  departureTime: z.string(),
  departureIso: z.string(),
  predictedTrafficIndex: z.number().min(1).max(10),
  predictedRideMin: z.number().int().min(5),
  predictedCrowdingScore: z.number().min(0).max(100),
  predictedCrowdingLevel: CrowdingLevelSchema,
  arrivalHomeTime: z.string(),
  minutesSavedVsNow: z.number().int(),
  isRecommended: z.boolean(),
});
export type DepartureSlot = z.infer<typeof DepartureSlotSchema>;

export const DepartureOptimizationResultSchema = z.object({
  recommendedOffsetMin: z.number().int().min(0),
  recommendedDepartureTime: z.string(),
  recommendedArrivalTime: z.string(),
  minutesSaved: z.number().int(),
  waitTradeoffWorthIt: z.boolean(),
  verdictText: z.string(),
  slots: z.array(DepartureSlotSchema),
});
export type DepartureOptimizationResult = z.infer<typeof DepartureOptimizationResultSchema>;

export const ProviderStatusSchema = z.object({
  source: DataSourceSchema,
  configured: z.boolean(),
  circuitState: z.enum(['CLOSED', 'OPEN', 'HALF_OPEN']),
  lastUpdatedAt: z.string(),
  latencyMs: z.number().int().min(0).optional(),
  liveVehicleCount: z.number().int().min(0).optional(),
  depotMode: z.boolean().optional(),
  detail: z.string().optional(),
});

export const TransportCatalogRouteSchema = z.object({
  id: z.string(),
  routeNumber: z.string(),
  transportType: z.enum(['BUS', 'ELECTROBUS', 'MINIBUS']),
  isSuburban: z.boolean(),
  liveCount: z.number().int().min(0),
});
export type TransportCatalogRoute = z.infer<typeof TransportCatalogRouteSchema>;

export const TransportCatalogStopSchema = z.object({
  id: z.string(),
  name: z.string(),
  district: z.string(),
  lat: z.number(),
  lng: z.number(),
  routeNumbers: z.array(z.string()),
});
export type TransportCatalogStop = z.infer<typeof TransportCatalogStopSchema>;

export const TransportCatalogResponseSchema = z.object({
  source: DataSourceSchema,
  updatedAt: z.string(),
  totalRoutes: z.number().int().min(0),
  liveVehiclesOnline: z.number().int().min(0),
  routes: z.array(TransportCatalogRouteSchema),
  stops: z.array(TransportCatalogStopSchema),
});
export type TransportCatalogResponse = z.infer<typeof TransportCatalogResponseSchema>;

export const ProviderHealthSchema = z.object({
  mode: ProviderModeSchema,
  weather: ProviderStatusSchema,
  transport: ProviderStatusSchema,
  traffic: ProviderStatusSchema,
});
export type ProviderHealth = z.infer<typeof ProviderHealthSchema>;

export const CalibrationStatsSchema = z.object({
  totalReports: z.number().int().min(0),
  freeSharePct: z.number().int().min(0).max(100),
  bestRouteNumber: z.string().nullable(),
  avgCommuteMin: z.number().int().min(0),
});
export type CalibrationStats = z.infer<typeof CalibrationStatsSchema>;

export const UserSettingsSchema = z.object({
  id: z.string(),
  telegramUserId: z.string(),
  firstName: z.string(),
  basePrepMin: z.number().int().min(5).max(90),
  safetyMarginMin: z.number().int().min(0).max(15),
  eveningCheckinTime: z.string().regex(HHMMRegex),
  morningLeadMin: z.number().int().min(15).max(180),
  autoAlarmTagEnabled: z.boolean(),
  providerMode: ProviderModeSchema,
  simulatorScenario: SimulatorScenarioSchema,
  phaseOverride: DayPhaseSchema.nullable(),
  collegeName: z.string(),
  collegeLat: z.number(),
  collegeLng: z.number(),
  homeLat: z.number(),
  homeLng: z.number(),
});
export type UserSettings = z.infer<typeof UserSettingsSchema>;

export const LiveMapVehicleSchema = z.object({
  id: z.string(),
  routeNumber: z.string(),
  lat: z.number(),
  lng: z.number(),
  azimuth: z.number(),
  speedKmh: z.number(),
  isTrackedRoute: z.boolean(),
});
export type LiveMapVehicle = z.infer<typeof LiveMapVehicleSchema>;

export const CommuteSnapshotResponseSchema = z.object({
  generatedAt: z.string(),
  bishkekTime: z.string(),
  phase: DayPhaseSchema,
  direction: DirectionSchema,
  delayOffsetMin: z.number().int().min(0).max(60),
  alarmLocked: z.boolean(),
  tripStartedAt: z.string().nullable(),
  user: UserSettingsSchema,
  activeSchedule: ScheduleDaySchema.nullable(),
  tomorrowSchedule: ScheduleDaySchema.nullable(),
  routineModules: z.array(RoutineModuleSchema),
  stops: z.array(StopConfigSchema),
  schedule: z.array(ScheduleDaySchema),
  weather: WeatherSnapshotSchema,
  traffic: TrafficSnapshotSchema,
  wakeUpPlan: WakeUpPlanSchema.nullable(),
  bestOption: ScoredBusOptionSchema.nullable(),
  alternatives: z.array(ScoredBusOptionSchema),
  rankedStops: z.array(RankedStopSchema),
  liveVehicles: z.array(LiveMapVehicleSchema).default([]),
  departureOptimizer: DepartureOptimizationResultSchema,
  yandexGoUrl: z.string(),
  providerHealth: ProviderHealthSchema,
  calibrationStats: CalibrationStatsSchema,
  recentFeedback: z.array(CrowdingFeedbackSampleSchema),
});
export type CommuteSnapshotResponse = z.infer<typeof CommuteSnapshotResponseSchema>;

// REST mutation payloads
export const ToggleRoutinePayloadSchema = z.object({
  moduleId: z.string().min(1),
  isEnabled: z.boolean(),
});

export const DelayShiftPayloadSchema = z.object({
  delayOffsetMin: z.number().int().min(0).max(60),
});

export const TripActionPayloadSchema = z.object({
  action: z.enum(['START', 'SKIP_BUS', 'ARRIVE', 'RESET']),
  vehicleKey: z.string().optional(),
});

export const FeedbackPayloadSchema = z.object({
  routeNumber: z.string().min(1).max(16),
  stopId: z.string().min(1),
  crowdingLevel: CrowdingLevelSchema,
});

export const CreateReminderPayloadSchema = z.object({
  kind: z.enum(['ALARM_LOCK', 'EXIT_SLOT', 'MORNING_LEAVE']),
  scheduledFor: z.string().datetime(),
  message: z.string().min(1).max(300),
});

export const UpdateSettingsPayloadSchema = z.object({
  basePrepMin: z.number().int().min(5).max(90).optional(),
  safetyMarginMin: z.number().int().min(0).max(15).optional(),
  eveningCheckinTime: z.string().regex(HHMMRegex).optional(),
  morningLeadMin: z.number().int().min(15).max(180).optional(),
  autoAlarmTagEnabled: z.boolean().optional(),
  providerMode: ProviderModeSchema.optional(),
  simulatorScenario: SimulatorScenarioSchema.optional(),
  phaseOverride: DayPhaseSchema.nullable().optional(),
  alarmLocked: z.boolean().optional(),
  collegeName: z.string().trim().min(1).max(80).optional(),
  collegeLat: z.number().min(42.6).max(43.1).optional(),
  collegeLng: z.number().min(74.3).max(74.9).optional(),
  homeLat: z.number().min(42.6).max(43.1).optional(),
  homeLng: z.number().min(74.3).max(74.9).optional(),
});

export const UpsertSchedulePayloadSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  isClassDay: z.boolean(),
  firstClassTime: z.string().regex(HHMMRegex),
  lastClassTime: z.string().regex(HHMMRegex),
  campusWalkMin: z.number().int().min(1).max(30),
  arriveEarlyMarginMin: z.number().int().min(0).max(30),
});

export const CreateRoutineModulePayloadSchema = z.object({
  title: z.string().min(1).max(50),
  durationMin: z.number().int().min(1).max(120),
  isEnabled: z.boolean().default(true),
});

export const UpdateRoutineModulePayloadSchema = z.object({
  title: z.string().min(1).max(50).optional(),
  durationMin: z.number().int().min(0).max(120).optional(),
  isEnabled: z.boolean().optional(),
});

export const CreateStopPayloadSchema = z.object({
  name: z.string().min(1).max(80),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  walkFromHomeMin: z.number().int().min(1).max(60),
  walkFromCollegeMin: z.number().int().min(1).max(60),
  routeNumbers: z.array(z.string().min(1)).min(1),
  direction: DirectionSchema,
});

export const UpdateStopPayloadSchema = CreateStopPayloadSchema.partial();

export const OneOffTripPayloadSchema = z.object({
  targetArrivalTime: z.string().regex(HHMMRegex),
  direction: DirectionSchema.default('TO_COLLEGE'),
});
