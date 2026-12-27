// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: purple; icon-glyph: calendar-alt;

// ProtonCalendar — Minimal Dark Proton Calendar Widget for iPhone (Scriptable)
// - Auto-adjusts to your iPhone's current timezone automatically as you travel
// - Shows amber original-TZ note only when an event's Proton timezone differs from your phone's timezone
// - Works offline on flights using cached ICS data
// - Tap the widget to open the full 45-day list + click any event for notes & Google Maps pin

const FEEDS = [
  {
    name: "Main",
    url: "YOUR_PROTON_CALENDAR_ICS_URL_HERE",
    color: "#b86bff"
  }
];

const HORIZON_DAYS = 45;
const CACHE_FILENAME = "proton_calendar_cache_v1.json";
const AGENDA_CACHE_FILENAME = "proton_calendar_agenda_v1.json";

const TZ_ABBR_MAP = {
  "Asia/Tokyo": ["JST", "JST"],
  "Asia/Seoul": ["KST", "KST"],
  "Asia/Manila": ["PHT", "PHT"],
  "Asia/Shanghai": ["CST", "CST"],
  "Asia/Hong_Kong": ["HKT", "HKT"],
  "Asia/Taipei": ["CST", "CST"],
  "Asia/Singapore": ["SGT", "SGT"],
  "Asia/Bangkok": ["ICT", "ICT"],
  "Asia/Kolkata": ["IST", "IST"],
  "Asia/Dubai": ["GST", "GST"],
  "America/Toronto": ["EST", "EDT"],
  "America/New_York": ["EST", "EDT"],
  "America/Vancouver": ["PST", "PDT"],
  "America/Los_Angeles": ["PST", "PDT"],
  "America/Mexico_City": ["CST", "CDT"],
  "America/Argentina/San_Juan": ["ART", "ART"],
  "America/Argentina/Buenos_Aires": ["ART", "ART"],
  "America/Sao_Paulo": ["BRT", "BRT"],
  "Europe/London": ["GMT", "BST"],
  "Europe/Paris": ["CET", "CEST"],
  "Europe/Berlin": ["CET", "CEST"],
  "Australia/Sydney": ["AEST", "AEDT"],
  "UTC": ["UTC", "UTC"]
};

const WIN_TZ_MAP = {
  "Eastern Standard Time": "America/Toronto",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "Pacific Standard Time": "America/Los_Angeles",
  "GMT Standard Time": "Europe/London",
  "UTC": "UTC"
};

const VALID_TZ_CACHE = {};
const DTF_PARTS_CACHE = {};
const DTF_ABBR_CACHE = {};
const DTF_FMT_CACHE = {};

function getCachedDTF(cache, key, factory) {
  if (!cache[key]) cache[key] = factory();
  return cache[key];
}

function resolveTZ(tzID) {
  if (!tzID) return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const clean = String(tzID).trim();
  if (VALID_TZ_CACHE[clean]) return VALID_TZ_CACHE[clean];
  const mapped = WIN_TZ_MAP[clean] || clean;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: mapped });
    VALID_TZ_CACHE[clean] = mapped;
    return mapped;
  } catch (e) {
    const fallback = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    VALID_TZ_CACHE[clean] = fallback;
    return fallback;
  }
}

function getTZParts(date, tz) {
  const dtf = getCachedDTF(DTF_PARTS_CACHE, tz, () => new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }));
  const parts = dtf.formatToParts(date);
  const m = {};
  for (const p of parts) {
    if (p.type !== "literal") m[p.type] = parseInt(p.value, 10);
  }
  if (m.hour === 24) m.hour = 0;
  return m;
}

function tzOffsetMinutes(date, tz) {
  const p = getTZParts(date, tz);
  const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUTC - date.getTime()) / 60000);
}

function makeDateInTZ(y, m, d, hh, mm, ss, tz) {
  // Two-pass fixed-point solver handles DST boundaries accurately
  let guess = Date.UTC(y, m - 1, d, hh, mm, ss);
  for (let i = 0; i < 2; i++) {
    const off = tzOffsetMinutes(new Date(guess), tz);
    guess = Date.UTC(y, m - 1, d, hh, mm, ss) - off * 60000;
  }
  return new Date(guess);
}

function isDST(date, tz) {
  const jan = tzOffsetMinutes(new Date(Date.UTC(date.getUTCFullYear(), 0, 1)), tz);
  const jul = tzOffsetMinutes(new Date(Date.UTC(date.getUTCFullYear(), 6, 1)), tz);
  if (jan === jul) return false;
  return tzOffsetMinutes(date, tz) === Math.max(jan, jul);
}

function friendlyTZAbbr(tz, date) {
  const id = resolveTZ(tz);
  if (TZ_ABBR_MAP[id]) {
    return isDST(date, id) ? TZ_ABBR_MAP[id][1] : TZ_ABBR_MAP[id][0];
  }
  try {
    const dtf = getCachedDTF(DTF_ABBR_CACHE, id, () => new Intl.DateTimeFormat("en-US", { timeZone: id, timeZoneName: "short" }));
    const parts = dtf.formatToParts(date);
    const tzPart = parts.find(p => p.type === "timeZoneName");
    if (tzPart && tzPart.value) return tzPart.value;
  } catch (e) {}
  return "LOCAL";
}

function unescapeICS(str, preserveNewlines) {
  let out = "";
  let esc = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (esc) {
      if (ch === "n" || ch === "N") out += preserveNewlines ? "\n" : " ";
      else out += ch;
      esc = false;
    } else if (ch === "\\") {
      esc = true;
    } else {
      out += ch;
    }
  }
  return out;
}

