// 全画面の技（山吹のマーチ「山吹の大行進」）：顔が切り込み、ファンファーレとともに決めポーズ。左右から紙吹雪が打ち上がり、画面いっぱいに降る。動画ではなく、描いた絵をコードで動かす
// 指揮棒は決めポーズの絵が持っているので、別の指揮棒は描かない（2本に見える）
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { charDir } from "../character";
import { loadImage, makeWarp, makeWind, type Warp } from "./cape";
import { fxOn } from "./fx";
import { HOLD, markSignatureSeen } from "./Signature";

/** 音は手元で合成する（素材を使わない）。小太鼓のロールと、金管のファンファーレ、大太鼓 */
function playSound(): () => void {
  let c: AudioContext;
  try {
    c = new AudioContext();
    void c.resume();
  } catch {
    return () => undefined;
  }
  const master = c.createGain();
  master.gain.value = 0.36;
  master.connect(c.destination);
  const t0 = c.currentTime + 0.02;
  const noise = (() => {
    const len = Math.ceil(c.sampleRate * 0.2);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  })();
  const snare = (at: number, peak: number) => {
    const s = c.createBufferSource();
    s.buffer = noise;
    const f = c.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 1800;
    const g = c.createGain();
    g.gain.setValueAtTime(peak, t0 + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.09);
    s.connect(f).connect(g).connect(master);
    s.start(t0 + at);
  };
  const kick = (at: number) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(120, t0 + at);
    o.frequency.exponentialRampToValueAtTime(45, t0 + at + 0.25);
    g.gain.setValueAtTime(0.9, t0 + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.35);
    o.connect(g).connect(master);
    o.start(t0 + at);
    o.stop(t0 + at + 0.4);
  };
  const brass = c.createBiquadFilter();
  brass.type = "lowpass";
  brass.frequency.value = 2200;
  brass.connect(master);
  const horn = (at: number, hz: number, dur: number, peak = 0.16) => {
    for (const detune of [-6, 6]) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sawtooth";
      o.frequency.value = hz;
      o.detune.value = detune;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(peak, t0 + at + 0.04);
      g.gain.setValueAtTime(peak, t0 + at + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      o.connect(g).connect(brass);
      o.start(t0 + at);
      o.stop(t0 + at + dur + 0.02);
    }
  };
  // 小太鼓のロール（顔が切り込むあいだ）
  for (let i = 0; i < 16; i++) snare(0.18 + i * 0.058, 0.08 + i * 0.012);
  // ファンファーレ：ド・ミ・ソ・ド、最後に和音
  const late = HOLD / 1000;
  kick(1.13);
  horn(1.13, 523.3, 0.2);
  horn(1.35, 659.3, 0.2);
  horn(1.57, 784, 0.2);
  kick(1.79);
  for (const hz of [523.3, 659.3, 784, 1046.5]) horn(1.79, hz, 1.5 + late * 0.6, 0.12);
  kick(2.4);
  snare(2.4, 0.3);
  return () => {
    master.gain.setTargetAtTime(0, c.currentTime, 0.04);
    window.setTimeout(() => void c.close().catch(() => undefined), 400);
  };
}

const COLORS = ["#f2b32a", "#ffffff", "#ffd75e", "#7cc6f2", "#f7a1b5", "#9fe0c2"];

type Bit = { x: number; y: number; vx: number; vy: number; w: number; h: number; rot: number; spin: number; flip: number; color: string };
type Note = { x: number; y: number; vy: number; life: number; size: number; sway: number };

