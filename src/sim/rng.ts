// Generador aleatorio con semilla (mulberry32): todo el mundo del juego es reproducible

export class RNG {
  s: number;
  constructor(seed: number) { this.s = (seed >>> 0) || 1; }
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  range(a: number, b: number): number { return a + this.next() * (b - a); }
  pick<T>(a: readonly T[]): T { return a[this.int(a.length)]; }
  chance(p: number): boolean { return this.next() < p; }
  /** normal estándar (Box-Muller) */
  gauss(): number { return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(2 * Math.PI * this.next()); }
  shuffle<T>(a: T[]): T[] { for (let i = a.length - 1; i > 0; i--) { const j = this.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  /** elige con pesos */
  weighted<T>(items: readonly T[], w: (x: T) => number): T {
    let tot = 0; for (const x of items) tot += Math.max(0, w(x));
    let r = this.next() * tot;
    for (const x of items) { r -= Math.max(0, w(x)); if (r <= 0) return x; }
    return items[items.length - 1];
  }
}
