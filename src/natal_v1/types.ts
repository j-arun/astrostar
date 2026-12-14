export type AyanamsaMode = 'lahiri' | 'kp' | 'raman';
export type NodeMode = 'mean' | 'true';

export interface NatalV1Input {
  dob: string; // YYYY-MM-DD
  tob: string; // HH:MM or HH:MM:SS (24-hour local time)
  place: string;
  lat?: number;
  lon?: number;
  timezoneOffsetMin?: number;
  ianaTimezone?: string;
  ayanamsa?: AyanamsaMode;
  nodeMode?: NodeMode;
  referenceLabel?: string; // Stored ONLY in private app link; NEVER placed in LLM dump
  redactBirthBoundary?: boolean; // Masks the very first birth-day start_date as [BIRTH_ORIGIN] so even DOB cannot be inferred
}

export interface ResolvedPlaceLocation {
  placeLabel: string;
  matchedCity: string;
  country: string;
  lat: number;
  lon: number;
  ianaTimezone: string;
  utcOffsetMin: number;
  utcOffsetLabel: string;
  source: 'offline_city_db' | 'manual_coordinates';
}

export interface EphemerisBodyPosition {
  body: string; // 'Lagna' | 'Mandi' | 'Sun' | 'Moon' | 'Mars' | 'Mercury' | 'Jupiter' | 'Venus' | 'Saturn' | 'Rahu' | 'Ketu'
  siderealLon: number; // 0..360
  tropicalLon: number; // 0..360
  signIndex: number; // 1..12
  signName: string;
  degInSign: number; // 0..30
  degStr: string; // DD° MM' SS"
  degShortStr: string; // DD° MM'
  nakshatra: string;
  nakshatraLord: string;
  pada: number;
  speedDegPerDay: number;
  declinationDeg: number;
  isRetrograde: boolean;
}

export interface BhavaCuspV1 {
  house: number; // 1..12
  cuspLon: number; // Bhava Madhya
  sandhiStartLon: number;
  sandhiEndLon: number;
  signIndex: number;
  signName: string;
  degStr: string;
}

export interface EphemerisSnapshotV1 {
  ayanamsaMode: AyanamsaMode;
  ayanamsaDeg: number;
  ayanamsaStr: string;
  nodeMode: NodeMode;
  jdUt: number;
  jdTt: number;
  lstDeg: number;
  mcLon: number; // Sidereal 10th cusp / Midheaven
  sunriseLocalHour: number;
  sunsetLocalHour: number;
  isDayBirth: boolean;
  varaLord: string;
  horaLord: string;
  masaLord: string;
  varshaLord: string;
  tribhagaLord: string;
  lagna: EphemerisBodyPosition;
  mandi: EphemerisBodyPosition;
  planets: Record<string, EphemerisBodyPosition>; // Sun..Ketu
  bhavaCusps: BhavaCuspV1[];
}

export interface KpEphemerisSnapshotV1 {
  ayanamsaMode: 'kp';
  ayanamsaDeg: number;
  ayanamsaStr: string;
  cuspSystem: 'placidus';
  nodeMode: NodeMode;
  varaLord: string;
  mcLon: number;
  lagnaLon: number;
  cuspsSiderealLon: number[]; // length 12, Cusps 1..12 sidereal longitudes (0..360)
  planets: Record<string, { siderealLon: number; isRetrograde: boolean }>;
}

export interface VargaPlacementV1 {
  body: string;
  signIndex: number;
  signName: string;
  houseFromVargaLagna: number; // 1..12
  vargaDegInSign: number;
  vargaDegStr: string;
}

export interface VargaChartV1 {
  code: string; // D1..D144
  name: string;
  lagnaSignIndex: number;
  lagnaSign: string;
  lagnaDegStr: string;
  houses: Array<{
    house: number;
    signIndex: number;
    signName: string;
    bodies: Array<{
      body: string;
      degStr: string;
      isRetrograde: boolean;
    }>;
  }>;
  placements: Record<string, VargaPlacementV1>;
}

export interface ShadbalaEntryV1 {
  planet: string;
  total: number;
  required: number;
  ratio: number;
  percent: number;
  status: 'Strong' | 'Weak';
  sthana: number;
  sthanaBreakdown: {
    uchcha: number;
    saptavargaja: number;
    ojhayugma: number;
    kendradi: number;
    drekkana: number;
  };
  dig: number;
  kaala: number;
  kaalaBreakdown: {
    nathonnatha: number;
    paksha: number;
    tribhaga: number;
    varshaMasaDinaHora: number;
    ayana: number;
    yuddha: number;
  };
  cheshta: number;
  naisargika: number;
  drik: number;
  harsha: number;
  ishtaPhala: number;
  kashtaPhala: number;
  shadvargaVimsopaka: number;
  shadvargaAmsa: string;
  dashavargaVimsopaka: number;
  dashavargaAmsa: string;
  shodashavargaVimsopaka: number;
  shodashavargaAmsa: string;
}

