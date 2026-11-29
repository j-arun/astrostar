import { ResolvedPlaceLocation } from './types';

export interface OfflineCityEntry {
  city: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  ianaTimezone: string;
  defaultUtcOffsetMin: number;
  aliases?: string[];
}

/**
 * Offline curated city + coordinate + IANA timezone table (zero network requests).
 * Covers major Tamil Nadu, South/North India, and global cities, with manual coordinate fallback.
 */
export const OFFLINE_CITIES_DB: OfflineCityEntry[] = [
  // Tamil Nadu & Puducherry
  { city: 'Chennai', region: 'Tamil Nadu', country: 'India', lat: 13.0827, lon: 80.2707, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['madras', 'tamil nadu'] },
  { city: 'Madurai', region: 'Tamil Nadu', country: 'India', lat: 9.9252, lon: 78.1198, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Coimbatore', region: 'Tamil Nadu', country: 'India', lat: 11.0168, lon: 76.9558, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['kovai'] },
  { city: 'Tiruchirappalli', region: 'Tamil Nadu', country: 'India', lat: 10.7905, lon: 78.7047, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['trichy', 'tiruchi'] },
  { city: 'Salem', region: 'Tamil Nadu', country: 'India', lat: 11.6643, lon: 78.1460, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Tirunelveli', region: 'Tamil Nadu', country: 'India', lat: 8.7139, lon: 77.7567, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['nellai'] },
  { city: 'Thanjavur', region: 'Tamil Nadu', country: 'India', lat: 10.7870, lon: 79.1378, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['tanjore'] },
  { city: 'Kumbakonam', region: 'Tamil Nadu', country: 'India', lat: 10.9602, lon: 79.3845, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Erode', region: 'Tamil Nadu', country: 'India', lat: 11.3410, lon: 77.7172, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Vellore', region: 'Tamil Nadu', country: 'India', lat: 12.9165, lon: 79.1325, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Thoothukudi', region: 'Tamil Nadu', country: 'India', lat: 8.7642, lon: 78.1348, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['tuticorin'] },
  { city: 'Nagercoil', region: 'Tamil Nadu', country: 'India', lat: 8.1833, lon: 77.4119, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['kanyakumari'] },
  { city: 'Dindigul', region: 'Tamil Nadu', country: 'India', lat: 10.3624, lon: 77.9695, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Tiruppur', region: 'Tamil Nadu', country: 'India', lat: 11.1085, lon: 77.3411, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Kanchipuram', region: 'Tamil Nadu', country: 'India', lat: 12.8342, lon: 79.7036, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Cuddalore', region: 'Tamil Nadu', country: 'India', lat: 11.7480, lon: 79.7714, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Chidambaram', region: 'Tamil Nadu', country: 'India', lat: 11.3982, lon: 79.6954, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Karur', region: 'Tamil Nadu', country: 'India', lat: 10.9601, lon: 78.0766, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Namakkal', region: 'Tamil Nadu', country: 'India', lat: 11.2189, lon: 78.1674, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Hosur', region: 'Tamil Nadu', country: 'India', lat: 12.7409, lon: 77.8253, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Virudhunagar', region: 'Tamil Nadu', country: 'India', lat: 9.5680, lon: 77.9624, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Sivakasi', region: 'Tamil Nadu', country: 'India', lat: 9.4533, lon: 77.8024, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Rameswaram', region: 'Tamil Nadu', country: 'India', lat: 9.2876, lon: 79.3129, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Puducherry', region: 'Puducherry', country: 'India', lat: 11.9416, lon: 79.8083, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['pondicherry'] },

  // Other Major Indian Cities
  { city: 'Bengaluru', region: 'Karnataka', country: 'India', lat: 12.9716, lon: 77.5946, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['bangalore'] },
  { city: 'Mysuru', region: 'Karnataka', country: 'India', lat: 12.2958, lon: 76.6394, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['mysore'] },
  { city: 'Mangaluru', region: 'Karnataka', country: 'India', lat: 12.9141, lon: 74.8560, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['mangalore'] },
  { city: 'Hyderabad', region: 'Telangana', country: 'India', lat: 17.3850, lon: 78.4867, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Vijayawada', region: 'Andhra Pradesh', country: 'India', lat: 16.5062, lon: 80.6480, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Visakhapatnam', region: 'Andhra Pradesh', country: 'India', lat: 17.6868, lon: 83.2185, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['vizag'] },
  { city: 'Tirupati', region: 'Andhra Pradesh', country: 'India', lat: 13.6288, lon: 79.4192, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Thiruvananthapuram', region: 'Kerala', country: 'India', lat: 8.5241, lon: 76.9366, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['trivandrum'] },
  { city: 'Kochi', region: 'Kerala', country: 'India', lat: 9.9312, lon: 76.2673, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['cochin'] },
  { city: 'Kozhikode', region: 'Kerala', country: 'India', lat: 11.2588, lon: 75.7804, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['calicut'] },
  { city: 'Palakkad', region: 'Kerala', country: 'India', lat: 10.7867, lon: 76.6548, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['palghat'] },
  { city: 'Mumbai', region: 'Maharashtra', country: 'India', lat: 19.0760, lon: 72.8777, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['bombay'] },
  { city: 'Pune', region: 'Maharashtra', country: 'India', lat: 18.5204, lon: 73.8567, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Nagpur', region: 'Maharashtra', country: 'India', lat: 21.1458, lon: 79.0882, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'New Delhi', region: 'Delhi', country: 'India', lat: 28.6139, lon: 77.2090, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['delhi'] },
  { city: 'Kolkata', region: 'West Bengal', country: 'India', lat: 22.5726, lon: 88.3639, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['calcutta'] },
  { city: 'Ahmedabad', region: 'Gujarat', country: 'India', lat: 23.0225, lon: 72.5714, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Surat', region: 'Gujarat', country: 'India', lat: 21.1702, lon: 72.8311, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Jaipur', region: 'Rajasthan', country: 'India', lat: 26.9124, lon: 75.7873, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Lucknow', region: 'Uttar Pradesh', country: 'India', lat: 26.8467, lon: 80.9462, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Varanasi', region: 'Uttar Pradesh', country: 'India', lat: 25.3176, lon: 82.9739, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330, aliases: ['kashi', 'benares'] },
  { city: 'Patna', region: 'Bihar', country: 'India', lat: 25.5941, lon: 85.1376, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Bhubaneswar', region: 'Odisha', country: 'India', lat: 20.2961, lon: 85.8245, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Chandigarh', region: 'Chandigarh', country: 'India', lat: 30.7333, lon: 76.7794, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Indore', region: 'Madhya Pradesh', country: 'India', lat: 22.7196, lon: 75.8577, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Bhopal', region: 'Madhya Pradesh', country: 'India', lat: 23.2599, lon: 77.4126, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },
  { city: 'Guwahati', region: 'Assam', country: 'India', lat: 26.1445, lon: 91.7362, ianaTimezone: 'Asia/Kolkata', defaultUtcOffsetMin: 330 },

  // Global Cities
  { city: 'Singapore', region: 'Singapore', country: 'Singapore', lat: 1.3521, lon: 103.8198, ianaTimezone: 'Asia/Singapore', defaultUtcOffsetMin: 480 },
  { city: 'Kuala Lumpur', region: 'Federal Territory', country: 'Malaysia', lat: 3.1390, lon: 101.6869, ianaTimezone: 'Asia/Kuala_Lumpur', defaultUtcOffsetMin: 480 },
  { city: 'Colombo', region: 'Western Province', country: 'Sri Lanka', lat: 6.9271, lon: 79.8612, ianaTimezone: 'Asia/Colombo', defaultUtcOffsetMin: 330 },
  { city: 'Dubai', region: 'Dubai', country: 'UAE', lat: 25.2048, lon: 55.2708, ianaTimezone: 'Asia/Dubai', defaultUtcOffsetMin: 240 },
  { city: 'London', region: 'England', country: 'UK', lat: 51.5072, lon: -0.1276, ianaTimezone: 'Europe/London', defaultUtcOffsetMin: 0 },
  { city: 'New York', region: 'New York', country: 'USA', lat: 40.7128, lon: -74.0060, ianaTimezone: 'America/New_York', defaultUtcOffsetMin: -300, aliases: ['nyc'] },
  { city: 'Chicago', region: 'Illinois', country: 'USA', lat: 41.8781, lon: -87.6298, ianaTimezone: 'America/Chicago', defaultUtcOffsetMin: -360 },
  { city: 'Dallas', region: 'Texas', country: 'USA', lat: 32.7767, lon: -96.7970, ianaTimezone: 'America/Chicago', defaultUtcOffsetMin: -360 },
  { city: 'San Francisco', region: 'California', country: 'USA', lat: 37.7749, lon: -122.4194, ianaTimezone: 'America/Los_Angeles', defaultUtcOffsetMin: -480 },
  { city: 'San Jose', region: 'California', country: 'USA', lat: 37.3382, lon: -121.8863, ianaTimezone: 'America/Los_Angeles', defaultUtcOffsetMin: -480 },
  { city: 'Los Angeles', region: 'California', country: 'USA', lat: 34.0522, lon: -118.2437, ianaTimezone: 'America/Los_Angeles', defaultUtcOffsetMin: -480 },
  { city: 'Seattle', region: 'Washington', country: 'USA', lat: 47.6062, lon: -122.3321, ianaTimezone: 'America/Los_Angeles', defaultUtcOffsetMin: -480 },
  { city: 'Toronto', region: 'Ontario', country: 'Canada', lat: 43.6532, lon: -79.3832, ianaTimezone: 'America/Toronto', defaultUtcOffsetMin: -300 },
  { city: 'Sydney', region: 'New South Wales', country: 'Australia', lat: -33.8688, lon: 151.2093, ianaTimezone: 'Australia/Sydney', defaultUtcOffsetMin: 600 },
  { city: 'Melbourne', region: 'Victoria', country: 'Australia', lat: -37.8136, lon: 144.9631, ianaTimezone: 'Australia/Melbourne', defaultUtcOffsetMin: 600 },
  { city: 'Tokyo', region: 'Tokyo', country: 'Japan', lat: 35.6762, lon: 139.6503, ianaTimezone: 'Asia/Tokyo', defaultUtcOffsetMin: 540 },
  { city: 'Frankfurt', region: 'Hesse', country: 'Germany', lat: 50.1109, lon: 8.6821, ianaTimezone: 'Europe/Berlin', defaultUtcOffsetMin: 60 },
  { city: 'Paris', region: 'Ile-de-France', country: 'France', lat: 48.8566, lon: 2.3522, ianaTimezone: 'Europe/Paris', defaultUtcOffsetMin: 60 }
];

export function formatUtcOffset(offsetMin: number): string {
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(Math.round(offsetMin));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Resolves exact historical UTC offset in minutes for a specific DOB + TOB and IANA timezone
 * using the local JS/Node ICU engine (handles historical DST accurately, zero network calls).
 */
export function resolveHistoricalUtcOffsetMin(
  dob: string,
  tob: string,
  ianaTimezone: string,
  fallbackMin: number
): number {
  try {
    const [y, m, d] = dob.split('-').map(Number);
    const [hh, mm = 0, ss = 0] = tob.split(':').map(Number);
    if (!y || !m || !d || Number.isNaN(hh)) return fallbackMin;

    // Approximate UTC probe, then evaluate local offset at that instant
    const approxUtc = new Date(Date.UTC(y, m - 1, d, hh, mm, ss) - fallbackMin * 60000);
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: ianaTimezone,
      timeZoneName: 'longOffset',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const parts = fmt.formatToParts(approxUtc);
    const tzName = parts.find(p => p.type === 'timeZoneName')?.value || '';
    const match = tzName.match(/GMT([+-])(\d{1,2}):?(\d{2})?/i);
    if (match) {
      const sign = match[1] === '-' ? -1 : 1;
      const oh = parseInt(match[2], 10);
      const om = parseInt(match[3] || '0', 10);
      return sign * (oh * 60 + om);
    }
    if (/^GMT$/i.test(tzName.trim()) || /^UTC$/i.test(tzName.trim())) return 0;
  } catch {}
  return fallbackMin;
}

export function matchOfflineCity(placeQuery: string): OfflineCityEntry | null {
  const norm = String(placeQuery || '').trim().toLowerCase();
  if (!norm) return null;

  // 1. Exact city name match
  for (const c of OFFLINE_CITIES_DB) {
    if (c.city.toLowerCase() === norm) return c;
    if (c.aliases?.some(a => a.toLowerCase() === norm)) return c;
  }

  // 2. Substring match on "City, State, Country"
  const tokens = norm.split(/[,/()-]+/).map(t => t.trim()).filter(Boolean);
  for (const t of tokens) {
    for (const c of OFFLINE_CITIES_DB) {
      if (c.city.toLowerCase() === t || c.aliases?.some(a => a.toLowerCase() === t)) {
        return c;
      }
    }
  }

  for (const c of OFFLINE_CITIES_DB) {
    if (
      norm.includes(c.city.toLowerCase()) ||
      c.city.toLowerCase().includes(norm) ||
      c.aliases?.some(a => norm.includes(a.toLowerCase()))
    ) {
      return c;
    }
  }

  // 3. Regional fallback if someone types "Tamil Nadu, India" or "India"
  if (norm.includes('tamil nadu') || norm.includes('tamilnadu')) {
    return OFFLINE_CITIES_DB[0]; // Chennai
  }
  if (norm.includes('india')) {
    return OFFLINE_CITIES_DB[0];
  }

  return null;
}

export function resolvePlaceOffline(params: {
  place: string;
  dob: string;
  tob: string;
  lat?: number;
  lon?: number;
  timezoneOffsetMin?: number;
  ianaTimezone?: string;
}): ResolvedPlaceLocation {
  const { place, dob, tob, lat, lon, timezoneOffsetMin, ianaTimezone } = params;

  const hasManualCoords =
    typeof lat === 'number' &&
    !Number.isNaN(lat) &&
    typeof lon === 'number' &&
    !Number.isNaN(lon);

  const matched = matchOfflineCity(place);

  if (hasManualCoords) {
    const tz = ianaTimezone || matched?.ianaTimezone || 'UTC';
    const offsetMin =
      typeof timezoneOffsetMin === 'number' && !Number.isNaN(timezoneOffsetMin)
        ? timezoneOffsetMin
        : resolveHistoricalUtcOffsetMin(dob, tob, tz, matched?.defaultUtcOffsetMin ?? Math.round((lon! / 15) * 60));

    return {
      placeLabel: place || `${lat!.toFixed(4)}, ${lon!.toFixed(4)}`,
      matchedCity: matched?.city || place || 'Custom Coordinates',
      country: matched?.country || 'Custom',
      lat: lat!,
      lon: lon!,
      ianaTimezone: tz,
      utcOffsetMin: offsetMin,
      utcOffsetLabel: formatUtcOffset(offsetMin),
      source: 'manual_coordinates'
    };
  }

  if (matched) {
    const offsetMin =
      typeof timezoneOffsetMin === 'number' && !Number.isNaN(timezoneOffsetMin)
        ? timezoneOffsetMin
        : resolveHistoricalUtcOffsetMin(dob, tob, matched.ianaTimezone, matched.defaultUtcOffsetMin);

    return {
      placeLabel: place || `${matched.city}, ${matched.region}, ${matched.country}`,
      matchedCity: matched.city,
      country: matched.country,
      lat: matched.lat,
      lon: matched.lon,
      ianaTimezone: matched.ianaTimezone,
      utcOffsetMin: offsetMin,
      utcOffsetLabel: formatUtcOffset(offsetMin),
      source: 'offline_city_db'
    };
  }

  throw new Error(
    `Could not resolve "${place}" in the offline city database. Please choose a listed city or supply manual Latitude & Longitude coordinates.`
  );
}
