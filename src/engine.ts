import { train } from "./ai.mjs";
import "./places";
import "./times";
const calc = (window as any).EchoPrayerTimes;
export const cities = (window as any).EchoPrayerPlaces.flatMap((c) =>
  c.cities.map((t) => ({
    ...t,
    country: c.name,
    method: c.method,
    asr: c.asr,
  })),
).sort((a, b) => a.name.localeCompare(b.name));
export const methods = calc.METHODS,
  prayers = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
export const initial = {
  city: "Bhakkar",
  method: "Karachi",
  asr: "hanafi",
  name: "",
  before: 10,
  after: 10,
  show: true,
  quiet: false,
  start: "23:00",
  end: "05:00",
  motion: true,
  chime: false,
  offset: [0, 0, 0, 0, 0],
  records: {},
  extra: [],
  routines: [],
  eid: [
    { name: "Eid al-Fitr", date: "", time: "07:00" },
    { name: "Eid al-Adha", date: "", time: "07:30" },
  ],
  first: "",
  last: "",
  tara: "20:30",
  seen: {},
  snooze: {},
};
export const pad = (n) => String(n).padStart(2, "0"),
  dateKey = (d) => d.toISOString().slice(0, 10),
  day = (k, n = 0) => dateKey(new Date(Date.parse(k) + 86400000 * n)),
  minute = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)),
  clock = (n) => {
    n = (n + 1440) % 1440;
    return (
      (Math.floor(n / 60) % 12 || 12) +
      ":" +
      pad(n % 60) +
      (n < 720 ? " AM" : " PM")
    );
  };
export function local(tz, ms = Date.now()) {
  let p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(ms)
      .map((x) => [x.type, x.value]),
  );
  return {
    key: p.year + "-" + p.month + "-" + p.day,
    min: +p.hour * 60 + Number(p.minute),
  };
}
export function stamp(k, m, tz) {
  let target = Date.parse(k) + m * 60000,
    t = target;
  for (let i = 0; i < 3; i++) {
    let v = local(tz, t);
    t += target - Date.parse(v.key) - v.min * 60000;
  }
  return t / 1000;
}
export function events(s, k) {
  let [y, m, d] = k.split("-").map(Number),
    city = cities.find((c) => c.name === s.city),
    v = calc.compute({
      ...city,
      method: s.method,
      asr: s.asr,
      date: { y, m, d },
    });
  let rows = prayers.map((name, i) => ({
    name,
    min: v[name.toLowerCase()] + s.offset[i],
    id: name,
  }));
  if (
    s.ramadan !== false &&
    s.taraOn !== false &&
    s.first &&
    k >= s.first &&
    k <= s.last
  )
    rows.push({ name: "Taraweeh", id: "Taraweeh", min: minute(s.tara) });
  for (let e of s.eid)
    if (e.enabled !== false && e.date === k)
      rows.push({ name: e.name, id: e.name, min: minute(e.time) });
  for (let r of s.routines)
    if (r.start <= k && r.days.includes(new Date(k).getUTCDay()))
      rows.push({ name: r.name, id: r.id, min: minute(r.time) });
  return rows
    .map((r) => ({
      ...r,
      key: k,
      done: r.id.startsWith("r-")
        ? s.extra
            .filter((e) => e.rid === r.id && e.date === k)
            .reduce((a, b) => a + b.count, 0) >=
          s.routines.find((x) => x.id === r.id).goal
        : !!s.records[k]?.[r.id],
    }))
    .sort((a, b) => a.min - b.min);
}
export function plan(s, k, tz, now = Date.now() / 1000) {
  const predict = train(s.history, k);
  let result = new Map<string, any>();
  for (let i = -1; i <= 7; i++)
    for (let e of events(s, day(k, i))) {
      if (e.done) continue;
      const lead =
        s.eid.find((x) => x.name === e.id)?.before ??
        (s.adapt ? predict(e.id, e.key, s.before).lead : s.before);
      let base = stamp(e.key, e.min, tz),
        key = e.key + "/" + e.id;
      let add = (phase, at) => {
        let id = key + "/" + phase + "/" + at;
        if (at > now - 120 && !s.seen[id])
          result.set(id, { ...e, phase, at, lead });
      };
      let z = s.snooze[key];
      if (z) add("again", z);
      for (let [phase, offset] of [
        ["before", -lead],
        ["now", 0],
        ["after", s.after],
      ] as const) {
        let at = base + offset * 60;
        if ((offset || phase === "now") && (!z || at > z + 60)) add(phase, at);
      }
    }
  return result;
}
export function silent(s, min) {
  let a = minute(s.start),
    b = minute(s.end);
  return s.quiet && (a < b ? min >= a && min < b : min >= a || min < b);
}