function parseICSDate(raw, tzID, isDateOnly, localTZ) {
  const s = String(raw || "").trim();
  if (isDateOnly || s.length === 8) {
    if (s.length < 8) return null;
    const y = parseInt(s.slice(0, 4), 10);
    const m = parseInt(s.slice(4, 6), 10);
    const d = parseInt(s.slice(6, 8), 10);
    return makeDateInTZ(y, m, d, 0, 0, 0, localTZ);
  }
  const isUTC = s.endsWith("Z");
  const clean = isUTC ? s.slice(0, -1) : s;
  if (clean.length < 15 || clean[8] !== "T") return null;
  const y = parseInt(clean.slice(0, 4), 10);
  const m = parseInt(clean.slice(4, 6), 10);
  const d = parseInt(clean.slice(6, 8), 10);
  const hh = parseInt(clean.slice(9, 11), 10);
  const mm = parseInt(clean.slice(11, 13), 10);
  const ss = parseInt(clean.slice(13, 15), 10);
  if (isUTC) return new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
  return makeDateInTZ(y, m, d, hh, mm, ss, resolveTZ(tzID));
}

function parseDurationMs(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (!s.includes("P")) return null;
  let total = 0, buf = "", inTime = false;
  for (const ch of s) {
    if (ch === "T") { inTime = true; continue; }
    if (ch >= "0" && ch <= "9") { buf += ch; continue; }
    if (buf) {
      const n = parseFloat(buf); buf = "";
      if (ch === "W") total += n * 7 * 86400000;
      else if (ch === "D") total += n * 86400000;
      else if (ch === "H") total += n * 3600000;
      else if (ch === "M" && inTime) total += n * 60000;
      else if (ch === "S") total += n * 1000;
    }
  }
  return total > 0 ? total : null;
}

