export const ROUTING_ANCHOR =
  "context-mode active. Hierarchy: ctx_batch_execute > ctx_execute > ctx_execute_file > ctx_search. " +
  "Read/edit files → ctx_execute_file. Multi-command research → ctx_batch_execute. " +
  "Web pages → ctx_fetch_and_index then ctx_search. Index docs → ctx_index. " +
  "Stats → ctx_stats. Doctor → ctx_doctor. Upgrade → ctx_upgrade. Purge → ctx_purge.";

type JsonObject = Record<string, unknown>;

// Pi serializes the system prompt as `system`, or as `developer` for
// OpenAI-family reasoning models that support the developer role.
const INSTRUCTION_ROLES = new Set(["system", "developer"]);

// A recorded tool call's `arguments` (and a tool-result block's `input`) are
// replayed verbatim by the runtime, so they are history rather than the
// injected guidance: copy them through untouched instead of stripping them.
const RECORDED_TOOL_PAYLOAD_KEYS = new Set(["arguments", "input"]);

// The body of a replayed tool output is recorded history for the same reason,
// so it passes through untouched too, whichever wire shape the provider
// serializes it in: an OpenAI/Chat-style `tool` message (or the legacy
// `function` shape) carries the output in `content`; an Anthropic-style
// `tool_result` block carries it in `content` or `text`; an OpenAI Responses
// `function_call_output` or `custom_tool_call_output` item carries it in
// `output`; a Gemini `functionResponse` part carries it in its response; and a
// Bedrock Converse `toolResult` block carries it in its content blocks. Each
// payload can be a string or an array of parts.
const RECORDED_TOOL_OUTPUT_ROLES = new Set(["tool", "function"]);
const RECORDED_TOOL_OUTPUT_BLOCK_TYPES = new Set(["tool_result", "tool-result"]);
const RECORDED_TOOL_OUTPUT_BLOCK_KEYS = new Set(["content", "text"]);
const RECORDED_RESPONSES_OUTPUT_TYPES = new Set([
  "function_call_output",
  "custom_tool_call_output",
]);

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInstructionRole(role: unknown): boolean {
  return typeof role === "string" && INSTRUCTION_ROLES.has(role);
}

function isRecordedToolOutputBlock(value: JsonObject): boolean {
  return (
    typeof value.type === "string" &&
    RECORDED_TOOL_OUTPUT_BLOCK_TYPES.has(value.type)
  );
}

function isRecordedResponsesOutput(value: JsonObject): boolean {
  return (
    typeof value.type === "string" &&
    RECORDED_RESPONSES_OUTPUT_TYPES.has(value.type)
  );
}

function isRecordedToolOutputEntry(value: JsonObject): boolean {
  return (
    isRecordedToolOutputBlock(value) ||
    isRecordedResponsesOutput(value) ||
    isObject(value.functionResponse) ||
    isObject(value.toolResult)
  );
}

// Whether `key`'s payload of `value` is a recorded tool payload the runtime
// replays verbatim, so an anchor inside it is conversation data rather than the
// injected guidance. Detection has to agree with stripping: reporting an anchor
// that stripping leaves alone would classify a message as injected and relocate
// it without removing anything.
function isRecordedToolPayload(value: JsonObject, key: string): boolean {
  if (RECORDED_TOOL_PAYLOAD_KEYS.has(key)) return true;
  if (key === "content" && typeof value.role === "string") {
    return RECORDED_TOOL_OUTPUT_ROLES.has(value.role);
  }
  if (key === "output" && isRecordedResponsesOutput(value)) return true;
  if (isRecordedToolOutputBlock(value) && RECORDED_TOOL_OUTPUT_BLOCK_KEYS.has(key)) {
    return true;
  }
  if (key === "functionResponse" && isObject(value.functionResponse)) return true;
  if (key === "toolResult" && isObject(value.toolResult)) return true;
  return false;
}

// Splitting text at a part boundary is a client-side formatting choice rather
// than a different message, so the anchor also has to be found across adjacent
// text parts of one array. Only a part whose readable payload is a string
// counts: an image, a recorded tool result, or a nested message carrying its
// own `role` ends the run, so the anchor is never matched across a boundary.
function partText(entry: unknown): string | undefined {
  if (typeof entry === "string") return entry;
  if (!isObject(entry)) return undefined;
  // A recorded tool result's payload is copied through untouched, so it ends a
  // run instead of contributing text a split anchor could be cut out of.
  if (isRecordedToolOutputEntry(entry)) return undefined;
  if (typeof entry.text === "string") return entry.text;
  if (entry.type === "text" && typeof entry.content === "string") {
    return entry.content;
  }
  return undefined;
}

