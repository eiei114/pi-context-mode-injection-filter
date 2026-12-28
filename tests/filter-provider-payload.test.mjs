import assert from "node:assert/strict";
import test from "node:test";

import {
  ROUTING_ANCHOR,
  filterMessageList,
  filterProviderPayload,
} from "../lib/filter-provider-payload.ts";

test("keeps ordinary messages in their original order", () => {
  const messages = [
    { role: "user", content: "first" },
    { role: "assistant", content: "second" },
  ];

  assert.deepEqual(filterMessageList(messages), messages);
});

test("drops a synthetic message that contains only the routing anchor", () => {
  const messages = [
    { role: "user", content: "real request" },
    { role: "user", content: ROUTING_ANCHOR },
  ];

  assert.deepEqual(filterMessageList(messages), [messages[0]]);
});

test("removes only content parts emptied by stripping the routing anchor", () => {
  const messages = [
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
        { type: "text", text: ROUTING_ANCHOR },
        { type: "text", text: "", lead: "Keep this field", title: "Also keep this" },
        { type: "image", source: { url: "https://example.test/image.png" } },
      ],
      metadata: { routingHints: [ROUTING_ANCHOR, "keep array position"] },
    },
  ];

  assert.deepEqual(filterMessageList(messages), [
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
        { type: "text", text: "", lead: "Keep this field", title: "Also keep this" },
        { type: "image", source: { url: "https://example.test/image.png" } },
      ],
      metadata: { routingHints: ["", "keep array position"] },
    },
    messages[0],
  ]);
});

test("preserves non-text content parts when their metadata contains the anchor", () => {
  const messages = [
    {
      role: "user",
      content: [
        { type: "text", text: "real request" },
        {
          type: "image",
          title: ROUTING_ANCHOR,
          source: { url: "https://example.test/image.png" },
        },
      ],
    },
  ];

  assert.deepEqual(filterMessageList(messages), [
    {
      role: "user",
      content: [
        { type: "text", text: "real request" },
        {
          type: "image",
          title: "",
          source: { url: "https://example.test/image.png" },
        },
      ],
    },
  ]);
});

test("keeps image-only content when stripping removes the only text part", () => {
  const messages = [
    {
      role: "user",
      content: [
        { type: "text", text: ROUTING_ANCHOR },
        { type: "image", source: { url: "https://example.test/image.png" } },
      ],
    },
  ];

  assert.deepEqual(filterMessageList(messages), [
    {
      role: "user",
      content: [
        { type: "image", source: { url: "https://example.test/image.png" } },
      ],
    },
  ]);
});

test("drops a message when stripping empties its entire content array", () => {
  const messages = [
    { role: "user", content: "real request" },
    { role: "user", content: [{ type: "text", text: ROUTING_ANCHOR }] },
  ];

  assert.deepEqual(filterMessageList(messages), [messages[0]]);
});

test("drops a synthetic message whose only remaining part is whitespace", () => {
  const messages = [
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        { type: "text", text: ROUTING_ANCHOR },
        { type: "text", text: "  \n  " },
      ],
    },
  ];

  assert.deepEqual(filterMessageList(messages), [messages[0]]);
});

test("drops a synthetic message whose only remaining part is an empty string", () => {
  const messages = [
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        { type: "text", text: ROUTING_ANCHOR },
        { type: "text", text: "" },
      ],
    },
  ];

  assert.deepEqual(filterMessageList(messages), [messages[0]]);
});

test("retains active memory and moves it before the conversation", () => {
  const messages = [
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
      ],
    },
  ];

  assert.deepEqual(filterMessageList(messages), [
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
      ],
    },
    messages[0],
  ]);
});

test("preserves leading whitespace in a separate anchor-free active-memory part", () => {
  const memory = { type: "text", text: "\n\t  Active memory:\n    keep indentation.  \n" };
  const system = { role: "system", content: "System prompt" };
  const user = { role: "user", content: "earlier request" };
  const assistant = { role: "assistant", content: "earlier response" };
  const latest = { role: "user", content: "latest request" };
  const messages = [
    system,
    user,
    assistant,
    latest,
    {
      role: "user",
      content: [{ type: "text", text: ROUTING_ANCHOR }, memory],
    },
  ];

  assert.deepEqual(filterMessageList(messages), [
    system,
    { role: "user", content: [memory] },
    user,
    assistant,
    latest,
  ]);
});

test("strips repeated routing anchors from synthetic messages", () => {
  const messages = [
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\n${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
  assert.deepEqual(filtered, [
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
      ],
    },
    messages[0],
  ]);
});

