import { parse } from "./ai.mjs";
// Short, cancellable microphone sessions. Only final recognition events can trigger actions.
let model: any, loading: Promise<any> | undefined, release: any;
export function listenOnce(
  status: (text: string) => void,
  finish: (text: string, error?: string) => void,
) {
  let stopped = false,
    stream: MediaStream | undefined,
    ctx: AudioContext | undefined,
    node: ScriptProcessorNode | undefined,
    rec: any,
    timer: any;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    if (node) {
      node.onaudioprocess = null;
      node.disconnect();
    }
    ctx?.close().catch(() => {});
    rec?.remove();
    release = setTimeout(() => {
      model?.terminate();
      model = undefined;
      loading = undefined;
    }, 120000);
  }
  function end(text = "", error = "") {
    if (stopped) return;
    stop();
    finish(text, error);
  }
  async function start() {
    clearTimeout(release);
    status("Preparing voice…");
    timer = setTimeout(
      () => end("", "Voice setup timed out. Try again or type a command."),
      45000,
    );
    try {
      ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.resume();
      if (stopped) return;
      if (!loading)
        loading = Promise.resolve((window as any).Vosk)
          .then((v) =>
            v.createModel(new URL("/voice-en.tar.gz", location.href).href, -1),
          )
          .catch((e) => {
            loading = undefined;
            throw e;
          });
      model = await loading;
      if (stopped) return;
      status("Allow your microphone…");
      const input = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          noiseSuppression: true,
          echoCancellation: true,
        },
      });
      if (stopped) {
        input.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = input;
      rec = new model.KaldiRecognizer(ctx.sampleRate, grammar);
      rec.setWords(true);
      const partials: string[] = [];
      rec.on("result", ({ result }) => {
        if (!result.text || stopped) return;
        const words = result.result || [];
        const score =
          words.reduce((acc, x) => acc + x.conf, 0) / Math.max(words.length, 1);
        if (words.length && score < 0.62)
          return end(
            result.text,
            "I’m unsure. Please check the text and press Send.",
          );
        // Recover only a stable reminder, never a completion or a negated command.
        const final = String(result.text);
        if (
          parse(final).type === "help" &&
          /remind|snooze/.test(final) &&
          !/(not|never|don't|dont|cancel|tomorrow|yesterday|\[unk\])/.test(
            final,
          )
        ) {
          // Look for the same name across several consecutive partials,
          // including the part before the speaker supplied a duration.
          const heard = partials
            .map((t) => parse(t + " time"))
            .map((o: any) => o.name)
            .filter(Boolean);
          const name = heard.at(-1);
          const stable =
            name && heard.length >= 6 && heard.every((n) => n === name);
          if (stable) {
            const check: any = parse(final, name);
            const votes = partials
              .map((t) => parse(t, name))
              .filter((o) => o.type === "later");
            if (
              check.type === "later" &&
              check.name === name &&
              votes.length >= 3 &&
              votes.every(
                (o: any) => o.name === name && o.duration === check.duration,
              )
            ) {
              return end(
                "Remind me about " +
                  name +
                  " in " +
                  check.duration +
                  " minutes",
              );
            }
          }
        }
        end(final);
      });
      rec.on("partialresult", ({ result }) => {
        partials.push(result.partial || "");
        if (!stopped) status(result.partial || "Listening…");
      });
      node = ctx.createScriptProcessor(2048, 1, 1);
      node.onaudioprocess = (e) => {
        if (!stopped) rec.acceptWaveform(e.inputBuffer);
      };
      ctx.createMediaStreamSource(stream).connect(node);
      node.connect(ctx.destination);
      status("Listening…");
      clearTimeout(timer);
      timer = setTimeout(
        () => end("", "No command heard. Tap the mic to try again."),
        16000,
      );
    } catch (e) {
      end(
        "",
        "Voice unavailable. Check microphone permissions or type below. " +
          String(e),
      );
    }
  }
  start();
  return stop;
}
// Constrain decoding to the command domain. Include phonetic alternatives for names missing from the US lexicon.
const grammar = JSON.stringify([
  "fajr prayed",
  "fajr",
  "my fajr in a bit",
  "dawn prayer",
  "dawn",
  "morning prayer",
  "noon",
  "afternoon prayer",
  "as sir",
  "sunset prayer",
  "night prayer",
  "isha",
  "mag rib",
  "asr",
  "zoo her",
  "midday prayer",
  "prayed",
  "i prayed",
  "i have prayed",
  "done",
  "completed",
  "finished",
  "i offered",
  "mark",
  "my",
  "is done",
  "i will pray my",
  "in a bit",
  "give me a reminder in",
  "minutes",
  "minute",
  "hours",
  "hour",
  "half an hour",
  "remind me about",
  "remind me to pray",
  "after",
  "in",
  "snooze",
  "please",
  "later",
  "cancel",
  "timer",
  "reminder",
  "when is",
  "what time is",
  "next prayer",
  "calendar",
  "show my weekly progress",
  "settings",
  "i have not prayed",
  "i did not pray",
  "don't",
  "not",
  "tomorrow",
  "yesterday",
  "[unk]",
  ..."one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty".split(
    " ",
  ),
]);
