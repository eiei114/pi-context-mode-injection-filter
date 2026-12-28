# pi-context-mode-injection-filter

[![Join dotfield.xyz on Discord](https://img.shields.io/badge/Join%20dotfield.xyz%20on%20Discord-5865F2?logo=discord&logoColor=white)](https://discord.gg/4945dXZVW5)

[![CI](https://github.com/eiei114/pi-context-mode-injection-filter/actions/workflows/ci.yml/badge.svg)](https://github.com/eiei114/pi-context-mode-injection-filter/actions/workflows/ci.yml)
[![Publish](https://github.com/eiei114/pi-context-mode-injection-filter/actions/workflows/publish.yml/badge.svg)](https://github.com/eiei114/pi-context-mode-injection-filter/actions/workflows/publish.yml)
[![npm version](https://img.shields.io/npm/v/pi-context-mode-injection-filter.svg)](https://www.npmjs.com/package/pi-context-mode-injection-filter)
[![npm downloads](https://img.shields.io/npm/dm/pi-context-mode-injection-filter.svg)](https://www.npmjs.com/package/pi-context-mode-injection-filter)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Pi package](https://img.shields.io/badge/pi-package-purple.svg)](https://pi.dev/packages)
[![Trusted Publishing](https://img.shields.io/badge/npm-Trusted%20Publishing-blue.svg)](docs/release.md)

> Keep context-mode's synthetic routing guidance from becoming the newest user request sent to a model.

## What this is

`pi-context-mode-injection-filter` is a small Pi extension for projects that use
[`context-mode`](https://www.npmjs.com/package/context-mode). It intercepts the
serialized provider payload immediately before each model request.

When context-mode appends its known synthetic routing message after the real
prompt, this extension removes the routing anchor. Only a `user`-role message is
relocated: if that synthetic message also contains active-memory content, the
extension keeps it after the consecutive leading instruction messages and before
the rest of the original messages. Instruction messages are the ones Pi
serializes the system prompt with: `system`, or `developer` for OpenAI-family
reasoning models. If no original instruction message leads the array, the
retained memory goes at the start. An anchored `assistant` or `system` message
is stripped in place and keeps its index, so a cleaned turn cannot be reordered.

For example, `[routing guidance]` stands in for the exact routing anchor:

```text
Before                             | After
system: Reply briefly.             | system: Reply briefly.
user: List some colors.            | user: Active memory: favorite is blue.
assistant: Blue and green.         | user: List some colors.
user: Which one is my favorite?    | assistant: Blue and green.
user: [routing guidance]           | user: Which one is my favorite?
      Active memory: favorite is blue.
```

## Features

- Processes `messages`, `input`, and `contents` arrays independently when
  present; it never merges them. `contents` is the Google shape Pi serializes
  for `google-generative-ai` and `google-vertex`, whose turns carry `parts`.
- Removes the exact context-mode routing anchor recursively, except inside the
  payloads the runtime replays verbatim, which therefore pass through unchanged:
  a message's recorded tool-call `arguments`, a tool-result block's `input`, the
  `content` of a replayed tool output message (role `tool`, or the legacy
  `function` shape), a `tool_result` or `tool-result` block's own `content` or
  `text`, a Responses `function_call_output` or `custom_tool_call_output` item's
  `output`, a Gemini `functionResponse` part's recorded response, and a Bedrock
  Converse `toolResult` block's recorded content, whether that payload is a
  string or an array of parts.
- Removes the anchor when a client split it across adjacent text parts of one
  message, keeping the text around it in place; only a contiguous run of text
  parts counts, so a non-text part such as an image or a recorded tool result
  ends the run and is never joined across.
- Keeps non-empty active-memory content from the synthetic message and moves it
  after the leading instruction messages (`system` or `developer`) and before the
  conversation, which only applies to `user`-role messages.
- Strips an anchored `assistant` or `system` message in place, preserving its
  position in the conversation.
- Drops a message left with nothing readable after stripping, on every role:
  an emptied content array, or only text parts whose text is empty or
  whitespace. A surviving non-text part, such as an image, keeps the message.
- Adds no runtime dependencies and performs no file or network I/O.

## Install

Global:

```bash
pi install npm:pi-context-mode-injection-filter
```

Project-local:

```bash
pi install npm:pi-context-mode-injection-filter -l
```

Try without installing:

```bash
pi -e npm:pi-context-mode-injection-filter
```

## Quick start

Install this package alongside context-mode, then restart Pi or run `/reload`.
No command or configuration is required. The extension runs on every provider
request through Pi's `before_provider_request` event.

## Compatibility

This is an intentionally narrow compatibility shim, not a general payload
sanitizer. It recognizes the exact context-mode routing anchor exported in
`lib/filter-provider-payload.ts`. If context-mode changes that text, this package
may need a matching update. Any message carrying that full anchor is treated as
synthetic, including one whose anchor a client split across adjacent text parts,
so do not use this package when preserving a verbatim copy of the anchor in model
input is required. A replayed tool output is the exception: its body is recorded
history, so it keeps the anchor it quoted. Only the exact-anchor match is used, so
this limitation is unchanged for any message that quotes the anchor mid-text. What
happens to that message depends on its shape: an object message with role `user` is
relocated before the conversation and keeps the text around the anchor, while a
bare string message (a plain string in the array, with no role of its own) is
stripped in place and keeps its position.

## Package contents

| Path | Purpose |
|---|---|
| `extensions/index.ts` | Registers the provider-request hook. |
| `lib/filter-provider-payload.ts` | Detects, strips, retains, and reorders payload messages. |
| `docs/release.md` | Trusted Publishing setup and release flow. |

## Development

```bash
npm install
npm run ci
pi -e .
```

`npm run ci` runs TypeScript checks, tests, `npm pack --dry-run`, and the
workflow token guard.

## Release

Releases use npm Trusted Publishing through GitHub Actions. Long-lived npm
tokens are not used. See [`docs/release.md`](docs/release.md).

## Security

Pi packages execute with local user permissions. This extension only transforms
the in-memory provider payload; it does not execute commands, read files, or send
additional network requests. Review source before installation.

See [`SECURITY.md`](SECURITY.md) for vulnerability reporting.

## Links

- npm: https://www.npmjs.com/package/pi-context-mode-injection-filter
- GitHub: https://github.com/eiei114/pi-context-mode-injection-filter
- Issues: https://github.com/eiei114/pi-context-mode-injection-filter/issues

## License

MIT
