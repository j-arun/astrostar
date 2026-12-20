import type { Request, Response } from 'express';
import { runNatalV1LocalCpuPipeline } from './natalV1Pipeline';
import {
  deleteNatalV1Record,
  listNatalV1PrivateLinks,
  readAllSymbolicLabels,
  readEffectiveSectionRunGates,
  readNatalV1DumpFile,
  readPrivateLinkRegistry,
  sanitizeProfileCode,
  saveNatalV1Artifacts,
  SectionReportLockedError,
  setSectionRunGate,
  setSymbolicLabel,
  type GatedSectionKey
} from './storageStore';
import { NatalV1PrivateLinkRecord } from './types';

export interface NatalV1RouterContext {
  rootDir: string;
  readRequestBody: (req: Request) => Promise<string>;
}

/**
 * Handles all /api/natal/v1/* endpoints cleanly without touching any existing API.
 *
 * Security / Privacy contract:
 *  - POST /api/natal/v1/dump       -> Computes all artifacts on local CPU, stores PII-free .txt file, stores private link separately
 *  - GET  /api/natal/v1/dump/:id   -> Returns ONLY the PII-free LLM-compatible text dump (ZERO Name/DOB/TOB/Place/Age/Lat/Lon)
 *  - GET  /api/natal/v1/dump?id=.. -> Same PII-free text dump lookup
 *  - GET  /api/natal/v1/profiles   -> Local app UI list of saved profile links
 *  - DELETE /api/natal/v1/profiles/:id -> Deletes saved dump + link
 */
