# Does Freehand + gpt-6.2-astra send its reasoning back? (smoke trial ci-wait-fx-0, 2026-12-07)

Native Freehand with gpt-6.2-astra wrote about twice the output per call of Codex with the same model. To rule out lost reasoning (a model re-reasoning from scratch each turn), one unscored trial ran through a copy of `proxy.ts` that also logged, per request, how many earlier assistant messages carried `reasoning_details`, and, per response, whether it returned reasoning and how many reasoning tokens it billed. The trial passed; it is excluded from all results (trial 0).

Requests (one line per model call, in order):

```jsonl
{"assistant":0,"with_reasoning_details":0,"kinds":[],"reasoning":{"effort":"high"}}
{"assistant":1,"with_reasoning_details":0,"kinds":[],"reasoning":{"effort":"high"}}
{"assistant":2,"with_reasoning_details":1,"kinds":["reasoning.summary","reasoning.encrypted"],"reasoning":{"effort":"high"}}
{"assistant":3,"with_reasoning_details":2,"kinds":["reasoning.summary","reasoning.encrypted"],"reasoning":{"effort":"high"}}
{"assistant":4,"with_reasoning_details":3,"kinds":["reasoning.summary","reasoning.encrypted"],"reasoning":{"effort":"high"}}
{"assistant":5,"with_reasoning_details":3,"kinds":["reasoning.summary","reasoning.encrypted"],"reasoning":{"effort":"high"}}
{"assistant":6,"with_reasoning_details":3,"kinds":["reasoning.summary","reasoning.encrypted"],"reasoning":{"effort":"high"}}
{"assistant":7,"with_reasoning_details":4,"kinds":["reasoning.summary","reasoning.encrypted"],"reasoning":{"effort":"high"}}
```

Responses (same order): `rd` = response contained `reasoning_details`, `rtok` = reasoning tokens billed.

```jsonl
{"rd":false,"encrypted":false,"summary":false,"rtok":0}
{"rd":true,"encrypted":true,"summary":true,"rtok":73}
{"rd":true,"encrypted":true,"summary":false,"rtok":725}
{"rd":true,"encrypted":true,"summary":false,"rtok":149}
{"rd":false,"encrypted":false,"summary":false,"rtok":0}
{"rd":false,"encrypted":false,"summary":false,"rtok":0}
{"rd":true,"encrypted":true,"summary":true,"rtok":845}
{"rd":false,"encrypted":false,"summary":false,"rtok":0}
```

Reading: every response that reasoned was sent back, encrypted, on every later request (the count of assistant messages with reasoning grows by one after each reasoning response: 1, 2, 3, 3, 3, 4). Reasoning was 1,792 of the trial's 3,862 output tokens, so most of the output was visible text and tool calls. The cause of the larger output is not isolated.

The logging proxy was a temporary copy of `proxy.ts` with two `appendFileSync` lines added; it and its two log files were deleted after the trial, and the lines above are copied from the session output where they were printed. The trial's usage line is in `results.jsonl` (`ci-wait-fx-0`), and its calls are in `fh-calls.jsonl`.
