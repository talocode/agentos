import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const VERSION = "0.1.0";
export const WALLET_URL = "https://talocode-wallet.grok.me";

export const DEFAULT_POLICY = {
  maxCredits: 0,
  maxSolPerPayment: 0,
};

const BUILTIN_SKILLS = join(dirname(fileURLToPath(import.meta.url)), "..", "skills");

export function readSpend(task) {
  const sol = String(task || "").match(/(\d+(?:\.\d+)?)\s*sol\b/i);
  const credits = String(task || "").match(/(\d+)\s*credits?\b/i);
  return {
    sol: sol ? Number(sol[1]) : 0,
    credits: credits ? Number(credits[1]) : 0,
  };
}

export function policyDecision(policy, spend) {
  const rules = { ...DEFAULT_POLICY, ...policy };
  if (spend.sol > rules.maxSolPerPayment) {
    return { ok: false, reason: `Asked for ${spend.sol} SOL. The policy allows ${rules.maxSolPerPayment}.` };
  }
  if (spend.credits > rules.maxCredits) {
    return { ok: false, reason: `Asked for ${spend.credits} credits. The policy allows ${rules.maxCredits}.` };
  }
  return { ok: true, reason: "Within the spend policy. Nothing was signed." };
}

export function httpsUrlIn(text) {
  const match = String(text || "").match(/https:\/\/[^\s<>"')\]]+/);
  return match ? match[0].replace(/[.,;]+$/, "") : null;
}

export function homeDir(override) {
  return override || join(homedir(), ".talocode", "agentos");
}

export async function setupAgentOs(dir) {
  const root = homeDir(dir);
  await mkdir(join(root, "skills"), { recursive: true });
  const policyPath = join(root, "policy.json");
  try {
    await readFile(policyPath, "utf8");
  } catch {
    await writeFile(policyPath, JSON.stringify(DEFAULT_POLICY, null, 2) + "\n");
  }
  return {
    ok: true,
    home: root,
    policyPath,
    wallet: WALLET_URL,
    mcp: {
      mcpServers: {
        "talocode-agentos": { command: "agentos", args: ["mcp"] },
      },
    },
  };
}

async function readState(path) {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    return { memory: Array.isArray(parsed.memory) ? parsed.memory : [] };
  } catch {
    return { memory: [] };
  }
}

async function loadSkills(dir) {
  const skills = [];
  for (const folder of [BUILTIN_SKILLS, dir].filter(Boolean)) {
    let names = [];
    try {
      names = await readdir(folder);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith(".md")) continue;
      const text = await readFile(join(folder, name), "utf8");
      skills.push({
        id: name.replace(/\.md$/, ""),
        text: text.replace(/\s+/g, " ").trim().slice(0, 400),
      });
    }
  }
  return skills;
}

function pickSkill(skills, task) {
  const words = String(task || "").toLowerCase();
  return skills.find((skill) => words.includes(skill.id)) || skills[0] || null;
}

function recall(memory, task) {
  const words = String(task || "").toLowerCase().split(/\W+/).filter((word) => word.length > 4);
  return memory.filter((item) => words.some((word) => item.text.toLowerCase().includes(word))).slice(-3);
}

export async function runAgentOs(input, deps = {}) {
  const task = String(input.task || "").trim();
  if (!task) throw new Error("a task is required");
  const root = homeDir(input.home);
  const policy = { ...DEFAULT_POLICY, ...(input.policy || {}) };
  const spend = readSpend(task);
  const decision = policyDecision(policy, spend);
  const statePath = input.statePath || join(root, "state.json");
  const previous = await readState(statePath);
  const url = input.url || httpsUrlIn(task);
  const claim = input.claim || null;
  const remembered = recall(previous.memory, task);
  const handoffs = [];

  if (!decision.ok) {
    handoffs.push({ lane: "wallet", status: "refused", detail: decision.reason, signed: false });
    return finish({ task, policy, spend, decision, handoffs, url, claim, memory: previous.memory, statePath, skill: null, recalled: remembered, deps });
  }

  handoffs.push(await searchLane({ url, claim, deps }));
  const skills = await loadSkills(input.skillsDir || join(root, "skills"));
  const skill = pickSkill(skills, task);
  handoffs.push({
    lane: "skills",
    status: skill ? "done" : "skipped",
    detail: skill ? `Used the ${skill.id} skill.` : "No skill file was found.",
    skill: skill?.id || null,
  });
  const search = handoffs[0];
  const note = search.excerpt ? `${task} — ${search.excerpt}` : task;
  const memory = [...previous.memory, { id: randomUUID(), text: note.slice(0, 500), at: new Date().toISOString() }].slice(-50);
  handoffs.push({
    lane: "memory",
    status: "done",
    detail: remembered.length ? `Recalled ${remembered.length} earlier note(s), then saved this task.` : "Saved this task. Nothing earlier matched.",
    recalled: remembered.length,
  });
  handoffs.push({ lane: "wallet", status: "done", detail: decision.reason, signed: false, wallet: WALLET_URL });
  return finish({ task, policy, spend, decision, handoffs, url, claim, memory, statePath, skill, recalled: remembered, deps });
}

