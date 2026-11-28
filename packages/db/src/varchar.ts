import type { Varchar } from "@prisma/orm-postgres/target/codec-types";

// The generated write types brand length-checked values; these casts only
// reattach the brands the column codecs carry. The nullable form passes
// `null` through, which clears the column on create and update.
export function asVarchar<N extends number>(value: string): Varchar<N> {
  return value as Varchar<N>;
}

export function asVarcharOrNull<N extends number>(
  value: string | null,
): Varchar<N> | null {
  return value === null ? null : (value as Varchar<N>);
}
