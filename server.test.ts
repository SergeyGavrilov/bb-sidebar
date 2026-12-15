// @vitest-environment node
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { expect, it } from "vitest";
import sidebar from "./server";
import { defaults, type Patch, type Pending, type Snapshot } from "./shared";

function host() {
  const { bb, harness } = createFakePluginHost({ pluginId: "sidebar" });
  sidebar(bb);
  return {
    sync(changes: Partial<Patch> = {}, seed: Pending["seed"] = null, user = "owner") {
      return harness.behavior.callRpc(
        "sync",
        {
          seed,
          ids: ["one", "two"],
          changes: { settings: {}, icons: {}, colors: {}, ...changes },
        },
        { experimental_user: { id: user } },
      ) as Promise<Snapshot>;
    },
    status: () => harness.behavior.callRpc("syncStatus", null, { experimental_user: { id: "owner" } }),
  };
}
const mac = {
  mac: true,
  settings: { ...defaults, pinnedProjects: ["one"], groupByWorktree: true },
  icons: { one: { value: "Wallet", manual: false } },
  colors: { one: { value: "Rose", manual: true } },
};
const pc = {
  mac: false,
  settings: defaults,
  icons: { one: { value: "Rocket", manual: true } },
  colors: { one: { value: "Green", manual: false } },
};

it("imports a late Mac once, keeps later edits from either client and never sends local view state", async () => {
  const { sync, status } = host();
  expect(await sync({}, pc)).toMatchObject({ icons: pc.icons });
  const result = await sync({}, mac);
  expect(result).toMatchObject({ icons: mac.icons, colors: mac.colors, settings: mac.settings });
  expect(await sync({}, pc)).toEqual(result);
  expect(await status()).toMatchObject({ source: "mac", revision: 2 });
  await sync({ icons: pc.icons });
  expect(await sync({}, mac)).toMatchObject({ icons: pc.icons, colors: mac.colors });
  await expect(sync({ settings: { focus: true } as Patch["settings"] })).rejects.toThrow();
});

it("serializes concurrent edits, reuses random assignments and isolates users", async () => {
  const { sync, status } = host();
  const first = await sync({}, mac);
  expect(await sync()).toEqual(first);
  await Promise.all([
    sync({ icons: pc.icons, settings: { pulse: false } }),
    sync({ colors: pc.colors, settings: { projectOrder: ["two", "one"] } }),
  ]);
  const after = await sync();
  expect(after).toMatchObject({
    icons: pc.icons,
    colors: pc.colors,
    settings: { ...mac.settings, pulse: false, projectOrder: ["two", "one"] },
  });
  expect(after.icons.two.value).not.toBe(after.icons.one.value);
  expect(await status()).toMatchObject({ revision: 3 });
  expect((await sync({}, null, "other")).settings).toEqual(defaults);
  await expect(sync({ icons: { one: { value: "bad", manual: true } } })).rejects.toThrow();
});