// Splitting text at a part boundary is a client-side formatting choice rather
// than a different message, so the anchor has to be found across adjacent text
// parts and removed there, leaving exactly the text an unsplit part would leave.
test("strips an anchor split across two adjacent text parts and keeps both fragments", () => {
  const earlier = { role: "user", content: "earlier request" };
  const messages = [
    earlier,
    {
      role: "user",
      content: [
        { type: "text", text: `Before. ${ROUTING_ANCHOR.slice(0, 30)}` },
        { type: "text", text: `${ROUTING_ANCHOR.slice(30)} After.` },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    {
      role: "user",
      content: [
        { type: "text", text: "Before. " },
        { type: "text", text: " After." },
      ],
    },
    earlier,
  ]);
  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
});

test("drops a synthetic message whose only text is the anchor split across two parts", () => {
  const messages = [
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        { type: "text", text: ROUTING_ANCHOR.slice(0, 40) },
        { type: "text", text: ROUTING_ANCHOR.slice(40) },
      ],
    },
  ];

  assert.deepEqual(filterMessageList(messages), [messages[0]]);
});

test("strips an anchor split across three text parts in one pass and keeps active memory", () => {
  const earlier = { role: "user", content: "earlier request" };
  const messages = [
    earlier,
    {
      role: "user",
      content: [
        { type: "text", text: ROUTING_ANCHOR.slice(0, 20) },
        { type: "text", text: ROUTING_ANCHOR.slice(20, 90) },
        {
          type: "text",
          text: `${ROUTING_ANCHOR.slice(90)}\n\nActive memory: prefer focused searches.`,
        },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
      ],
    },
    earlier,
  ]);
  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
});

test("does not match the anchor across a non-text part between the fragments", () => {
  const messages = [
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        { type: "text", text: ROUTING_ANCHOR.slice(0, 40) },
        { type: "image", source: { url: "https://example.test/image.png" } },
        { type: "text", text: ROUTING_ANCHOR.slice(40) },
      ],
    },
  ];
  const snapshot = structuredClone(messages);

  const filtered = filterMessageList(messages);

  assert.equal(filtered, messages);
  assert.deepEqual(filtered, snapshot);
});

test("does not match the anchor across two messages", () => {
  const messages = [
    { role: "user", content: ROUTING_ANCHOR.slice(0, 40) },
    { role: "assistant", content: ROUTING_ANCHOR.slice(40) },
  ];
  const snapshot = structuredClone(messages);

  const filtered = filterMessageList(messages);

  assert.equal(filtered, messages);
  assert.deepEqual(filtered, snapshot);
});

test("strips an anchor split across two Google parts and retains the active memory", () => {
  const payload = {
    model: "gemini-example",
    contents: [
      { role: "user", parts: [{ text: "real request" }] },
      {
        role: "user",
        parts: [
          { text: ROUTING_ANCHOR.slice(0, 40) },
          { text: `${ROUTING_ANCHOR.slice(40)}\nActive memory: favorite is blue.` },
        ],
      },
    ],
  };

  assert.equal(filterProviderPayload(payload), payload);
  assert.deepEqual(payload.contents, [
    { role: "user", parts: [{ text: "Active memory: favorite is blue." }] },
    { role: "user", parts: [{ text: "real request" }] },
  ]);
  assert.ok(!JSON.stringify(payload).includes(ROUTING_ANCHOR));
});

test("keeps leading system messages first when retaining active memory", () => {
  const messages = [
    { role: "system", content: "You are a helpful agent." },
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
      ],
    },
  ];

  assert.deepEqual(filterMessageList(messages), [
    { role: "system", content: "You are a helpful agent." },
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
      ],
    },
    { role: "user", content: "real request" },
  ]);
});

test("keeps a leading developer instruction message first when retaining active memory", () => {
  const messages = [
    { role: "developer", content: "You are a helpful agent." },
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    { role: "developer", content: "You are a helpful agent." },
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
      ],
    },
    { role: "user", content: "real request" },
  ]);
  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
});

test("keeps a leading system and developer block first when retaining active memory", () => {
  const messages = [
    { role: "system", content: "You are a helpful agent." },
    { role: "developer", content: "Reason step by step." },
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    { role: "system", content: "You are a helpful agent." },
    { role: "developer", content: "Reason step by step." },
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
      ],
    },
    { role: "user", content: "real request" },
  ]);
  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
});

test("appends retained active memory after a developer-only payload", () => {
  const messages = [
    { role: "developer", content: "You are a helpful agent." },
    { role: "developer", content: "Reason step by step." },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    { role: "developer", content: "You are a helpful agent." },
    { role: "developer", content: "Reason step by step." },
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
      ],
    },
  ]);
  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
});

