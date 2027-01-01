/**
 * Keeps pictures evenly spaced. Many phones refresh 120 times a second while a finger is on the glass. Trying to keep up
 * means some pictures stay for one refresh and some for two, which looks like shaking however high the average is. So on
 * fast screens every second refresh is skipped, and each picture stays equally long.
 */
export class Pace {
  private last = -1e9;
  private tick = 0;
  private readonly gaps: number[] = [];

  /** `now`: when this refresh is due, in ms. True if it's time for a new picture. */
  due(now: number): boolean {
    const gap = now - this.tick;
    this.tick = now;
    if (gap > 0 && gap < 60 && this.gaps.push(gap) > 60) this.gaps.shift();
    if (now - this.last < 10.5) return false;
    this.last = now;
    return true;
  }

  /** How many times a second the screen itself refreshes at the moment. */
  get screen(): number {
    const sorted = [...this.gaps].sort((a, b) => a - b);
    return Math.round(1000 / (sorted[sorted.length >> 1] ?? 16.7));
  }
}