/** 紙吹雪を1枚。大砲（左右の下から打ち上げ）か、上から降るか */
export function makeBit(W: number, H: number, r: number, from: "left" | "right" | "top", rand: () => number = Math.random): Bit {
  const color = COLORS[Math.floor(rand() * COLORS.length)];
  const w = (6 + rand() * 6) * r;
  const base = { w, h: w * (0.45 + rand() * 0.25), rot: rand() * 6.283, spin: (rand() - 0.5) * 0.3, flip: rand() * 6.283, color };
  if (from === "top") return { ...base, x: rand() * W, y: -20 * r, vx: (rand() - 0.5) * 1.2 * r, vy: (1.2 + rand() * 1.6) * r };
  const left = from === "left";
  const a = (left ? -1 : 1) * (0.25 + rand() * 0.35); // 真上から少し内側へ
  const sp = H * (0.034 + rand() * 0.014); // 画面の高さに合わせ、半分より上まで届く
  return { ...base, x: left ? W * 0.04 : W * 0.96, y: H * 0.98, vx: -Math.sin(a) * sp, vy: -Math.cos(a) * sp };
}

/** 1コマ進める。空気の抵抗で速さが落ち、ゆっくり落ちる速さに近づく。画面の下に出たら false */
export function stepBit(b: Bit, r: number, H: number): boolean {
  b.vx *= 0.96;
  b.vy = b.vy * 0.96 + 0.16 * r;
  if (b.vy > 2.6 * r) b.vy = 2.6 * r;
  b.x += b.vx + Math.sin(b.flip) * 0.6 * r;
  b.y += b.vy;
  b.rot += b.spin;
  b.flip += 0.12;
  return b.y < H + 30 * r;
}

