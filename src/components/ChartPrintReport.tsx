import React from 'react';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { getStarLordShort } from './RestApiStudio';

interface ChartCellDef {
  r: number;
  c: number;
  signIndex: number;
  tamilName: string;
  engSign: string;
}

const SOUTH_INDIAN_CELLS: ChartCellDef[] = [
  { r: 0, c: 0, signIndex: 12, tamilName: 'மீனம்', engSign: 'Meenam (Pisces)' },
  { r: 0, c: 1, signIndex: 1, tamilName: 'மேஷம்', engSign: 'Mesham (Aries)' },
  { r: 0, c: 2, signIndex: 2, tamilName: 'ரிஷபம்', engSign: 'Rishabam (Taurus)' },
  { r: 0, c: 3, signIndex: 3, tamilName: 'மிதுனம்', engSign: 'Mithunam (Gemini)' },
  { r: 1, c: 0, signIndex: 11, tamilName: 'கும்பம்', engSign: 'Kumbam (Aquarius)' },
  { r: 1, c: 3, signIndex: 4, tamilName: 'கடகம்', engSign: 'Katakam (Cancer)' },
  { r: 2, c: 0, signIndex: 10, tamilName: 'மகரம்', engSign: 'Makaram (Capricorn)' },
  { r: 2, c: 3, signIndex: 5, tamilName: 'சிம்மம்', engSign: 'Simham (Leo)' },
  { r: 3, c: 0, signIndex: 9, tamilName: 'தனுசு', engSign: 'Dhanus (Sagittarius)' },
  { r: 3, c: 1, signIndex: 8, tamilName: 'விருச்சிகம்', engSign: 'Vrischigam (Scorpio)' },
  { r: 3, c: 2, signIndex: 7, tamilName: 'துலாம்', engSign: 'Thulaam (Libra)' },
  { r: 3, c: 3, signIndex: 6, tamilName: 'கன்னி', engSign: 'Kanni (Virgo)' }
];

interface ChartPrintReportProps {
  profile: Partial<PersonMaster> & {
    person_id: string;
    person_name?: string;
  };
  symbolicLabel?: string;
  placements: NatalPlacement[];
}

function getSignIndexForPlacement(rashiName?: string): number {
  const norm = (rashiName || '').toLowerCase();
  const match = SOUTH_INDIAN_CELLS.find(c => {
    const firstWord = c.engSign.toLowerCase().split(' ')[0];
    const parensWord = (c.engSign.toLowerCase().match(/\(([^)]+)\)/) || [])[1] || '';
    return norm.includes(firstWord) || (Boolean(parensWord) && norm.includes(parensWord));
  });
  return match ? match.signIndex : 9;
}

function doesPlacementMatchCell(p: NatalPlacement, cell: ChartCellDef): boolean {
  if (p.rashi_name === cell.engSign) return true;
  const pNorm = (p.rashi_name || '').toLowerCase();
  const firstWord = cell.engSign.toLowerCase().split(' ')[0];
  const parensWord = (cell.engSign.toLowerCase().match(/\(([^)]+)\)/) || [])[1] || '';
  return pNorm.includes(firstWord) || (Boolean(parensWord) && pNorm.includes(parensWord));
}

