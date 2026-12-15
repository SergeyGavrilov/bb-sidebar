import { it, expect } from "vitest";
import { assign, type Choices } from "./appearance";
import { iconNames, colorNames } from "./icons";

it("reserves manual choices and moves only automatic conflicts", () => {
  const ids = ["first", "second", "third", "fourth"];
  const saved: Choices = new Map([
    ["first", { value: "A", manual: false }],
    ["second", { value: "B", manual: false }],
    ["third", { value: "A", manual: true }],
    ["fourth", { value: "A", manual: true }],
  ]);
  const result = assign(ids, ["A", "B", "C"], saved);
  expect(result.get("first")).toEqual({ value: "C", manual: false });
  for (const id of ids.slice(1)) expect(result.get(id)).toBe(saved.get(id));
  expect(assign(ids, ["A", "B", "C"], result)).toBe(result);
});

for (const options of [iconNames, colorNames]) {
  it(`exhausts all ${options.length} options before reuse and keeps them stable`, () => {
    const ids = options.map((_, i) => String(i));
    const first = assign(ids, options, new Map());
    expect(new Set([...first.values()].map((item) => item.value))).toEqual(new Set(options));
    const more = [...ids, "extra", "another"];
    const next = assign(more, options, first);
    for (const id of ids) expect(next.get(id)).toEqual(first.get(id));
    expect(assign(more.reverse(), options, next)).toBe(next);
    const fewer = more.slice(0, options.length - 1);
    const remaining = assign(fewer, options, next);
    expect(new Set(fewer.map((id) => remaining.get(id)?.value)).size).toBe(fewer.length);
  });
}