// Contiguous runs of text-bearing entries in one array level, as [start, end).
function partTextRuns(list: unknown[]): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  for (let index = 0; index < list.length; index += 1) {
    if (partText(list[index]) === undefined) {
      if (start !== -1) runs.push([start, index]);
      start = -1;
    } else if (start === -1) {
      start = index;
    }
  }
  if (start !== -1) runs.push([start, list.length]);
  return runs;
}

// The text of every entry of one run; each of them carries text by construction.
function runTexts(list: unknown[], start: number, end: number): string[] {
  const texts: string[] = [];
  for (let index = start; index < end; index += 1) {
    texts.push(partText(list[index]) as string);
  }
  return texts;
}

function entryAt(offsets: number[], position: number): number {
  let entry = 0;
  while (entry + 1 < offsets.length && offsets[entry + 1] <= position) {
    entry += 1;
  }
  return entry;
}

// `text`, which starts at `offset` in its run's joined text, without the
// characters of any of the joined-coordinate `ranges`. The ranges ascend and
// never overlap, so one forward walk cuts them all.
function cutRanges(
  text: string,
  offset: number,
  ranges: [number, number][],
): string {
  let result = "";
  let from = 0;
  for (const [start, end] of ranges) {
    const cutStart = Math.max(start - offset, 0);
    const cutEnd = Math.min(end - offset, text.length);
    if (cutEnd <= cutStart) continue;
    result += text.slice(from, cutStart);
    from = cutEnd;
  }
  return result + text.slice(from);
}

// The run's text per entry with exactly the characters of every anchor
// occurrence that spans an entry boundary removed, or undefined when no
// occurrence spans one. An occurrence inside a single entry has already gone
// through the string branch, so repeated anchors are handled there.
function stripRunSplitAnchors(
  list: unknown[],
  start: number,
  end: number,
): string[] | undefined {
  const texts = runTexts(list, start, end);
  const offsets: number[] = [];
  let joined = "";
  for (const text of texts) {
    offsets.push(joined.length);
    joined += text;
  }

  const spans: [number, number][] = [];
  for (
    let at = joined.indexOf(ROUTING_ANCHOR);
    at !== -1;
    at = joined.indexOf(ROUTING_ANCHOR, at + ROUTING_ANCHOR.length)
  ) {
    const to = at + ROUTING_ANCHOR.length;
    if (entryAt(offsets, at) !== entryAt(offsets, to - 1)) spans.push([at, to]);
  }
  if (spans.length === 0) return undefined;

  const kept = texts.map((text, entry) =>
    cutRanges(text, offsets[entry], spans),
  );
  // The string branch also drops whitespace left at the start of its text; drop
  // it at the start of the run so a split anchor leaves the same text behind.
  for (let entry = 0; entry < kept.length; entry += 1) {
    kept[entry] = kept[entry].replace(/^\s+/, "");
    if (kept[entry].length > 0) break;
  }
  return kept;
}

function withPartText(entry: unknown, text: string): unknown {
  if (typeof entry === "string") return text;
  const part = entry as JsonObject;
  if (typeof part.text === "string") return { ...part, text };
  return { ...part, content: text };
}

// A copy of `list` with every boundary-spanning anchor removed across its text
// entries, or `list` itself when no occurrence spans a boundary.
function stripSplitAnchors(list: unknown[]): unknown[] {
  let result: unknown[] | undefined;
  for (const [start, end] of partTextRuns(list)) {
    if (end - start < 2) continue;
    const texts = stripRunSplitAnchors(list, start, end);
    if (!texts) continue;
    result ??= [...list];
    for (let index = start; index < end; index += 1) {
      result[index] = withPartText(list[index], texts[index - start]);
    }
  }
  return result ?? list;
}

