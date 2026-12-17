export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`[sunset] ${message}`);
  }
}

export function assertNever(value: never, message = 'unexpected value'): never {
  throw new Error(`[sunset] ${message}: ${String(value)}`);
}
