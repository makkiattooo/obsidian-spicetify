declare module "node:test" {
  export function describe(name: string, fn: () => void): void;
  export function it(name: string, fn: () => void | Promise<void>): void;
  export function beforeEach(fn: () => void | Promise<void>): void;
  export function afterEach(fn: () => void | Promise<void>): void;
}
declare module "node:assert/strict" {
  const assert: {
    ok(value: unknown, msg?: string): asserts value;
    equal<T>(actual: T, expected: T, msg?: string): void;
    notEqual<T>(actual: T, expected: T, msg?: string): void;
    deepEqual<T>(actual: T, expected: T, msg?: string): void;
    doesNotThrow(fn: () => unknown, msg?: string): void;
    rejects(fn: () => Promise<unknown>, msg?: string): Promise<void>;
  };
  export default assert;
}