function hasRoutingAnchor(value: unknown): boolean {
  if (typeof value === "string") return value.includes(ROUTING_ANCHOR);
  if (Array.isArray(value)) {
    return (
      value.some(hasRoutingAnchor) ||
      partTextRuns(value).some(([start, end]) => {
        if (end - start < 2) return false;
        return runTexts(value, start, end).join("").includes(ROUTING_ANCHOR);
      })
    );
  }
  if (isObject(value)) {
    return Object.entries(value).some(
      ([key, entry]) => !isRecordedToolPayload(value, key) && hasRoutingAnchor(entry),
    );
  }
  return false;
}

function stripRoutingAnchor(
  value: unknown,
  pruneEmptyContentParts = false,
): unknown {
  if (typeof value === "string") {
    if (!value.includes(ROUTING_ANCHOR)) return value;
    return value.replaceAll(ROUTING_ANCHOR, "").replace(/^\s+/, "");
  }
  if (Array.isArray(value)) {
    const cleaned = value.map((entry) =>
      stripRoutingAnchor(entry, pruneEmptyContentParts && Array.isArray(entry)),
    );
    // A client can also split the anchor across adjacent text parts, so strip it
    // from each contiguous run of text parts once every part's own anchor is
    // gone; what a run keeps is then what the same text keeps in a single part.
    return stripSplitAnchors(cleaned).flatMap((entry, index) =>
      pruneEmptyContentParts && hasContent(value[index]) && !hasContent(entry)
        ? []
        : [entry],
    );
  }
  if (!isObject(value)) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      isRecordedToolPayload(value, key)
        ? entry
        : stripRoutingAnchor(entry, key === "content" || key === "parts"),
    ]),
  );
}

function hasContent(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.some(hasContent);
  if (!isObject(value)) return false;
  if ("text" in value) return hasContent(value.text);
  if ("content" in value) return hasContent(value.content);
  if ("parts" in value) return hasContent(value.parts);
  return false;
}

// A non-text part (an image, or any part whose own payload the stripper did
// not remove) still gives the model something to read, so it keeps the
// message on its own even when no text part has content.
function isNonTextPart(part: unknown): boolean {
  return isObject(part) && part.type !== "text" && typeof part.text !== "string";
}

export function filterMessageList(messages: unknown[]): unknown[] {
  if (!messages.some(hasRoutingAnchor)) return messages;

  const injected: unknown[] = [];
  const original: unknown[] = [];

  for (const message of messages) {
    if (!hasRoutingAnchor(message)) {
      original.push(message);
      continue;
    }

    const cleaned = stripRoutingAnchor(message);
    const retained =
      typeof cleaned === "string"
        ? hasContent(cleaned)
        : isObject(cleaned) &&
          (hasContent(cleaned.content) ||
            (Array.isArray(cleaned.content) &&
              cleaned.content.some(isNonTextPart)) ||
            hasContent(cleaned.parts) ||
            (Array.isArray(cleaned.parts) &&
              cleaned.parts.some(isNonTextPart)));

    // A message whose content becomes empty after stripping, or whose only
    // remaining parts are text parts with empty or whitespace-only text, is
    // dropped on every role.
    if (!retained) continue;

    // context-mode appends its synthetic routing message as a user message at
    // the end of the payload, so only user-role messages need the
    // move-before-the-conversation treatment. Any other role is stripped in
    // place and keeps its index, so a cleaned assistant (or Google `model`)
    // turn cannot jump ahead of the prompts it answered.
    if (isObject(cleaned) && cleaned.role === "user") injected.push(cleaned);
    else original.push(cleaned);
  }

  // Keep any active-memory payload from the synthetic user message, but move it
  // after any leading instruction messages (the system prompt stays first, in
  // whichever instruction role Pi serialized it) and before the conversation so
  // it cannot supersede the newest user request.
  const firstConversationIndex = original.findIndex(
    (message) => !isObject(message) || !isInstructionRole(message.role),
  );
  const insertAt =
    firstConversationIndex === -1 ? original.length : firstConversationIndex;

  const filtered = [...original];
  filtered.splice(insertAt, 0, ...injected);
  return filtered;
}

export function filterProviderPayload(payload: unknown): unknown | undefined {
  if (!isObject(payload)) return undefined;

  // Pi serializes the conversation as `messages` (OpenAI/Chat), `input`
  // (Responses), or `contents` (Google Gemini/Vertex, with `parts` turns).
  for (const key of ["messages", "input", "contents"] as const) {
    const messages = payload[key];
    if (Array.isArray(messages)) payload[key] = filterMessageList(messages);
  }

  return payload;
}
