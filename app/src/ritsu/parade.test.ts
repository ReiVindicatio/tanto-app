import { describe, expect, it } from "vitest";
import { makeBit, stepBit } from "./SignatureParade";
import { KITS } from "./kits";

/** 決まった順に値を返す乱数 */
const seq = (...v: number[]) => {
  let i = 0;
  return () => v[i++ % v.length];
};

describe("山吹の大行進の紙吹雪", () => {
  it("左右の大砲は、画面の下の端から内側の上へ打ち上がる", () => {
    const l = makeBit(400, 800, 1, "left", seq(0.5));
    const r = makeBit(400, 800, 1, "right", seq(0.5));
    expect(l.x).toBeLessThan(40);
    expect(r.x).toBeGreaterThan(360);
    expect(l.vy).toBeLessThan(0);
    expect(r.vy).toBeLessThan(0);
    expect(l.vx).toBeGreaterThan(0);
    expect(r.vx).toBeLessThan(0);
  });

  it("打ち上がった紙吹雪は、やがてゆっくり落ちて画面の下で消える", () => {
    const b = makeBit(400, 800, 1, "left", seq(0.5));
    let alive = true;
    let n = 0;
    let top = b.y;
    while (alive && n < 5000) {
      alive = stepBit(b, 1, 800);
      top = Math.min(top, b.y);
      n++;
    }
    expect(top).toBeLessThan(500); // 画面の半分より上まで上がる
    expect(b.vy).toBeLessThanOrEqual(2.6); // 落ちる速さはゆっくり
    expect(alive).toBe(false);
  });

  it("上から降る紙吹雪は、画面の上の外から始まる", () => {
    const b = makeBit(400, 800, 2, "top", seq(0.3));
    expect(b.y).toBeLessThan(0);
    expect(b.vy).toBeGreaterThan(0);
  });
});

describe("山吹のマーチの仕組み", () => {
  it("大太鼓に座り、技は大行進、育つものは楽譜。レアは2本", () => {
    const k = KITS.march;
    expect(k.live?.kind).toBe("drum");
    expect(k.live?.signature).toBe("parade");
    expect(k.grow).toBe("score");
    expect(k.motions?.clips).toHaveLength(10);
    expect(k.motions?.clips.filter((c) => c.rare).map((c) => c.name)).toEqual(["toss", "parade"]);
  });
});
