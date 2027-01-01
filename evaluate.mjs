// A reproducible classroom experiment. No application data is read or written.
import { names, train } from "./src/ai.mjs";
let seed = 137;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const history = {},
  test = [];
const day = (i) =>
  new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10);
for (let i = 0; i < 70; i++) {
  const date = day(i);
  const weekend = [0, 6].includes(new Date(date).getUTCDay());
  for (const [idx, name] of names.entries()) {
    const lag = Math.max(
      0,
      Math.round(
        [16, 8, 25, 5, 21][idx] + (weekend ? -5 : 2) + 24 * (random() - 0.5),
      ),
    );
    if (i < 56) history[date + "/" + name] = lag;
    else test.push({ name, date, lag });
  }
}
const predict = train(history, day(56));
const mean =
  Object.values(history).reduce((s, n) => s + n, 0) /
  Object.keys(history).length;
let error = 0,
  baseline = 0,
  tp = 0,
  tn = 0,
  fp = 0,
  fn = 0;
for (const { name, date, lag } of test) {
  const { risk, delay } = predict(name, date, 10);
  error += Math.abs(delay - lag);
  baseline += Math.abs(mean - lag);
  if (risk >= 0.5) {
    if (lag > 15) tp++;
    else fp++;
  } else if (lag > 15) fn++;
  else tn++;
}
console.log("Synthetic only | 56 training days, 14 unseen days | No user data");
console.table(names.map((name) => ({ name, ...predict(name, day(56), 10) })));
console.table({
  MAE: error / test.length,
  meanBaselineMAE: baseline / test.length,
  accuracy: (tp + tn) / test.length,
  precision: tp / (tp + fp),
  recall: tp / (tp + fn),
  F1: (2 * tp) / (2 * tp + fp + fn),
  tp,
  tn,
  fp,
  fn,
});