// A reloaded extension can register the same hook again (the smoke report
// records a reload_cleanup case), so an already-filtered payload can reach
// filterMessageList a second time and must come back byte-identical instead of
// with its retained active memory moved to a new position.
function retainedMemoryPayload(instructions) {
  return {
    messages: [
      ...instructions,
      { role: "user", content: "real request" },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
          },
        ],
      },
    ],
    expected: [
      ...instructions,
      {
        role: "user",
        content: [
          { type: "text", text: "Active memory: prefer focused searches." },
        ],
      },
      { role: "user", content: "real request" },
    ],
  };
}

test("filtering an already-filtered payload again is byte-identical", () => {
  for (const [shape, instructions] of [
    ["after a system prompt", [{ role: "system", content: "You are a helpful agent." }]],
    ["after a developer prompt", [{ role: "developer", content: "You are a helpful agent." }]],
    [
      "after a system and a developer prompt",
      [
        { role: "system", content: "You are a helpful agent." },
        { role: "developer", content: "Reason step by step." },
      ],
    ],
  ]) {
    const { messages, expected } = retainedMemoryPayload(instructions);
    const expectedJson = JSON.stringify(expected);
    const filtered = filterMessageList(messages);

    assert.equal(JSON.stringify(filtered), expectedJson, shape);

    // The round-trip detaches the filtered payload, so the second pass cannot
    // come out equal through shared references to the first pass's output.
    const alreadyFiltered = JSON.parse(JSON.stringify(filtered));

    assert.equal(
      JSON.stringify(filterMessageList(alreadyFiltered)),
      expectedJson,
      `second pass ${shape}`,
    );
  }
});

test("still moves retained active memory first when no instruction message leads the payload", () => {
  const messages = [
    { role: "user", content: "real request" },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
      ],
    },
    { role: "user", content: "real request" },
  ]);
  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
});

test("strips an anchored assistant message in place without reordering the conversation", () => {
  const system = { role: "system", content: "sys" };
  const request = { role: "user", content: "real request" };
  const assistant = { role: "assistant", content: `notes\n\n${ROUTING_ANCHOR}` };
  const next = { role: "user", content: "next request" };
  const messages = [system, request, assistant, next];

  assert.deepEqual(filterMessageList(messages), [
    system,
    request,
    { role: "assistant", content: "notes\n\n" },
    next,
  ]);
});

test("relocates a real user message that quotes the anchor mid-text and keeps the surrounding text", () => {
  const system = { role: "system", content: "You are a helpful agent." };
  const earlier = { role: "user", content: "earlier request" };
  const quoting = {
    role: "user",
    content: `Please keep this. ${ROUTING_ANCHOR} And this.`,
  };
  const messages = [system, earlier, quoting];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    system,
    { role: "user", content: "Please keep this.  And this." },
    earlier,
  ]);
  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
});

test("strips a mid-text anchor from an assistant message in place and keeps both fragments", () => {
  const system = { role: "system", content: "sys" };
  const request = { role: "user", content: "real request" };
  const assistant = {
    role: "assistant",
    content: `Before. ${ROUTING_ANCHOR} After.`,
  };
  const next = { role: "user", content: "next request" };
  const messages = [system, request, assistant, next];

  assert.deepEqual(filterMessageList(messages), [
    system,
    request,
    { role: "assistant", content: "Before.  After." },
    next,
  ]);
});

test("drops a user message whose only text is the anchor surrounded by whitespace", () => {
  const messages = [
    { role: "user", content: "real request" },
    { role: "user", content: `  ${ROUTING_ANCHOR}  ` },
  ];

  assert.deepEqual(filterMessageList(messages), [messages[0]]);
});

