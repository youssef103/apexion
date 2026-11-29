/**
 * Restricted expression language for the custom code step.
 *
 * It is not JavaScript and never calls `eval` or `Function`. The only inputs
 * are the values passed in the scope; there is no network, no environment, no
 * prototype access and no assignment. Work is bounded by source length, token
 * count and evaluation steps, so a hostile or buggy expression fails fast.
 */

export const CUSTOM_CODE_MAX_SOURCE = 500;
const MAX_TOKENS = 300;
const MAX_STEPS = 10_000;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

type Token =
  | { kind: "num"; value: number }
  | { kind: "str"; value: string }
  | { kind: "ident"; value: string }
  | { kind: "op"; value: string };

type Node =
  | { type: "lit"; value: unknown }
  | { type: "path"; parts: string[] }
  | { type: "unary"; op: "!" | "-"; arg: Node }
  | { type: "binary"; op: string; left: Node; right: Node }
  | { type: "call"; name: string; args: Node[] };

export class CustomCodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomCodeError";
  }
}

const FUNCTIONS: Record<string, (...args: unknown[]) => unknown> = {
  lower: (value) => String(value ?? "").toLowerCase(),
  upper: (value) => String(value ?? "").toUpperCase(),
  trim: (value) => String(value ?? "").trim(),
  length: (value) =>
    typeof value === "string" || Array.isArray(value) ? value.length : 0,
  includes: (haystack, needle) =>
    typeof haystack === "string"
      ? haystack.includes(String(needle))
      : Array.isArray(haystack) && haystack.includes(needle),
  startsWith: (value, prefix) =>
    String(value ?? "").startsWith(String(prefix ?? "")),
};

const OPERATORS = [
  "&&",
  "||",
  "==",
  "!=",
  "<=",
  ">=",
  "+",
  "-",
  "*",
  "/",
  "%",
  "<",
  ">",
  "!",
  "(",
  ")",
  ",",
  ".",
];

function tokenize(source: string): Token[] {
  if (source.length > CUSTOM_CODE_MAX_SOURCE) {
    throw new CustomCodeError("The expression is too long.");
  }
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (tokens.length >= MAX_TOKENS) {
      throw new CustomCodeError("The expression has too many parts.");
    }
    if (/[0-9]/.test(ch)) {
      const match = /^[0-9]+(\.[0-9]+)?/.exec(source.slice(i))!;
      tokens.push({ kind: "num", value: Number(match[0]) });
      i += match[0].length;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let value = "";
      let j = i + 1;
      while (j < source.length && source[j] !== ch) {
        if (source[j] === "\\" && j + 1 < source.length) {
          value += source[j + 1];
          j += 2;
        } else {
          value += source[j];
          j += 1;
        }
      }
      if (j >= source.length)
        throw new CustomCodeError("A string is not closed.");
      tokens.push({ kind: "str", value });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i))!;
      tokens.push({ kind: "ident", value: match[0] });
      i += match[0].length;
      continue;
    }
    const op = OPERATORS.find((candidate) => source.startsWith(candidate, i));
    if (!op) throw new CustomCodeError(`Unexpected character "${ch}".`);
    tokens.push({ kind: "op", value: op });
    i += op.length;
  }
  return tokens;
}

class Parser {
  private index = 0;
  private readonly tokens: Token[];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parse(): Node {
    const node = this.binary(0);
    if (this.index < this.tokens.length) {
      throw new CustomCodeError("Unexpected text after the expression.");
    }
    return node;
  }

  private static readonly LEVELS: string[][] = [
    ["||"],
    ["&&"],
    ["==", "!="],
    ["<", "<=", ">", ">="],
    ["+", "-"],
    ["*", "/", "%"],
  ];

  private binary(level: number): Node {
    if (level >= Parser.LEVELS.length) return this.unary();
    let left = this.binary(level + 1);
    for (;;) {
      const token = this.peek();
      if (
        token?.kind !== "op" ||
        !Parser.LEVELS[level]!.includes(token.value)
      ) {
        return left;
      }
      this.index += 1;
      const right = this.binary(level + 1);
      left = { type: "binary", op: token.value, left, right };
    }
  }

  private unary(): Node {
    const token = this.peek();
    if (token?.kind === "op" && (token.value === "!" || token.value === "-")) {
      this.index += 1;
      return { type: "unary", op: token.value, arg: this.unary() };
    }
    return this.primary();
  }

