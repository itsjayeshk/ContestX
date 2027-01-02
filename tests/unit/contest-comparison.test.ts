import { describe, expect, it } from "vitest";
import { setCompared } from "@/lib/contest-comparison";

describe("contest comparison", () => {
  it("keeps selection order and ignores repeated selections", () => {
    const ids = setCompared(["b"], "a", true);
    expect(setCompared(ids, "b", true)).toEqual(["b", "a"]);
  });

  it("accepts a third round and refuses a fourth", () => {
    const ids = setCompared(["a", "b"], "c", true);
    expect(setCompared(ids, "d", true)).toEqual(["a", "b", "c"]);
  });

  it("frees a slot without mutating the original selection", () => {
    const ids = ["a", "b", "c"];
    const remaining = setCompared(ids, "b", false);
    expect(setCompared(remaining, "d", true)).toEqual(["a", "c", "d"]);
    expect(ids).toEqual(["a", "b", "c"]);
  });
});
