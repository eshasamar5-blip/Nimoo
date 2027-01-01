// Both models are refit locally. No simulated logs enter a user's history.
export const names = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
const dot = (x, w) => x.reduce((sum, a, i) => sum + a * w[i], 0);
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const features = (name, date) => {
  const wd = new Date(date).getUTCDay();
  return [
    1,
    ...names.map((p) => Number(name === p)),
    Number(wd === 0 || wd === 6),
    ...Array.from({ length: 7 }, (_, i) => Number(wd === i)),
  ];
};
export function train(history, asOf) {
  const rows = Object.entries(history || {})
    .filter(
      ([key, v]) =>
        key.slice(0, 10) < asOf &&
        names.includes(key.slice(11)) &&
        Number.isFinite(v) &&
        v >= 0 &&
        v <= 180,
    )
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-300);
  const data = rows.map(([key, y]) => [
    features(key.slice(11), key.slice(0, 10)),
    y,
  ]);
  const a = Array(14).fill(0),
    b = a.slice();
  for (let step = 0; step < 100 && data.length; step++) {
    const da = a.map((w, i) => (i ? w * 0.5 : 0)),
      db = b.map((w, i) => (i ? w * 0.5 : 0));
    for (const [x, y] of data) {
      const err = dot(x, a) - y,
        residual = sigmoid(dot(x, b)) - Number(y > 15);
      for (let i = 0; i < x.length; i++) {
        da[i] += x[i] * err;
        db[i] += x[i] * residual;
      }
    }
    for (let i = 0; i < a.length; i++) {
      a[i] -= (0.2 * da[i]) / data.length;
      b[i] -= (0.65 * db[i]) / data.length;
    }
  }
  return (name, date, base) => {
    const n = rows.filter(([key]) => key.slice(11) === name).length;
    if (n < 3 || data.length < 8) return { ready: false, n, lead: base };
    const x = features(name, date),
      delay = Math.max(0, Math.round(dot(x, a))),
      risk = sigmoid(dot(x, b));
    const bonus = Math.min(20, 5 * Math.round(delay / 10));
    return {
      ready: true,
      n,
      delay,
      risk,
      lead: base ? Math.max(base, Math.min(45, base + bonus)) : 0,
    };
  };
}
export function expression(phase, prediction, count, quiet = false) {
  if (quiet) return 0;
  if (phase === "joy" || (phase === "idle" && count === 5)) return 1;
  if (phase === "snoozed") return 0;
  if (phase === "after") return prediction?.risk >= 0.65 ? 3 : 2;
  if (phase === "now" || phase === "again" || prediction?.risk >= 0.65)
    return 3;
  return phase === "before" ? 4 : 5;
}
const aliases = [
  /\b(fajar|fajr|fajarh|fajer|fajir|fajjar|fadjr|dawn|morning prayer)\b/,
  /\b(zohar|zuhr|zuhur|zohr|dhuhr|dhur|duhr|zuhar|noon|do her|zoo her|midday prayer)\b/,
  /\b(asr|asar|asser|aser|as sir|afternoon prayer)\b/,
  /\b(maghrib|maghribah|magrib|maghrab|mag rib|sunset prayer)\b/,
  /\b(isha|esha|ishaa|ishaah|eisha|night prayer)\b/,
];
const words =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
const numbers = {
  ...Object.fromEntries(words.map((w, i) => [w, i])),
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  aik: 1,
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  panch: 5,
  paanch: 5,
  das: 10,
  pandra: 15,
  pandrah: 15,
  bees: 20,
  tees: 30,
};
export function parse(input, context = "") {
  let t = input
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[.,!?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const fail = { type: "help" };
  if (
    /\b(and|aur) (then )?(remind|snooze|mark|log)\b/.test(t) &&
    /prayed|done|completed/.test(t)
  )
    return fail;
  if (
    !t ||
    t.includes("[unk]") ||
    t.length > 220 ||
    /\b(not|dont|never|didnt|havent|hasnt|no|wont|cant|nahi|nahin|mat|nhi|yesterday|tomorrow|kal|missed|skip|except|instead|ago)\b|\d[.:]\d|[-−]\d/.test(
      t,
    ) ||
    /\d[.,]\d/.test(input)
  )
    return fail;
  const found = names.filter((_, i) => aliases[i].test(t));
  if (found.length > 1) return fail;
  const name = found[0] || context;
  if (/\b(how many|remaining|left today|aaj kitni|today summary)\b/.test(t))
    return { type: "status" };
  if (/\b(routines|habits)\b/.test(t)) return { type: "routines" };
  if (/\b(calendar|weekly|week|progress|history|report|stats|kitni)\b/.test(t))
    return { type: "calendar" };
  if (/\b(preferences|settings)\b/.test(t)) return { type: "settings" };
  if (/\b(next prayer|next namaz|agli namaz)\b/.test(t))
    return { type: "next" };
  const read = retrieve(t);
  if (!names.includes(name)) return read === "time" ? fail : { type: read };
  if (read === "time") return { type: "time", name };
  if (/\b(cancel|remove|stop)\b/.test(t))
    return /remind|snooze|timer/.test(t) ? { type: "cancel", name } : fail;
  if (
    /\b(remind|reminder|snooze|later|yaad|yad|after|baad|bad|minutes?|mins?|hours?|hrs?)\b/.test(
      t,
    ) ||
    /\d(min|hr)/.test(t)
  ) {
    t = t
      .replace(/\bhalf an hour\b/, "30 minutes")
      .replace(/\b(an|a) hour\b/, "one hour");
    const parts = [
      ...t.matchAll(
        /\b(\d+|[a-z]+)\s*(minutes?|mins?|mint|minute|ghant[ae]|hours?|hrs?)\b/g,
      ),
    ];
    if (
      parts.length !== 1 ||
      /\b(before|every|daily|earlier|at|roz|pehle|or|and a half)\b/.test(t)
    )
      return fail;
    const [, num, unit] = parts[0];
    let duration = Number(numbers[num] ?? num);
    const prefix = t.slice(0, parts[0].index).trim().split(" ").at(-1);
    if (numbers[prefix] >= 20 && duration < 10) duration += numbers[prefix];
    else if (/^\d+$/.test(prefix) || numbers[prefix] > 0) return fail;
    if (/^(h|gh)/.test(unit)) duration *= 60;
    return Number.isInteger(duration) && duration > 0 && duration <= 180
      ? { type: "later", name, duration }
      : fail;
  }
  if (/\b(when|time|waqt|kab|kitne|timing|baje)\b/.test(t))
    return { type: "time", name };
  if (
    /\b(is done|is completed)\b/.test(t) &&
    !input.includes("?") &&
    !/^is /.test(t)
  )
    t = t.replace("is ", "");
  if (
    /\b(will|going|gonna|should|would|did|if|plan|want|later|undo|unmark|how|why|who|has|have i|is|he|she|they|you|before|tomorrow|baad)\b/.test(
      t,
    ) ||
    input.includes("?")
  )
    return { type: read };
  if (
    /\b(prayed|pryaed|prayd|pryayed|offered|finished|completed|done|performed|mark as prayed|parh li|parh liya|parhi|parli|parh lee|padh li|padhi|parh li hai|ho gayi|ada kar li)\b/.test(
      t,
    )
  )
    return { type: "mark", name };
  return fail;
}

// TF-IDF nearest example for paraphrased, read-only requests.
// Similarity alone can never mark a prayer, cancel a timer or write data.
const examples = {
  next: [
    "what comes next",
    "what is coming up",
    "how long until the next prayer",
    "which prayer is coming",
    "agli namaz kaunsi hai",
    "what is up next",
  ],
  status: [
    "how am i doing today",
    "how many have i completed",
    "today summary",
    "what is left today",
    "which prayers are remaining",
    "aaj kitni namazein reh gayi",
    "meri namaz ka hisab",
  ],
  calendar: [
    "how did i do this week",
    "show my past prayers",
    "take me to my prayer log",
    "open my tracker",
    "mera record dikhao",
  ],
  settings: [
    "change my city",
    "adjust prayer times",
    "edit location",
    "change my reminders",
    "shehar badalna hai",
  ],
  routines: [
    "my habits",
    "open my routines",
    "show optional prayers",
    "nafl ki routine",
  ],
  time: [
    "what time",
    "when does it start",
    "when can i pray",
    "what hour",
    "kis waqt",
    "kitne bajay",
  ],
};
const tokens = (text) => text.toLowerCase().match(/[a-z]+/g) || [];
const docs = Object.entries(examples).flatMap(([type, phrases]) =>
  phrases.map((t) => ({ type, terms: tokens(t) })),
);
const weights = new Map();
for (const { terms } of docs)
  for (const term of new Set(terms))
    weights.set(term, (weights.get(term) || 0) + 1);
function vector(terms) {
  const v = new Map();
  for (const t of terms)
    v.set(
      t,
      (v.get(t) || 0) +
        Math.log((1 + docs.length) / (1 + (weights.get(t) || 0))) +
        1,
    );
  const norm = Math.hypot(...v.values()) || 1;
  return new Map(Array.from(v, ([term, w]) => [term, w / norm]));
}
const prototypes = docs.map((d) => ({ ...d, v: vector(d.terms) }));
export function retrieve(text) {
  const q = vector(tokens(text));
  let score = 0.59,
    type = "help";
  for (const d of prototypes) {
    let similarity = 0,
      matches = 0;
    for (const [word, weight] of q)
      if (d.v.has(word)) {
        matches++;
        similarity += weight * d.v.get(word);
      }
    if (matches >= 2 && similarity > score) {
      type = d.type;
      score = similarity;
    }
  }
  return type;
}
