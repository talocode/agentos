# Talocode Agent OS

Local-first Agent OS for one repo. One command sets it up. A run hands the task across search, skills, memory, and the Agent Wallet policy. The MCP server exposes the same two tools to Cursor or Grok Build.

It does not sign. It does not spend credits. It does not open a hosted agent team.

## One command

```bash
npx @talocode/agentos up
```

That creates `~/.talocode/agentos/policy.json` with `0` SOL and `0` credits, and prints the MCP config:

```json
{
  "mcpServers": {
    "talocode-agentos": {
      "command": "agentos",
      "args": ["mcp"]
    }
  }
}
```

## Run

```bash
npx @talocode/agentos run "ship a check of https://talocode-wallet.grok.me" --claim="Talocode Agent Wallet"
```

The receipt is `agentos-receipt.json`. Search fetches that one public URL locally. The `ship` skill is selected because the task names it. Memory saves the note and recalls it on the next run. The wallet step records `signed: false`.

A task that says "buy 1 SOL" stops at the policy.

## Ship check

```bash
npx @talocode/agentos ship --repo=.
```

This runs `node --test` in the repo and checks that `README.md` and `package.json` exist. It tags nothing and signs nothing. `readyToTag` is true only when the tests pass and the docs are present.

## Commands

| Command | What it does |
|---|---|
| `agentos up` | Writes the local policy and prints the MCP config. |
| `agentos doctor` | Reports memory, skills, and the spend cap. |
| `agentos run "<task>"` | Search, skill, memory, wallet policy. |
| `agentos ship --repo=.` | Tests and docs check. No tag, no signature. |
| `agentos mcp` | Stdio MCP. Tools: `agentos_run`, `agentos_doctor`. |

## SDK

```js
import { TalocodeAgentOS } from "@talocode/agentos";

const os = new TalocodeAgentOS();
await os.up();
const receipt = await os.run("ship a check of https://talocode-wallet.grok.me");
```

`receipt.signed` is always false. The MCP server is the `agentos mcp` command, also importable from `@talocode/agentos/mcp`.

## What this does not do

It does not call hosted SearchLane, so it spends no credits. It does not move funds on the live wallet at https://talocode-wallet.grok.me. It does not start an unsupervised coding agent. A green `ship` receipt means you can tag. The command will not push the tag for you.

## License

MIT
