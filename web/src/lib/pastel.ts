const pastels = [
  "bg-pastel-blue",
  "bg-pastel-green",
  "bg-pastel-peach",
  "bg-pastel-purple",
  "bg-pastel-sand",
  "bg-pastel-aqua",
] as const;

/** 同じ文字からは、いつも同じ番号を返す */
export function pick(seed: string, count: number): number {
  let n = 0;
  for (const c of seed) n = (n * 31 + (c.codePointAt(0) ?? 0)) % 9973;
  return n % count;
}

export function pastelFor(seed: string): string {
  return pastels[pick(seed, pastels.length)] ?? pastels[0];
}
