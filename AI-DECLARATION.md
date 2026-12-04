---
version: "0.1.2"
level: auto
processes:
  design: copilot
  implementation: auto
  testing: auto
  documentation: auto
components:
  src: auto
  test: auto
  docs: auto
  README.md: auto
---

This format is based on [AI-DECLARATION.md](https://ai-declaration.md/en/0.1.2).

## Notes

- Everything in this package was written by Claude, an AI coding agent, as part of solution-planner's review page and then moved here. The author directed its design and has used the page on real plans, but has not read the code or the documents.
- Every commit is authored by Claude.
- What checks exist: a few tests of its own against a stub adapter, the solution planner's automated tests (about 390), which run this server against a real plan, and a check in Chrome that the planner's review page behaves the same after the move.
- What doesn't: no human code review and no security audit. The server is meant for local use and has not been tested on Firefox, Safari or a real phone.
