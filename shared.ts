import { z } from "zod/mini";
import { iconNames, colorNames, limits } from "./catalog";

const id = z.string().check(z.minLength(1), z.maxLength(512));
const choices = (options: readonly string[]) =>
  z.record(id, z.object({ value: z.enum(options), manual: z.boolean() }));
const settings = z.strictObject({
  recentOpen: z.boolean(),
  autoCollapse: z.boolean(),
  pulse: z.boolean(),
  groupByWorktree: z.boolean(),
  limit: z.number().check(z.refine((v) => limits.includes(v))),
  projectOrder: z.array(id),
  pinnedProjects: z.array(id),
});

export const snapshot = z.object({
  settings,
  icons: choices(iconNames),
  colors: choices(colorNames),
});
export const patch = z.object({
  ...snapshot.shape,
  settings: z.partial(settings),
});
export const pending = z.object({
  seed: z.nullable(z.object({ mac: z.boolean(), ...snapshot.shape })),
  changes: patch,
});
export type Snapshot = z.infer<typeof snapshot>;
export type Patch = z.infer<typeof patch>;
export type Pending = z.infer<typeof pending>;

export const defaults: Snapshot["settings"] = {
  recentOpen: true,
  autoCollapse: false,
  pulse: true,
  groupByWorktree: false,
  limit: 6,
  projectOrder: [],
  pinnedProjects: [],
};
export const request = z.object({ ids: z.array(id), ...pending.shape });
