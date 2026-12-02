// 8.3 決定的乱数: sfc32 + cyrb128。ストリームは「シード:用途:番号」のハッシュから作る。
export type RngState = [number, number, number, number];

export function cyrb128(str: string): RngState {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** sfc32 を1ステップ進め、[0,1) の値を返す。状態配列を書き換える。 */
export function sfc32Next(s: RngState): number {
  let [a, b, c, d] = s;
  a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
  let t = (a + b) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  d = (d + 1) | 0;
  t = (t + d) | 0;
  c = (c + t) | 0;
  s[0] = a >>> 0; s[1] = b >>> 0; s[2] = c >>> 0; s[3] = d >>> 0;
  return (t >>> 0) / 4294967296;
}

export function initStream(seed: string, key: string): RngState {
  const s = cyrb128(`${seed}:${key}`);
  // 初期状態の偏りを抜くため数回空回しする
  for (let i = 0; i < 12; i++) sfc32Next(s);
  return s;
}

/** 状態辞書を持つ任意のオブジェクトから乱数を引くための小さな器 */
export interface RngHost { seed: string; rng: Record<string, RngState> }

export function stream(host: RngHost, key: string): Rng {
  if (!host.rng[key]) host.rng[key] = initStream(host.seed, key);
  const s = host.rng[key];
  return makeRng(() => sfc32Next(s));
}

export interface Rng {
  next(): number;
  int(n: number): number;            // [0, n)
  range(min: number, max: number): number; // [min, max] 両端含む
  pick<T>(arr: readonly T[]): T;
  weighted<T>(items: readonly { item: T; weight: number }[]): T;
  shuffle<T>(arr: T[]): T[];          // Fisher–Yates（その場で並べ替え）
  chance(p: number): boolean;
}

export function makeRng(next: () => number): Rng {
  const r: Rng = {
    next,
    int: (n) => Math.floor(next() * n),
    range: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    weighted: (items) => {
      const total = items.reduce((a, b) => a + b.weight, 0);
      let x = next() * total;
      for (const it of items) { x -= it.weight; if (x < 0) return it.item; }
      return items[items.length - 1].item;
    },
    shuffle: (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    },
    chance: (p) => next() < p,
  };
  return r;
}

/** 画面側で新規シードを作るとき用（コア外から呼ぶ。時刻などを材料にする） */
export function seedFromEntropy(entropy: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const s = cyrb128(entropy);
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[Math.floor(sfc32Next(s) * alphabet.length)];
  return out;
}
