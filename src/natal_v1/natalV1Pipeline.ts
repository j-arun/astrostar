import {
  NatalV1ComputedChart,
  NatalV1Input,
  ResolvedPlaceLocation
} from './types';
import { resolvePlaceOffline } from './citiesTzData';
import { computeEphemerisSnapshot } from './ephemerisEngine';
import { computeAllVargaCharts } from './vargasCalculator';
import { computeAshtakavargaAndSodhya } from './ashtakavargaCalculator';
import { computeFullShadbala } from './shadbalaCalculator';
import { computeYogasJaiminiAndEnrichment } from './yogasJaiminiDasha';
import { formatPiiFreeNatalDumpText } from './dumpFormatter';

export function validateNatalV1Input(input: NatalV1Input): {
  dob: string;
  tob: string;
  place: string;
} {
  const dob = String(input.dob || '').trim();
  const tobRaw = String(input.tob || '').trim();
  const place = String(input.place || '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    throw new Error('Date of birth must be in YYYY-MM-DD format.');
  }
  const [y, m, d] = dob.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1800 || y > 2100) {
    throw new Error('Date of birth is out of valid range (1800-2100).');
  }

  const tobMatch = tobRaw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!tobMatch) {
    throw new Error('Time of birth must be in 24-hour HH:MM or HH:MM:SS format.');
  }
  const hh = Number(tobMatch[1]);
  const mm = Number(tobMatch[2]);
  const ss = Number(tobMatch[3] || '0');
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
    throw new Error('Time of birth has invalid hour, minute, or second.');
  }
  const tob = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;

  if (!place && (typeof input.lat !== 'number' || typeof input.lon !== 'number')) {
    throw new Error('Place of birth (or manual Lat/Lon) is required.');
  }

  return { dob, tob, place };
}

export function generateOpaqueProfileCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `NV1-${suffix}`;
}

export function runNatalV1LocalCpuPipeline(
  rawInput: NatalV1Input,
  explicitProfileCode?: string
): {
  profileCode: string;
  resolvedPlace: ResolvedPlaceLocation;
  chart: NatalV1ComputedChart;
  dumpText: string;
  normalizedDob: string;
  normalizedTob: string;
  redactBirthBoundary: boolean;
} {
  const { dob, tob, place } = validateNatalV1Input(rawInput);
  const ayanamsaMode = rawInput.ayanamsa || 'lahiri';
  const nodeMode = rawInput.nodeMode || 'mean';
  const redactBirthBoundary = rawInput.redactBirthBoundary !== false;

  const resolvedPlace = resolvePlaceOffline({
    place,
    dob,
    tob,
    lat: rawInput.lat,
    lon: rawInput.lon,
    timezoneOffsetMin: rawInput.timezoneOffsetMin,
    ianaTimezone: rawInput.ianaTimezone
  });

  const ephemeris = computeEphemerisSnapshot({
    dob,
    tob,
    location: resolvedPlace,
    ayanamsaMode,
    nodeMode
  });

  const { vargas, vargaOrder } = computeAllVargaCharts(ephemeris);
  const ashtakavarga = computeAshtakavargaAndSodhya(ephemeris);
  const shadbala = computeFullShadbala(ephemeris, vargas);
  const enrichment = computeYogasJaiminiAndEnrichment({
    dob,
    ephemeris,
    vargas,
    ashtakavarga,
    shadbala
  });

  const chart: NatalV1ComputedChart = {
    ephemeris,
    d1Bodies: enrichment.d1Bodies,
    vargas,
    vargaOrder,
    shadbala,
    ashtakavarga,
    rajaYogas: enrichment.rajaYogas,
    generalYogas: enrichment.generalYogas,
    doshas: enrichment.doshas,
    jaiminiKarakas: enrichment.jaiminiKarakas,
    karakamsa: enrichment.karakamsa,
    arudhas: enrichment.arudhas,
    specialLagnas: enrichment.specialLagnas,
    natalPromiseAspects: enrichment.natalPromiseAspects,
    dashaBalance: enrichment.dashaBalance,
    dashaTimeline: enrichment.dashaTimeline
  };

  const profileCode = explicitProfileCode || generateOpaqueProfileCode();
  const dumpText = formatPiiFreeNatalDumpText({
    profileCode,
    chart,
    redactBirthBoundary,
    inputForLeakCheck: {
      dob,
      tob,
      place: resolvedPlace.placeLabel,
      referenceLabel: rawInput.referenceLabel,
      lat: resolvedPlace.lat,
      lon: resolvedPlace.lon
    }
  });

  return {
    profileCode,
    resolvedPlace,
    chart,
    dumpText,
    normalizedDob: dob,
    normalizedTob: tob,
    redactBirthBoundary
  };
}