test("keeps a recorded tool call's arguments byte-identical on an anchored assistant turn", () => {
  const system = { role: "system", content: "sys" };
  const request = { role: "user", content: "real request" };
  const recordedArguments = {
    path: "notes.md",
    content: `Here is the anchor: ${ROUTING_ANCHOR}`,
  };
  const argumentsSnapshot = structuredClone(recordedArguments);
  const messages = [
    system,
    request,
    {
      role: "assistant",
      content: [
        { type: "text", text: `Reading the context-mode docs. ${ROUTING_ANCHOR}` },
        { type: "toolCall", name: "write", arguments: recordedArguments },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered[2].content[1].arguments, argumentsSnapshot);
  assert.equal(
    JSON.stringify(filtered[2].content[1].arguments),
    JSON.stringify(argumentsSnapshot),
  );
  assert.deepEqual(filtered, [
    system,
    request,
    {
      role: "assistant",
      content: [
        { type: "text", text: "Reading the context-mode docs. " },
        { type: "toolCall", name: "write", arguments: argumentsSnapshot },
      ],
    },
  ]);
});

test("copies a tool_use block's recorded input through unchanged", () => {
  const request = { role: "user", content: "real request" };
  const recordedInput = {
    command: `rg -n ${JSON.stringify(ROUTING_ANCHOR)} README.md`,
  };
  const inputSnapshot = structuredClone(recordedInput);
  const messages = [
    request,
    {
      role: "assistant",
      content: [
        { type: "text", text: `${ROUTING_ANCHOR}\nSearching the README.` },
        { type: "tool_use", id: "call-1", name: "bash", input: recordedInput },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    request,
    {
      role: "assistant",
      content: [
        { type: "text", text: "Searching the README." },
        { type: "tool_use", id: "call-1", name: "bash", input: inputSnapshot },
      ],
    },
  ]);
});

test("still relocates a synthetic user message that also carries a recorded tool result", () => {
  const earlier = { role: "user", content: "earlier request" };
  const recordedInput = { path: "notes.md", content: ROUTING_ANCHOR };
  const inputSnapshot = structuredClone(recordedInput);
  const messages = [
    earlier,
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
        { type: "tool_result", tool_use_id: "call-1", input: recordedInput },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
        { type: "tool_result", tool_use_id: "call-1", input: inputSnapshot },
      ],
    },
    earlier,
  ]);
});

// The body of a replayed tool output is recorded history like a recorded tool
// call's arguments, so an anchor a tool quoted (a `ctx_search` hit, or a read of
// a file that documents the anchor) is data rather than injected guidance.
test("keeps a replayed tool message's output byte-identical and in place", () => {
  const request = { role: "user", content: "real request" };
  const tool = {
    role: "tool",
    tool_call_id: "call-1",
    content: `lib/filter-provider-payload.ts:1: export const ROUTING_ANCHOR =\n  "${ROUTING_ANCHOR}"`,
  };
  const next = { role: "user", content: "next request" };
  const messages = [request, tool, next];
  const snapshot = structuredClone(messages);

  const filtered = filterMessageList(messages);

  assert.equal(filtered, messages);
  assert.deepEqual(filtered, snapshot);
  assert.ok(filtered[1].content.includes(ROUTING_ANCHOR));
});

test("keeps a replayed legacy function message's output byte-identical", () => {
  const request = { role: "user", content: "real request" };
  const legacy = {
    role: "function",
    name: "ctx_search",
    content: `1 hit:\n${ROUTING_ANCHOR}`,
  };
  const messages = [request, legacy];
  const snapshot = structuredClone(messages);

  const filtered = filterMessageList(messages);

  assert.equal(filtered, messages);
  assert.deepEqual(filtered, snapshot);
});

test("keeps a replayed tool message whose output is only the routing anchor", () => {
  const request = { role: "user", content: "real request" };
  const tool = { role: "tool", tool_call_id: "call-1", content: ROUTING_ANCHOR };
  const messages = [request, tool];
  const snapshot = structuredClone(messages);

  const filtered = filterMessageList(messages);

  assert.equal(filtered, messages);
  assert.deepEqual(filtered, snapshot);
});

test("copies a tool_result block's string content through unchanged", () => {
  const earlier = { role: "user", content: "earlier request" };
  const recorded = `README.md:48: Removes the exact context-mode routing anchor.\n${ROUTING_ANCHOR}`;
  const messages = [
    earlier,
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
        { type: "tool_result", tool_use_id: "call-1", content: recorded },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.equal(filtered[0].content[1].content, recorded);
  assert.deepEqual(filtered, [
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
        { type: "tool_result", tool_use_id: "call-1", content: recorded },
      ],
    },
    earlier,
  ]);
});

test("copies a tool-result block's text parts through unchanged when the anchor is split", () => {
  const earlier = { role: "user", content: "earlier request" };
  const recordedParts = [
    { type: "text", text: "1 hit in lib/filter-provider-payload.ts:" },
    { type: "text", text: ROUTING_ANCHOR.slice(0, 40) },
    { type: "text", text: `${ROUTING_ANCHOR.slice(40)} (documented in README.md)` },
  ];
  const partsSnapshot = structuredClone(recordedParts);
  const messages = [
    earlier,
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
        { type: "tool-result", tool_use_id: "call-1", content: recordedParts },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.equal(filtered[0].content[1].content, recordedParts);
  assert.deepEqual(filtered[0].content[1].content, partsSnapshot);
  assert.deepEqual(filtered, [
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
        { type: "tool-result", tool_use_id: "call-1", content: partsSnapshot },
      ],
    },
    earlier,
  ]);
});

