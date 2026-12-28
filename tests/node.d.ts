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
    rejects(fn: Promise<unknown> | (() => Promise<unknown>), expected?: string | ((e: any) => boolean)): Promise<void>;
    match(actual: string, expected: RegExp, msg?: string): void;
  };
  export default assert;
}

declare module "node:fs" {
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function readdirSync(path: string): string[];
}

declare module "node:path" {
  export function join(...parts: string[]): string;
}

interface ImportMeta {
  dirname: string;
}
