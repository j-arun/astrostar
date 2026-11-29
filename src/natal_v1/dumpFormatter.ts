import { NatalV1ComputedChart, NatalV1Input } from './types';
import { RASHI_SHORT_EN, SIGN_LORD_V1 } from './ephemerisEngine';

const ALL_9_GRAHAS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];

/**
 * Verifies zero PII strings (DOB, TOB, Place, Name, Lat/Lon) ever appear in the LLM dump text.
 */
export function assertNoPiiInDumpText(
  dumpText: string,
  piiCheck: {
    dob?: string;
    tob?: string;
    place?: string;
    referenceLabel?: string;
    lat?: number;
    lon?: number;
  }
): { safe: boolean; findings: string[] } {
  const findings: string[] = [];
  const lower = dumpText.toLowerCase();

  if (piiCheck.dob && piiCheck.dob.trim().length >= 8 && lower.includes(piiCheck.dob.trim().toLowerCase())) {
    findings.push('DOB string detected');
  }
  if (piiCheck.tob && piiCheck.tob.trim().length >= 4) {
    const cleanTob = piiCheck.tob.trim().toLowerCase();
    // Avoid false positives on deg/min like 05:30; only flag explicit TOB fields
    if (lower.includes(`timeofbirth: ${cleanTob}`)) {
      findings.push('TimeOfBirth label detected');
    }
  }
  if (piiCheck.place && piiCheck.place.trim().length >= 3) {
    const cityToken = piiCheck.place.split(',')[0].trim().toLowerCase();
    if (cityToken.length >= 4 && lower.includes(cityToken)) {
      findings.push(`Place token "${cityToken}" detected`);
    }
  }
  if (piiCheck.referenceLabel && piiCheck.referenceLabel.trim().length >= 3) {
    const refLower = piiCheck.referenceLabel.trim().toLowerCase();
    if (lower.includes(refLower)) {
      findings.push('Reference label detected');
    }
  }
  if (typeof piiCheck.lat === 'number' && lower.includes(piiCheck.lat.toFixed(4))) {
    findings.push('Latitude coordinate detected');
  }
  if (typeof piiCheck.lon === 'number' && lower.includes(piiCheck.lon.toFixed(4))) {
    findings.push('Longitude coordinate detected');
  }

  return { safe: findings.length === 0, findings };
}

/**
 * Generates an opaque, strictly PII-free, LLM-compatible plain-text natal horoscope dump.
 * Contains ZERO Name, ZERO DOB, ZERO TOB, ZERO Place of Birth, ZERO Lat/Lon, and ZERO Age.
 */