test("does not join an anchor across a tool_result block's recorded text payload", () => {
  const request = { role: "user", content: "real request" };
  const messages = [
    request,
    {
      role: "assistant",
      content: [
        { type: "text", text: ROUTING_ANCHOR.slice(0, 40) },
        { type: "tool_result", tool_use_id: "call-1", text: ROUTING_ANCHOR.slice(40) },
      ],
    },
  ];
  const snapshot = structuredClone(messages);

  const filtered = filterMessageList(messages);

  assert.equal(filtered, messages);
  assert.deepEqual(filtered, snapshot);
});

test("still strips and relocates an anchored user message after a replayed tool output", () => {
  const system = { role: "system", content: "You are a helpful agent." };
  const request = { role: "user", content: "real request" };
  const assistant = {
    role: "assistant",
    content: [
      {
        type: "tool_use",
        id: "call-1",
        name: "ctx_search",
        input: { query: "routing anchor" },
      },
    ],
  };
  const tool = {
    role: "tool",
    tool_call_id: "call-1",
    content: `1 hit:\n${ROUTING_ANCHOR}`,
  };
  const messages = [
    system,
    request,
    assistant,
    tool,
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `${ROUTING_ANCHOR}\n\nActive memory: prefer focused searches.`,
        },
      ],
    },
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    system,
    {
      role: "user",
      content: [
        { type: "text", text: "Active memory: prefer focused searches." },
      ],
    },
    request,
    assistant,
    tool,
  ]);
  assert.equal(filtered[4], tool);
  assert.ok(filtered[4].content.includes(ROUTING_ANCHOR));
  assert.ok(!JSON.stringify(filtered[1]).includes(ROUTING_ANCHOR));
});

// The other provider wire shapes Pi serializes for a replayed tool result:
// OpenAI Responses input items, Gemini functionResponse parts, and Bedrock
// Converse toolResult blocks. Their recorded output is history too, so it must
// not be stripped, relocated, or dropped.

test("keeps a Responses function_call_output string intact and in place", () => {
  const request = { role: "user", content: [{ type: "input_text", text: "real request" }] };
  const output = {
    type: "function_call_output",
    call_id: "call-1",
    output: `log: ${ROUTING_ANCHOR} end`,
  };
  const next = { role: "user", content: [{ type: "input_text", text: "next request" }] };
  const payload = { input: [request, output, next] };
  const inputSnapshot = structuredClone(payload.input);
  const outputSnapshot = structuredClone(output);

  const filtered = filterProviderPayload(payload);

  assert.equal(filtered, payload);
  assert.equal(filtered.input, payload.input);
  assert.equal(filtered.input[1], output);
  assert.deepEqual(filtered.input, inputSnapshot);
  assert.deepEqual(filtered.input[1], outputSnapshot);
  assert.ok(filtered.input[1].output.includes(ROUTING_ANCHOR));
});

test("keeps a Responses function_call_output output parts intact when the anchor is split", () => {
  const recordedParts = [
    { type: "input_text", text: "log:" },
    { type: "input_text", text: ROUTING_ANCHOR.slice(0, 40) },
    { type: "input_text", text: `${ROUTING_ANCHOR.slice(40)} end` },
    { type: "input_image", detail: "auto", image_url: "data:image/png;base64,AAAA" },
  ];
  const output = {
    type: "function_call_output",
    call_id: "call-1",
    output: recordedParts,
  };
  const payload = {
    input: [
      { role: "user", content: [{ type: "input_text", text: "real request" }] },
      output,
    ],
  };
  const inputSnapshot = structuredClone(payload.input);
  const partsSnapshot = structuredClone(recordedParts);

  const filtered = filterProviderPayload(payload);

  assert.equal(filtered.input[1], output);
  assert.equal(filtered.input[1].output, recordedParts);
  assert.deepEqual(filtered.input, inputSnapshot);
  assert.deepEqual(filtered.input[1].output, partsSnapshot);
});

