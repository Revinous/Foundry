// Fault injection in a disposable child only. Terminate at the durable receipt boundary.
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import { balance } from "../examples/balance.mjs";

const dir = process.argv[2];
if (dir) {
  const { command, recipe } = JSON.parse(await fs.readFile(dir + "/test-input.json", "utf8"));
  const rename = fs.rename;
  fs.rename = (from, to) => {
    if (basename(to) === "outcome.json") process.exit(73);
    return rename(from, to);
  };
  syncBuiltinESMExports();
  const { createModeler, sceneAdapter } = await import("@revinous/foundry/modeling");
  const assets = new Map([[command.asset, { ...command, source: Buffer.from(recipe) }]]);
  await createModeler({ directory: dir, adapter: sceneAdapter(), assets }).run(command, balance());
}
