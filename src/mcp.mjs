import { doctor, runAgentOs } from "./os.mjs";

const tools = [
  {
    name: "agentos_run",
    description: "Run one Agent OS handoff. Search, skill, memory, then the wallet policy. Never signs.",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string" },
        url: { type: "string" },
        claim: { type: "string" },
      },
      required: ["task"],
    },
  },
  {
    name: "agentos_doctor",
    description: "Report the local Agent OS home, memory count, skills, and spend policy.",
    inputSchema: { type: "object", properties: {} },
  },
];

export async function dispatch(message, deps = {}) {
  if (!message || message.jsonrpc !== "2.0") throw new Error("invalid jsonrpc");
  if (message.method === "notifications/initialized") return null;
  if (message.method === "initialize") {
    return {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "talocode-agentos", version: "0.1.0" },
    };
  }
  if (message.method === "tools/list") return { tools };
  if (message.method === "tools/call") {
    const name = message.params?.name;
    const args = message.params?.arguments || {};
    const result = name === "agentos_run"
      ? await runAgentOs({ task: args.task, url: args.url, claim: args.claim, home: deps.home, statePath: deps.statePath }, deps)
      : name === "agentos_doctor"
        ? await doctor(deps.home)
        : null;
    if (!result) throw new Error(`unknown tool ${name}`);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  }
  throw new Error(`unknown method ${message.method}`);
}

export function frame(message) {
  const json = JSON.stringify(message);
  return `Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`;
}

export async function serve(input, output, deps = {}) {
  let buffer = Buffer.alloc(0);
  for await (const chunk of input) {
    buffer = Buffer.concat([buffer, Buffer.from(chunk)]);
    while (true) {
      const end = buffer.indexOf("\r\n\r\n");
      if (end === -1) break;
      const header = buffer.slice(0, end).toString("utf8");
      const match = header.match(/Content-Length:\s*(\d+)/i);
      if (!match) return;
      const length = Number(match[1]);
      const start = end + 4;
      if (buffer.length < start + length) break;
      const message = JSON.parse(buffer.slice(start, start + length).toString("utf8"));
      buffer = buffer.slice(start + length);
      try {
        const result = await dispatch(message, deps);
        if (result && message.id !== undefined) {
          output.write(frame({ jsonrpc: "2.0", id: message.id, result }));
        }
      } catch (error) {
        if (message.id !== undefined) {
          output.write(frame({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: error.message } }));
        }
      }
    }
  }
}