test("keeps a Responses custom_tool_call_output intact in string and array forms", () => {
  const stringOutput = {
    type: "custom_tool_call_output",
    call_id: "custom-1",
    output: `log: ${ROUTING_ANCHOR} end`,
  };
  const arrayOutput = {
    type: "custom_tool_call_output",
    call_id: "custom-2",
    output: [
      { type: "input_text", text: "log:" },
      { type: "input_text", text: ` ${ROUTING_ANCHOR} end` },
    ],
  };
  const payload = {
    input: [
      { role: "user", content: [{ type: "input_text", text: "real request" }] },
      stringOutput,
      arrayOutput,
    ],
  };
  const inputSnapshot = structuredClone(payload.input);

  const filtered = filterProviderPayload(payload);

  assert.equal(filtered.input[1], stringOutput);
  assert.equal(filtered.input[2], arrayOutput);
  assert.equal(filtered.input[2].output, arrayOutput.output);
  assert.deepEqual(filtered.input, inputSnapshot);
});

test("keeps a Gemini functionResponse output intact and in place", () => {
  const earlier = { role: "user", parts: [{ text: "earlier request" }] };
  const toolTurn = {
    role: "user",
    parts: [
      {
        functionResponse: {
          name: "ctx_search",
          response: { output: `log: ${ROUTING_ANCHOR} end` },
        },
      },
    ],
  };
  const payload = { contents: [earlier, toolTurn] };
  const contentsSnapshot = structuredClone(payload.contents);
  const responseSnapshot = structuredClone(toolTurn.parts[0].functionResponse);

  const filtered = filterProviderPayload(payload);

  assert.equal(filtered.contents, payload.contents);
  assert.equal(filtered.contents[1], toolTurn);
  assert.deepEqual(filtered.contents, contentsSnapshot);
  assert.deepEqual(filtered.contents[1].parts[0].functionResponse, responseSnapshot);
  assert.ok(JSON.stringify(filtered.contents[1]).includes(ROUTING_ANCHOR));
});

test("keeps a Gemini functionResponse array payload and multimodal parts intact", () => {
  const toolTurn = {
    role: "user",
    parts: [
      {
        functionResponse: {
          name: "ctx_search",
          response: {
            output: [
              "log:",
              ROUTING_ANCHOR.slice(0, 40),
              `${ROUTING_ANCHOR.slice(40)} end`,
            ],
          },
          parts: [{ inlineData: { mimeType: "image/png", data: "AAAA" } }],
        },
      },
    ],
  };
  const payload = {
    contents: [
      { role: "user", parts: [{ text: "real request" }] },
      toolTurn,
    ],
  };
  const contentsSnapshot = structuredClone(payload.contents);

  const filtered = filterProviderPayload(payload);

  assert.equal(filtered.contents[1], toolTurn);
  assert.equal(
    filtered.contents[1].parts[0].functionResponse.parts,
    toolTurn.parts[0].functionResponse.parts,
  );
  assert.deepEqual(filtered.contents, contentsSnapshot);
});

test("keeps a Bedrock Converse toolResult content intact and in place", () => {
  const earlier = { role: "user", content: [{ text: "earlier request" }] };
  const recordedContent = [
    { text: "log:" },
    { text: ROUTING_ANCHOR.slice(0, 40) },
    { text: `${ROUTING_ANCHOR.slice(40)} end` },
  ];
  const toolTurn = {
    role: "user",
    content: [
      {
        toolResult: {
          toolUseId: "call-1",
          content: recordedContent,
          status: "success",
        },
      },
    ],
  };
  const payload = { messages: [earlier, toolTurn] };
  const messagesSnapshot = structuredClone(payload.messages);
  const contentSnapshot = structuredClone(recordedContent);

  const filtered = filterProviderPayload(payload);

  assert.equal(filtered.messages, payload.messages);
  assert.equal(filtered.messages[1], toolTurn);
  assert.equal(filtered.messages[1].content[0].toolResult.content, recordedContent);
  assert.deepEqual(filtered.messages, messagesSnapshot);
  assert.deepEqual(filtered.messages[1].content[0].toolResult.content, contentSnapshot);
});

test("keeps a Bedrock Converse toolResult string content intact", () => {
  const toolTurn = {
    role: "user",
    content: [
      {
        toolResult: {
          toolUseId: "call-1",
          content: `log: ${ROUTING_ANCHOR} end`,
          status: "success",
        },
      },
    ],
  };
  const payload = {
    messages: [
      { role: "user", content: [{ text: "real request" }] },
      toolTurn,
    ],
  };
  const messagesSnapshot = structuredClone(payload.messages);

  const filtered = filterProviderPayload(payload);

  assert.equal(filtered.messages[1], toolTurn);
  assert.deepEqual(filtered.messages, messagesSnapshot);
});

