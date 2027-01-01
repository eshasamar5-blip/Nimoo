/* Echo Island — prayer times, calculated on this computer (no internet needed).
   Standard astronomical method: the sun's position for the day gives the times when it is a given
   angle below the horizon (Fajr, Isha), at its highest (Dhuhr), at a shadow length (Asr) and setting
   (Maghrib). Written for Echo Island; the formulas are the well-known public ones. */
(function () {
  const rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
  const sin = (d) => Math.sin(rad(d)), cos = (d) => Math.cos(rad(d)), tan = (d) => Math.tan(rad(d));
  const asin = (x) => deg(Math.asin(x)), acos = (x) => deg(Math.acos(x)), atan2 = (y, x) => deg(Math.atan2(y, x)), acot = (x) => deg(Math.atan(1 / x));
  const fix = (a, b) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };
  const fixAngle = (a) => fix(a, 360), fixHour = (h) => fix(h, 24);

  // Calculation methods: Fajr and Isha angles (or Isha as minutes after Maghrib), Maghrib angle where used.
  const METHODS = {
    MWL: { name: 'Muslim World League', fajr: 18, isha: 17 },
    ISNA: { name: 'Islamic Society of North America', fajr: 15, isha: 15 },
    Egypt: { name: 'Egyptian General Authority of Survey', fajr: 19.5, isha: 17.5 },
    Makkah: { name: 'Umm al-Qura, Makkah', fajr: 18.5, ishaMin: 90 },
    Karachi: { name: 'University of Islamic Sciences, Karachi', fajr: 18, isha: 18 },
    Tehran: { name: 'Institute of Geophysics, Tehran', fajr: 17.7, isha: 14, maghrib: 4.5 },
    Jafari: { name: 'Shia Ithna-Ashari (Jafari)', fajr: 16, isha: 14, maghrib: 4 },
    Gulf: { name: 'Gulf Region', fajr: 19.5, ishaMin: 90 },
    Kuwait: { name: 'Kuwait', fajr: 18, isha: 17.5 },
    Qatar: { name: 'Qatar', fajr: 18, ishaMin: 90 },
    Dubai: { name: 'Dubai', fajr: 18.2, isha: 18.2 },
    Turkey: { name: 'Diyanet, Türkiye', fajr: 18, isha: 17 },
    Singapore: { name: 'MUIS, Singapore', fajr: 20, isha: 18 },
    JAKIM: { name: 'JAKIM, Malaysia', fajr: 20, isha: 18 },
    Kemenag: { name: 'Kemenag, Indonesia', fajr: 20, isha: 18 },
    France: { name: 'UOIF, France', fajr: 12, isha: 12 },
    Russia: { name: 'Spiritual Administration of Muslims of Russia', fajr: 16, isha: 15 },
  };
  const NAMES = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

  function julian(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }
  function sunPosition(jd) {
    const D = jd - 2451545.0;
    const g = fixAngle(357.529 + 0.98560028 * D), q = fixAngle(280.459 + 0.98564736 * D);
    const L = fixAngle(q + 1.915 * sin(g) + 0.020 * sin(2 * g));
    const e = 23.439 - 0.00000036 * D;
    const RA = atan2(cos(e) * sin(L), cos(L)) / 15;
    return { decl: asin(sin(e) * sin(L)), eqt: q / 15 - fixHour(RA) };
  }

  /** Offset (hours) of a time zone from UTC on a given day. */
  function zoneOffset(tz, y, m, d) {
    const at = new Date(Date.UTC(y, m - 1, d, 12));
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value]));
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - at.getTime()) / 36e5;
  }

  /**
   * Times for one day, in minutes after midnight on the city's clock.
   * opts: { lat, lon, tz, method: 'Karachi', asr: 'standard' | 'hanafi', date: { y, m, d } }
   */
  function compute(opts) {
    const { lat, lon, tz } = opts, M = METHODS[opts.method] || METHODS.MWL, factor = opts.asr === 'hanafi' ? 2 : 1;
    const { y, m, d } = opts.date;
    const jd = julian(y, m, d) - lon / (15 * 24);
    const midDay = (t) => fixHour(12 - sunPosition(jd + t).eqt);
    const angleTime = (angle, t, ccw) => {
      const decl = sunPosition(jd + t).decl, noon = midDay(t);
      const tt = acos((-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat))) / 15;
      return noon + (ccw ? -tt : tt);
    };
    const asrTime = (t) => { const decl = sunPosition(jd + t).decl; return angleTime(-acot(factor + tan(Math.abs(lat - decl))), t); };

    // two passes: the second uses the first pass's times as better guesses
    let T = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, maghrib: 18, isha: 18 };
    for (let pass = 0; pass < 2; pass++) {
      const p = (h) => h / 24;
      T = {
        fajr: angleTime(M.fajr, p(T.fajr), true),
        sunrise: angleTime(0.833, p(T.sunrise), true),
        dhuhr: midDay(p(T.dhuhr)),
        asr: asrTime(p(T.asr)),
        sunset: angleTime(0.833, p(T.sunset)),
        maghrib: M.maghrib ? angleTime(M.maghrib, p(T.maghrib)) : angleTime(0.833, p(T.maghrib)),
        isha: M.isha ? angleTime(M.isha, p(T.isha)) : 0,
      };
    }
    if (M.ishaMin) T.isha = T.maghrib + M.ishaMin / 60;

    // far north/south: when the sun never gets low enough, use a share of the night (angle-based rule)
    const night = fixHour(T.sunrise - T.sunset);
    const fajrMax = night * M.fajr / 60, ishaMax = night * (M.isha || 18) / 60;
    if (!isFinite(T.fajr) || fixHour(T.sunrise - T.fajr) > fajrMax) T.fajr = T.sunrise - fajrMax;
    if (!M.ishaMin && (!isFinite(T.isha) || fixHour(T.isha - T.sunset) > ishaMax)) T.isha = T.sunset + ishaMax;

    // from local sun time at this longitude to the city's clock
    const shift = zoneOffset(tz, y, m, d) - lon / 15;
    const out = {};
    for (const k of Object.keys(T)) out[k] = Math.round(fixHour(T[k] + shift) * 60);
    out.dhuhr += 1; // a minute after the sun passes its highest point, as most timetables do
    return out;
  }

  /** Today's date on the city's clock. */
  function today(tz, plusDays = 0) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(Date.now() + plusDays * 864e5)).map((x) => [x.type, x.value]));
    return { y: +p.year, m: +p.month, d: +p.day };
  }
  function nowMins(tz) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return (+p.hour % 24) * 60 + +p.minute + +p.second / 60;
  }

  window.EchoPrayerTimes = { compute, today, nowMins, METHODS, NAMES };
})();