  private primary(): Node {
    const token = this.next();
    if (!token) throw new CustomCodeError("The expression is incomplete.");
    if (token.kind === "num" || token.kind === "str") {
      return { type: "lit", value: token.value };
    }
    if (token.kind === "op" && token.value === "(") {
      const inner = this.binary(0);
      this.expect(")");
      return inner;
    }
    if (token.kind !== "ident") {
      throw new CustomCodeError(`Unexpected "${token.value}".`);
    }
    if (token.value === "true") return { type: "lit", value: true };
    if (token.value === "false") return { type: "lit", value: false };
    if (token.value === "null") return { type: "lit", value: null };
    if (this.peek()?.kind === "op" && this.peek()?.value === "(") {
      if (!Object.hasOwn(FUNCTIONS, token.value)) {
        throw new CustomCodeError(`Unknown function "${token.value}".`);
      }
      this.index += 1;
      const args: Node[] = [];
      if (!this.isOp(")")) {
        do {
          args.push(this.binary(0));
        } while (this.consumeOp(","));
      }
      this.expect(")");
      return { type: "call", name: token.value, args };
    }
    const parts = [token.value];
    while (this.consumeOp(".")) {
      const next = this.next();
      if (next?.kind !== "ident") {
        throw new CustomCodeError("A property name is missing after '.'.");
      }
      if (FORBIDDEN_KEYS.has(next.value)) {
        throw new CustomCodeError(`"${next.value}" is not allowed.`);
      }
      parts.push(next.value);
    }
    return { type: "path", parts };
  }

  private peek(): Token | undefined {
    return this.tokens[this.index];
  }

  private next(): Token | undefined {
    const token = this.tokens[this.index];
    this.index += 1;
    return token;
  }

  private isOp(value: string): boolean {
    const token = this.peek();
    return token?.kind === "op" && token.value === value;
  }

  private consumeOp(value: string): boolean {
    if (!this.isOp(value)) return false;
    this.index += 1;
    return true;
  }

  private expect(value: string): void {
    if (!this.consumeOp(value)) {
      throw new CustomCodeError(`Expected "${value}".`);
    }
  }
}

/**
 * Evaluates an expression against a scope of plain data. Only the roots present
 * in `scope` are reachable; anything else resolves to `undefined`.
 */
export function evaluateCustomCode(
  source: string,
  scope: Record<string, unknown>,
): unknown {
  const ast = new Parser(tokenize(source)).parse();
  let steps = 0;

  const tick = () => {
    steps += 1;
    if (steps > MAX_STEPS) {
      throw new CustomCodeError("The expression ran too many steps.");
    }
  };

  const read = (parts: string[]): unknown => {
    let current: unknown = scope;
    for (const part of parts) {
      tick();
      if (current === null || typeof current !== "object") return undefined;
      if (!Object.hasOwn(current, part)) return undefined;
      current = (current as Record<string, unknown>)[part];
    }
    return current;
  };

  const run = (node: Node): unknown => {
    tick();
    switch (node.type) {
      case "lit":
        return node.value;
      case "path":
        return read(node.parts);
      case "unary": {
        const value = run(node.arg);
        return node.op === "!" ? !value : -Number(value);
      }
      case "call": {
        const args = node.args.map(run);
        return FUNCTIONS[node.name]!(...args);
      }
      case "binary": {
        if (node.op === "&&") return run(node.left) && run(node.right);
        if (node.op === "||") return run(node.left) || run(node.right);
        const left = run(node.left);
        const right = run(node.right);
        switch (node.op) {
          case "==":
            return left === right;
          case "!=":
            return left !== right;
          case "<":
            return (left as number) < (right as number);
          case "<=":
            return (left as number) <= (right as number);
          case ">":
            return (left as number) > (right as number);
          case ">=":
            return (left as number) >= (right as number);
          case "+":
            return typeof left === "string" || typeof right === "string"
              ? `${String(left ?? "")}${String(right ?? "")}`
              : Number(left) + Number(right);
          case "-":
            return Number(left) - Number(right);
          case "*":
            return Number(left) * Number(right);
          case "/":
            return Number(left) / Number(right);
          case "%":
            return Number(left) % Number(right);
          default:
            throw new CustomCodeError(`Unknown operator "${node.op}".`);
        }
      }
    }
  };

  return run(ast);
}
