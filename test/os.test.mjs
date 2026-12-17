import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Readable } from "node:stream";
import { policyDecision, readSpend, runAgentOs, shipRepo } from "../src/os.mjs";
import { dispatch, frame } from "../src/mcp.mjs";

test("a spend above the policy is refused and nothing is signed", async () => {
  const home = await mkdtemp(join(tmpdir(), "agentos-"));
  const receipt = await runAgentOs({ task: "Buy 1 SOL of TCODE", home }, { dryState: true });
  assert.equal(receipt.ok, false);
  assert.equal(receipt.signed, false);
  assert.equal(receipt.handoffs[0].lane, "wallet");
  assert.equal(receipt.handoffs[0].status, "refused");
  assert.equal(policyDecision({ maxCredits: 0, maxSolPerPayment: 0 }, readSpend("use 5 credits")).ok, false);
});

test("search, the ship skill, and memory run without spending", async () => {
  const home = await mkdtemp(join(tmpdir(), "agentos-"));
  const statePath = join(home, "state.json");
  const first = await runAgentOs({
    task: "ship a check of the wallet",
    url: "https://talocode-wallet.grok.me",
    claim: "Talocode Agent Wallet",
    home,
    statePath,
  }, {
    fetch: async () => ({
      ok: true,
      status: 200,
      text: async () => "<title>Talocode Agent Wallet</title>\n",
    }),
  });
  assert.equal(first.ok, true);
  assert.equal(first.signed, false);
  assert.equal(first.credits, 0);
  assert.equal(first.skill, "ship");
  assert.equal(first.handoffs[0].found, true);
  const saved = JSON.parse(await readFile(statePath, "utf8"));
  assert.equal(saved.memory.length, 1);

  const second = await runAgentOs({ task: "ship the wallet again", home, statePath });
  assert.equal(second.ok, true);
  assert.equal(second.handoffs.find((step) => step.lane === "memory").recalled, 1);
});

test("ship requires green tests and a README", async () => {
  const refused = await shipRepo("/tmp/does-not-matter", { spawn: async () => ({ code: 1 }) });
  assert.equal(refused.ok, false);
  assert.equal(refused.signed, false);

  const root = await mkdtemp(join(tmpdir(), "agentos-ship-"));
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "fixture", type: "module" }) + "\n");
  await writeFile(join(root, "README.md"), "# Fixture\n\nA real readme.\n");
  await mkdir(join(root, "test"));
  await writeFile(join(root, "test/ok.test.mjs"), "import test from 'node:test'; import assert from 'node:assert/strict'; test('ok', () => assert.equal(1, 1));\n");
  const receipt = await shipRepo(root);
  assert.equal(receipt.ok, true);
  assert.equal(receipt.tests, true);
  assert.equal(receipt.docs, true);
  assert.equal(receipt.readyToTag, true);
  assert.equal(receipt.signed, false);
});

test("the MCP server lists the tools and runs a task", async () => {
  const home = await mkdtemp(join(tmpdir(), "agentos-mcp-"));
  const listed = await dispatch({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.deepEqual(listed.tools.map((tool) => tool.name), ["agentos_run", "agentos_doctor"]);
  const called = await dispatch({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "agentos_run", arguments: { task: "Buy 1 SOL" } },
  }, { home, dryState: true });
  const body = JSON.parse(called.content[0].text);
  assert.equal(body.signed, false);
  assert.equal(body.ok, false);
  assert.match(frame({ jsonrpc: "2.0", id: 1, result: listed }), /Content-Length/);
  assert.ok(Readable.from([]));
});