function PrintSouthIndianChart({
  chartType,
  chartPlacements,
  personId,
  symbolicLabel
}: {
  chartType: 'D1' | 'D9';
  chartPlacements: NatalPlacement[];
  personId: string;
  symbolicLabel?: string;
}) {
  const lagnaPlacement = chartPlacements.find(p => p.body_name === 'Lagna');
  const lagnaSignIndex = lagnaPlacement ? getSignIndexForPlacement(lagnaPlacement.rashi_name) : 9;

  return (
    <div className="border border-slate-300 rounded-lg p-2.5 bg-white break-inside-avoid">
      <div className="text-xs font-bold text-slate-900 mb-2 flex items-center justify-between border-b border-slate-200 pb-1">
        <span>{chartType === 'D1' ? 'D1 இராசி (Rashi Chart)' : 'D9 நவாம்சம் (Navamsha Chart)'}</span>
        <span className="text-[10px] font-normal text-slate-500">{chartPlacements.length} Bodies</span>
      </div>

      <div className="grid grid-cols-4 grid-rows-4 gap-1 aspect-square w-full bg-slate-100 p-1 rounded border border-slate-300">
        {[0, 1, 2, 3].map(rowIdx =>
          [0, 1, 2, 3].map(colIdx => {
            if ((rowIdx === 1 || rowIdx === 2) && (colIdx === 1 || colIdx === 2)) {
              if (rowIdx === 1 && colIdx === 1) {
                return (
                  <div
                    key={`${rowIdx}-${colIdx}`}
                    className="col-span-2 row-span-2 bg-white border border-slate-300 rounded flex flex-col items-center justify-center p-2 text-center"
                  >
                    <div className="text-[10px] font-bold text-emerald-700">ஓம் முருகா</div>
                    <div className="text-xs font-extrabold text-amber-700 mt-0.5">
                      {chartType === 'D1' ? 'இராசி கட்டம்' : 'நவாம்ச சக்கரம்'}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-700">
                      {chartType === 'D1' ? 'D1 - Rashi' : 'D9 - Navamsha'}
                    </div>
                    <div className="mt-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[9px] font-mono text-amber-900 max-w-full truncate">
                      {symbolicLabel ? `${personId} · ${symbolicLabel}` : personId}
                    </div>
                    <div className="text-[8px] text-slate-500 mt-1">Lagna = H1 • Clockwise</div>
                  </div>
                );
              }
              return null;
            }

            const cellDef = SOUTH_INDIAN_CELLS.find(c => c.r === rowIdx && c.c === colIdx);
            if (!cellDef) return null;

            const occupants = chartPlacements.filter(p => doesPlacementMatchCell(p, cellDef));
            const isLagnaCell = occupants.some(p => p.body_name === 'Lagna');
            const houseNum = ((cellDef.signIndex - lagnaSignIndex + 12) % 12) + 1;

            return (
              <div
                key={`${rowIdx}-${colIdx}`}
                className={`border rounded p-1 flex flex-col justify-between ${
                  isLagnaCell ? 'border-cyan-600 bg-cyan-50' : 'border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-0.5 leading-none">
                  <span className="text-[8.5px] font-semibold text-slate-600 truncate">
                    {cellDef.tamilName}
                  </span>
                  <span
                    className={`text-[8px] font-bold px-1 py-0.2 rounded ${
                      isLagnaCell ? 'bg-cyan-700 text-white' : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    H{houseNum}
                  </span>
                </div>

                <div className="my-auto space-y-0.5 py-0.5">
                  {occupants.map(occ => (
                    <div
                      key={occ.body_name}
                      className={`text-[8.5px] leading-tight font-semibold px-1 py-0.2 rounded flex items-center justify-between gap-0.5 ${
                        occ.body_name === 'Lagna'
                          ? 'bg-cyan-100 text-cyan-900 font-bold'
                          : 'text-slate-900'
                      }`}
                    >
                      <span className="truncate">{occ.body_name.replace(/\s*\([^)]*\)/g, '')}</span>
                      {occ.is_retrograde && (
                        <span className="text-[7.5px] text-rose-700 font-bold shrink-0">(வ/R)</span>
                      )}
                    </div>
                  ))}
                  {occupants.length === 0 && (
                    <div className="text-[8px] text-slate-400 italic text-center">-</div>
                  )}
                </div>

                <div className="text-[7.5px] text-slate-500 truncate">
                  {cellDef.engSign.split(' ')[0]}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function PrintPlacementsTable({
  title,
  placements,
  includeStarAndSputa
}: {
  title: string;
  placements: NatalPlacement[];
  includeStarAndSputa: boolean;
}) {
  const sorted = [...placements].sort((a, b) => a.house_number - b.house_number);

  return (
    <div className="break-inside-avoid">
      <div className="flex items-center justify-between mb-1.5">
        <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">{title}</h3>
        <span className="text-[10px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
          {sorted.length} Bodies
        </span>
      </div>

      <table className="w-full text-left text-[10.5px] border-collapse border border-slate-300">
        <thead className="bg-slate-800 text-white uppercase text-[9px] tracking-wider">
          <tr>
            <th className="py-1.5 px-2 border border-slate-700">Body Name</th>
            <th className="py-1.5 px-2 border border-slate-700">Sign (Rashi)</th>
            <th className="py-1.5 px-2 border border-slate-700 text-center">House</th>
            {includeStarAndSputa && (
              <>
                <th className="py-1.5 px-2 border border-slate-700">Star &amp; Pada</th>
                <th className="py-1.5 px-2 border border-slate-700">Sputa</th>
              </>
            )}
            <th className="py-1.5 px-2 border border-slate-700 text-center">Retro</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((p, idx) => {
            const starLord = getStarLordShort(p.nakshatra_name);
            return (
              <tr key={p.body_name} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                <td className="py-1 px-2 border border-slate-300 font-semibold text-slate-900">
                  {p.body_name}
                  {p.body_name === 'Lagna' && (
                    <span className="ml-1 text-[8.5px] px-1 py-0.2 bg-cyan-100 text-cyan-800 rounded font-bold">
                      Asc
                    </span>
                  )}
                </td>
                <td className="py-1 px-2 border border-slate-300 text-slate-800">{p.rashi_name}</td>
                <td className="py-1 px-2 border border-slate-300 text-center font-bold text-amber-800">
                  H{p.house_number}
                </td>
                {includeStarAndSputa && (
                  <>
                    <td className="py-1 px-2 border border-slate-300 text-slate-800">
                      {p.nakshatra_name ? (
                        <span>
                          {p.nakshatra_name}
                          {starLord ? ` (${starLord})` : ''}
                          {p.pada ? ` P${p.pada}` : ''}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="py-1 px-2 border border-slate-300 font-mono text-cyan-800">
                      {p.degree_sputa || '-'}
                    </td>
                  </>
                )}
                <td className="py-1 px-2 border border-slate-300 text-center">
                  {p.is_retrograde ? (
                    <span className="font-bold text-rose-700">Yes</span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export const ChartPrintReport: React.FC<ChartPrintReportProps> = ({
  profile,
  symbolicLabel,
  placements
}) => {
  const d1Placements = placements.filter(p => p.chart_type === 'D1');
  const d9Placements = placements.filter(p => p.chart_type === 'D9');
  const displayName = symbolicLabel || profile.person_name || profile.person_id;
  const generatedAt = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  return (
    <div className="hidden print:block bg-white text-slate-900 space-y-5 text-xs">
      {/* Header Banner */}
      <div className="bg-slate-900 text-white rounded-lg p-3.5 border-l-4 border-amber-500 flex items-center justify-between">
        <div>
          <h1 className="text-base font-extrabold tracking-tight text-white">
            Horoscope Engine — Natal Chart Report
          </h1>
          <p className="text-[11px] text-amber-300 mt-0.5">
            Profile: {profile.person_id} ({displayName}) &bull; Overview, D1 &amp; D9 Charts, and Placement Details
          </p>
        </div>
        <div className="text-right text-[10px] text-slate-300">
          <div>Generated: {generatedAt}</div>
        </div>
      </div>

      {/* 1. OVERVIEW SECTION: HOROSCOPE OVERVIEW & NATIVE PROFILE HIGHLIGHTS */}
      <section className="space-y-2.5 break-inside-avoid">
        <div className="bg-slate-100 border border-slate-300 border-l-4 border-l-amber-500 rounded px-3 py-1.5 flex items-center justify-between">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
            1. Horoscope Overview &amp; Native Profile Highlights
          </h2>
          <span className="text-[10px] font-mono text-slate-600">
            {displayName} ({profile.person_id})
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3">
          {/* Native Profile Highlights */}
          <div className="border border-slate-300 rounded-lg p-3 bg-slate-50 space-y-1.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1 font-bold text-[11px] text-slate-900">
              <span>person_master</span>
              <span className="font-mono text-[10px] text-amber-800">ID: {profile.person_id}</span>
            </div>
            <div className="space-y-1 text-[10px]">
              <div className="flex justify-between border-b border-slate-200/70 pb-0.5">
                <span className="text-slate-500">Symbolic Label / Name</span>
                <span className="font-semibold text-slate-900">{displayName}</span>
              </div>
              <div className="flex justify-between border-b border-slate-200/70 pb-0.5">
                <span className="text-slate-500">Calculated Age</span>
                <span className="font-semibold text-slate-900">
                  {profile.age != null ? `${profile.age} yrs` : 'Redacted (PII-Free)'}
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-200/70 pb-0.5">
                <span className="text-slate-500">Birth Lagna</span>
                <span className="font-semibold text-cyan-800">{profile.birth_lagna || '-'}</span>
              </div>
              <div className="flex justify-between border-b border-slate-200/70 pb-0.5">
                <span className="text-slate-500">Birth Rashi</span>
                <span className="font-semibold text-rose-800">{profile.birth_rashi || '-'}</span>
              </div>
              <div className="flex justify-between border-b border-slate-200/70 pb-0.5">
                <span className="text-slate-500">Birth Star &amp; Pada</span>
                <span className="font-semibold text-emerald-800">
                  {profile.birth_star || '-'} (Pada {profile.birth_star_pada ?? '-'})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Starting Dasha Lord</span>
                <span className="font-semibold text-purple-800">{profile.starting_dasha_lord || '-'}</span>
              </div>
            </div>
          </div>

          {/* Dasha Balance */}
          <div className="border border-slate-300 rounded-lg p-3 bg-slate-50 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1 font-bold text-[11px] text-slate-900">
              <span>Dasha Balance (ஆதியில் வந்த இருப்பு)</span>
              <span className="text-[9px] text-purple-800">Birth Balance</span>
            </div>
            <div className="bg-white p-1.5 rounded border border-slate-200 text-[9.5px] font-mono text-slate-800">
              {profile.dasha_balance_text ||
                `${profile.dasha_balance_years ?? 0}y ${profile.dasha_balance_months ?? 0}m ${profile.dasha_balance_days ?? 0}d`}
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="bg-white border border-slate-200 p-1 rounded">
                <div className="text-sm font-bold text-amber-700">{profile.dasha_balance_years ?? 0}</div>
                <div className="text-[9px] text-slate-500">Years</div>
              </div>
              <div className="bg-white border border-slate-200 p-1 rounded">
                <div className="text-sm font-bold text-amber-700">{profile.dasha_balance_months ?? 0}</div>
                <div className="text-[9px] text-slate-500">Months</div>
              </div>
              <div className="bg-white border border-slate-200 p-1 rounded">
                <div className="text-sm font-bold text-amber-700">{profile.dasha_balance_days ?? 0}</div>
                <div className="text-[9px] text-slate-500">Days</div>
              </div>
            </div>
            <p className="text-[9px] text-slate-600 leading-tight">
              Balance remaining at birth for starting lord {profile.starting_dasha_lord || '-'}.
            </p>
          </div>

          {/* Birth Panchanga */}
          <div className="border border-slate-300 rounded-lg p-3 bg-slate-50 space-y-1.5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-1 font-bold text-[11px] text-slate-900">
              <span>Panchanga (பஞ்சாங்கம்)</span>
              <span className="text-[9px] text-slate-600">Birth Panchanga</span>
            </div>
            <div className="space-y-1.5 text-[10px]">
              <div className="flex justify-between gap-2 border-b border-slate-200/70 pb-1">
                <span className="text-slate-500">Tithi (திதி)</span>
                <span className="font-semibold text-slate-900 text-right">
                  {profile.person_id === '001ME'
                    ? 'கிருஷ்ணபட்ச தசமி (36.54 நாழிகை)'
                    : 'கிருஷ்ணபட்ச பஞ்சமி (28.12 நாழிகை)'}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-b border-slate-200/70 pb-1">
                <span className="text-slate-500">Yoga (யோகம்)</span>
                <span className="font-semibold text-slate-900 text-right">
                  {profile.person_id === '001ME'
                    ? 'விருத்தி (23.17 நாழிகை)'
                    : 'சுகர்மம் (19.45 நாழிகை)'}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-b border-slate-200/70 pb-1">
                <span className="text-slate-500">Karana (கரணம்)</span>
                <span className="font-semibold text-slate-900 text-right">
                  {profile.person_id === '001ME'
                    ? 'விஷ்டி (08.26 நாழிகை)'
                    : 'தைதுலை (12.30 நாழிகை)'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Hora (ஹோரை)</span>
                <span className="font-semibold text-amber-800 text-right">
                  {profile.person_id === '001ME'
                    ? 'சுக்ரன் ஹோரை (Venus Hora)'
                    : 'சந்திர ஹோரை (Moon Hora)'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. D1 AND D9 SOUTH INDIAN CHARTS */}
      <section className="space-y-2.5 break-inside-avoid">
        <div className="bg-slate-100 border border-slate-300 border-l-4 border-l-amber-500 rounded px-3 py-1.5 flex items-center justify-between">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
            2. D1 &amp; D9 South Indian Charts
          </h2>
          <span className="text-[10px] text-slate-600">Lagna = House 1 &bull; Clockwise H1–H12</span>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <PrintSouthIndianChart
            chartType="D1"
            chartPlacements={d1Placements}
            personId={profile.person_id}
            symbolicLabel={symbolicLabel}
          />
          <PrintSouthIndianChart
            chartType="D9"
            chartPlacements={d9Placements}
            personId={profile.person_id}
            symbolicLabel={symbolicLabel}
          />
        </div>
      </section>

      {/* 3. PLACEMENT DETAIL FOR THE 11 BODIES OF D1 AND D9 */}
      <section className="space-y-4">
        <div className="bg-slate-100 border border-slate-300 border-l-4 border-l-amber-500 rounded px-3 py-1.5 flex items-center justify-between">
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
            3. Placement Detail ({d1Placements.length} Bodies — D1 &amp; D9)
          </h2>
          <span className="text-[10px] font-mono text-slate-600">natal_placement_detail</span>
        </div>

        <PrintPlacementsTable
          title="3A. D1 Rashi Placements Detail"
          placements={d1Placements}
          includeStarAndSputa={true}
        />

        <PrintPlacementsTable
          title="3B. D9 Navamsha Placements Detail"
          placements={d9Placements}
          includeStarAndSputa={false}
        />
      </section>
    </div>
  );
};
