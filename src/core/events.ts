type AnyHandler = (payload: never) => void;

/**
 * Tiny typed event emitter. Used instead of Phaser events for sim/services so
 * the simulation stays engine-agnostic.
 */
export class Emitter<EventMap extends object> {
  private readonly handlers = new Map<string, Set<AnyHandler>>();

  on<K extends keyof EventMap & string>(type: K, handler: (payload: EventMap[K]) => void): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set<AnyHandler>();
      this.handlers.set(type, set);
    }
    set.add(handler as AnyHandler);
    return () => this.off(type, handler);
  }

  off<K extends keyof EventMap & string>(type: K, handler: (payload: EventMap[K]) => void): void {
    this.handlers.get(type)?.delete(handler as AnyHandler);
  }

  emit<K extends keyof EventMap & string>(type: K, payload: EventMap[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const handler of [...set]) {
      (handler as (value: EventMap[K]) => void)(payload);
    }
  }

  clear(): void {
    this.handlers.clear();
  }
}