async function searchLane({ url, claim, deps }) {
  if (!url) {
    return { lane: "search", status: "skipped", detail: "No public https URL. SearchLane was not called.", credits: 0 };
  }
  try {
    const fetchUrl = deps.fetch || globalThis.fetch;
    const response = await fetchUrl(url, { headers: { "user-agent": "talocode-agentos/0.1.0" } });
    const text = typeof response.text === "function" ? await response.text() : "";
    const line = claim ? text.split("\n").find((row) => row.includes(claim)) : null;
    return {
      lane: "search",
      status: response.ok ? "done" : "failed",
      detail: response.ok ? "Fetched the page locally. No SearchLane credit." : `The page returned HTTP ${response.status}.`,
      url,
      httpStatus: response.status || 0,
      found: claim ? text.includes(claim) : null,
      excerpt: line ? line.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 180) : null,
      credits: 0,
    };
  } catch (error) {
    return { lane: "search", status: "failed", detail: error?.message || "fetch failed", url, credits: 0 };
  }
}

async function finish({ task, policy, spend, decision, handoffs, url, claim, memory, statePath, skill, recalled, deps }) {
  const failed = handoffs.some((step) => step.status === "failed" || step.status === "refused");
  const receipt = {
    ok: decision.ok && !failed,
    product: "@talocode/agentos",
    version: VERSION,
    id: `agentos_${randomUUID()}`,
    task,
    url: url || null,
    claim: claim || null,
    policy,
    spend,
    signed: false,
    credits: 0,
    wallet: WALLET_URL,
    skill: skill?.id || null,
    recalled,
    summary: decision.ok ? "The lanes finished under the spend policy. Nothing was signed." : decision.reason,
    handoffs,
  };
  if (!deps.dryState) {
    await mkdir(dirname(statePath), { recursive: true });
    await writeFile(statePath, JSON.stringify({ updatedAt: new Date().toISOString(), memory, last: receipt }, null, 2) + "\n");
  }
  return receipt;
}

export async function shipRepo(repo, deps = {}) {
  const root = repo || process.cwd();
  let name = null;
  try {
    name = JSON.parse(await readFile(join(root, "package.json"), "utf8")).name || null;
  } catch {
    name = null;
  }
  let docs = false;
  try {
    docs = Boolean((await readFile(join(root, "README.md"), "utf8")).trim());
  } catch {
    docs = false;
  }
  const tests = await (deps.spawn || runNodeTest)(root);
  const readyToTag = docs && tests.code === 0 && Boolean(name);
  return {
    ok: readyToTag,
    product: name,
    version: VERSION,
    docs,
    tests: tests.code === 0,
    readyToTag,
    signed: false,
    credits: 0,
    wallet: WALLET_URL,
    summary: readyToTag
      ? "Tests passed and the README is present. Nothing was signed. Tag the release yourself."
      : "Not ready. Tests or docs failed. Nothing was tagged and nothing was signed.",
  };
}

function runNodeTest(cwd) {
  return new Promise((resolve) => {
    const child = spawn("node", ["--test"], { cwd, stdio: "ignore" });
    const timer = setTimeout(() => {
      child.kill();
    }, 60000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1 });
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve({ code: 1 });
    });
  });
}

export async function doctor(dir) {
  const root = homeDir(dir);
  const setup = await setupAgentOs(root);
  const state = await readState(join(root, "state.json"));
  const skills = await loadSkills(join(root, "skills"));
  return {
    ok: true,
    version: VERSION,
    home: root,
    wallet: WALLET_URL,
    signed: false,
    memory: state.memory.length,
    skills: skills.map((skill) => skill.id),
    policy: DEFAULT_POLICY,
    mcp: setup.mcp,
  };
}