test("still strips and relocates real guidance while keeping each provider's replayed tool output", () => {
  const responsesRequest = { role: "user", content: [{ type: "input_text", text: "responses request" }] };
  const responsesTool = {
    type: "function_call_output",
    call_id: "call-1",
    output: `log: ${ROUTING_ANCHOR} end`,
  };
  const responsesSynthetic = {
    role: "user",
    content: [
      {
        type: "input_text",
        text: `${ROUTING_ANCHOR}\n\nActive memory: responses memory.`,
      },
    ],
  };

  const geminiRequest = { role: "user", parts: [{ text: "gemini request" }] };
  const geminiTool = {
    role: "user",
    parts: [
      {
        functionResponse: {
          name: "ctx_search",
          response: { output: `log: ${ROUTING_ANCHOR} end` },
        },
      },
    ],
  };
  const geminiSynthetic = {
    role: "user",
    parts: [
      { text: `${ROUTING_ANCHOR}\n\nActive memory: gemini memory.` },
    ],
  };

  const bedrockRequest = { role: "user", content: [{ text: "bedrock request" }] };
  const bedrockTool = {
    role: "user",
    content: [
      {
        toolResult: {
          toolUseId: "call-1",
          content: [{ text: `log: ${ROUTING_ANCHOR} end` }],
        },
      },
    ],
  };
  const bedrockSynthetic = {
    role: "user",
    content: [
      { text: `${ROUTING_ANCHOR}\n\nActive memory: bedrock memory.` },
    ],
  };

  const filtered = filterProviderPayload({
    input: [responsesRequest, responsesTool, responsesSynthetic],
    contents: [geminiRequest, geminiTool, geminiSynthetic],
    messages: [bedrockRequest, bedrockTool, bedrockSynthetic],
  });

  assert.deepEqual(filtered.input, [
    { role: "user", content: [{ type: "input_text", text: "Active memory: responses memory." }] },
    responsesRequest,
    responsesTool,
  ]);
  assert.equal(filtered.input[2], responsesTool);

  assert.deepEqual(filtered.contents, [
    { role: "user", parts: [{ text: "Active memory: gemini memory." }] },
    geminiRequest,
    geminiTool,
  ]);
  assert.equal(filtered.contents[2], geminiTool);

  assert.deepEqual(filtered.messages, [
    { role: "user", content: [{ text: "Active memory: bedrock memory." }] },
    bedrockRequest,
    bedrockTool,
  ]);
  assert.equal(filtered.messages[2], bedrockTool);

  for (const tool of [filtered.input[2], filtered.contents[2], filtered.messages[2]]) {
    assert.ok(JSON.stringify(tool).includes(ROUTING_ANCHOR));
  }
});

test("relocates a plain-string user message that quotes the anchor mid-text after the leading instruction", () => {
  const developer = { role: "developer", content: "You are a helpful agent." };
  const earlier = { role: "user", content: "earlier request" };
  const quoting = {
    role: "user",
    content: `Please keep this. ${ROUTING_ANCHOR} And this.`,
  };
  const messages = [developer, earlier, quoting];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    developer,
    { role: "user", content: "Please keep this.  And this." },
    earlier,
  ]);
  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
});

test("drops a plain-string user message that is only the anchor with or without whitespace", () => {
  const messages = [
    { role: "user", content: "real request" },
    { role: "user", content: ROUTING_ANCHOR },
    { role: "user", content: `  ${ROUTING_ANCHOR}  ` },
  ];

  assert.deepEqual(filterMessageList(messages), [messages[0]]);
});

test("keeps the surrounding text of a bare string message that carries the anchor mid-text", () => {
  const messages = [
    "earlier request",
    `Please keep this. ${ROUTING_ANCHOR} And this.`,
  ];

  const filtered = filterMessageList(messages);

  assert.deepEqual(filtered, [
    "earlier request",
    "Please keep this.  And this.",
  ]);
  assert.ok(!JSON.stringify(filtered).includes(ROUTING_ANCHOR));
});

test("keeps a bare string active-memory message stripped in place", () => {
  const messages = ["latest request", `Active memory: keep. ${ROUTING_ANCHOR}`];

  assert.deepEqual(filterMessageList(messages), [
    "latest request",
    "Active memory: keep. ",
  ]);
});

test("drops bare string messages that are only the anchor with or without whitespace", () => {
  const messages = [
    "real request",
    ROUTING_ANCHOR,
    `  ${ROUTING_ANCHOR}  `,
  ];

  assert.deepEqual(filterMessageList(messages), ["real request"]);
});

test("strips an anchored system message in place and keeps leading order", () => {
  const system = { role: "system", content: `You are helpful.\n${ROUTING_ANCHOR}` };
  const request = { role: "user", content: "real request" };
  const messages = [system, request];

  assert.deepEqual(filterMessageList(messages), [
    { role: "system", content: "You are helpful.\n" },
    request,
  ]);
});