export interface SodhyaPindaEntryV1 {
  planet: string;
  rasiPinda: number;
  grahaPinda: number;
  sodhyaPinda: number;
  maxReference: number;
  pct: number;
}

export interface AshtakavargaResultV1 {
  savBySign: Record<number, number>; // signIdx 1..12 -> bindus
  savTotal: number;
  bavByPlanet: Record<string, Record<number, number>>; // Sun..Saturn -> signIdx -> bindus
  bavTotals: Record<string, number>;
  lagnaBavBySign: Record<number, number>;
  lagnaBavTotal: number;
  trikonaReducedByPlanet: Record<string, Record<number, number>>;
  ekadhipatyaReducedByPlanet: Record<string, Record<number, number>>;
  sodhyaPindas: SodhyaPindaEntryV1[];
}

export interface D1BodyEnrichedV1 {
  body: string;
  signIndex: number;
  signName: string;
  hLagna: number;
  hMoon: number;
  bhavaChalitHouse: number;
  degStr: string;
  nakshatra: string;
  pada: number;
  ownedHousesL: number[];
  ownedHousesM: number[];
  functionalNature: string;
  dignity: string;
  d9Dignity: string;
  isVargottama: boolean;
  isRetrograde: boolean;
  isCombust: boolean;
  combustGapStr: string | null;
  hasNeechaBhanga: boolean;
  neechaBhangaReasons: string[];
  savAtSeat: number;
  bavAtSeat: number | null;
  conjunctWith: string[];
  aspectTargetsL: number[];
  incomingAspectors: string[];
  baladiAvastha: string;
  jagradadiAvastha: string;
}

export interface DashaPdV1 {
  index: number;
  mdLord: string;
  adLord: string;
  pdLord: string;
  startDate: string;
  endDate: string;
  totalDays: number;
}

export interface DashaAdV1 {
  index: number;
  mdLord: string;
  adLord: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  pds: DashaPdV1[];
}

export interface DashaMdV1 {
  index: number;
  mdLord: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  antardashas: DashaAdV1[];
}

export interface DashaBalanceV1 {
  startingMdLord: string;
  balanceYears: number;
  balanceMonths: number;
  balanceDays: number;
  balanceFractionRemaining: number;
  nakshatraName: string;
  nakshatraLord: string;
  pada: number;
}

export interface NatalV1ComputedChart {
  ephemeris: EphemerisSnapshotV1;
  d1Bodies: Record<string, D1BodyEnrichedV1>;
  vargas: Record<string, VargaChartV1>;
  vargaOrder: string[];
  shadbala: ShadbalaEntryV1[];
  ashtakavarga: AshtakavargaResultV1;
  rajaYogas: Array<{ name: string; participants: string[]; condition: string }>;
  generalYogas: Array<{ name: string; condition: string }>;
  doshas: Array<{ name: string; status: string; reasons: string[] }>;
  jaiminiKarakas: Array<{ rank: string; planet: string; degStr: string; hL: number; hM: number }>;
  karakamsa: { signIndex: number; signName: string; hL: number; hM: number; hD9: number };
  arudhas: Array<{ label: string; signIndex: number; signName: string; hL: number; hM: number }>;
  specialLagnas: Array<{ label: string; signIndex: number; signName: string; degStr: string; hL: number }>;
  natalPromiseAspects: Array<{
    id: string;
    label: string;
    score: number;
    band: string;
    verdict: string;
    houses: number[];
    vargas: string[];
    karakas: string[];
    detail: string;
  }>;
  dashaBalance: DashaBalanceV1;
  dashaTimeline: DashaMdV1[];
}

export interface NatalV1PrivateLinkRecord {
  profileCode: string; // Opaque non-PII ID used in LLM dump (e.g., NV1-A3F91C)
  referenceLabel: string; // Optional internal label kept strictly outside LLM dump
  dob: string;
  tob: string;
  place: string;
  lat: number;
  lon: number;
  utcOffsetMin: number;
  ianaTimezone: string;
  ayanamsa: AyanamsaMode;
  nodeMode: NodeMode;
  redactBirthBoundary: boolean;
  birthLagnaSign: string;
  birthRashiSign: string;
  birthStar: string;
  birthStarPada: number;
  startingMdLord: string;
  dumpFileRelativePath: string;
  createdAt: string;
}

export interface NatalV1GenerationResult {
  profileCode: string;
  piiStripped: true;
  dumpFileRelativePath: string;
  dumpText: string;
  chart: NatalV1ComputedChart;
  resolvedPlace: ResolvedPlaceLocation;
  privateLink: NatalV1PrivateLinkRecord;
}
