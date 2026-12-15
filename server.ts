import { isDeepStrictEqual } from "node:util";
import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod/mini";
import { assign } from "./appearance";
import { colorNames, iconNames } from "./catalog";
import { defaults, request, snapshot, type Snapshot } from "./shared";

const source = z.enum(["new", "client", "mac"]);
type Stored = Snapshot & { source: z.infer<typeof source>; revision: number };

export const rpcContract = defineRpcContract({
  sync: { input: request, output: snapshot },
  syncStatus: {
    input: z.null(),
    output: z.object({ source, revision: z.number(), icons: z.number(), colors: z.number() }),
  },
});

function update(current: Stored, { seed, changes, ids }: z.infer<typeof request>): Stored {
  // A Mac with pre-upgrade data may arrive after Remote. Import it only once.
  const migrate = seed && (current.source === "new" || (seed.mac && current.source === "client"));
  if (
    !migrate &&
    !Object.keys(changes.settings).length &&
    !Object.keys(changes.icons).length &&
    !Object.keys(changes.colors).length &&
    ids.every((id) => Object.hasOwn(current.icons, id) && Object.hasOwn(current.colors, id))
  )
    return current;
  const base = migrate ? seed : current;
  const projects = [...new Set(ids)];
  function resolve(field: "icons" | "colors", options: readonly string[]) {
    const saved = { ...current[field], ...base[field], ...changes[field] };
    const choices = new Map(Object.entries(saved));
    return Object.fromEntries(assign(projects, options, choices));
  }
  return {
    source: current.source === "mac" || (migrate && seed.mac) ? "mac" : "client",
    revision: current.revision,
    settings: { ...base.settings, ...changes.settings },
    icons: resolve("icons", iconNames),
    colors: resolve("colors", colorNames),
  };
}

export default function sidebar(bb: BbPluginApi) {
  // Serialize read-modify-write so concurrent clients never replace unrelated edits.
  let tail = Promise.resolve();
  const key = (user: string) => "preferences:v1:" + user;
  async function read(user: string): Promise<Stored> {
    return (
      (await bb.storage.kv.get<Stored>(key(user))) ?? {
        source: "new",
        revision: 0,
        settings: defaults,
        icons: {},
        colors: {},
      }
    );
  }
  bb.rpc.register(rpcContract, {
    async sync(input, { experimental_user: { id } }) {
      const job = tail.then(async () => {
        const current = await read(id);
        const next = update(current, input);
        if (!isDeepStrictEqual(current, next)) {
          next.revision++;
          await bb.storage.kv.set(key(id), next);
          // Signals reach all clients. Each one fetches only its own settings.
          bb.realtime.publish("preferences", null);
        }
        return next;
      });
      tail = job.then(
        () => {},
        () => {},
      );
      return job;
    },
    async syncStatus(_, { experimental_user: { id } }) {
      const { source, revision, icons, colors } = await read(id);
      return { source, revision, icons: Object.keys(icons).length, colors: Object.keys(colors).length };
    },
  });
}
