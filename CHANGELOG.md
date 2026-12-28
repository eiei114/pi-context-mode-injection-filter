# Changelog

## [0.1.26] - 2026-12-29

### Changed

- Dependabot: build(deps-dev): bump typescript from 7.0.2 to 7.1.2 (#81).

### Fixed

- Leave a replayed tool output intact when it quotes the routing anchor: the `content` of a `tool` message (or the legacy `function` shape), the `content` or `text` of a `tool_result` or `tool-result` block, a Responses `function_call_output` or `custom_tool_call_output` item's `output`, a Gemini `functionResponse` part's recorded response, and a Bedrock Converse `toolResult` block's recorded content, in string or array form, now pass through unchanged instead of being edited, relocated or dropping the message, and an anchor that appears only inside one of those payloads no longer marks the message as injected.

## [0.1.25] - 2026-12-22

### Changed

- Dependabot: build(deps-dev): bump @types/node from 26.6.11 to 26.6.12 (#80).

## [0.1.24] - Unreleased

### Changed

- Pin development and smoke verification to Pi SDK 1.10.0 (all four `@earendil-works/pi-*` packages together) while preserving the published wildcard peer range.

## [0.1.23] - Unreleased

### Documentation

- Correct the README compatibility note for a message that quotes the routing anchor mid-text: an object message with role `user` is relocated before the conversation, while a bare string message is stripped in place and keeps its position.

## [0.1.22] - Unreleased

### Fixed

- Strip the routing anchor when a client splits it across adjacent text parts of one message, so the guidance no longer survives in the provider payload as the newest user content; the match still stops at a non-text part such as an image or a recorded tool result and never joins two messages.

## [0.1.21] - Unreleased

### Fixed

- Copy a message's recorded tool-call `arguments` (and a tool-result block's `input`) through unchanged instead of stripping the routing anchor inside them, so a replayed tool call keeps the exact arguments Pi recorded.

## [0.1.20] - Unreleased

### Fixed

- Filter Google-style `contents` payloads so the routing anchor is removed on `google-generative-ai` and `google-vertex` requests; a turn's `parts` array counts as readable content, so retained active memory is relocated instead of dropped and a surviving non-text part such as an `inlineData` image keeps the turn.

## [0.1.19] - Unreleased

### Fixed

- Keep the surrounding text of a plain-string message that carries the routing anchor mid-text instead of dropping the whole message; a string left empty or whitespace-only after stripping is still dropped.

## [0.1.18] - Unreleased

### Fixed

- Drop a synthetic message whose retained content parts are all empty or whitespace-only text instead of relocating it before the conversation; a surviving non-text part such as an image still keeps the message.

## [0.1.17] - Unreleased

### Changed

- Pin development and smoke verification to Pi SDK 1.7.0 while preserving the published wildcard peer range.

## [0.1.16] - Unreleased

### Changed

- Pin development and smoke verification to Pi SDK 1.6.1 while preserving the published wildcard peer range.

## [0.1.15] - Unreleased

### Fixed

- Keep retained active memory after leading instruction messages in any role Pi serializes the system prompt with (`system` or `developer`), so a developer-role instruction block is no longer preceded by the synthetic memory message.

## [0.1.14] - Unreleased

### Fixed

- Strip the routing anchor in place for non-`user` roles so an anchored `assistant` or `system` message keeps its original index; only `user`-role anchored messages are still relocated before the conversation, and a message emptied by stripping is dropped on every role.

## [0.1.13] - Unreleased

### Changed

- Pin development and smoke verification to Pi SDK 1.6.0 while preserving the published wildcard peer range.

## [0.1.12] - Unreleased

### Fixed

- Preserve leading whitespace in retained text that does not contain the routing anchor.

## [0.1.11] - Unreleased

### Documentation

- Clarify where retained active memory appears in provider payloads.

## [0.1.10] - 2026-11-20

### Fixed

- Remove content parts emptied by routing-anchor stripping and drop messages whose content becomes empty.

## [0.1.9] - 2026-11-18

### Fixed

- Keep retained active-memory context after leading system messages and strip all repeated routing anchors.

## [0.1.8] - 2026-11-07

### Changed

- Pin development and smoke verification to Pi SDK 1.5.0 while preserving the published wildcard peer range.

## [0.1.7] - 2026-10-16

### Changed

- Pin development and smoke verification to Pi SDK 1.2.0 while preserving the published wildcard peer range.

## 0.1.4 - 2026-09-27

- chore: periodic patch bump after 7+ days without npm publish

All notable changes to this project are documented here.

This project follows semantic versioning.

## [0.1.5] - 2026-09-30

### Changed

- Update `@earendil-works/pi-*` dependencies to `0.99.1`.

## [0.1.6] - 2026-10-12

### Changed

- Pin the development Pi SDK to 1.1.0 while preserving the published wildcard peer range.
- Run an isolated Pi process smoke for provider-payload filtering in CI.
- Include published Pi SDK smoke evidence in the patch release and require version bumps for packaged documentation changes.
- Write smoke reports to a temporary directory by default; update the committed report only with `--write-report`.

## [0.1.3] - 2026-09-12

### Changed

- Bump dev dependencies: `@earendil-works/pi-coding-agent`, `@types/node`, and `typescript`.

## [0.1.2] - 2026-08-04

### Changed

- Bump package version for the Discord release webhook verification.

## [0.1.1] - 2026-07-21

### Changed

- Publish the missed patch release after reconciling the npm account inventory with the managed project registry.

## [0.1.0] - 2026-07-15

### Added

- Provider payload filter for context-mode's known synthetic routing message.
- Retention and reordering of non-empty active-memory content.
- Support for `messages` and `input` provider payload arrays.
- TypeScript checks, regression tests, pack validation, and npm Trusted Publishing workflows.
