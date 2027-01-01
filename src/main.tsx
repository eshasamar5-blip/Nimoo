import { Mic, Square } from "lucide-react";
import { train, parse, expression } from "./ai.mjs";
import { listenOnce } from "./speech";
import { Layer } from "./design";
import React, {
  useState as state,
  useEffect as effect,
  useRef,
  useMemo,
} from "react";
import { createRoot } from "react-dom/client";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, emitTo } from "@tauri-apps/api/event";
import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import "@fontsource-variable/nunito";
import { Popup, frame, frames, View } from "./design";
import { minute } from "./engine";
import {
  initial,
  cities,
  methods,
  events,
  prayers,
  plan,
  clock,
  local,
  day,
  dateKey,
  silent,
  pad,
  stamp,
} from "./engine";
import "./style.css";
const native = isTauri(),
  pet = new URLSearchParams(location.search).has("pet"),
  root = createRoot(document.getElementById("root")!);
const week = ["S", "M", "T", "W", "T", "F", "S"];
const pretty = (
  k,
  opts: any = {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  },
) => new Date(k).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
const uid = () => crypto.randomUUID();
function Pet() {
  let [e, set] = state<any>(null);
  effect(() => {
    listen<any>("display", (x) => set(x.payload)).then(() =>
      emitTo("main", "action", "ready"),
    );
  }, []);
  return <Popup e={e} act={(a) => emitTo("main", "action", a)} />;
}
function App({ data }) {
  const [s, set] = state<any>(data),
    [tab, nav] = state(0),
    [tick, time] = state(Date.now()),
    [notice, msg] = state(""),
    [auto, start] = state(false),
    [alert, pop] = state<any>(null);
  let city = cities.find((c) => c.name === s.city),
    tz = city.tz,
    { key: today, min } = local(tz, tick);
  const [k, select] = state(today),
    [modal, edit] = state<any>(null),
    [draft, change] = state<any>({});
  const update = (o) => set((x) => ({ ...x, ...o })),
    daily = events(s, today),
    rows = events(s, k),
    next = daily.find((e) => e.min > min) || events(s, day(today, 1))[0],
    count = (k) => prayers.filter((n) => s.records[k]?.[n]).length,
    extra = (k) => s.extra.filter((e) => e.date === k),
    total = (k) => extra(k).reduce((a, b) => a + b.count, 0);
  let queue = useMemo(() => plan(s, today, tz), [s, today]),
    ref = useRef<any>({}),
    saves = useRef(Promise.resolve());
  function preview() {
    setDemo(11);
  }
  function mark(e) {
    let key = e.key;
    if (e.id.startsWith("r-")) {
      let r = s.routines.find((r) => r.id === e.id);
      if (r)
        update({
          extra: [
            ...s.extra,
            {
              date: key,
              name: r.name,
              count: Math.max(
                1,
                r.goal -
                  extra(key)
                    .filter((x) => x.rid === r.id)
                    .reduce((a, b) => a + b.count, 0),
              ),
              rid: r.id,
              id: uid(),
            },
          ],
        });
      return;
    }
    const history = { ...s.history },
      id = key + "/" + e.id;
    delete history[id];
    const now = local(tz),
      delta = now.min - e.min;
    if (
      prayers.includes(e.id) &&
      key === now.key &&
      !s.records[key]?.[e.id] &&
      delta >= 0 &&
      delta <= 180
    )
      history[id] = delta;
    update({
      history,
      snooze: { ...s.snooze, [id]: 0 },
      records: {
        ...s.records,
        [key]: { ...s.records[key], [e.id]: !s.records[key]?.[e.id] },
      },
    });
    if (alert?.id === e.id) pop(null);
  }
  function display() {
    if (!native) return;
    invoke("companion", {
      mode: alert?.phase === "menu" ? 3 : alert ? 2 : s.show ? 1 : 0,
    })
      .then(() =>
        emitTo(
          "pet",
          "display",
          alert
            ? {
                ...alert,
                city: s.city,
                listening: !!mic,
                loadingVoice:
                  mic.includes("Preparing") || mic.includes("Allow"),
                face: expression(
                  alert.phase,
                  predict(alert.id, today, s.before),
                  count(today),
                ),
                lead:
                  alert.lead ??
                  s.eid.find((x) => x.name === alert.id)?.before ??
                  s.before,
                motion: s.motion,
              }
            : {
                idle: true,
                face: expression(
                  "idle",
                  predict(next.id, today, s.before),
                  count(today),
                  silent(s, min),
                ),
                phase: silent(s, local(tz).min) ? "sleep" : "idle",
                motion: s.motion,
              },
        ),
      )
      .catch((err) => msg(String(err)));
  }
  function act(a) {
    if (a === "stopMic") return stopMic();
    if (a === "ready") return display();
    if (a === "open") {
      if (native) invoke("open_main");
      return;
    }
    if (!alert) return;
    if (a.startsWith("menu")) {
      const i = Number(a.slice(4));
      if (i === 16) {
        const key = next.key + "/" + next.id;
        const at = stamp(next.key, next.min, tz) + 300;
        update({ snooze: { ...s.snooze, [key]: at } });
        pop({
          ...next,
          phase: "snoozed",
          previous: "before",
          until: clock(next.min + 5),
        });
      } else {
        setDemo(null);
        go(i);
        pop(null);
        if (native) invoke("open_main");
      }
      return;
    }
    if (a === "calendar") {
      setDemo(null);
      edit(null);
      open("");
      select(alert.key);
      nav(1);
      pop(null);
      if (native) invoke("open_main");
      return;
    }
    if (a === "done") {
      mark(alert);
      pop({
        ...alert,
        phase: "joy",
        summary: prayers.includes(alert.id)
          ? Math.min(5, count(alert.key) + 1) + " of 5 prayers marked today."
          : "May Allah accept it.",
      });
      return;
    }
    const key = alert.key + "/" + alert.id;
    if (a === "later") {
      update({
        snooze: { ...s.snooze, [key]: Math.floor(Date.now() / 1000) + 300 },
      });
      pop({
        ...alert,
        phase: "snoozed",
        previous: alert.phase,
        until: clock(local(tz).min + 5),
      });
      return;
    }
    if (a === "undo") {
      update({ snooze: { ...s.snooze, [key]: 0 } });
      pop(alert.previous ? { ...alert, phase: alert.previous } : null);
      return;
    }
    pop(null);
  }
  function fire(id) {
    let e = queue.get(id);
    if (!e || s.seen[id] || Date.now() / 1000 - e.at >= 120) return;
    queue.delete(id);
    set((x) => ({
      ...x,
      seen: {
        ...Object.fromEntries(
          Object.entries(x.seen).filter(
            ([k]) => k.slice(0, 10) >= day(today, -2),
          ),
        ),
        [id]: true,
      },
    }));
    if (silent(s, local(tz).min)) return;
    pop(e);
    if (s.chime) {
      try {
        let c = new AudioContext(),
          o = c.createOscillator(),
          g = c.createGain();
        o.connect(g);
        g.connect(c.destination);
        g.gain.value = 0.12;
        g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.65);
        o.frequency.value = 660;
        o.start();
        o.stop(c.currentTime + 0.7);
        o.onended = () => c.close();
      } catch {}
    }
  }
  ref.current = {
    act,
    fire,
    tray: (id) => {
      if (id === "menu") {
        if (alert?.phase === "menu") pop(null);
        else if (alert) invoke("open_main");
        else
          pop({ phase: "menu", subtitle: next.name + " · " + clock(next.min) });
      } else if (id === "toggle") {
        pop(null);
        update({ show: !s.show });
      } else if (id === "preview") {
        preview();
        invoke("open_main");
      } else {
        setDemo(null);
        go(id === "settings" ? 4 : 0);
      }
    },
    poll: () => {
      if (!native)
        for (let [id, e] of queue)
          if (e.at <= Date.now() / 1000 && Date.now() / 1000 - e.at < 120)
            fire(id);
    },
  };
  effect(() => {
    let h = setInterval(() => {
      time(Date.now());
      ref.current.poll();
    }, 10000);
    if (native) {
      isEnabled()
        .then(start)
        .catch((e) => msg(String(e)));
      for (let name of ["action", "due", "tray"])
        listen<string>(name, (x) =>
          ref.current[name === "due" ? "fire" : name](x.payload),
        );
    }
    return () => clearInterval(h);
  }, []);
  effect(() => {
    let data = JSON.stringify(s);
    if (native) {
      saves.current = saves.current
        .then(() => invoke<void>("save", { data }))
        .catch((e) => msg("Save failed " + e));
      invoke("schedule", {
        events: Array.from(queue, ([id, e]) => [e.at, id]),
      }).catch((e) => msg(String(e)));
    } else localStorage.setItem("nimoo", data);
  }, [s, today]);
  effect(() => {
    display();
    if (alert) {
      let h = setTimeout(
        () => pop(null),
        alert.phase === "menu" ? 12000 : alert.phase === "joy" ? 4000 : 60000,
      );
      return () => clearTimeout(h);
    }
  }, [alert, s.show, s.motion, silent(s, min)]);
  effect(() => {
    if (notice) {
      let t = setTimeout(() => msg(""), 5000);
      return () => clearTimeout(t);
    }
  }, [notice]);
  function log(date = today, r: any = null) {
    change({
      name: r?.name || "Nafl",
      count: r?.goal || 2,
      date,
      rid: r?.id || "",
      purpose: r?.purpose || "",
    });
    edit("Log prayer");
  }
  function routine(r: any = null) {
    change(
      r || {
        name: "",
        purpose: "",
        goal: 2,
        days: [0, 1, 2, 3, 4, 5, 6],
        time: "09:30",
        start: today,
        id: "r-" + uid(),
      },
    );
    edit("Nafl routine");
  }
  function setting(label, key, type = "checkbox", props = {}) {
    return (
      <label>
        {label}
        <input
          type={type}
          {...props}
          {...(type === "checkbox" ? { checked: s[key] } : { value: s[key] })}
          onChange={(e) =>
            update({
              [key]:
                type === "checkbox"
                  ? e.target.checked
                  : type === "number"
                    ? Math.round(Math.min(90, Math.max(0, +e.target.value)))
                    : type === "time"
                      ? e.target.value || s[key]
                      : e.target.value,
            })
          }
        />
      </label>
    );
  }
  let first = k.slice(0, 8) + "01",
    base = day(first, -((new Date(first).getUTCDay() + 6) % 7)),
    weekStart = day(today, -((new Date(today).getUTCDay() + 6) % 7));
  function month(n) {
    let t = new Date(first);
    t.setUTCMonth(t.getUTCMonth() + n);
    select(dateKey(t));
  }
  function google(e) {
    let start = stamp(e.key, e.min, tz),
      utc = (n) =>
        new Date(n * 1000).toISOString().replace(/[-:]/g, "").split(".")[0] +
        "Z",
      url =
        "https://calendar.google.com/calendar/render?" +
        new URLSearchParams({
          action: "TEMPLATE",
          text: e.name,
          dates: utc(start) + "/" + utc(start + 900),
        });
    if (native) invoke("calendar", { url }).catch((err) => msg(String(err)));
    else window.open(url, "_blank", "noopener");
  }
  const [demo, setDemo] = state<number | null>(
      !native && new URLSearchParams(location.search).has("preview")
        ? Number(new URLSearchParams(location.search).get("preview"))
        : null,
    ),
    [panel, open] = state(""),
    [idx, choose] = state(0);
  const r = s.routines[idx] || s.routines[0];
  const short = (d) => pretty(d, { day: "numeric", month: "short" }),
    long = (d) =>
      pretty(d, { day: "numeric", month: "short", year: "numeric" });
  const go = (i) => {
    open("");
    edit(null);
    if (i === 11) return preview();
    if (i === 1 || i === 5) select(today);
    if (i === 7) return routine();
    if (i === 8) return log(tab === 1 ? k : today);
    if (i === 18) return log(today, { name: "Taraweeh", goal: s.rak || 8 });
    if (i === 21 || i === 22) change({ ...s.eid[22 - i] });
    nav(i);
  };
  const sample = demo !== null;
  const [clarify, askForName] = state(""),
    [phrase, write] = state(""),
    [answer, reply] = state(""),
    [mic, status] = state("");
  const stopRef = useRef<any>(null);
  const predict = useMemo(() => train(s.history, today), [s.history, today]);
  function stopMic() {
    stopRef.current?.();
    stopRef.current = null;
    status("");
  }
  function hear() {
    if (stopRef.current) return stopMic();
    reply("");
    write("");
    stopRef.current = listenOnce(status, (text, error) => {
      stopRef.current = null;
      status("");
      write(text);
      if (error) {
        reply(error);
        msg(error);
        return;
      }
      ref.current.command(text);
    });
  }
  function command(text, selected = "") {
    askForName("");
    const context =
      alert && ["before", "now", "again", "after"].includes(alert.phase)
        ? alert.id
        : "";
    const op: any = parse(text, selected || context);
    const say = (t) => {
      reply(t);
      if (panel !== "Ask Nimoo") msg(t);
    };
    const e = daily.find((row) => row.id === op.name);
    if (op.type === "status") {
      const left = prayers.filter((n) => !s.records[today]?.[n]);
      return say(
        count(today) +
          " of 5 marked today." +
          (left.length ? " Remaining: " + left.join(", ") : " All five done!"),
      );
    }
    if (
      op.type === "calendar" ||
      op.type === "settings" ||
      op.type === "routines"
    ) {
      go(op.type === "calendar" ? 1 : op.type === "routines" ? 2 : 4);
      if (native) invoke("open_main");
      return;
    }
    if (op.type === "next")
      return say(
        next.name +
          " · " +
          clock(next.min) +
          (next.key !== today ? " tomorrow" : ""),
      );
    if (
      op.type === "help" &&
      !context &&
      !selected &&
      prayers.every((n) =>
        ["mark", "later", "time", "cancel"].includes(parse(text, n).type),
      )
    ) {
      askForName(text);
      return say("Which prayer do you mean? Choose one to apply the command.");
    }
    if (!e || op.type === "help")
      return say(
        "Please name one prayer and an action, like “Fajr prayed” or “Remind me about Asr in 10 minutes”.",
      );
    const key = today + "/" + e.id;
    if (op.type === "time")
      return say(e.name + " · " + clock(e.min) + " in " + s.city);
    if (op.type === "cancel") {
      if (!(s.snooze[key] > Date.now() / 1000))
        return say("No active timer for " + e.name + ".");
      update({ snooze: { ...s.snooze, [key]: 0 } });
      pop(null);
      return say(e.name + " timer cancelled.");
    }
    if (e.done) return say(e.name + " is already marked today.");
    if (op.type === "mark") {
      if (context && alert.key !== today)
        return say("The date changed. Please use Calendar to confirm the day.");
      mark(e);
      pop({
        ...e,
        phase: "joy",
        summary: count(today) + 1 + " of 5 prayers marked today.",
      });
      return say(e.name + " marked. Click its row on Today to undo.");
    }
    if (op.type === "later") {
      const at = Math.ceil(Date.now() / 1000) + op.duration * 60;
      const due = local(tz, at * 1000);
      if (silent(s, due.min))
        return say("That falls in quiet hours. Choose another time.");
      update({ snooze: { ...s.snooze, [key]: at } });
      pop({
        ...e,
        phase: "snoozed",
        duration: op.duration,
        previous: context === e.id ? alert.phase : null,
        until: clock(due.min),
      });
      return say(
        e.name +
          " reminder set for " +
          clock(due.min) +
          (due.key !== today ? " tomorrow." : "."),
      );
    }
  }
  ref.current.command = command;
  effect(() => {
    if (
      !s.autoMic ||
      sample ||
      !alert ||
      !prayers.includes(alert.id) ||
      !["now", "after", "before", "again"].includes(alert.phase)
    )
      return;
    if (!stopRef.current) hear();
    return stopMic;
  }, [alert, s.autoMic, sample]);
  effect(() => {
    if (sample) stopMic();
  }, [sample]);
  effect(() => {
    display();
  }, [
    !!mic,
    mic.includes("Preparing"),
    mic.includes("Allow"),
    s.history,
    today,
    s.records,
  ]);
  effect(() => {
    function key(e) {
      if (e.key === "F2") {
        e.preventDefault();
        setDemo((v) => (v === null ? 0 : null));
      }
      if (e.key === "Escape") {
        if (panel) {
          stopMic();
          open("");
        } else if (sample) setDemo(null);
        else if (modal) edit(null);
        else if (tab >= 21) nav(3);
      }
    }
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [panel, sample, modal, tab]);
  if (sample)
    return (
      <View
        screen={frames[demo!]}
        go={(i) => {
          if (i === 0 && demo! >= 11 && demo! <= 16) setDemo(null);
          else setDemo(i);
        }}
      />
    );
  const isRoutine = modal === "Nafl routine",
    isTara = draft.name === "Taraweeh",
    saved = modal === "Saved" || modal === "Routine saved";
  let index = modal
    ? saved
      ? modal === "Routine saved"
        ? 17
        : isTara
          ? 19
          : 10
      : isRoutine
        ? 7
        : isTara
          ? 18
          : 8
    : tab;
  const screen = frame(index),
    c = screen.children,
    A = c[4]?.children,
    B = c[5]?.children,
    C = c[6]?.children;
  function fit(n, width) {
    Object.assign(n.style, {
      maxWidth: width,
      overflow: "hidden",
      textOverflow: "ellipsis",
    });
    n.tip = n.text;
  }
  function center(n, v) {
    n.text = v;
    Object.assign(n.style, {
      left: 0,
      width: "100%",
      textAlign: "center",
      overflow: "hidden",
      textOverflow: "ellipsis",
    });
  }
  function setValue(n, v, fn) {
    let value = n.children[1];
    value.text = v;
    Object.assign(value.style, {
      right: 5,
      left: "auto",
      textAlign: "right",
      maxWidth: "55%",
      overflow: "hidden",
      textOverflow: "ellipsis",
    });
    n.tip = v;
    n.click = fn;
  }
  function toggle(n, on, fn) {
    let t = n.name === "Switch" ? n : n.children[1];
    t.style.background = on ? "#6845cd" : "#cbc8db";
    t.children[0].style.left = on ? 22 : 3;
    n.click = fn;
    n.label = (n.name || "Switch") + (on ? " on" : " off");
  }
  if (index < 21) {
    center(
      c[3].children[0],
      s.city + "  ·  " + (tz === "Asia/Karachi" ? "PKT" : clock(min)),
    );
    c[3].click = () => {
      go(4);
      open("Location");
    };
    c[0].children[1].click = () => open("Your name");
    c[0].children.push({
      id: "ask",
      style: { left: 16, top: 514 },
      custom: (
        <button className="askButton" onClick={() => open("Ask Nimoo")}>
          <Mic size={18} /> {mic ? "Listening…" : "Ask Nimoo"}
        </button>
      ),
    });
    c[0].children[1].tip = "Edit name · F2 for Figma preview";
  }
  if (index === 0 || index === 1) {
    const d = index ? k : today,
      items = index ? rows : daily;
    B[1].text = count(d) + " of 5";
    const target =
      items.find(
        (x) =>
          prayers.includes(x.id) &&
          !x.done &&
          x.min >= (index && d !== today ? 0 : min),
      ) || items.find((x) => prayers.includes(x.id) && !x.done);
    for (let i = 0; i < 5; i++) {
      let e = items.find((x) => x.id === prayers[i]),
        n = B[i + 2];
      if (!e) continue;
      let model =
        frames[index].children[5].children[e.done ? 2 : target === e ? 4 : 5];
      n.style.background = model.style.background;
      n.children[0] = model.children[0];
      n.children[2].text = clock(e.min);
      n.to = undefined;
      if (d <= today) n.click = () => mark(e);
    }
    if (!index) {
      c[1].text = "Assalamu alaikum" + (s.name ? ", " + s.name : "") + "!";
      c[1].click = () => open("Your name");
      fit(c[1], 552);
      c[2].text = pretty(today);
      let diff = next.min - min + (next.key === today ? 0 : 1440);
      A[2].text =
        "UP NEXT   /   IN " +
        (diff >= 60 ? Math.floor(diff / 60) + " HR " : "") +
        (diff % 60) +
        " MINUTES";
      A[3].text = next.name + "   " + clock(next.min);
      fit(A[3], 455);
      if (A[3].text.length > 19) A[3].style.fontSize = 29;
      C[1].text =
        (r ? r.name + "   ·   " : "") +
        total(today) +
        " rak‘ahs" +
        (r ? "" : " logged today");
      fit(C[1], 270);
      c[6].click = () => log(today, r);
      const w = c[7].children;
      w[1].text =
        pretty(weekStart, {
          weekday: "short",
          day: "numeric",
          month: "short",
        }) +
        " – " +
        pretty(day(weekStart, 6), {
          weekday: "short",
          day: "numeric",
          month: "short",
        });
      for (let j = 0; j < 7; j++) {
        let date = day(weekStart, j),
          button = w[j * 2 + 2],
          label = w[j * 2 + 3];
        button.style.background = date === today ? "#19634e" : "#fff";
        label.style.color = date === today ? "#fff" : "#19634e";
        label.style.pointerEvents = "none";
        button.click = () => {
          nav(1);
          select(date);
        };
        button.tip = count(date) + " of 5";
      }
    } else {
      A[0].text = pretty(first, { month: "long", year: "numeric" });
      A[1].click = () => month(-1);
      A[2].click = () => month(1);
      let slots: any[] = [],
        start = (Date.parse(first) - Date.parse(base)) / 86400000,
        compact =
          start +
            new Date(
              Date.UTC(+first.slice(0, 4), +first.slice(5, 7), 0),
            ).getUTCDate() >
          35;
      for (let j = 0; j < 42; j++) {
        let date = day(base, j);
        if (date.slice(0, 7) !== first.slice(0, 7)) continue;
        let cell = structuredClone(
          A[date === k ? 37 : date > today ? 38 : count(date) === 5 ? 11 : 10],
        );
        cell.id = "day-" + date;
        cell.style.left = 19 + (j % 7) * 52;
        cell.style.top = 107 + Math.floor(j / 7) * (compact ? 59 : 70);
        cell.click = () => select(date);
        cell.tip = long(date);
        center(cell.children[0], String(+date.slice(8)));
        if (date <= today) {
          if (cell.children.length < 2)
            cell.children.push(structuredClone(A[10].children[1]));
          center(cell.children[1], count(date) + "/5");
          if (date === k) cell.children[1].style.color = "white";
        }
        slots.push(cell);
      }
      A.splice(10, 31, ...slots);
      B[0].text = pretty(k, {
        weekday: "short",
        day: "numeric",
        month: "short",
      });
      B[7].click = () =>
        k <= today ? log(k) : msg("Choose today or a past date.");
      B[8].click = () => open("Day log");
      setValue(
        B[8],
        extra(k).length ? total(k) + " rak‘ahs  ›" : "+  Add",
        B[8].click,
      );
      let action = B[9];
      action.to = undefined;
      center(
        action.children[0],
        d > today
          ? "Back to today"
          : target
            ? "Mark " + target.name + " as prayed"
            : "All five marked",
      );
      action.click = () =>
        d > today ? select(today) : target ? mark(target) : open("Day log");
    }
  }
  if (index === 2) {
    B[0].text = r?.name || "Your routines";
    B[0].click = () => open("Manage routines");
    fit(B[0], 300);
    setValue(
      B[1],
      !r
        ? "New routine"
        : r.days.length === 7
          ? "Every day"
          : r.days.map((i) => week[i]).join(" "),
      () => routine(r),
    );
    setValue(B[2], r ? clock(minute(r.time)) : "Set a time", () => routine(r));
    setValue(
      B[3],
      r
        ? extra(today)
            .filter((x) => x.rid === r.id)
            .reduce((a, b) => a + b.count, 0) +
            " of " +
            r.goal +
            " rak‘ahs"
        : "0 rak‘ahs",
      () => open("Manage routines"),
    );
    B[4].click = () => log(today, r);
    if (r) {
      B.push({
        style: { left: 22, top: 237, color: "#6845cd", fontSize: 14 },
        text: "Manage routines  ›",
        children: [],
        click: () => open("Manage routines"),
      });
    }
  }
  if (index === 3) {
    for (let i = 0; i < 2; i++) {
      let n = A[3 + i],
        key = i ? "last" : "first";
      if (s[key]) center(n.children[0], long(s[key]));
      n.click = () => open("Ramadan dates");
      let e = s.eid[i];
      if (e.date) center(C[2 + 3 * i].children[0], long(e.date));
      center(C[3 + 3 * i].children[0], clock(minute(e.time)) + "   ▾");
    }
    toggle(A[5], s.first && s.last && s.ramadan !== false, () =>
      s.first && s.last
        ? update({ ramadan: s.ramadan === false })
        : open("Ramadan dates"),
    );
    toggle(B[1], s.taraOn !== false, () =>
      update({ taraOn: s.taraOn === false }),
    );
    setValue(B[2], clock(minute(s.tara)), () => open("Taraweeh"));
    setValue(B[3], (s.rak || 8) + "  /  Custom", () => open("Taraweeh"));
  }
  if (index === 4) {
    let values = [
      s.city + (tz === "Asia/Karachi" ? ", PK" : ""),
      tz,
      s.method,
      s.asr === "hanafi" ? "Hanafi" : "Standard",
      "By prayer  ›",
      s.before + " min before",
      s.after + " min after",
    ];
    values.forEach((v, i) =>
      setValue(A[i + 1], v, () => open(i < 2 ? "Location" : A[i + 1].name)),
    );
    toggle(A[8], s.chime, () => update({ chime: !s.chime }));
    toggle(C[1], s.show, () => update({ show: !s.show }));
    toggle(C[2], auto, async () => {
      if (!native) return msg("Available on Windows");
      try {
        await (auto ? disable() : enable());
        start(await isEnabled());
      } catch (e) {
        msg(String(e));
      }
    });
    toggle(C[3], !s.motion, () => update({ motion: !s.motion }));
    setValue(
      C[4],
      s.quiet
        ? [s.start, s.end]
            .map((t) => clock(minute(t)).replace(":00", ""))
            .join(" – ")
        : "Off",
      () => open("Quiet hours"),
    );
  }
  if (index === 5) {
    A[2].click = () => open("Google Calendar");
    center(A[2].children[0], "Add to Google Calendar");
    A[1].text = "Review your prayer times before saving each event.";
    toggle(B[1], s.dailyGoogle !== false, () =>
      update({ dailyGoogle: s.dailyGoogle === false }),
    );
    toggle(B[2], s.specialGoogle, () =>
      update({ specialGoogle: !s.specialGoogle }),
    );
    B[1].children[0].text = "Include daily prayers";
    B[3].children[0].text = "Busy checks unavailable in manual mode";
    B[3].style.opacity = 0.55;
    B[4].text = "Choose an event to open it in Google Calendar. Save it there.";
    B[5].text = "Automatic sync is unavailable. Your intentions stay private.";
  }
  const linked = s.routines.find((x) => x.id === draft.rid);
  if (modal) {
    let make = isRoutine || index === 17;
    let repeat = make
      ? draft.days.length === 7
        ? "Every day"
        : draft.days.map((i) => week[i]).join(" ")
      : "";
    let values = make
      ? [
          draft.name || "Enter name",
          draft.purpose || "Add purpose",
          "–      " + draft.goal + "      +",
          repeat || "Choose days",
          clock(minute(draft.time)),
          long(draft.start),
        ]
      : [
          draft.name || "Enter name",
          long(draft.date),
          "–      " + draft.count + "      +",
          linked?.name || "None",
          draft.purpose || "Add purpose",
        ];
    values.forEach((v, i) =>
      setValue(A[i + 1], v, saved ? undefined : () => open(A[i + 1].name)),
    );
    B[2].text = linked?.name || draft.name || "New routine";
    fit(B[2], 250);
    if (make) {
      B[3].children[0].text =
        draft.goal + " rak‘ahs at " + clock(minute(draft.time));
      B[3].children[1].text = repeat;
    } else
      B[3].text = draft.count + " rak‘ahs " + (saved ? "logged" : "to add");
    A.at(-2).click = () => edit(null);
    A.at(-1).click = () => {
      if (saved) return edit(null);
      if (!draft.name.trim()) return open(make ? "Name" : "Prayer");
      if (make) {
        if (!draft.days.length) return open("Repeat");
        let list = [...s.routines.filter((x) => x.id !== draft.id), draft];
        choose(list.length - 1);
        update({ routines: list });
        edit("Routine saved");
      } else {
        if (draft.date > today) return msg("Choose today or a past date.");
        let changeSet: any = { extra: [...s.extra, { ...draft, id: uid() }] };
        if (isTara)
          changeSet.records = {
            ...s.records,
            [draft.date]: { ...s.records[draft.date], Taraweeh: true },
          };
        update(changeSet);
        select(draft.date);
        edit("Saved");
      }
    };
  }
  if (index === 21 || index === 22) {
    let fields = c[2].children,
      card = c[3].children,
      time = minute(draft.time),
      lead = draft.before ?? 30;
    setValue(fields[1], draft.name + "  ▾", () => go(index === 21 ? 22 : 21));
    setValue(fields[2], draft.date ? long(draft.date) : "Choose date  ›", () =>
      open("Local date"),
    );
    setValue(fields[3], clock(time) + "  ▾", () => open("Jamaat time"));
    setValue(fields[4], lead + " min before", () => open("Remind me"));
    if (index === 21)
      fields.splice(5, 0, structuredClone(frames[22].children[2].children[5]));
    toggle(fields[5], draft.enabled !== false, () =>
      change({ ...draft, enabled: draft.enabled === false }),
    );
    fields.at(-1).click = () => {
      update({ eid: s.eid.map((x, i) => (i === 22 - index ? draft : x)) });
      go(3);
    };
    card.at(-1).children[0].text = "Jamaat is at " + clock(time) + ".";
    card.at(-1).children[1].text =
      "I’ll remind you at " + clock(time - lead) + ".";
  }
  function field(key, type = "text", opts = {}) {
    return (
      <input
        autoFocus
        value={draft[key] ?? ""}
        type={type}
        maxLength={key === "name" ? 26 : 70}
        {...opts}
        onChange={(e) =>
          change({
            ...draft,
            [key]:
              type === "number"
                ? Math.max(
                    +opts["min"] || 0,
                    Math.min(+opts["max"] || 999, Math.round(+e.target.value)),
                  )
                : e.target.value ||
                  (type === "time" ||
                  key === "start" ||
                  (key === "date" && modal)
                    ? draft[key]
                    : ""),
          })
        }
      />
    );
  }
  const entries = {
    "Ask Nimoo": (
      <>
        <div className="aihead">
          <div className="art">
            <Layer
              n={
                frame(23).children[
                  expression(
                    "idle",
                    predict(next.id, today, s.before),
                    count(today),
                  )
                ]
              }
              go={() => {}}
            />
          </div>
          <section>
            <strong>
              {count(today) === 5
                ? "All five marked today!"
                : "How can I help?"}
            </strong>
            <br />
            Try “Fajr prayed” or “Remind me about Asr in ten minutes”.
          </section>
        </div>
        <form
          className="ask"
          onSubmit={(ev) => {
            ev.preventDefault();
            stopMic();
            command(phrase);
          }}
        >
          <input
            aria-label="Prayer command"
            placeholder="Type a command…"
            autoFocus
            value={phrase}
            onChange={(ev) => write(ev.target.value)}
          />
          <button
            type="button"
            className="soft"
            aria-label={mic ? "Stop listening" : "Start listening"}
            onClick={hear}
          >
            {mic ? <Square size={18} /> : <Mic size={18} />}
          </button>
          <button>Send</button>
        </form>
        <div className="reply" role="status">
          {mic || answer || "English voice · English or Roman Urdu text"}
        </div>
        {clarify && phrase === clarify && (
          <div className="examples">
            {prayers.map((n) => (
              <button key={n} onClick={() => command(clarify, n)}>
                {n}
              </button>
            ))}
          </div>
        )}
        <div className="examples">
          {[
            "Next prayer",
            "Show weekly progress",
            "Maine Fajr parh li",
            "Asr 10 minute baad yaad dilana",
          ].map((t) => (
            <button key={t} className="soft" onClick={() => write(t)}>
              {t}
            </button>
          ))}
        </div>
        <label>
          Listen automatically at daily reminders
          <input
            type="checkbox"
            checked={!!s.autoMic}
            onChange={(ev) => {
              stopMic();
              update({ autoMic: ev.target.checked });
              if (ev.target.checked) hear();
            }}
          />
        </label>
        <small>
          Switching this on starts a mic test. Say “Next prayer” when Listening
          appears. One command or 16 seconds per reminder, even in the tray.
          Audio stays on this device. Turn off to use the mic manually.
        </small>
        <label>
          Adaptive reminders
          <input
            type="checkbox"
            checked={!!s.adapt}
            onChange={(ev) => update({ adapt: ev.target.checked })}
          />
        </label>
        <small>
          Based on time to log, which can differ from when you prayed. Needs 8
          timed entries overall and 3 for a prayer, from previous days. A zero
          lead stays off.
        </small>
        <table>
          <thead>
            <tr>
              <th>Prayer</th>
              <th>Logs</th>
              <th>Est. lag</th>
              <th>Over 15m</th>
              <th>Lead</th>
            </tr>
          </thead>
          <tbody>
            {prayers.map((name) => {
              const p = predict(name, today, s.before);
              return (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{p.n}</td>
                  <td>{p.ready ? p.delay + "m" : "—"}</td>
                  <td>{p.ready ? Math.round(100 * p.risk!) + "%" : "—"}</td>
                  <td>{(s.adapt ? p.lead : s.before) + "m"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {prayers
          .filter((name) => s.snooze[today + "/" + name] > tick / 1000)
          .map((name) => (
            <label key={name}>
              {name} ·{" "}
              {clock(local(tz, s.snooze[today + "/" + name] * 1000).min)}
              <button
                className="soft"
                onClick={() => command("cancel " + name + " timer")}
              >
                Cancel timer
              </button>
            </label>
          ))}
      </>
    ),

    Location: (
      <label>
        City
        <select
          value={s.city}
          onChange={(e) => {
            let v = cities.find((t) => t.name === e.target.value);
            update({ city: v.name, method: v.method, asr: v.asr });
          }}
        >
          {cities.map((v) => (
            <option key={v.country + v.name} value={v.name}>
              {v.name}, {v.country}
            </option>
          ))}
        </select>
      </label>
    ),
    Method: (
      <select
        value={s.method}
        onChange={(e) => update({ method: e.target.value })}
      >
        {Object.keys(methods).map((v) => (
          <option key={v} value={v}>
            {methods[v].name}
          </option>
        ))}
      </select>
    ),
    Asr: (
      <select value={s.asr} onChange={(e) => update({ asr: e.target.value })}>
        <option value="hanafi">Hanafi</option>
        <option value="standard">Standard</option>
      </select>
    ),
    "Manual offsets": prayers.map((p, i) => (
      <label key={p}>
        {p} · minutes
        <input
          type="number"
          min="-60"
          max="60"
          value={s.offset[i]}
          onChange={(e) =>
            update({
              offset: s.offset.map((x, j) =>
                i === j
                  ? Math.max(-60, Math.min(60, Math.round(+e.target.value)))
                  : x,
              ),
            })
          }
        />
      </label>
    )),
    "First reminder": setting("Minutes before", "before", "number"),
    "Follow-up": setting("Minutes after", "after", "number"),
    "Quiet hours": (
      <>
        {setting("Enable", "quiet")}
        {setting("From", "start", "time")}
        {setting("Until", "end", "time")}
      </>
    ),
    "Your name": setting("Your name", "name", "text", { maxLength: 18 }),
    "Ramadan dates": (
      <>
        {setting("First evening", "first", "date")}
        {setting("Last evening", "last", "date", { min: s.first })}
        {s.last && s.first > s.last && (
          <p>Last evening must follow first evening.</p>
        )}
      </>
    ),
    Taraweeh: (
      <>
        {setting("Start time", "tara", "time")}
        <label>
          Rak‘ahs
          <input
            type="number"
            value={s.rak || 8}
            onChange={(e) =>
              update({ rak: Math.max(1, Math.round(+e.target.value)) })
            }
          />
        </label>
      </>
    ),
    Name: field("name"),
    Prayer: field("name"),
    "Purpose (optional)": field("purpose"),
    "Rak‘ahs": field(isRoutine ? "goal" : "count", "number", { min: 1 }),
    Repeat: (
      <div className="week">
        {week.map((x, i) => (
          <button
            key={i}
            className={draft.days?.includes(i) ? "" : "soft"}
            onClick={() =>
              change({
                ...draft,
                days: draft.days.includes(i)
                  ? draft.days.filter((d) => d !== i)
                  : [...draft.days, i].sort(),
              })
            }
          >
            {x}
          </button>
        ))}
      </div>
    ),
    Reminder: field("time", "time"),
    "Start date": field("start", "date"),
    Date: field("date", "date", { max: today }),
    Routine: (
      <select
        value={draft.rid}
        onChange={(e) => {
          let x = s.routines.find((y) => y.id === e.target.value);
          change({
            ...draft,
            rid: e.target.value,
            name: x?.name || "Nafl",
            purpose: x?.purpose || "",
          });
        }}
      >
        <option value="">None</option>
        {s.routines.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </select>
    ),
    "Local date": field("date", "date"),
    "Jamaat time": field("time", "time"),
    "Remind me": field("before", "number", { min: 0, max: 90 }),
    "Manage routines": (
      <>
        {s.routines.map((v, i) => (
          <label key={v.id}>
            <button
              className="soft"
              onClick={() => {
                choose(i);
                open("");
              }}
            >
              {v.name}
            </button>
            <button
              onClick={() => {
                open("");
                routine(v);
              }}
            >
              Edit
            </button>
            <button
              className="soft"
              onClick={() => {
                if (confirm("Remove this routine and keep its history?")) {
                  update({ routines: s.routines.filter((x) => x.id !== v.id) });
                  choose(0);
                }
              }}
            >
              Remove
            </button>
          </label>
        ))}
        <button onClick={() => go(7)}>New routine</button>
      </>
    ),
    "Day log": (
      <>
        {rows
          .filter((x) => !prayers.includes(x.id))
          .map((x) => (
            <label key={x.id}>
              {x.name} · {clock(x.min)}
              <button
                disabled={k > today}
                onClick={() =>
                  x.id.startsWith("r-")
                    ? (open(""),
                      log(
                        k,
                        s.routines.find((y) => y.id === x.id),
                      ))
                    : mark(x)
                }
              >
                {x.done ? "Marked" : "Log"}
              </button>
            </label>
          ))}
        {extra(k).map((x) => (
          <label key={x.id}>
            {x.name} · {x.count} rak‘ahs {x.purpose}
            <button
              className="soft"
              onClick={() =>
                update({ extra: s.extra.filter((y) => y.id !== x.id) })
              }
            >
              Remove
            </button>
          </label>
        ))}
        <button
          disabled={k > today}
          onClick={() => {
            open("");
            log(k);
          }}
        >
          Add an entry
        </button>
      </>
    ),
    "Google Calendar": (
      <>
        <label>
          Date
          <input
            type="date"
            value={k}
            onChange={(e) => select(e.target.value || today)}
          />
        </label>
        {rows
          .filter((x) =>
            prayers.includes(x.id)
              ? s.dailyGoogle !== false
              : !x.id.startsWith("r-") && s.specialGoogle,
          )
          .map((x) => (
            <label key={x.id}>
              {x.name} · {clock(x.min)}
              <button onClick={() => google(x)}>Open draft</button>
            </label>
          ))}
        <p>
          Save each draft in Google Calendar. This does not connect your
          account.
        </p>
      </>
    ),
  };
  return (
    <>
      <View screen={screen} go={go} />
      {panel && (
        <div
          className="overlay"
          onClick={() => {
            stopMic();
            open("");
          }}
        >
          <div
            className="panel"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (
                panel !== "Ask Nimoo" &&
                e.key === "Enter" &&
                e.target instanceof HTMLInputElement
              )
                open("");
            }}
          >
            <h2>{panel}</h2>
            {entries[panel]}
            <footer>
              <button
                onClick={() => {
                  stopMic();
                  open("");
                }}
              >
                Done
              </button>
            </footer>
          </div>
        </div>
      )}
      {notice && <div className="toast">{notice}</div>}
      {!native && alert && (
        <div
          style={{
            position: "fixed",
            right: 0,
            bottom: 0,
            width: 418,
            height: 180,
          }}
        >
          <Popup
            e={{
              ...alert,
              listening: !!mic,
              loadingVoice: mic.includes("Preparing") || mic.includes("Allow"),
              face: expression(
                alert.phase,
                predict(alert.id, today, s.before),
                count(today),
              ),
              lead: alert.lead ?? s.before,
              motion: s.motion,
            }}
            act={act}
          />
        </div>
      )}
    </>
  );
}
async function init() {
  if (pet) return root.render(<Pet />);
  let raw = native
    ? await invoke<string>("load")
    : localStorage.getItem("nimoo");
  root.render(<App data={{ ...initial, ...JSON.parse(raw || "{}") }} />);
}
init().catch((e) => root.render(<p>Could not load Nimoo. {String(e)}</p>));
