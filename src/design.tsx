import React, { useEffect, useState } from "react";
import source from "./frames.json";
import { clock } from "./engine";
// Figma node trees in the source file's 1024 x 700 coordinate system.
// Keep IDs for traceability. Replace only the values and handlers in live views.
export const frames: any[] = source;
export const frame = (i) => structuredClone(frames[i]);
export function Layer({ n, go }: any) {
  let fn = n.click ?? (n.to != null ? () => go(n.to) : null);
  const props: any = { style: n.style, "data-layer": n.id, title: n.tip };
  if (n.src)
    return <img {...props} draggable={false} src={"/figma/" + n.src} alt="" />;
  if (fn)
    Object.assign(props, {
      tabIndex: 0,
      role: "button",
      "aria-label": n.label,
      onClick: (e) => {
        e.stopPropagation();
        fn();
      },
      onKeyDown: (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.stopPropagation();
          e.preventDefault();
          fn();
        }
      },
    });
  return (
    <div {...props}>
      {n.custom ??
        (n.text || n.children.map((c, i) => <Layer key={i} n={c} go={go} />))}
    </div>
  );
}
export function View({ screen, go }) {
  const scale = () => Math.min(innerWidth / 1024, innerHeight / 700);
  const [zoom, resize] = useState(scale);
  useEffect(() => {
    const f = () => resize(scale());
    addEventListener("resize", f);
    return () => removeEventListener("resize", f);
  }, []);
  return (
    <div className="canvas">
      <div
        className="art"
        style={{ width: 1024, height: 700, transform: "scale(" + zoom + ")" }}
      >
        <Layer n={screen} go={go} />
      </div>
    </div>
  );
}
export function Popup({ e, act }) {
  if (e?.phase === "menu") {
    const menu = frame(15).children[3];
    menu.style.left = 10;
    menu.style.top = 10;
    menu.children[2].text = e.subtitle;
    menu.children[2].style.maxWidth = 205;
    menu.children[2].style.overflow = "hidden";
    menu.children[2].style.textOverflow = "ellipsis";
    menu.children[1].click = () => act("close");
    menu.children[1].tip = "Close menu";
    return (
      <div className="art companion">
        <Layer n={menu} go={(i) => act("menu" + i)} />
      </div>
    );
  }
  let idle = !e || e.idle,
    step =
      { before: 11, now: 12, after: 13, joy: 14, snoozed: 16, again: 12 }[
        e?.phase
      ] || 12;
  let [bird, bubble] = frame(step).children.slice(-2);
  if (idle) {
    bird = frame(23).children[e?.face ?? (e?.phase === "sleep" ? 0 : 5)];
    bird.style.transform = "scale(.625)";
    bird.style.transformOrigin = "top left";
  }
  if (!idle && e.face != null) {
    const target = frame(23).children[e.face];
    target.style.transform = "scale(.625)";
    target.style.transformOrigin = "top left";
    bird = target;
  }
  bird.style.left = idle ? 2 : 310;
  bird.style.top = idle ? 2 : 80;
  bird.click = () => act("open");
  bird.label = "Open Nimoo";
  bubble.style.left = 20;
  bubble.style.top = 2;
  if (!idle) {
    let [heading, body, close, primary, second] = bubble.children;
    heading.text = {
      11: e.name + " in " + e.lead + " minutes",
      12: (e.phase === "again" ? "Reminder · " : "It’s time for ") + e.name,
      13: "Psst… " + e.name + "?",
      14: e.name + " logged!",
      16: "Snoozed for " + (e.duration || 5) + " min",
    }[step];
    heading.style.fontSize = heading.text.length > 22 ? "16px" : "21px";
    heading.style.width = 230;
    heading.style.overflow = "hidden";
    heading.style.textOverflow = "ellipsis";
    if (step === 11) body.text = "Begins at " + clock(e.min) + ".";
    if (step === 14) body.text = e.summary || "May Allah accept it.";
    if (step === 16) body.text = "I’ll be back at " + e.until + ".";
    close.click = () => act("close");
    primary.click = () =>
      act(
        { 11: "close", 12: "done", 13: "done", 14: "calendar", 16: "undo" }[
          step
        ],
      );
    if (second) second.click = () => act("later");
  }
  return (
    <div
      className={"art companion " + (e?.motion === false ? "" : e?.phase || "")}
    >
      {e?.listening && (
        <button
          style={{
            position: "absolute",
            bottom: 2,
            left: 24,
            zIndex: 4,
            padding: "4px 12px",
          }}
          onClick={() => act("stopMic")}
        >
          {e.loadingVoice ? "Preparing mic" : "Listening"} · Stop
        </button>
      )}
      <Layer n={bird} go={() => {}} />
      {!idle && <Layer n={bubble} go={() => {}} />}
    </div>
  );
}