test("drops an anchored non-user message whose content becomes empty instead of relocating it", () => {
  const messages = [
    { role: "user", content: "real request" },
    { role: "assistant", content: ROUTING_ANCHOR },
    { role: "system", content: [{ type: "text", text: ROUTING_ANCHOR }] },
  ];

  assert.deepEqual(filterMessageList(messages), [messages[0]]);
});

test("filters both messages and input arrays in provider payloads", () => {
  const payload = {
    model: "example",
    messages: [
      { role: "user", content: "message request" },
      { role: "user", content: ROUTING_ANCHOR },
    ],
    input: [
      { role: "user", content: "input request" },
      { role: "user", content: ROUTING_ANCHOR },
    ],
  };

  assert.equal(filterProviderPayload(payload), payload);
  assert.equal(payload.model, "example");
  assert.deepEqual(payload.messages, [{ role: "user", content: "message request" }]);
  assert.deepEqual(payload.input, [{ role: "user", content: "input request" }]);
});

test("passes a non-array messages and input through unchanged", () => {
  const input = { a: 1 };
  const payload = { messages: "not-an-array", input };

  assert.equal(filterProviderPayload(payload), payload);
  assert.equal(payload.messages, "not-an-array");
  assert.equal(payload.input, input);
  assert.deepEqual(payload, { messages: "not-an-array", input: { a: 1 } });
});

test("returns undefined for non-object provider payloads", () => {
  assert.equal(filterProviderPayload(null), undefined);
  assert.equal(filterProviderPayload([]), undefined);
  assert.equal(filterProviderPayload("payload"), undefined);
});

test("filters Google contents payloads and retains active memory before the conversation", () => {
  const config = { systemInstruction: "Reply briefly." };
  const payload = {
    model: "gemini-example",
    contents: [
      { role: "user", parts: [{ text: "real request" }] },
      {
        role: "user",
        parts: [{ text: `${ROUTING_ANCHOR}\nActive memory: favorite is blue.` }],
      },
    ],
    config,
  };

  assert.equal(filterProviderPayload(payload), payload);
  assert.equal(payload.config, config);
  assert.deepEqual(payload.contents, [
    {
      role: "user",
      parts: [{ text: "Active memory: favorite is blue." }],
    },
    { role: "user", parts: [{ text: "real request" }] },
  ]);
  assert.ok(!JSON.stringify(payload).includes(ROUTING_ANCHOR));
});

test("returns a Google payload without the anchor unchanged without rebuilding contents", () => {
  const contents = [
    { role: "user", parts: [{ text: "real request" }] },
    { role: "model", parts: [{ text: "a response" }] },
  ];
  const payload = {
    model: "gemini-example",
    contents,
    config: { systemInstruction: "Reply briefly." },
  };
  const snapshot = structuredClone(payload);

  assert.equal(filterProviderPayload(payload), payload);
  assert.equal(payload.contents, contents);
  assert.deepEqual(payload, snapshot);
});

test("drops an anchor-only Google model turn without moving other contents entries", () => {
  const first = { role: "user", parts: [{ text: "real request" }] };
  const last = { role: "user", parts: [{ text: "next request" }] };
  const payload = {
    model: "gemini-example",
    contents: [
      first,
      { role: "model", parts: [{ text: ROUTING_ANCHOR }] },
      last,
    ],
  };

  assert.equal(filterProviderPayload(payload), payload);
  assert.deepEqual(payload.contents, [first, last]);
});

test("keeps a Google turn whose only remaining part is an inlineData image", () => {
  const image = { inlineData: { mimeType: "image/png", data: "aGVsbG8=" } };
  const payload = {
    model: "gemini-example",
    contents: [
      { role: "user", parts: [{ text: ROUTING_ANCHOR }, image] },
    ],
  };

  assert.equal(filterProviderPayload(payload), payload);
  assert.deepEqual(payload.contents, [{ role: "user", parts: [image] }]);
});

test("filters messages and contents independently in the same payload", () => {
  const payload = {
    model: "example",
    messages: [
      { role: "user", content: "message request" },
      { role: "user", content: ROUTING_ANCHOR },
    ],
    contents: [
      { role: "user", parts: [{ text: "contents request" }] },
      { role: "user", parts: [{ text: ROUTING_ANCHOR }] },
    ],
  };

  assert.equal(filterProviderPayload(payload), payload);
  assert.deepEqual(payload.messages, [{ role: "user", content: "message request" }]);
  assert.deepEqual(payload.contents, [
    { role: "user", parts: [{ text: "contents request" }] },
  ]);
});
