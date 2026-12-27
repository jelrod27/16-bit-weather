import type { BeginnerNight } from '@/lib/stargazer/beginner-types';

export interface StargazerSubScores {
  cloud: number;
  moon: number;
  seeing: number;
  transparency: number;
  ground: number;
}

export interface StargazerScore {
  overall: number;
  label: ScoreLabel;
  color: string;
  summary: string;
  subScores: StargazerSubScores;
}

export interface UnavailableStargazerScore {
  overall: null;
  label: 'Unavailable';
  color: string;
  summary: string;
  subScores: null;
}

export type ScoreLabel = 'Exceptional' | 'Excellent' | 'Good' | 'Fair' | 'Poor' | 'Bad';

export interface DarkWindow {
  status?: 'normal' | 'none' | 'continuous';
  astronomicalDusk: Date;
  astronomicalDawn: Date;
  sunset: Date | null;
  sunrise: Date | null;
}

export interface HourlyCondition {
  time: Date;
  cloudCover: number | null;
  cloudCoverLow: number | null;
  cloudCoverMid: number | null;
  cloudCoverHigh: number | null;
  seeing: number | null;
  transparency: number | null;
  windSpeed: number | null;
  humidity: number | null;
  temperature: number | null;
  dewpoint: number | null;
  dewRisk: 'low' | 'moderate' | 'high' | null;
  precipitationProbability: number | null;
  weatherCode: number | null;
  /** Per-hour composite score (0-100), computed during dark window */
  hourlyScore?: number | null;
  hourlySubScores?: StargazerSubScores;
  /** True if high cloud cover is penalizing transparency */
  cirrusWarning?: boolean;
}

export interface MoonInfo {
  phaseName: string;
  phaseAngle: number;
  illumination: number;
  rise: Date | null;
  set: Date | null;
  moonUpDuringDarkWindowPercent: number;
  darkWindowStart: Date | null;
  darkWindowEnd: Date | null;
  nextNewMoon: Date;
  nextFullMoon: Date;
}

export interface PlanetVisibility {
  name: string;
  rise: Date | null;
  set: Date | null;
  peakAltitude: number;
  peakTime: Date;
  magnitude: number;
  constellation: string;
  notes: string;
}

export type DeepSkyType =
  | 'emission_nebula'
  | 'reflection_nebula'
  | 'planetary_nebula'
  | 'dark_nebula'
  | 'supernova_remnant'
  | 'spiral_galaxy'
  | 'elliptical_galaxy'
  | 'irregular_galaxy'
  | 'galaxy_group'
  | 'open_cluster'
  | 'globular_cluster'
  | 'star_forming_region';

export interface DeepSkyObject {
  id: string;
  name: string;
  altNames: string[];
  type: DeepSkyType;
  constellation: string;
  ra: number;
  dec: number;
  magnitude: number;
  size: string;
  distance: string;
  bestMonths: number[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  description: string;
  imagingTips: string;
  longDescription?: string;
  discoveredBy?: string;
  physicalProperties?: string;
  notableFeatures?: string;
  nakedEyeVisible?: boolean;
  binocularTarget?: boolean;
  telescopeMinAperture?: string;
  wikipediaSlug?: string;
}

export interface DeepSkyHighlight extends DeepSkyObject {
  maxAltitude: number;
  transitTime: Date;
  transitsDuringDarkWindow: boolean;
}

export interface MeteorShower {
  name: string;
  peak: string;
  peakMonth: number;
  peakDay: number;
  activeStart: string;
  activeEnd: string;
  zhr: number;
  speed: number;
  radiantConstellation: string;
  radiantRA: number;
  radiantDec: number;
  parentBody: string;
  description: string;
}

export interface MeteorShowerEvent extends MeteorShower {
  moonInterference: 'none' | 'low' | 'moderate' | 'high';
  moonIlluminationAtPeak: number;
}

export interface ISSPass {
  date: Date;
  riseTime: Date;
  riseDirection: string;
  maxElevation: number;
  maxTime: Date;
  setDirection: string;
  setTime: Date;
  brightness: number;
}

export interface Launch {
  id: string;
  name: string;
  net: Date;
  status: string;
  provider: string;
  vehicle: string;
  padName: string;
  padLocation: string;
  padMapUrl: string | null;
  missionName: string;
  missionDescription: string;
  missionType: string;
  isCrewed: boolean;
  slug: string;
  videoUrls: string[];
  imageUrl: string | null;
}

export interface SkyEvent {
  date: Date;
  /** Approximate calendar date, not a timezone-convertible instant. */
  calendarDate?: string;
  type: 'meteor_shower' | 'conjunction' | 'opposition' | 'lunar_eclipse' | 'solar_eclipse' | 'equinox' | 'solstice';
  title: string;
  description: string;
  moonInterference?: string;
}

export interface SevenTimerDataPoint {
  timepoint: number;
  cloudcover: number;
  seeing: number;
  transparency: number;
  lifted_index: number;
  rh2m: number;
  wind10m: {
    direction: string;
    speed: number;
  };
  temp2m: number;
  prec_type: string;
}

export interface SevenTimerResponse {
  product: string;
  init: string;
  dataseries: SevenTimerDataPoint[];
}

export interface BestWindow {
  startTime: Date;
  endTime: Date;
  score: number;
  label: ScoreLabel;
  color: string;
}

export interface LimitingFactor {
  category: keyof StargazerSubScores;
  label: string;
  detail: string;
}

export interface StargazerForecast {
  beginnerNight?: BeginnerNight;
  score: StargazerScore | UnavailableStargazerScore;
  bestWindow: BestWindow | null;
  nightAverage: number | null;
  limitingFactor: LimitingFactor | null;
  darkWindow: DarkWindow;
  hourlyConditions: HourlyCondition[];
  moon: MoonInfo;
  planets: PlanetVisibility[];
  deepSkyHighlights: DeepSkyHighlight[];
  skyEvents: SkyEvent[];
  meteorShowers: MeteorShowerEvent[];
  location: {
    timezone?: string;
    lat: number;
    lon: number;
    name?: string;
    displayName?: string;
    bortle?: number;
    bortleLabel?: string;
  };
  /** Provider HTTP response time, when known; not a model initialization time. */
  weatherRetrievedAt?: string | null;
  generatedAt: string;
}

export interface StargazerData extends StargazerForecast {
  optionalData?: { iss: boolean; launches: boolean };
  issPasses: ISSPass[];
  launches: Launch[];
}