function dayKeyInTZ(date, tz) {
  const p = getTZParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

const WD_MAP = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function parseByDay(token) {
  if (!token || token.length < 2) return null;
  const wd = WD_MAP[token.slice(-2).toUpperCase()];
  if (wd === undefined) return null;
  const pref = token.slice(0, -2);
  return { ord: pref ? parseInt(pref, 10) : null, wd };
}

function weekdayOfYMD(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function addDaysYMD(y, m, d, delta) {
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
}

function matchingDaysInMonth(y, m, spec) {
  const dim = daysInMonth(y, m);
  const matches = [];
  for (let d = 1; d <= dim; d++) {
    if (weekdayOfYMD(y, m, d) === spec.wd) matches.push(d);
  }
  if (spec.ord === null) return matches;
  if (spec.ord > 0 && spec.ord <= matches.length) return [matches[spec.ord - 1]];
  if (spec.ord < 0 && Math.abs(spec.ord) <= matches.length) return [matches[matches.length + spec.ord]];
  return [];
}

function expandRRule(rrule, dtStart, tzID, windowStart, windowEnd, localTZ) {
  const parts = {};
  for (const seg of rrule.split(";")) {
    const idx = seg.indexOf("=");
    if (idx > 0) parts[seg.slice(0, idx).toUpperCase()] = seg.slice(idx + 1).toUpperCase();
  }
  const freq = parts.FREQ;
  if (!freq) return [dtStart];

  const interval = Math.max(1, parseInt(parts.INTERVAL || "1", 10) || 1);
  const countLimit = parts.COUNT ? parseInt(parts.COUNT, 10) : null;
  let untilDate = null;
  if (parts.UNTIL) {
    const u = parseICSDate(parts.UNTIL, tzID, parts.UNTIL.length === 8, localTZ);
    if (u) untilDate = parts.UNTIL.length === 8 ? new Date(u.getTime() + 86399000) : u;
  }
  const effectiveEnd = untilDate && untilDate < windowEnd ? untilDate : windowEnd;
  if (dtStart > effectiveEnd) return [];

  const tz = resolveTZ(tzID);
  const sp = getTZParts(dtStart, tz);
  const wp = getTZParts(windowStart, tz);
  const ep = getTZParts(effectiveEnd, tz);
  const wkst = WD_MAP[parts.WKST || "MO"] ?? 1;
  const byDaySpecs = (parts.BYDAY || "").split(",").map(parseByDay).filter(Boolean);
  const byMonthDays = (parts.BYMONTHDAY || "").split(",").map(x => parseInt(x, 10)).filter(x => !isNaN(x));
  const byMonths = (parts.BYMONTH || "").split(",").map(x => parseInt(x, 10)).filter(x => !isNaN(x));

  const results = [];
  let emitted = 0;
  const MAX_STEPS = 6000;

  function accept(cand) {
    if (cand < dtStart) return true;
    if (untilDate && cand > untilDate) return false;
    emitted++;
    if (countLimit && emitted > countLimit) return false;
    if (cand > windowEnd) return false;
    if (cand >= windowStart) results.push(cand);
    return true;
  }

  if (freq === "DAILY") {
    let dayOff = 0;
    if (!countLimit && dtStart < windowStart) {
      const diff = Math.floor((Date.UTC(wp.year, wp.month - 1, wp.day) - Date.UTC(sp.year, sp.month - 1, sp.day)) / 86400000);
      if (diff > interval) dayOff = Math.floor((diff - 2) / interval) * interval;
    }
    for (let s = 0; s < MAX_STEPS; s++) {
      const [y, m, d] = addDaysYMD(sp.year, sp.month, sp.day, dayOff);
      const cand = makeDateInTZ(y, m, d, sp.hour, sp.minute, sp.second, tz);
      if (byDaySpecs.length > 0 && !byDaySpecs.some(b => b.wd === weekdayOfYMD(y, m, d))) {
        dayOff += interval;
        if (cand > effectiveEnd) break;
        continue;
      }
      if (!accept(cand)) break;
      dayOff += interval;
    }
  } else if (freq === "WEEKLY") {
    const startWd = weekdayOfYMD(sp.year, sp.month, sp.day);
    const back = ((startWd - wkst) + 7) % 7;
    const [swY, swM, swD] = addDaysYMD(sp.year, sp.month, sp.day, -back);
    const targetWds = byDaySpecs.length
      ? [...new Set(byDaySpecs.map(b => b.wd))].sort((a, b) => (((a - wkst) + 7) % 7) - (((b - wkst) + 7) % 7))
      : [startWd];

    let weekOff = 0;
    if (!countLimit && dtStart < windowStart) {
      const diffDays = Math.floor((Date.UTC(wp.year, wp.month - 1, wp.day) - Date.UTC(swY, swM - 1, swD)) / 86400000);
      const diffWeeks = Math.floor(diffDays / 7);
      if (diffWeeks > interval) weekOff = Math.floor((diffWeeks - 2) / interval) * interval;
    }
    outerW: for (let s = 0; s < MAX_STEPS; s++) {
      const [wbY, wbM, wbD] = addDaysYMD(swY, swM, swD, weekOff * 7);
      if (Date.UTC(wbY, wbM - 1, wbD) > effectiveEnd.getTime() + 7 * 86400000) break;
      for (const wd of targetWds) {
        const delta = ((wd - wkst) + 7) % 7;
        const [y, m, d] = addDaysYMD(wbY, wbM, wbD, delta);
        const cand = makeDateInTZ(y, m, d, sp.hour, sp.minute, sp.second, tz);
        if (!accept(cand)) break outerW;
      }
      weekOff += interval;
    }
  } else if (freq === "MONTHLY") {
    let mOff = 0;
    if (!countLimit && dtStart < windowStart) {
      const diffM = (wp.year - sp.year) * 12 + (wp.month - sp.month);
      if (diffM > interval) mOff = Math.floor((diffM - 2) / interval) * interval;
    }
    outerM: for (let s = 0; s < MAX_STEPS; s++) {
      const tot = (sp.month - 1) + mOff;
      const y = sp.year + Math.floor(tot / 12);
      const m = (tot % 12) + 1;
      const dim = daysInMonth(y, m);
      let cDays = [];
      if (byDaySpecs.length) {
        for (const b of byDaySpecs) cDays.push(...matchingDaysInMonth(y, m, b));
        cDays = [...new Set(cDays)].sort((a, b) => a - b);
      } else if (byMonthDays.length) {
        for (const md of byMonthDays) {
          const r = md > 0 ? md : dim + 1 + md;
          if (r >= 1 && r <= dim) cDays.push(r);
        }
        cDays = [...new Set(cDays)].sort((a, b) => a - b);
      } else if (sp.day <= dim) {
        cDays = [sp.day];
      }
      for (const d of cDays) {
        const cand = makeDateInTZ(y, m, d, sp.hour, sp.minute, sp.second, tz);
        if (!accept(cand)) break outerM;
      }
      if (y > ep.year + 1) break;
      mOff += interval;
    }
  } else if (freq === "YEARLY") {
    const tMonths = byMonths.length ? [...new Set(byMonths)].sort((a, b) => a - b) : [sp.month];
    let yOff = 0;
    if (!countLimit && dtStart < windowStart) {
      const diffY = wp.year - sp.year;
      if (diffY > interval) yOff = Math.floor((diffY - 1) / interval) * interval;
    }
    outerY: for (let s = 0; s < MAX_STEPS; s++) {
      const y = sp.year + yOff;
      if (y > ep.year + 1) break;
      for (const m of tMonths) {
        const dim = daysInMonth(y, m);
        let cDays = [];
        if (byDaySpecs.length) {
          for (const b of byDaySpecs) cDays.push(...matchingDaysInMonth(y, m, b));
          cDays = [...new Set(cDays)].sort((a, b) => a - b);
        } else if (byMonthDays.length) {
          for (const md of byMonthDays) {
            const r = md > 0 ? md : dim + 1 + md;
            if (r >= 1 && r <= dim) cDays.push(r);
          }
          cDays = [...new Set(cDays)].sort((a, b) => a - b);
        } else if (sp.day <= dim) {
          cDays = [sp.day];
        }
        for (const d of cDays) {
          const cand = makeDateInTZ(y, m, d, sp.hour, sp.minute, sp.second, tz);
          if (!accept(cand)) break outerY;
        }
      }
      yOff += interval;
    }
  } else {
    return [dtStart];
  }
  return results;
}

function parseICS(rawText, feed, windowStart, windowEnd, localTZ) {
  const unfolded = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "");
  const lines = unfolded.split("\n");
  let calName = feed.name || "Proton";
  let calTZID = null;
  let inEvent = false, inAlarm = false;
  let cur = null;
  const events = [];

  for (const line of lines) {
    if (!line) continue;
    if (line === "BEGIN:VEVENT") { inEvent = true; inAlarm = false; cur = { exdates: [], exKeys: new Set() }; continue; }
    if (line === "END:VEVENT") { if (inEvent && cur) events.push(cur); inEvent = false; inAlarm = false; cur = null; continue; }
    if (line === "BEGIN:VALARM") { inAlarm = true; continue; }
    if (line === "END:VALARM") { inAlarm = false; continue; }
    if (inAlarm) continue;

    const cIdx = line.indexOf(":");
    if (cIdx < 0) continue;
    const head = line.slice(0, cIdx);
    const val = line.slice(cIdx + 1);
    const hParts = head.split(";");
    const prop = hParts[0].toUpperCase();
    const params = {};
    for (let i = 1; i < hParts.length; i++) {
      const eq = hParts[i].indexOf("=");
      if (eq > 0) params[hParts[i].slice(0, eq).toUpperCase()] = hParts[i].slice(eq + 1).replace(/^"|"$/g, "");
    }

    if (!inEvent) {
      if (prop === "X-WR-CALNAME" && val && !feed.name) calName = unescapeICS(val, false);
      else if (prop === "X-WR-TIMEZONE" && val) calTZID = val;
      continue;
    }

    if (prop === "UID") cur.uid = val;
    else if (prop === "SUMMARY") cur.summary = unescapeICS(val, false).trim() || "(Untitled)";
    else if (prop === "LOCATION") { const loc = unescapeICS(val, false).trim(); if (loc) cur.location = loc; }
    else if (prop === "DESCRIPTION") { const d = unescapeICS(val, true).trim(); if (d) cur.notes = d; }
    else if (prop === "URL") { const u = val.trim(); if (u) cur.url = u; }
    else if (prop === "STATUS") cur.status = val.toUpperCase();
    else if (prop === "RRULE") cur.rrule = val;
    else if (prop === "DURATION") cur.durationMs = parseDurationMs(val);
    else if (prop === "DTSTART") {
      const tz = params.TZID || calTZID;
      cur.tzID = tz;
      cur.isAllDay = (params.VALUE || "").toUpperCase() === "DATE" || val.length === 8;
      cur.dtStart = parseICSDate(val, tz, cur.isAllDay, localTZ);
    } else if (prop === "DTEND") {
      const tz = params.TZID || cur.tzID || calTZID;
      const isD = (params.VALUE || "").toUpperCase() === "DATE" || val.length === 8;
      cur.dtEnd = parseICSDate(val, tz, isD, localTZ);
    } else if (prop === "EXDATE") {
      const tz = params.TZID || cur.tzID || calTZID;
      const isD = (params.VALUE || "").toUpperCase() === "DATE";
      for (const tok of val.split(",")) {
        const d = parseICSDate(tok, tz, isD || tok.length === 8, localTZ);
        if (d) { cur.exdates.push(Math.floor(d.getTime() / 60000)); cur.exKeys.add(dayKeyInTZ(d, resolveTZ(tz))); }
      }
    } else if (prop === "RECURRENCE-ID") {
      const tz = params.TZID || cur.tzID || calTZID;
      const isD = (params.VALUE || "").toUpperCase() === "DATE" || val.length === 8;
      const d = parseICSDate(val, tz, isD, localTZ);
      if (d) { cur.recMin = Math.floor(d.getTime() / 60000); cur.recKey = dayKeyInTZ(d, resolveTZ(tz)); }
    }
  }

  const overrides = {};
  for (const ev of events) {
    if (ev.recMin !== undefined) {
      if (!overrides[ev.uid]) overrides[ev.uid] = { mins: new Set(), keys: new Set() };
      overrides[ev.uid].mins.add(ev.recMin);
      if (ev.recKey) overrides[ev.uid].keys.add(ev.recKey);
    }
  }

  const occs = [];
  for (const ev of events) {
    if (ev.status === "CANCELLED" || !ev.dtStart) continue;
    const durMs = (ev.dtEnd && ev.dtEnd >= ev.dtStart)
      ? (ev.dtEnd.getTime() - ev.dtStart.getTime())
      : (ev.durationMs || (ev.isAllDay ? 86400000 : 3600000));
    const srcTZ = ev.tzID || calTZID;

    if (ev.rrule && ev.recMin === undefined) {
      const starts = expandRRule(ev.rrule, ev.dtStart, srcTZ, new Date(windowStart.getTime() - Math.max(durMs, 86400000)), windowEnd, localTZ);
      const exSet = new Set(ev.exdates);
      const ov = overrides[ev.uid];
      for (const s of starts) {
        const sMin = Math.floor(s.getTime() / 60000);
        const sKey = dayKeyInTZ(s, resolveTZ(srcTZ));
        if (exSet.has(sMin) || (ev.isAllDay && ev.exKeys.has(sKey))) continue;
        if (ov && (ov.mins.has(sMin) || (ev.isAllDay && ov.keys.has(sKey)))) continue;
        const e = new Date(s.getTime() + durMs);
        if (e > windowStart && s < windowEnd) {
          occs.push({
            uid: ev.uid, title: ev.summary || "(Untitled)", location: ev.location || null,
            notes: ev.notes || null, url: ev.url || null, calendarName: calName,
            color: feed.color || "#8f72ff", isAllDay: Boolean(ev.isAllDay),
            isMultiDay: durMs > 86400000, start: s, end: e, sourceTZID: srcTZ
          });
        }
      }
    } else {
      const e = new Date(ev.dtStart.getTime() + durMs);
      if (e > windowStart && ev.dtStart < windowEnd) {
        occs.push({
          uid: ev.uid, title: ev.summary || "(Untitled)", location: ev.location || null,
          notes: ev.notes || null, url: ev.url || null, calendarName: calName,
          color: feed.color || "#8f72ff", isAllDay: Boolean(ev.isAllDay),
          isMultiDay: durMs > 86400000, start: ev.dtStart, end: e, sourceTZID: srcTZ
        });
      }
    }
  }
  return occs;
}

function fmtHHMM(date, tz) {
  const p = getTZParts(date, tz);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

function fmtShortDate(date, tz) {
  return getCachedDTF(DTF_FMT_CACHE, "short|" + tz, () => new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" })).format(date).toUpperCase();
}

function fmtWeekday(date, tz) {
  return getCachedDTF(DTF_FMT_CACHE, "wd|" + tz, () => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" })).format(date).toUpperCase();
}

function fmtFullDay(date, tz) {
  return getCachedDTF(DTF_FMT_CACHE, "full|" + tz, () => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" })).format(date);
}

function buildAgenda(rawTexts, now) {
  const localTZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const np = getTZParts(now, localTZ);
  const todayStart = makeDateInTZ(np.year, np.month, np.day, 0, 0, 0, localTZ);
  const [weY, weM, weD] = addDaysYMD(np.year, np.month, np.day, HORIZON_DAYS);
  const windowEnd = makeDateInTZ(weY, weM, weD, 0, 0, 0, localTZ);

  let allOccs = [];
  for (let i = 0; i < FEEDS.length; i++) {
    if (rawTexts[i]) {
      allOccs.push(...parseICS(rawTexts[i], FEEDS[i], todayStart, windowEnd, localTZ));
    }
  }

  const active = allOccs.filter(o => {
    if (o.start >= windowEnd) return false;
    if (o.isAllDay) return o.end > todayStart;
    return Math.max(o.end.getTime(), o.start.getTime() + 60000) > now.getTime();
  }).sort((a, b) => (a.start - b.start) || ((b.isAllDay ? 1 : 0) - (a.isAllDay ? 1 : 0)) || a.title.localeCompare(b.title));

  const seen = new Set();
  const deduped = active.filter(o => {
    const k = `${o.calendarName}|${o.uid}|${Math.floor(o.start.getTime() / 1000)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const days = [];
  for (let idx = 0; idx < HORIZON_DAYS; idx++) {
    const [y, m, d] = addDaysYMD(np.year, np.month, np.day, idx);
    const [ny, nm, nd] = addDaysYMD(np.year, np.month, np.day, idx + 1);
    const dayStart = makeDateInTZ(y, m, d, 0, 0, 0, localTZ);
    const dayEnd = makeDateInTZ(ny, nm, nd, 0, 0, 0, localTZ);
    const tzAbbr = friendlyTZAbbr(localTZ, new Date(dayStart.getTime() + 43200000));

    const dayEvs = [];
    for (const o of deduped) {
      const oEnd = new Date(Math.max(o.end.getTime(), o.start.getTime() + 1000));
      if (!(o.start < dayEnd && oEnd > dayStart)) continue;

      let startLabel, endLabel;
      if (o.isAllDay) { startLabel = "ALL DAY"; endLabel = ""; }
      else if (o.start < dayStart) { startLabel = "CONT"; endLabel = o.end <= dayEnd ? fmtHHMM(o.end, localTZ) : "24:00"; }
      else {
        startLabel = fmtHHMM(o.start, localTZ);
        endLabel = (o.end.getTime() - o.start.getTime() > 60000)
          ? (o.end <= dayEnd ? fmtHHMM(o.end, localTZ) : fmtHHMM(o.end, localTZ) + "+")
          : "";
      }

      const localAbbrStart = friendlyTZAbbr(localTZ, o.start);
      const sameDay = dayKeyInTZ(o.start, localTZ) === dayKeyInTZ(new Date(o.end.getTime() - 1000), localTZ);
      let fullRange;
      if (o.isAllDay) {
        const incEnd = new Date(o.end.getTime() - 1000);
        fullRange = dayKeyInTZ(o.start, localTZ) === dayKeyInTZ(incEnd, localTZ)
          ? `${fmtFullDay(o.start, localTZ)} · All day`
          : `${fmtFullDay(o.start, localTZ)} – ${fmtFullDay(incEnd, localTZ)} · All day`;
      } else if (sameDay) {
        fullRange = `${fmtFullDay(o.start, localTZ)} · ${fmtHHMM(o.start, localTZ)} – ${fmtHHMM(o.end, localTZ)} ${localAbbrStart}`;
      } else {
        fullRange = `${fmtFullDay(o.start, localTZ)} ${fmtHHMM(o.start, localTZ)} – ${fmtFullDay(o.end, localTZ)} ${fmtHHMM(o.end, localTZ)} ${localAbbrStart}`;
      }

      let origNote = null, origFull = null;
      if (!o.isAllDay && o.sourceTZID) {
        const sTZ = resolveTZ(o.sourceTZID);
        if (tzOffsetMinutes(o.start, sTZ) !== tzOffsetMinutes(o.start, localTZ)) {
          const sAbbr = friendlyTZAbbr(sTZ, o.start);
          origNote = `${fmtHHMM(o.start, sTZ)} ${sAbbr}`;
          const sameOrigDay = dayKeyInTZ(o.start, sTZ) === dayKeyInTZ(new Date(o.end.getTime() - 1000), sTZ);
          origFull = sameOrigDay
            ? `${fmtFullDay(o.start, sTZ)} · ${fmtHHMM(o.start, sTZ)} – ${fmtHHMM(o.end, sTZ)} ${sAbbr}`
            : `${fmtFullDay(o.start, sTZ)} ${fmtHHMM(o.start, sTZ)} – ${fmtFullDay(o.end, sTZ)} ${fmtHHMM(o.end, sTZ)} ${sAbbr}`;
        }
      }

      dayEvs.push({
        id: `${o.uid}-${idx}-${Math.floor(o.start.getTime() / 1000)}`,
        title: o.title,
        location: o.location,
        notes: o.notes,
        url: o.url,
        calendarName: o.calendarName,
        color: o.color,
        isAllDay: o.isAllDay,
        isMultiDay: o.isMultiDay,
        startLabel,
        endLabel,
        fullRange,
        origNote,
        origFull
      });
    }

    if (dayEvs.length > 0) {
      const wd = fmtWeekday(dayStart, localTZ);
      const sd = fmtShortDate(dayStart, localTZ);
      const label = idx === 0 ? "TODAY" : (idx === 1 ? "TOMORROW" : `${wd}, ${sd}`);
      days.push({ dayIndex: idx, label, tzAbbr, isToday: idx === 0, events: dayEvs });
    }
  }

  return {
    localTZ,
    todayKey: dayKeyInTZ(todayStart, localTZ),
    savedAt: now.getTime(),
    todayWeekday: fmtWeekday(todayStart, localTZ),
    todayNumber: String(np.day),
    todayTimezone: friendlyTZAbbr(localTZ, now),
    days
  };
}

// 100% Native Scriptable execution (ZERO WebView — works cleanly with iOS Lockdown Mode ON!)
async function main() {
  try {
    if (!FEEDS.length || FEEDS.every(f => !f.url || f.url.includes("YOUR_PROTON_CALENDAR_ICS_URL_HERE"))) {
      throw new Error("Paste your Proton Calendar .ics share link into FEEDS at the top of BetterProtonCalWidget.js first.");
    }
    const fm = FileManager.local();
    const cachePath = fm.joinPath(fm.documentsDirectory(), CACHE_FILENAME);
    const agendaCachePath = fm.joinPath(fm.documentsDirectory(), AGENDA_CACHE_FILENAME);
    const scriptRunBase = "scriptable:///run/" + encodeURIComponent(Script.name());

    const qParams = (typeof args !== "undefined" && args.queryParameters) ? args.queryParameters : {};
    const urlParams = (typeof URLScheme !== "undefined" && URLScheme.allParameters) ? URLScheme.allParameters() : {};
    const targetEventId = qParams.eventId || urlParams.eventId || null;
    const forceRefresh = (qParams.refresh || urlParams.refresh) === "1";

    function readCachedAgenda() {
      if (!fm.fileExists(agendaCachePath)) return null;
      try {
        const parsed = JSON.parse(fm.readString(agendaCachePath));
        const now = new Date();
        const curTZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        if (parsed && parsed.localTZ === curTZ && parsed.todayKey === dayKeyInTZ(now, curTZ) && Array.isArray(parsed.days)) {
          return parsed;
        }
      } catch (e) {}
      return null;
    }

    function saveCachedAgenda(ag) {
      try { fm.writeString(agendaCachePath, JSON.stringify(ag)); } catch (e) {}
    }

    async function showEventAlert(ev, fromWidgetTap) {
      const a = new Alert();
      a.title = ev.title;
      let msg = ev.fullRange;
      if (ev.origFull) msg += `\nEvent TZ: ${ev.origFull}`;
      if (ev.location) msg += `\n\nLocation:\n${ev.location}`;
      if (ev.notes) msg += `\n\nNotes:\n${ev.notes}`;
      a.message = msg;

      const actions = [];
      if (ev.location) {
        a.addAction("Open in Google Maps ↗");
        actions.push("maps");
      }
      a.addAction("Open Proton Calendar ↗");
      actions.push("proton");
      if (fromWidgetTap) {
        a.addAction("Scroll All 45 Days");
        actions.push("list");
      }
      a.addCancelAction("Close");

      const choice = await a.presentAlert();
      if (choice >= 0 && actions[choice] === "maps") {
        const mapsUrl = "https://www.google.com/maps/place/" + encodeURIComponent(ev.location).replace(/%20/g, "+");
        Safari.open(mapsUrl);
        return "done";
      } else if (choice >= 0 && actions[choice] === "proton") {
        Safari.open("protoncalendar://");
        return "done";
      } else if (choice >= 0 && actions[choice] === "list") {
        return "list";
      }
      return "close";
    }

    // FAST PATH: If user tapped a specific event on the Home Screen widget,
    // read the tiny pre-parsed agenda JSON instantly (0ms network, 0ms ICS parse!)
    let agenda = null;
    let handledEventAlert = false;
    if (!config.runsInWidget && !forceRefresh) {
      const cachedAg = readCachedAgenda();
      if (cachedAg) {
        if (targetEventId) {
          let matched = null;
          for (const day of cachedAg.days) {
            for (const ev of day.events) {
              if (ev.id === targetEventId) { matched = ev; break; }
            }
            if (matched) break;
          }
          if (matched) {
            handledEventAlert = true;
            const outcome = await showEventAlert(matched, true);
            if (outcome !== "list") return;
            agenda = cachedAg;
          }
        } else if (Date.now() - (cachedAg.savedAt || 0) < 10 * 60 * 1000) {
          agenda = cachedAg;
        }
      }
    }

    if (!agenda) {
      let lastFetchError = null;
      async function fetchFeeds() {
        let cached = [];
        if (fm.fileExists(cachePath)) {
          try { cached = JSON.parse(fm.readString(cachePath)); } catch (e) {}
        }
        const results = [];
        let anyFresh = false;
        for (let i = 0; i < FEEDS.length; i++) {
          try {
            const req = new Request(FEEDS[i].url);
            req.timeoutInterval = 15;
            const txt = await req.loadString();
            if (txt && txt.includes("BEGIN:VCALENDAR")) {
              results.push(txt);
              anyFresh = true;
              continue;
            } else {
              lastFetchError = "Invalid ICS response";
            }
          } catch (e) {
            lastFetchError = String(e);
          }
          results.push(cached[i] || "");
        }
        if (anyFresh) {
          try { fm.writeString(cachePath, JSON.stringify(results)); } catch (e) {}
        }
        return results;
      }

      const rawTexts = await fetchFeeds();
      const hasAnyData = rawTexts.some(t => t && t.includes("BEGIN:VCALENDAR"));
      if (!hasAnyData && lastFetchError) {
        throw new Error("Could not fetch Proton calendar (" + lastFetchError + ")");
      }
      agenda = buildAgenda(rawTexts, new Date());
      saveCachedAgenda(agenda);
    }

    if (config.runsInWidget) {
      const w = new ListWidget();
      w.backgroundColor = new Color("#000000");
      w.setPadding(14, 16, 12, 16);
      w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

      const fam = config.widgetFamily || "large";
      const isSmall = fam === "small";
      const isMed = fam === "medium";

      // Small widgets only support 1 tap target in iOS -> open Proton Calendar.
      // Medium & Large support per-row tap targets:
      //   - Top header -> opens Proton Calendar app
      //   - Any event row -> opens THAT exact event's details (Google Maps, notes, Proton button)
      //   - Empty space -> opens the full scrollable 45-day list
      w.url = isSmall ? "protoncalendar://" : scriptRunBase;

      // Header: SUNDAY · EST + Proton ↗ (tap header to open Proton Calendar)
      const headRow = w.addStack();
      headRow.layoutHorizontally();
      headRow.centerAlignContent();
      if (!isSmall) headRow.url = "protoncalendar://";

      const wdTxt = headRow.addText(agenda.todayWeekday);
      wdTxt.font = Font.mediumSystemFont(isSmall ? 10 : 12);
      wdTxt.textColor = new Color("#8c969c");

      headRow.addSpacer(6);
      const tzTxt = headRow.addText(agenda.todayTimezone);
      tzTxt.font = Font.semiboldMonospacedSystemFont(isSmall ? 9 : 10);
      tzTxt.textColor = new Color("#006c82");
      headRow.addSpacer();

      if (!isSmall) {
        const openBtn = headRow.addText("Proton ↗");
        openBtn.font = Font.mediumSystemFont(10.5);
        openBtn.textColor = new Color("#8f72ff");
      }

      const numRow = w.addStack();
      numRow.layoutHorizontally();
      numRow.centerAlignContent();
      if (!isSmall) numRow.url = "protoncalendar://";
      const numTxt = numRow.addText(agenda.todayNumber);
      numTxt.font = Font.mediumSystemFont(isSmall ? 26 : (isMed ? 28 : 36));
      numTxt.textColor = new Color("#f5f7f8");
      numRow.addSpacer();

      w.addSpacer(isSmall ? 6 : (isMed ? 6 : 10));

      const maxLinesBudget = isSmall ? 3 : (isMed ? 3 : 8);
      let used = 0;

      if (agenda.days.length === 0) {
        const empty = w.addText("No upcoming events");
        empty.font = Font.systemFont(13);
        empty.textColor = new Color("#5d6a70");
      } else {
        for (const day of agenda.days) {
          if (used >= maxLinesBudget) break;

          const dayHdr = w.addText(day.label);
          dayHdr.font = Font.mediumSystemFont(isSmall ? 9.5 : 11);
          dayHdr.textColor = day.isToday ? new Color("#00eef5") : new Color("#8c969c");
          w.addSpacer(isSmall ? 3 : 4);

          for (let ei = 0; ei < day.events.length; ei++) {
            if (used >= maxLinesBudget) break;
            const ev = day.events[ei];
            const isLastInDay = ei === day.events.length - 1;
            const colHex = ev.color || "#8f72ff";
            const evTapUrl = `${scriptRunBase}?eventId=${encodeURIComponent(ev.id)}`;

            if (ev.isAllDay || ev.isMultiDay) {
              const pill = w.addStack();
              pill.layoutHorizontally();
              pill.centerAlignContent();
              pill.backgroundColor = new Color(colHex, 0.22);
              pill.cornerRadius = 10;
              pill.setPadding(5, 9, 5, 9);
              if (!isSmall) pill.url = evTapUrl;

              const dot = pill.addText("●");
              dot.font = Font.systemFont(9);
              dot.textColor = new Color(colHex);
              pill.addSpacer(7);

              const t = pill.addText(ev.title);
              t.font = Font.mediumSystemFont(isSmall ? 11.5 : 13);
              t.textColor = new Color("#f5f7f8");
              t.lineLimit = 1;

              pill.addSpacer();
              if (ev.origNote && !isSmall) {
                const orig = pill.addText(ev.origNote);
                orig.font = Font.semiboldMonospacedSystemFont(9);
                orig.textColor = new Color("#ffb84d");
                pill.addSpacer(5);
              }
              if (isLastInDay && !isSmall) {
                const tz = pill.addText(day.tzAbbr);
                tz.font = Font.semiboldMonospacedSystemFont(9);
                tz.textColor = new Color("#7c8a90");
              }
              used += 1;
            } else {
              const row = w.addStack();
              row.layoutHorizontally();
              row.topAlignContent();
              if (!isSmall) row.url = evTapUrl;

              const dot = row.addText("●");
              dot.font = Font.systemFont(9);
              dot.textColor = new Color(colHex);
              row.addSpacer(8);

              const colStack = row.addStack();
              colStack.layoutVertically();

              const t = colStack.addText(ev.title);
              t.font = Font.mediumSystemFont(isSmall ? 11.5 : 13.5);
              t.textColor = new Color("#f5f7f8");
              t.lineLimit = 1;

              const subRow = colStack.addStack();
              subRow.layoutHorizontally();
              subRow.centerAlignContent();

              const timeRange = ev.endLabel ? `${ev.startLabel} - ${ev.endLabel}` : ev.startLabel;
              const subStr = (!isSmall && ev.location) ? `${timeRange} · ${ev.location}` : timeRange;
              const sub = subRow.addText(subStr);
              sub.font = Font.systemFont(isSmall ? 10 : 11.5);
              sub.textColor = new Color("#8c969c");
              sub.lineLimit = 1;

              if (ev.origNote && !isSmall) {
                subRow.addSpacer(5);
                const orig = subRow.addText(ev.origNote);
                orig.font = Font.semiboldMonospacedSystemFont(9);
                orig.textColor = new Color("#ffb84d");
              }
              if (isLastInDay && !isSmall) {
                subRow.addSpacer();
                const tz = subRow.addText(day.tzAbbr);
                tz.font = Font.semiboldMonospacedSystemFont(9);
                tz.textColor = new Color("#5d6a70");
              }
              used += 1.4;
            }
            w.addSpacer(isSmall ? 3 : 5);
          }
          w.addSpacer(isSmall ? 2 : 5);
        }
      }

      w.addSpacer();
      Script.setWidget(w);
    } else {
      // Fallback if tapped event wasn't in cache yet and we just fetched fresh
      if (targetEventId && !handledEventAlert && !forceRefresh) {
        let matched = null;
        for (const day of agenda.days) {
          for (const ev of day.events) {
            if (ev.id === targetEventId) { matched = ev; break; }
          }
          if (matched) break;
        }
        if (matched) {
          const outcome = await showEventAlert(matched, true);
          if (outcome !== "list") return;
        }
      }

      // 100% Native iOS UITable (Lockdown-Mode safe, scrollable 45-day list!)
      const table = new UITable();
      table.showSeparators = false;

      // Top header row + Refresh + Open Proton Calendar button
      const topRow = new UITableRow();
      topRow.isHeader = true;
      topRow.height = 56;
      topRow.backgroundColor = new Color("#000000");
      const topTitle = topRow.addText(`${agenda.todayWeekday} ${agenda.todayNumber} (${agenda.todayTimezone})`);
      topTitle.titleColor = new Color("#f5f7f8");
      topTitle.titleFont = Font.boldSystemFont(17);
      topTitle.widthWeight = 55;

      const syncBtn = topRow.addButton("↻ Sync");
      syncBtn.rightAligned();
      syncBtn.widthWeight = 20;
      syncBtn.onTap = () => {
        Safari.open(`${scriptRunBase}?refresh=1`);
      };

      const protonBtn = topRow.addButton("Proton ↗");
      protonBtn.rightAligned();
      protonBtn.widthWeight = 25;
      protonBtn.onTap = () => {
        Safari.open("protoncalendar://");
      };
      table.addRow(topRow);

      if (agenda.days.length === 0) {
        const emptyRow = new UITableRow();
        emptyRow.backgroundColor = new Color("#000000");
        const et = emptyRow.addText("No upcoming events");
        et.titleColor = new Color("#8c969c");
        table.addRow(emptyRow);
      } else {
        for (const day of agenda.days) {
          const dRow = new UITableRow();
          dRow.isHeader = true;
          dRow.height = 34;
          dRow.backgroundColor = new Color("#070b0d");
          const dl = dRow.addText(day.label);
          dl.titleColor = day.isToday ? new Color("#00eef5") : new Color("#8c969c");
          dl.titleFont = Font.semiboldSystemFont(12);
          dl.widthWeight = 80;
          const dtz = dRow.addText(day.tzAbbr);
          dtz.rightAligned();
          dtz.titleColor = new Color("#5d6a70");
          dtz.titleFont = Font.semiboldMonospacedSystemFont(10);
          dtz.widthWeight = 20;
          table.addRow(dRow);

          for (const ev of day.events) {
            const eRow = new UITableRow();
            eRow.height = 54;
            eRow.dismissOnSelect = false;
            eRow.backgroundColor = (ev.isAllDay || ev.isMultiDay) ? new Color(ev.color || "#8f72ff", 0.16) : new Color("#000000");

            const timeRange = (ev.isAllDay || ev.isMultiDay)
              ? (ev.origNote ? `Stay · ${ev.origNote}` : "All day / Multi-day")
              : (ev.endLabel ? `${ev.startLabel} - ${ev.endLabel}` : ev.startLabel) + (ev.origNote ? `  (${ev.origNote})` : "");
            const subtitle = ev.location ? `${timeRange} · ${ev.location}` : timeRange;

            const cell = eRow.addText(`●  ${ev.title}`, subtitle);
            cell.titleColor = new Color("#f5f7f8");
            cell.subtitleColor = new Color("#8c969c");
            cell.titleFont = Font.mediumSystemFont(15);
            cell.subtitleFont = Font.systemFont(12);

            eRow.onSelect = async () => {
              await showEventAlert(ev, false);
            };
            table.addRow(eRow);
          }
        }
      }

      await table.present(false);
    }
  } catch (err) {
    if (config.runsInWidget) {
      const ew = new ListWidget();
      ew.backgroundColor = new Color("#000000");
      const t = ew.addText("Error: " + String(err));
      t.textColor = new Color("#ff5f87");
      t.font = Font.systemFont(11);
      Script.setWidget(ew);
    } else {
      const a = new Alert();
      a.title = "ProtonCalendar Error";
      a.message = String(err);
      a.addAction("OK");
      await a.presentAlert();
    }
  } finally {
    Script.complete();
  }
}

await main();
