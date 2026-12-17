#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { doctor, runAgentOs, setupAgentOs, shipRepo } from "../src/os.mjs";
import { serve } from "../src/mcp.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const flags = {};
const positionals = [];
for (const arg of rest) {
  if (!arg.startsWith("--")) {
    positionals.push(arg);
    continue;
  }
  const eq = arg.indexOf("=");
  const key = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
  flags[key] = eq === -1 ? "true" : arg.slice(eq + 1);
}

if (cmd === "mcp") {
  await serve(process.stdin, process.stdout);
  process.exit(0);
}

if (cmd === "up" || cmd === "doctor") {
  const report = cmd === "up" ? await setupAgentOs(flags.home) : await doctor(flags.home);
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  process.exit(0);
}

if (cmd === "ship") {
  const receipt = await shipRepo(flags.repo || process.cwd());
  process.stdout.write(JSON.stringify(receipt, null, 2) + "\n");
  process.exit(receipt.ok ? 0 : 1);
}

if (cmd !== "run") {
  process.stderr.write('Usage: agentos up | doctor | run "<task>" | ship | mcp\n');
  process.exit(2);
}

const task = positionals.join(" ").trim();
if (!task) {
  process.stderr.write('Usage: agentos run "<task>"\n');
  process.exit(2);
}

const receipt = await runAgentOs({
  task,
  url: flags.url,
  claim: flags.claim,
  home: flags.home,
});
const out = flags.out || "agentos-receipt.json";
await writeFile(out, JSON.stringify(receipt, null, 2) + "\n");
process.stdout.write(JSON.stringify(receipt, null, 2) + "\n");
process.exit(receipt.ok ? 0 : 1);