export async function handleNatalV1Request(
  req: Request,
  res: Response,
  ctx: NatalV1RouterContext
): Promise<void> {
  const rawUrl = req.originalUrl || req.url || '';
  const urlObj = new URL(rawUrl, 'http://localhost');
  const pathname = urlObj.pathname.replace(/\/+$/, '');

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  // 1. POST /api/natal/v1/dump
  if (pathname === '/api/natal/v1/dump' && req.method === 'POST') {
    try {
      const bodyRaw = await ctx.readRequestBody(req);
      const payload = bodyRaw && bodyRaw.trim() ? JSON.parse(bodyRaw) : {};

      const result = runNatalV1LocalCpuPipeline({
        dob: payload.dob || payload.date_of_birth,
        tob: payload.tob || payload.time_of_birth,
        place: payload.place || payload.place_of_birth || '',
        lat: payload.lat !== undefined && payload.lat !== '' ? Number(payload.lat) : undefined,
        lon: payload.lon !== undefined && payload.lon !== '' ? Number(payload.lon) : undefined,
        timezoneOffsetMin:
          payload.timezoneOffsetMin !== undefined && payload.timezoneOffsetMin !== ''
            ? Number(payload.timezoneOffsetMin)
            : undefined,
        ianaTimezone: payload.ianaTimezone || undefined,
        ayanamsa: payload.ayanamsa || 'lahiri',
        nodeMode: payload.nodeMode || 'mean',
        referenceLabel: payload.referenceLabel || '',
        redactBirthBoundary: payload.redactBirthBoundary !== false
      });

      const privateLink: NatalV1PrivateLinkRecord = {
        profileCode: result.profileCode,
        referenceLabel: String(payload.referenceLabel || '').trim() || result.profileCode,
        dob: result.normalizedDob,
        tob: result.normalizedTob,
        place: result.resolvedPlace.placeLabel,
        lat: result.resolvedPlace.lat,
        lon: result.resolvedPlace.lon,
        utcOffsetMin: result.resolvedPlace.utcOffsetMin,
        ianaTimezone: result.resolvedPlace.ianaTimezone,
        ayanamsa: result.chart.ephemeris.ayanamsaMode,
        nodeMode: result.chart.ephemeris.nodeMode,
        redactBirthBoundary: result.redactBirthBoundary,
        birthLagnaSign: result.chart.ephemeris.lagna.signName,
        birthRashiSign: result.chart.ephemeris.planets['Moon'].signName,
        birthStar: result.chart.ephemeris.planets['Moon'].nakshatra,
        birthStarPada: result.chart.ephemeris.planets['Moon'].pada,
        startingMdLord: result.chart.dashaBalance.startingMdLord,
        dumpFileRelativePath: `data/natal_v1_dumps/${result.profileCode}.txt`,
        createdAt: new Date().toISOString()
      };

      const saved = saveNatalV1Artifacts({
        rootDir: ctx.rootDir,
        profileCode: result.profileCode,
        dumpText: result.dumpText,
        privateLink
      });

      const formatParam = String(urlObj.searchParams.get('format') || '').toLowerCase();
      if (formatParam === 'text') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(result.dumpText);
        return;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: true,
          profileCode: result.profileCode,
          referenceLabel: privateLink.referenceLabel !== result.profileCode ? privateLink.referenceLabel : '',
          piiStripped: true,
          piiFieldsInDump: [],
          dumpFileRelativePath: saved.dumpFileRelativePath,
          dumpText: result.dumpText,
          chart: result.chart,
          resolvedPlace: result.resolvedPlace
        })
      );
    } catch (err: any) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ success: false, error: err?.message || 'Failed to generate Natal v1 dump.' }));
    }
    return;
  }

  // 2. GET /api/natal/v1/dump or GET /api/natal/v1/dump/:profileCode (STRICTLY PII-FREE LLM PAYLOAD)
  if ((pathname === '/api/natal/v1/dump' || pathname.startsWith('/api/natal/v1/dump/')) && req.method === 'GET') {
    try {
      const pathPart = pathname.startsWith('/api/natal/v1/dump/')
        ? pathname.slice('/api/natal/v1/dump/'.length)
        : '';
      const rawCode = pathPart || urlObj.searchParams.get('profileCode') || urlObj.searchParams.get('id') || '';
      if (!rawCode) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ success: false, error: 'Missing profileCode (e.g. /api/natal/v1/dump/NV1-XXXXXX).' }));
        return;
      }
      const code = sanitizeProfileCode(rawCode);
      const dumpText = readNatalV1DumpFile(ctx.rootDir, code);
      if (!dumpText) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ success: false, error: `Natal v1 dump "${code}" not found.` }));
        return;
      }

      const formatParam = String(urlObj.searchParams.get('format') || 'text').toLowerCase();
      if (formatParam === 'json') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            success: true,
            profileCode: code,
            piiStripped: true,
            dumpText
          })
        );
        return;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(dumpText);
    } catch (err: any) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ success: false, error: err?.message || 'Failed to read Natal v1 dump.' }));
    }
    return;
  }

  // 3. GET /api/natal/v1/profiles (Local app UI management links)
  if (pathname === '/api/natal/v1/profiles' && req.method === 'GET') {
    const links = listNatalV1PrivateLinks(ctx.rootDir);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ success: true, count: links.length, profiles: links }));
    return;
  }

  // 3b. GET /api/natal/v1/profiles/:profileCode/chart (Local Studio UI visualization of saved link)
  if (pathname.startsWith('/api/natal/v1/profiles/') && pathname.endsWith('/chart') && req.method === 'GET') {
    try {
      const middle = pathname.slice('/api/natal/v1/profiles/'.length, -'/chart'.length);
      const code = sanitizeProfileCode(middle);
      const reg = readPrivateLinkRegistry(ctx.rootDir);
      const link = reg[code];
      if (!link) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ success: false, error: `Profile link "${code}" not found.` }));
        return;
      }

      const recomputed = runNatalV1LocalCpuPipeline(
        {
          dob: link.dob,
          tob: link.tob,
          place: link.place,
          lat: link.lat,
          lon: link.lon,
          timezoneOffsetMin: link.utcOffsetMin,
          ianaTimezone: link.ianaTimezone,
          ayanamsa: link.ayanamsa,
          nodeMode: link.nodeMode,
          referenceLabel: link.referenceLabel === code ? '' : link.referenceLabel,
          redactBirthBoundary: link.redactBirthBoundary
        },
        code
      );
      const storedText = readNatalV1DumpFile(ctx.rootDir, code) || recomputed.dumpText;

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: true,
          profileCode: code,
          referenceLabel: link.referenceLabel !== code ? link.referenceLabel : '',
          dumpFileRelativePath: link.dumpFileRelativePath,
          dumpText: storedText,
          chart: recomputed.chart,
          resolvedPlace: recomputed.resolvedPlace
        })
      );
    } catch (err: any) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ success: false, error: err?.message || 'Failed to load chart view.' }));
    }
    return;
  }

  // 3c. GET /api/natal/v1/labels (Local app UI symbolic labels map — never sent in dumps or LLM endpoints)
  if (pathname === '/api/natal/v1/labels' && req.method === 'GET') {
    const labels = readAllSymbolicLabels(ctx.rootDir);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ success: true, labels }));
    return;
  }

  // 3c-ii. GET /api/natal/v1/run-gates (Per-profile one-shot cost-control gates + saved-report locks; default disabled)
  if (pathname === '/api/natal/v1/run-gates' && req.method === 'GET') {
    const { gates, locks } = readEffectiveSectionRunGates(ctx.rootDir);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ success: true, gates, locks }));
    return;
  }

  // 3c-iii. PATCH / POST /api/natal/v1/run-gates/:id (Toggle or consume love/career/asset gate)
  if (
    pathname.startsWith('/api/natal/v1/run-gates/') &&
    (req.method === 'PATCH' || req.method === 'POST')
  ) {
    try {
      const rawCode = pathname.slice('/api/natal/v1/run-gates/'.length);
      const bodyRaw = await ctx.readRequestBody(req);
      const payload = bodyRaw && bodyRaw.trim() ? JSON.parse(bodyRaw) : {};
      const patch: Partial<Record<GatedSectionKey, boolean>> = {};
      const validSections: GatedSectionKey[] = ['love', 'career', 'asset'];

      if (payload.section !== undefined) {
        const sec = String(payload.section) as GatedSectionKey;
        if (!validSections.includes(sec)) {
          throw new Error(`Invalid section "${payload.section}". Expected love, career, or asset.`);
        }
        patch[sec] = payload.enabled === true;
      } else {
        for (const key of validSections) {
          if (typeof payload[key] === 'boolean') {
            patch[key] = payload[key];
          }
        }
      }

      if (Object.keys(patch).length === 0) {
        throw new Error('Provide { section, enabled } or boolean fields { love, career, asset }.');
      }

      const updated = setSectionRunGate(ctx.rootDir, rawCode, patch);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ success: true, ...updated }));
    } catch (err: any) {
      const isLockedConflict = err instanceof SectionReportLockedError || err?.statusCode === 409;
      res.statusCode = isLockedConflict ? 409 : 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          lockedByReport: isLockedConflict,
          error: err?.message || 'Failed to update run gate.'
        })
      );
    }
    return;
  }

  // 3d. PATCH or POST /api/natal/v1/labels/:id (or PATCH /api/natal/v1/profiles/:id)
  if (
    ((pathname.startsWith('/api/natal/v1/labels/') || pathname.startsWith('/api/natal/v1/profiles/')) &&
      (req.method === 'PATCH' || req.method === 'POST'))
  ) {
    try {
      const prefix = pathname.startsWith('/api/natal/v1/labels/')
        ? '/api/natal/v1/labels/'
        : '/api/natal/v1/profiles/';
      const rawCode = pathname.slice(prefix.length).replace(/\/label$/, '');
      const bodyRaw = await ctx.readRequestBody(req);
      const payload = bodyRaw && bodyRaw.trim() ? JSON.parse(bodyRaw) : {};
      const nextLabel = payload.label ?? payload.referenceLabel ?? '';
      const updated = setSymbolicLabel(ctx.rootDir, rawCode, String(nextLabel));
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ success: true, ...updated }));
    } catch (err: any) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ success: false, error: err?.message || 'Failed to update symbolic label.' }));
    }
    return;
  }

  // 4. DELETE /api/natal/v1/profiles/:profileCode
  if (pathname.startsWith('/api/natal/v1/profiles/') && req.method === 'DELETE') {
    try {
      const rawCode = pathname.slice('/api/natal/v1/profiles/'.length);
      const code = sanitizeProfileCode(rawCode);
      if (code === '001ME') {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ success: false, protected: true, error: 'Baseline profile 001ME is built-in and cannot be deleted.' }));
        return;
      }
      const deleted = deleteNatalV1Record(ctx.rootDir, code);
      res.statusCode = deleted ? 200 : 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: deleted,
          profileCode: code,
          error: deleted ? undefined : `Natal v1 profile ${code} not found.`
        })
      );
    } catch (err: any) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ success: false, error: err?.message || 'Delete failed.' }));
    }
    return;
  }

  res.statusCode = 404;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ success: false, error: `Unknown Natal v1 endpoint: ${pathname}` }));
}
