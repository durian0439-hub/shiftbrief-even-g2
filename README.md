# ShiftBrief

ShiftBrief presents the current instruction in a fictional shift handover on the Even G2 simulator. In the example, a 09:00 update explicitly replaces an 08:00 batch rerun: check two missing records and hold the rerun. A tap records that the incoming worker acknowledged the instruction; it does not mark the task as complete. Conflicting, missing or outdated evidence holds judgment and prevents a new acknowledgment.

The proposed competition track is **04 · AI Assistants & Work**. The default demo uses synthetic local data. An optional Notion adapter supports a separately configured test page; no credentials or page identifiers are included in this repository.

## What has been tested

- The synthetic local scenario was exercised in the official Even Hub simulator at 576 × 288. It displayed the current handover, recorded a current-card acknowledgment, and refused a separate local stale/conflicting-card test. Tests cover duplicate taps, lost responses and retries, conflicts and missing evidence.
- In a separate previously authorized live Notion test using a fictional handover page, the simulator read the 09:00 v2 instruction. One current-card tap saved one acknowledgment at 11:54:52 KST. An independent Notion read found one acknowledgment; after a second tap, a fresh read still found one.
- A **separate API request**, not a simulator tap against the live Notion page, rejected an old revision with HTTP 409. A fresh Notion read still showed one acknowledgment.
- The live test used an isolated test copy: 15 code, configuration and test files matched this candidate byte for byte. Its synthetic local fixture was absent in that test copy. The README and intentionally empty `.env.example` also differ. This comparison does not establish identical runtime configuration or prove every behavior in the candidate.
- The adapter also has fake HTTP-server tests, including write rejection and a lost response after a successful write. These do not establish cross-process transactional guarantees or production concurrency safety.

The Notion test evidence consists of simulator screenshots and recorded readback results, not a live Notion screen recording. Physical G2 hardware, production operation and speech input have not been verified. Do not clear the reconciliation journal to retry a write whose result is uncertain.

## Run the synthetic demo

With Node.js 20 or later:

```sh
npm ci
npm run build
npm run dev
```

Open `http://127.0.0.1:5273/` for synthetic scenario controls. In a second terminal run `npm run simulate`. The Even Hub simulator displays the glasses HUD; the regular browser control page is not the glasses display. Tap the current card to acknowledge it. To exercise refusal, reset the synthetic store, display the current card, switch the source to conflict without refreshing, then tap the old card. No new acknowledgment should be recorded.

## Tests

With the development server running, `npm test` exercises the synthetic demo through its application entry point. Stop that server before `npm run test:notion`; this starts a fake Notion HTTP server and does not require real credentials. `node test/hud-fake.test.mjs` exercises a simulated write failure in the official simulator and requires a graphical simulator session and free local ports 4274, 5273 and 9899.

## Optional test-page adapter

The adapter is off by default. It recognizes the process environment variables `SHIFTBRIEF_MODE`, `SHIFTBRIEF_NOTION_TEST_PAGE`, `SHIFTBRIEF_NOTION_TOKEN` and `SHIFTBRIEF_ENABLE_WRITES`. The server does not automatically load `.env.example`; that file is intentionally empty. A live test requires separately authorized access to a dedicated test page. Never commit real tokens or page identifiers. Keep the unauthenticated development endpoints on a trusted loopback-only machine.

## Project history and attribution

The project owner confirms that the idea was discussed before the hackathon, with no prototype work at that stage. GlanceMemory prototype work is documented on 25 November 2026, during build week, and was developed into ShiftBrief during the same build week. ShiftBrief reuses or adapts GlanceMemory's development setup and Even G2 bridge initialization, and uses a similar Notion child-block pagination approach. The current Notion append implementation is not represented as a copy of GlanceMemory. The available record does not establish the exact authorship or date of every line.

The package manifest contains a placeholder app ID. Dependency licenses are stated by the respective dependencies. No project-wide license or ownership claim is asserted here.