export function ParadeLayer({ theme, onEnd }: { theme: string; onEnd: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const fall = useRef<HTMLCanvasElement>(null);
  const pose = useRef<HTMLCanvasElement>(null);
  const poseWrap = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const dir = charDir(theme);

  useEffect(() => {
    markSignatureSeen();
    let stop = false;
    let raf = 0;
    let warp: Warp | null = null;
    let stopSound: (() => void) | undefined;
    const timers: number[] = [];
    const later = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms));
    const finishNow = () => {
      if (!stop) onEnd();
    };
    void (async () => {
      try {
        const [face, img, map] = await Promise.all([loadImage(`${dir}cutin.webp`), loadImage(`${dir}keypose.webp`), loadImage(`${dir}keypose-map.png`)]);
        if (stop || !pose.current || !band.current) return;
        const holder = band.current.querySelector("img");
        if (holder) holder.src = face.src;
        warp = makeWarp(pose.current, img, map, [1, -0.3]);
        if (!warp) pose.current.getContext("2d")?.drawImage(img, 0, 0, pose.current.width, pose.current.height);
      } catch {
        finishNow();
        return;
      }
      const r = Math.min(devicePixelRatio || 1, 2);
      const W = innerWidth * r;
      const H = innerHeight * r;
      if (fall.current) {
        fall.current.width = W;
        fall.current.height = H;
      }
      root.current?.classList.add("on");
      const bits: Bit[] = [];
      const notes: Note[] = [];
      let raining = false;
      let amp = 0;
      const wind = makeWind();
      let last = performance.now();
      const burst = () => {
        for (let i = 0; i < 60; i++) bits.push(makeBit(W, H, r, "left"), makeBit(W, H, r, "right"));
        for (let i = 0; i < 7; i++) notes.push({ x: W * (0.15 + Math.random() * 0.7), y: H * (0.75 + Math.random() * 0.2), vy: (1.2 + Math.random()) * r, life: 1.6 + Math.random(), size: (22 + Math.random() * 16) * r, sway: Math.random() * 6 });
      };
      const tick = (now: number) => {
        if (stop) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const w = wind.step(dt);
        warp?.draw(Math.min(1, w.gust + 0.4), w.phi * 1.4, amp);
        if (raining && bits.length < 260) for (let i = 0; i < 3; i++) bits.push(makeBit(W, H, r, "top"));
        const c = fall.current?.getContext("2d");
        if (c) {
          c.clearRect(0, 0, W, H);
          for (let i = bits.length - 1; i >= 0; i--) {
            const b = bits[i];
            if (!stepBit(b, r, H)) {
              bits.splice(i, 1);
              continue;
            }
            c.save();
            c.translate(b.x, b.y);
            c.rotate(b.rot);
            c.scale(1, Math.cos(b.flip));
            c.fillStyle = b.color;
            c.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
            c.restore();
          }
          c.textAlign = "center";
          for (let i = notes.length - 1; i >= 0; i--) {
            const n = notes[i];
            n.life -= dt;
            if (n.life <= 0) {
              notes.splice(i, 1);
              continue;
            }
            n.y -= n.vy;
            n.sway += dt * 3;
            c.globalAlpha = Math.min(1, n.life * 1.5);
            c.font = `700 ${n.size}px sans-serif`;
            c.fillStyle = "#ffd75e";
            c.strokeStyle = "#a86a00";
            c.lineWidth = 2 * r;
            const x = n.x + Math.sin(n.sway) * 10 * r;
            c.strokeText("♪", x, n.y);
            c.fillText("♪", x, n.y);
          }
          c.globalAlpha = 1;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      if (fxOn("sound")) stopSound = playSound();
      const anim = (el: Element | null | undefined, kf: Keyframe[], o: KeyframeAnimationOptions) => el?.animate(kf, { fill: "forwards", easing: "cubic-bezier(.2,.8,.2,1)", ...o });
      // 1. 顔が切り込む（小太鼓のロール）
      later(180, () =>
        anim(
          band.current,
          [
            { opacity: 1, transform: "translate(70%,-50%) rotate(-7deg)" },
            { opacity: 1, transform: "translate(0,-50%) rotate(-7deg)", offset: 0.22 },
            { opacity: 1, transform: "translate(-3%,-50%) rotate(-7deg)", offset: 0.86 },
            { opacity: 0, transform: "translate(-90%,-50%) rotate(-7deg)" },
          ],
          { duration: 1050, easing: "cubic-bezier(.16,.84,.3,1)" },
        ),
      );
      // 2. ファンファーレで決めポーズ。左右から紙吹雪を打ち上げ、そのあと降らせる
      later(1130, () => {
        flash.current?.animate([{ opacity: 0.8 }, { opacity: 0 }], { duration: 300, fill: "forwards" });
        amp = 1.2;
        anim(
          poseWrap.current,
          [
            { opacity: 0, transform: "translateX(-50%) translateY(8%) scale(.92)" },
            { opacity: 1, transform: "translateX(-50%) translateY(0) scale(1.03)", offset: 0.12 },
            { opacity: 1, transform: "translateX(-50%) translateY(-1%) scale(1)" },
          ],
          { duration: 2000 + HOLD },
        );
        burst();
        raining = true;
      });
      later(1790, burst);
      for (let i = 0; i < 10; i++) later(1250 + i * 90, () => (amp = Math.max(0.6, amp - 0.06)));
      // 3. 降り止んで消える
      later(2700 + HOLD, () => (raining = false));
      later(3020 + HOLD, () => {
        anim(poseWrap.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
        root.current?.classList.remove("on");
      });
      later(3360 + HOLD, finishNow);
    })();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      timers.forEach((t) => window.clearTimeout(t));
      warp?.dispose();
      stopSound?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir]);

  return createPortal(
    <div ref={root} className="parade-fx" role="button" aria-label="飛ばす" onClick={onEnd}>
      <div className="parade-street" style={{ backgroundImage: `url(${dir}bg.webp)` }} />
      <div ref={poseWrap} className="parade-pose">
        <canvas ref={pose} />
      </div>
      <canvas ref={fall} className="parade-fall" />
      <div ref={band} className="parade-band">
        <img alt="" />
        <div className="parade-name">山吹の大行進</div>
      </div>
      <div ref={flash} className="parade-flash" />
      <span className="signature-skip">押すと飛ばせます</span>
    </div>,
    document.body,
  );
}
