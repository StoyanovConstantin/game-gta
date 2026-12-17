/**
 * Minimal object pool. Avoids per-frame allocations for cars, particles, packages.
 */
export class Pool<T> {
  private readonly free: T[] = [];

  constructor(
    private readonly create: () => T,
    private readonly reset?: (item: T) => void,
    prewarm = 0,
  ) {
    for (let i = 0; i < prewarm; i++) this.free.push(this.create());
  }

  get available(): number {
    return this.free.length;
  }

  acquire(): T {
    const item = this.free.pop() ?? this.create();
    return item;
  }

  release(item: T): void {
    this.reset?.(item);
    this.free.push(item);
  }

  clear(): void {
    this.free.length = 0;
  }
}