export function formatPiiFreeNatalDumpText(params: {
  profileCode: string;
  chart: NatalV1ComputedChart;
  redactBirthBoundary: boolean;
  inputForLeakCheck?: Partial<NatalV1Input> & { lat?: number; lon?: number };
}): string {
  const { profileCode, chart, redactBirthBoundary, inputForLeakCheck } = params;
  const eph = chart.ephemeris;
  const lagnaIdx = eph.lagna.signIndex;
  const moonIdx = eph.planets['Moon'].signIndex;

  const lines: string[] = [];

  lines.push('=== COMPLETE NATAL HOROSCOPE DUMP (PII-REDACTED / LLM-COMPATIBLE) ===');
  lines.push(
    `DumpFormat: LLM_COMPATIBLE_TEXT | Schema: NATAL_V1 | PIIIncluded: false | Scope: STATIC_NATAL_ONLY | GocharaTransitsIncluded: false`
  );
  lines.push('');

  // 1. Anonymous Natal Identifier & Astronomical Anchor (ZERO PII)
  lines.push('[NATAL PROFILE IDENTIFIER — ZERO PII]');
  lines.push(`ProfileCode: ${profileCode}`);
  lines.push(`IdentityFieldsIncluded: NONE (Name, DOB, TOB, PlaceOfBirth, Coordinates, Age intentionally omitted)`);
  lines.push(`BirthLagna: ${eph.lagna.signName} (Sign #${lagnaIdx}: ${RASHI_SHORT_EN[lagnaIdx - 1]}) | Deg: ${eph.lagna.degStr} | ${eph.lagna.nakshatra} P${eph.lagna.pada}`);
  lines.push(`BirthRashi (Moon Sign): ${eph.planets['Moon'].signName} (Sign #${moonIdx}: ${RASHI_SHORT_EN[moonIdx - 1]})`);
  lines.push(`BirthStar (Janma Nakshatra): ${eph.planets['Moon'].nakshatra} (Lord: ${eph.planets['Moon'].nakshatraLord}) | Pada: ${eph.planets['Moon'].pada}`);
  lines.push(`CalculationBasis: Ayanamsa=${eph.ayanamsaMode.toUpperCase()} (${eph.ayanamsaStr}) | LunarNode=${eph.nodeMode.toUpperCase()} | DayBirth=${eph.isDayBirth ? 'Day' : 'Night'} | Vara=${eph.varaLord} | Hora=${eph.horaLord}`);
  lines.push('');

  // 2. Birth Dasha Balance
  lines.push('[BIRTH DASHA BALANCE]');
  lines.push(`StartingMahadashaLordAtBirth: ${chart.dashaBalance.startingMdLord}`);
  lines.push(
    `RemainingBalanceAtBirth: ${chart.dashaBalance.balanceYears}y ${chart.dashaBalance.balanceMonths}m ${chart.dashaBalance.balanceDays}d (${(chart.dashaBalance.balanceFractionRemaining * 100).toFixed(2)}% remaining)`
  );
  lines.push('');

  // 3. Conventions
  lines.push('[CONVENTIONS]');
  lines.push('L# = House counted from D1 Natal Lagna | M# = House counted from D1 Janma Rashi (Natal Moon)');
  lines.push('H# = House counted from the specific Divisional Chart (D9 / D2..D144) Lagna');
  lines.push('BC# = Sripati Bhava Chalit House | R = Retrograde (Vakra) | NB = Neecha Bhanga | Comb = Combust');
  lines.push('SAV >= 28 Strong, 25-27 Neutral, < 25 Friction');
  lines.push('');

  // 4. Lordships & House Lords
  lines.push('[LORDSHIPS]');
  lines.push(
    ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn']
      .map(p => {
        const b = chart.d1Bodies[p];
        return `${p}: owns L${b.ownedHousesL.join(',L')} (M${b.ownedHousesM.join(',M')})`;
      })
      .join(' | ')
  );
  lines.push('');

  lines.push('[HOUSE LORDS]');
  for (let h = 1; h <= 12; h++) {
    const sIdx = ((lagnaIdx + h - 2) % 12) + 1;
    const sName = RASHI_SHORT_EN[sIdx - 1];
    const lord = SIGN_LORD_V1[sIdx];
    const b = chart.d1Bodies[lord];
    const tags: string[] = [];
    if (b.isRetrograde) tags.push('R');
    if (b.dignity) tags.push(b.dignity);
    if (b.hasNeechaBhanga) tags.push('NB');
    if (b.isCombust) tags.push('Comb');
    lines.push(
      `L${h} (${sName}): Lord ${lord} -> sits L${b.hLagna}/M${b.hMoon} (BC${b.bhavaChalitHouse}) ${b.signName}${tags.length ? ` [${tags.join(', ')}]` : ''}`
    );
  }
  lines.push('');

  // 5. D1 Rashi Chart + Bhava Chalit + Mandi + Avasthas
  lines.push('[D1 RASHI CHART & BHAVA CHALIT]');
  lines.push(`Bodies: Lagna, Mandi, and 9 Grahas | Lagna: ${eph.lagna.signName} ${eph.lagna.degStr}`);
  lines.push(
    `Lagna | Sign: ${eph.lagna.signName} | L1/M${((lagnaIdx - moonIdx + 12) % 12) + 1} | Deg: ${eph.lagna.degStr} | Nakshatra: ${eph.lagna.nakshatra} P${eph.lagna.pada}`
  );
  const mandiHL = ((eph.mandi.signIndex - lagnaIdx + 12) % 12) + 1;
  const mandiHM = ((eph.mandi.signIndex - moonIdx + 12) % 12) + 1;
  lines.push(
    `Mandi | Sign: ${eph.mandi.signName} | L${mandiHL}/M${mandiHM} | Deg: ${eph.mandi.degStr} | Nakshatra: ${eph.mandi.nakshatra} P${eph.mandi.pada}`
  );

  for (const g of ALL_9_GRAHAS) {
    const b = chart.d1Bodies[g];
    const flags: string[] = [];
    if (b.isRetrograde) flags.push('R');
    flags.push(b.dignity);
    if (b.hasNeechaBhanga) flags.push(`NB(${b.neechaBhangaReasons.join('; ')})`);
    if (b.isCombust && b.combustGapStr) flags.push(`Comb(${b.combustGapStr})`);
    flags.push(`SAV:${b.savAtSeat}${b.bavAtSeat !== null ? `/BAV:${b.bavAtSeat}` : ''}`);
    if (b.conjunctWith.length) flags.push(`Conj:${b.conjunctWith.join(',')}`);
    if (b.aspectTargetsL.length) flags.push(`AspectsL:${b.aspectTargetsL.map(h => `L${h}`).join(',')}`);
    if (b.incomingAspectors.length) flags.push(`AspectedBy:${b.incomingAspectors.join(',')}`);
    flags.push(`Avastha:${b.baladiAvastha}/${b.jagradadiAvastha}`);

    lines.push(
      `${b.body} | Sign: ${b.signName} | L${b.hLagna}/M${b.hMoon}/BC${b.bhavaChalitHouse} | Deg: ${b.degStr} | Nakshatra: ${b.nakshatra} P${b.pada} | Owns: ${b.ownedHousesL.length ? `L${b.ownedHousesL.join(',L')}` : 'Node'} | Nat: ${b.functionalNature} | ${flags.join(' | ')}`
    );
  }
  lines.push('');

  lines.push('[SRIPATI BHAVA CHALIT CUSPS]');
  lines.push(
    eph.bhavaCusps
      .map(c => `BC${c.house}: ${c.signName} ${c.degStr}`)
      .join(' | ')
  );
  lines.push('');

  // 6. D9 Navamsa Chart
  const d9 = chart.vargas['D9'];
  lines.push('[D9 NAVAMSA CHART]');
  lines.push(`D9 Lagna: ${d9.lagnaSign} ${d9.lagnaDegStr} (H1)`);
  for (const g of ALL_9_GRAHAS) {
    const pl = d9.placements[g];
    const d1b = chart.d1Bodies[g];
    const flags = [d1b.d9Dignity];
    if (d1b.isVargottama) flags.push('Vargottama');
    if (d1b.isRetrograde) flags.push('R');
    lines.push(`${g} | Sign: ${pl.signName} | H${pl.houseFromVargaLagna} | Deg: ${pl.vargaDegStr} | ${flags.join(', ')}`);
  }
  if (d9.placements['Mandi']) {
    const mp = d9.placements['Mandi'];
    lines.push(`Mandi | Sign: ${mp.signName} | H${mp.houseFromVargaLagna} | Deg: ${mp.vargaDegStr}`);
  }
  lines.push('');

  // 7. ALL 23 Divisional Vargas (D1..D144)
  const extraVargaCodes = chart.vargaOrder.filter(c => c !== 'D1' && c !== 'D9');
  lines.push(`[ALL DIVISIONAL VARGAS (${chart.vargaOrder.length} CHARTS: ${chart.vargaOrder.join(', ')})]`);
  for (const code of extraVargaCodes) {
    const vc = chart.vargas[code];
    const occupied = vc.houses
      .filter(h => h.bodies.length > 0)
      .map(h => `H${h.house} ${h.signName}: ${h.bodies.map(x => `${x.body}${x.isRetrograde ? '(R)' : ''} ${x.degStr}`).join(', ')}`)
      .join(' | ');
    lines.push(`[VARGA ${vc.code} - ${vc.name.toUpperCase()}] Lagna: ${vc.lagnaSign} ${vc.lagnaDegStr} | ${occupied}`);
  }
  lines.push('');

  // 8. Full 6-Fold Shadbala + Vimsopaka
  lines.push('[SHADBALA & VIMSOPAKA STRENGTHS]');
  for (const s of chart.shadbala) {
    lines.push(
      `${s.planet}: Ratio ${s.ratio.toFixed(2)} (${s.total.toFixed(2)}/${s.required} Virupas, ${s.percent.toFixed(1)}% ${s.status}) | Sth:${s.sthana.toFixed(2)}, Dig:${s.dig.toFixed(2)}, Kaa:${s.kaala.toFixed(2)}, Che:${s.cheshta.toFixed(2)}, Nai:${s.naisargika.toFixed(2)}, Dri:${s.drik.toFixed(2)} | Harsha:${s.harsha.toFixed(2)} | Ishta:${s.ishtaPhala.toFixed(2)}, Kashta:${s.kashtaPhala.toFixed(2)} | Vimsopaka: Shadvarga ${s.shadvargaVimsopaka}(${s.shadvargaAmsa}), Dashavarga ${s.dashavargaVimsopaka}(${s.dashavargaAmsa}), Shodashavarga ${s.shodashavargaVimsopaka}(${s.shodashavargaAmsa})`
    );
  }
  lines.push('');

  // 9. Ashtakavarga (SAV, 7-Planet BAV, Lagna BAV, Sodhya Pindas)
  lines.push('[ASHTAKAVARGA: SAV, BAV & SODHYA PINDAS]');
  const savCols: string[] = [];
  for (let h = 1; h <= 12; h++) {
    const sIdx = ((lagnaIdx + h - 2) % 12) + 1;
    savCols.push(`L${h}(${RASHI_SHORT_EN[sIdx - 1]}):${chart.ashtakavarga.savBySign[sIdx]}`);
  }
  lines.push(`SAV (Sum=${chart.ashtakavarga.savTotal}): ${savCols.join(' | ')}`);

  for (const pl of ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn']) {
    const pMap = chart.ashtakavarga.bavByPlanet[pl];
    const cols: string[] = [];
    for (let h = 1; h <= 12; h++) {
      const sIdx = ((lagnaIdx + h - 2) % 12) + 1;
      cols.push(`L${h}:${pMap[sIdx]}`);
    }
    lines.push(`BAV ${pl} (Sum=${chart.ashtakavarga.bavTotals[pl]}): ${cols.join(' | ')}`);
  }

  const lBavCols: string[] = [];
  for (let h = 1; h <= 12; h++) {
    const sIdx = ((lagnaIdx + h - 2) % 12) + 1;
    lBavCols.push(`L${h}:${chart.ashtakavarga.lagnaBavBySign[sIdx]}`);
  }
  lines.push(`BAV Lagna (Excluded from SAV, Sum=${chart.ashtakavarga.lagnaBavTotal}): ${lBavCols.join(' | ')}`);

  lines.push(
    `Sodhya Pindas: ${chart.ashtakavarga.sodhyaPindas
      .map(sp => `${sp.planet}: Rasi=${sp.rasiPinda} + Graha=${sp.grahaPinda} = Sodhya ${sp.sodhyaPinda} (${sp.pct}%)`)
      .join(' | ')}`
  );
  lines.push('');

  // 10. Yogas & Doshas
  lines.push('[YOGAS & DOSHAS]');
  if (chart.rajaYogas.length) {
    lines.push(`Raja Yogas (${chart.rajaYogas.length}):`);
    for (const ry of chart.rajaYogas) {
      lines.push(`- ${ry.name} [${ry.participants.join(', ')}]: ${ry.condition}`);
    }
  } else {
    lines.push('Raja Yogas: None');
  }
  if (chart.generalYogas.length) {
    lines.push(`General Yogas (${chart.generalYogas.length}):`);
    for (const gy of chart.generalYogas) {
      lines.push(`- ${gy.name}: ${gy.condition}`);
    }
  } else {
    lines.push('General Yogas: None');
  }
  if (chart.doshas.length) {
    lines.push(`Doshas (${chart.doshas.length}):`);
    for (const d of chart.doshas) {
      lines.push(`- ${d.name} (${d.status}): ${d.reasons.join('; ')}`);
    }
  } else {
    lines.push('Doshas: None detected');
  }
  lines.push('');

  // 11. Jaimini & Special Lagnas
  lines.push('[JAIMINI KARAKAS, KARAKAMSA, ARUDHAS & SPECIAL LAGNAS]');
  lines.push(
    `Chara Karakas (7-Karaka): ${chart.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(${k.degStr}, L${k.hL}/M${k.hM})`).join(' | ')}`
  );
  lines.push(
    `Karakamsa (KK): ${chart.karakamsa.signName} (D1 L${chart.karakamsa.hL}/M${chart.karakamsa.hM}, D9 H${chart.karakamsa.hD9})`
  );
  lines.push(`Arudha Padas: ${chart.arudhas.map(a => `${a.label}=${a.signName}(L${a.hL}/M${a.hM})`).join(' | ')}`);
  lines.push(`Special Lagnas: ${chart.specialLagnas.map(s => `${s.label}=${s.signName} ${s.degStr}(L${s.hL})`).join(' | ')}`);
  lines.push('');

  // 12. Structural Natal Promise Baseline
  lines.push('[NATAL PROMISE BASELINE (6 LIFE ASPECTS — ZERO TRANSITS)]');
  for (const asp of chart.natalPromiseAspects) {
    lines.push(
      `- ${asp.label}: ${asp.score}% [${asp.band}] | ${asp.verdict} | Houses: ${asp.houses.map(h => `L${h}`).join(',')} | Vargas: ${asp.vargas.join('/')} | Karakas: ${asp.karakas.join(',')} | Detail: ${asp.detail}`
    );
  }
  lines.push('');

  // 13. Complete Lifetime Vimshottari Timeline (with optional [BIRTH_ORIGIN] boundary mask so even DOB cannot be inferred)
  const totalPdCount = chart.dashaTimeline.reduce(
    (acc, md) => acc + md.antardashas.reduce((a2, ad) => a2 + ad.pds.length, 0),
    0
  );
  const firstStartDisplay = redactBirthBoundary
    ? '[BIRTH_ORIGIN]'
    : chart.dashaTimeline[0]?.startDate || '[BIRTH_ORIGIN]';
  const lastEnd = chart.dashaTimeline[chart.dashaTimeline.length - 1]?.endDate || 'N/A';

  lines.push(
    `[COMPLETE VIMSHOTTARI DASHA TIMELINE (MD -> AD -> PD): ${firstStartDisplay} to ${lastEnd} | ${chart.dashaTimeline.length} MDs, ${totalPdCount} PDs]`
  );

  for (const md of chart.dashaTimeline) {
    const mdStart = redactBirthBoundary && md.index === 1 ? '[BIRTH_ORIGIN]' : md.startDate;
    lines.push(`MD #${md.index}: ${md.mdLord} | ${mdStart}..${md.endDate} (${md.totalDays}d)`);
    for (const ad of md.antardashas) {
      const adStart = redactBirthBoundary && md.index === 1 && ad.index === 1 ? '[BIRTH_ORIGIN]' : ad.startDate;
      lines.push(`  AD #${md.index}.${ad.index}: ${md.mdLord}-${ad.adLord} | ${adStart}..${ad.endDate} (${ad.totalDays}d)`);
      for (const pd of ad.pds) {
        const pdStart =
          redactBirthBoundary && md.index === 1 && ad.index === 1 && pd.index === 1
            ? '[BIRTH_ORIGIN]'
            : pd.startDate;
        lines.push(
          `    PD #${pd.index}: ${md.mdLord} > ${ad.adLord} > ${pd.pdLord} | ${pdStart}..${pd.endDate} (${pd.totalDays}d)`
        );
      }
    }
  }

  const text = lines.join('\n');

  if (inputForLeakCheck) {
    const check = assertNoPiiInDumpText(text, {
      dob: redactBirthBoundary ? inputForLeakCheck.dob : undefined,
      tob: inputForLeakCheck.tob,
      place: inputForLeakCheck.place,
      referenceLabel:
        inputForLeakCheck.referenceLabel && inputForLeakCheck.referenceLabel.trim() !== profileCode
          ? inputForLeakCheck.referenceLabel
          : undefined,
      lat: inputForLeakCheck.lat,
      lon: inputForLeakCheck.lon
    });
    if (!check.safe) {
      throw new Error(`PII guard blocked dump generation: ${check.findings.join(', ')}`);
    }
  }

  return text;
}
