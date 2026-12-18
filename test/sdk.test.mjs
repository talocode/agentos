import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { TalocodeAgentOS } from "../src/sdk.mjs";

test("the SDK runs a task and refuses a spend", async () => {
  const home = await mkdtemp(join(tmpdir(), "agentos-sdk-"));
  const os = new TalocodeAgentOS({ home, policy: { maxCredits: 0, maxSolPerPayment: 0 } });
  const setup = await os.up();
  assert.equal(setup.ok, true);
  const receipt = await os.run("Buy 1 SOL");
  assert.equal(receipt.ok, false);
  assert.equal(receipt.signed, false);
  const status = await os.doctor();
  assert.equal(status.signed, false);
  assert.ok(status.skills.includes("ship"));
});
