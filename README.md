# VerifiStream — evidence-based fact checker

Semester project, September–December 2026. **Milestones 1–10:** uploaded video,
audio extraction, timestamped transcription, experimental English claim detection,
atomic decomposition, evidence retrieval, relationship mapping, source dependence
ranking, evidence-based statuses, and a separate experimental Evidence Confidence
score, and a Next.js dashboard. The score is uncalibrated and is not a probability
of truth. Use the dashboard at http://localhost:3000 or the API at http://localhost:8000/docs.

## Run with Docker (recommended)
Install Docker with Compose, then run from the repository root:

```sh
git clone https://github.com/jimmyhanh/VerifiStream-factchecker.git
cd VerifiStream-factchecker
git checkout main
docker compose up --build
```

Open **http://localhost:3000** for the dashboard.
The interactive API remains at http://localhost:8000/docs.
Health: http://localhost:8000/health.
Compose stores media in a named volume and binds the API to localhost.
To override limits, copy .env.example to .env and edit values before starting.
The Docker image includes FFmpeg and runs the API as a non-root user.

## Local development
Requires Python 3.11+ and FFmpeg/FFprobe on PATH.
On Ubuntu/Debian: `sudo apt-get update && sudo apt-get install -y ffmpeg`.
On macOS with Homebrew: `brew install ffmpeg`.
On Windows, install FFmpeg and add its bin directory to PATH; check both
`ffmpeg -version` and `ffprobe -version` before starting Python.

From the repository root:
```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -e './backend[dev,transcription]'
python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --log-config backend/logging.json
```

Windows PowerShell activation: `.venv\Scripts\Activate.ps1`.
Environment settings are read from the process. Local Python does **not**
automatically load .env. Example: `export MAX_VIDEO_BYTES=52428800` in
bash or `$env:MAX_VIDEO_BYTES="52428800"` in PowerShell.
Default storage is relative to the working directory: run from the repository root.

## API examples
```sh
curl http://localhost:8000/health
curl -F "file=@sample.mp4;type=video/mp4" http://localhost:8000/videos
curl http://localhost:8000/videos/REPLACE_WITH_RETURNED_UUID
```
On Windows PowerShell use `curl.exe` for these examples.

POST /videos receives one multipart field named `file`.
Allowed containers: MP4, MOV, WebM, MKV. Default maximum: 500 MiB and
1800 seconds (30 minutes); the file must contain both video and audio.
application/octet-stream is accepted for supported extensions, but FFprobe
still validates the actual container/streams.

The dashboard uses `POST /videos?background=true`. Once the server has saved and
validated the upload, it queues FFmpeg and returns **202** with a video ID and
`status: queued`. You can now refresh or close the tab. Reopen the same video to
see **Queued → Extracting audio → Audio ready for transcription**. Keep Docker
running. A video without audio is rejected during validation. Queued jobs resume
after restart; an interrupted extraction can be retried from Background processing.
A full queue (429) or unavailable worker (503) rejects the background upload.

To try it in PowerShell:

```powershell
curl.exe -F "file=@sample.mp4;type=video/mp4" "http://localhost:8000/videos?background=true"
```

Use the returned ID with `GET /videos/{video_id}` for audio readiness or
`GET /videos/{video_id}/jobs` for extraction history.

Without `background=true`, POST waits for extraction and returns HTTP 201:
```json
{
  "id": " UUID ",
  "status": "completed",
  "original_filename": "sample.mp4",
  "size_bytes": 12345,
  "sha256": "...",
  "created_at": "...",
  "updated_at": "...",
  "duration_seconds": 1.0,
  "extraction": {
    "adapter_version": "ffmpeg-wav-v1",
    "ffmpeg_version": "ffmpeg version ...",
    "sample_rate": 16000,
    "channels": 1,
    "codec": "pcm_s16le"
  },
  "error_code": null,
  "error_message": null
}
```
The illustrative UUID/timestamps/hash above are placeholders.
A valid upload whose extraction fails also returns 201, with status `failed`
and a safe error_code/error_message. Callers must inspect `status`.
GET /videos/{id} reads persisted processing/completed/failed state.
No audio download endpoint is included; output is stored locally as
`storage/{uuid}/audio.wav`. Original media is `storage/{uuid}/original`.

Validation errors: 413 size limit, 415 unsupported type, 422 invalid media,
400 malformed/excess multipart fields. Lookup: 404 unknown UUID, 422 malformed UUID.
Probe timeout/tool absence: 504/503. Storage failures: 503.
Capacity is limited to two simultaneous uploads; excess requests receive
503 with Retry-After. The full request allows 64 KiB of multipart overhead
in addition to the configured file limit. Error responses use detail.code
and detail.message for application errors; framework validation errors have
FastAPI/Starlette's standard detail shape.
Health is liveness only, not a check of FFmpeg/storage readiness.

## Tests
```sh
cd backend
python -m pytest -q
```
Run from the activated environment after the editable install.
Unit/API tests use injected media adapters. Integration tests synthesize a
one-second video using FFmpeg, upload it through the API and inspect the WAV.
They also reject silent and fake videos. Integration tests skip if FFmpeg
or FFprobe is absent; CI explicitly installs both.
GitHub Actions runs the entire suite and starts a real Uvicorn server for
an HTTP health smoke test. See docs/progress.md for observed execution status.
A separate CI job builds Docker Compose and uploads a generated video through
the running container, verifying both FFmpeg availability and storage permissions.

## Layout
- backend/app/api: HTTP limits
- backend/app/videos: orchestration
- backend/app/media: FFprobe/FFmpeg adapter and protocol
- backend/app/storage: storage protocol and local adapter
- backend/app/database: repository protocol and JSON development adapter
- backend/app/models and shared: schemas, configuration and errors
- backend/tests: API, unit and integration tests
- docs: architecture, roadmap and progress
- evaluation: future evaluation contract
- storage: ignored local media

## Current limitations
Local development only: no authentication, user isolation, quotas or retention UI.
Use one Uvicorn process. Upload admission limits are process-local.
Synchronous extraction can outlast proxy timeouts; there is no durable queue,
retry or recovery. A process crash may leave processing records and orphan files.
Local metadata survives normal restarts, but is not a transactional database.
PostgreSQL is deferred behind the repository interface until persistent jobs
or multi-process operation are introduced.
Request pre-buffering and multipart parsing may use two temporary disk copies;
budget disk space for concurrent maximum-sized uploads. No upload idle timeout
is provided by the application; configure one at an ingress before public use.
FFmpeg has bounded wall time and output size, but this is not a hostile-media
sandbox. Run isolated workers with OS resource limits before accepting public
uploads. Only the first audio stream is extracted; no language/track selection.
Dependency ranges are bounded, not a fully locked reproducible environment yet.
No political-bias scoring and no verification based on model memory.

Next milestone: multi-source evidence retrieval.

## Milestone 2: timestamped transcription

After merging the Milestone 2 PR, update from the repository root:

```sh
git pull origin main
docker compose up --build
```

The existing media volume is reused. Do not run `docker compose down -v` if you
want to preserve uploads, transcripts and downloaded models.

Open http://localhost:8000/docs. Use an existing **actual video UUID** returned
by POST /videos, not the documentation's Example Value.

1. Expand **POST /videos/{video_id}/transcriptions**, click Try it out.
2. Enter the video UUID and use request body `{"language":"en"}` for English,
   `{"language":"vi"}` for Vietnamese, or `{}` to auto-detect the language.
3. Execute and wait. First use downloads the model; later requests reuse it.
4. HTTP 201 means a run was created. Check `status`: `completed` or `failed`.
5. Read `text` and `result.segments`, each with `id`, `start`, `end`, `text`.
   Times are seconds relative to the extracted audio/video timeline; segment
   IDs are local to that run. These are estimated ASR timestamps, not forced alignment.
6. GET /videos/{video_id}/transcript retrieves the latest **successful** run.
   GET /videos/{video_id}/transcriptions lists all attempts, newest first.
   GET /videos/{video_id}/transcriptions/{run_id} retrieves a specific attempt.

PowerShell example (replace YOUR_VIDEO_UUID):

```powershell
$videoId = "YOUR_VIDEO_UUID"
Invoke-RestMethod -Method Post -Uri "http://localhost:8000/videos/$videoId/transcriptions" -ContentType "application/json" -Body '{"language":"en"}'
Invoke-RestMethod -Uri "http://localhost:8000/videos/$videoId/transcript"
```

An example segment shape (illustrative, not a result):
```json
{"id": 0, "start": 0.5, "end": 3.2, "text": "This is a sample sentence."}
```

### Local model and configuration
Default: Faster Whisper 1.2.1, multilingual **base**, CPU, int8, four threads.
No API key or external transcription API is used. Model files are downloaded
from Hugging Face; audio stays inside your local process/container.
The first run needs internet and additional disk/RAM. CPU speed varies; start
with a short speech clip. No real-time speed guarantee.

Set values in .env for Compose, then recreate with `docker compose up --build`:
- TRANSCRIPTION_MODEL: tiny, base (default), or small. Larger models generally
  cost more processing time and memory; validate accuracy on your own clips.
- TRANSCRIPTION_MODEL_REVISION: main by default; use a model commit SHA to pin it.
  An existing cached main snapshot is reused, including offline; change to an
  explicit revision to upgrade reproducibly. Each result records its resolved SHA.
- TRANSCRIPTION_TIMEOUT_SECONDS: 1800 including model loading and inference.
- TRANSCRIPTION_THREADS: 4 by default.
- MODEL_CACHE: local Python path; Compose fixes this at /srv/storage/models.

Local Python needs `python -m pip install -e './backend[dev,transcription]'`.
PyAV is pinned to 16.1.0 because 18.1.0 crashed during import in the authoring
runtime. Normal API and unit tests do not import the native speech engine.

### Errors and limits
- 404: unknown video or no successful transcript yet.
- 409: extraction incomplete, or missing/invalid WAV.
- 422: malformed request, invalid UUID/language format or unknown JSON fields.
- 503 transcription_busy: another transcription is running; retry after it ends.
- HTTP 201 with status failed: inspect error_code and error_message. Common codes
  are model_unavailable, unsupported_language, transcription_timeout,
  provider_unavailable, invalid_transcript and transcription_failed.

Only one transcription runs per API process. POST waits for completion;
GET/health remain available. The provider runs in a subprocess that is killed
on timeout. There is no durable job queue or restart recovery yet. Reload/crash
may leave a processing record; a new POST creates a separate attempt.
Every attempt lives at storage/{video_id}/transcriptions/{run_id}.json.
Retries preserve old results. Empty detected speech produces a completed empty
transcript. ASR can mishear names, numbers, or speech and can hallucinate;
transcripts are not verified claims and have no Evidence Confidence score.
No diarization, word timestamps, translation, or frontend is added in M2.

### Real model smoke test
The normal suite can run without model downloads. To run the optional real-model
API test, download the short JFK fixture supplied by whisper.cpp:

```sh
curl -L --fail -o /tmp/jfk.wav https://raw.githubusercontent.com/ggerganov/whisper.cpp/master/samples/jfk.wav
ASR_TEST_AUDIO=/tmp/jfk.wav python -m pytest backend/tests -q
```

PowerShell: save the WAV to a local path, set `$env:ASR_TEST_AUDIO` to that path,
then run `python -m pytest backend/tests -q`.
CI enables this test and also transcribes spoken video through the built Docker
container. It checks an expected keyword, timestamps and silence behavior; this
is a smoke test, **not** an accuracy benchmark. See docs/progress.md for results.
Upstream provider documentation: https://github.com/SYSTRAN/faster-whisper.

## Milestone 3: check-worthy claim candidates

This is a **local English rule-based baseline**, not an LLM verifier. It detects
some numerical, causal and factual-event assertions and excludes obvious
questions/opinions/instructions/forecasts. It needs no extra dependency, model
or API key. It misses valid claims and can select non-claims. No factual verdict,
political-bias score, atomic decomposition or Evidence Confidence is produced.

After merging M3, run from your existing repository:

```powershell
git pull origin main
docker compose up --build
```

Keep the existing media volume (do not use `down -v`). Existing completed English
transcripts work without uploading or transcribing again.

At http://localhost:8000/docs:

1. Copy the **actual video UUID** from your upload response.
2. Execute **POST /videos/{video_id}/claim-extractions** with `{}`. This resolves
   the latest completed transcript once and records its exact run ID.
3. Check `status` in the 201 response. `completed` means extraction finished,
   not that any candidate is true. An empty `candidates` list is valid and does
   not establish that no factual assertions exist.
4. Inspect each candidate's `quote`, `segment_ids`, `start_seconds`, `end_seconds`,
   `signals`, `reason`, and `needs_context`. The context flag is heuristic.
5. **GET /videos/{video_id}/claims** returns the latest successful extraction.
   It may refer to an older transcript: inspect `transcript_run_id`. New
   transcriptions do not automatically trigger extraction.
6. **GET /videos/{video_id}/claim-extractions** lists all attempts.
   **GET /videos/{video_id}/claim-extractions/{run_id}** reads one attempt.

To target a specific transcript, use `{"transcript_run_id":"ACTUAL_TRANSCRIPT_RUN_UUID"}`.
The video's UUID, the transcript run's UUID, and the claim extraction run's UUID
are different identifiers. Swagger Example Values are not real records.

PowerShell (replace the placeholder):

```powershell
$videoId = "YOUR_ACTUAL_VIDEO_UUID"
Invoke-RestMethod -Method Post -Uri "http://localhost:8000/videos/$videoId/claim-extractions" -ContentType "application/json" -Body '{}'
Invoke-RestMethod -Uri "http://localhost:8000/videos/$videoId/claims"
```

### Exact source linkage and audit trail

Canonical transcript text is `' '.join(segment.text for segment in segments)`.
`char_start` and `char_end` are zero-based, half-open **Python Unicode character**
offsets into that text, not byte offsets or JavaScript UTF-16 indices. `quote`
is that exact slice. The service derives segment IDs and timestamps from the
source, rejecting out-of-range, overlapping, unordered or word-splitting spans.
Times cover entire intersecting ASR segments; they are not exact word timing.
Compound statements and repeated occurrences are intentionally preserved for M4.

Each attempt stores a full transcript-result snapshot, canonical JSON SHA-256,
source transcript run UUID, provider/rules version and parameters, pipeline
version, start/finish times and elapsed seconds. Model and prompt versions are
null because this provider uses neither. Terminal runs cannot be overwritten;
retries get new IDs. Records live in
`storage/{video_id}/claim-extractions/{run_id}.json` (inside the Docker volume
when using Compose). No raw quotes are written to processing logs.

### Errors and bounds

- 404: unknown video/run, no successful transcript, or no successful extraction.
- 409: explicitly selected transcript is incomplete or failed.
- 422: malformed request/UUID, extra fields, or non-English/unknown transcript
  language with nonempty speech (`unsupported_claim_language`). Empty silence
  transcripts may have unknown language and still produce an empty result.
- 413: canonical transcript exceeds `MAX_CLAIM_TRANSCRIPT_CHARS` (default 100000).
- 503: extraction capacity busy or storage failure.
- 201 with `status: failed`: inspect `invalid_claim_output` or
  `claim_extraction_failed`; a failed retry does not hide prior success.

Only one extraction runs per process and POST waits for it. The bundled rules
make no network calls; a future remote provider must add its own bounded timeout.
No durable queue/restart recovery or production multi-process coordination is
added. History endpoints return full snapshots without pagination; long-running
production use will need pagination, retention and database-backed storage.

### Evaluation baseline

```powershell
python -m pytest backend/tests -q
python evaluation/claims/evaluate.py
```

Run after the documented editable dev install. The dataset has 24 synthetic
examples (48 sentences), split into development and held-out cases. Exact-span
held-out precision is **90.0%**, recall **64.3%**, F1 **75.0%** (9 TP, 1 FP,
5 FN). Labels are authored fixtures, not independently annotated real video
examples. These are not general accuracy estimates. See
[evaluation/claims/README.md](evaluation/claims/README.md) and the raw error report.
A semantic provider and independently labeled real transcripts remain quality
improvements. M4 now adds conservative decomposition; see the following section.

## Milestone 4: atomic propositions

The local English decomposition baseline splits supported compounds and separates
supported **positive policy quantity** assertions into observed-outcome and causal
propositions. It uses no new dependencies, API key, model download, or web search.
It is deliberately conservative: unsupported grammar returns `needs_review`, not
an invented or silently simplified atomic assertion.

After merging M4, from the repository root:

```powershell
git pull origin main
docker compose up --build
```

Use an existing video with a successful M3 claim extraction. In
http://localhost:8000/docs:

1. POST `/videos/{video_id}/decompositions` with `{}` to use the latest successful
   claim extraction. Use the actual **video UUID**, not a transcript or run UUID.
2. Check run `status`. HTTP 201 creates an attempt; `status: failed` is a failure.
3. For completed runs, inspect `results`, `unresolved_count`, `proposition_count`.
   Each parent has `unchanged` (one supported clause), `decomposed` (multiple
   propositions), or `needs_review` (no atomic assertions, with review_reason).
   Completed processing does **not** mean all candidates were resolved.
4. GET `/videos/{video_id}/propositions` reads the latest completed decomposition,
   including unresolved parents. GET `/videos/{video_id}/decompositions` lists
   history; GET `/videos/{video_id}/decompositions/{run_id}` reads one attempt.

Optional request to select a particular extraction and subset of its candidates:

```json
{
  "claim_run_id": "ACTUAL_CLAIM_EXTRACTION_UUID",
  "candidate_ids": ["ACTUAL_CANDIDATE_UUID"]
}
```

Omit candidate_ids for all candidates (maximum 100 per run); an empty array or
repeated IDs is invalid. A candidate ID must belong to that selected extraction.
Source order is retained. A later transcript/extraction does not automatically
recompute old results: inspect claim_run_id and transcript_run_id.

Example input (illustrative, not a verified statement):

> The policy reduced unemployment by approximately 20% and created 500,000 jobs.

Output assertions:
- Unemployment declined by approximately 20%. (`observed_outcome`)
- The policy reduced unemployment by approximately 20%. (`causal`)
- 500,000 jobs were created. (`observed_outcome`)
- The policy created 500,000 jobs. (`causal`)

Each causal assertion links to its observed counterpart with
`related_proposition_ids`. These are source-derived assertions, not evidence that
the policy worked. M5 and later must retrieve and assess evidence independently.

### Preserving meaning and source lineage

Supported forms include recognized full clauses, shared-subject predicates joined
with and/but, explicit “The mayor said that …” attribution, and a leading “In
2024, …” or “In California in 2024, …” scope. Numerical bounds (about, at least,
at most), percentages vs percentage points, and explicit local negation are kept.
Negated/hypothetical causation must never imply that the outcome happened.

Ambiguous shared negation, alternatives, coordinated nouns, trailing scope across
compounds, nested predicates and unsupported wording abstain. The grammar is not
a general English parser. M3 misses are not recovered. A `needs_review` parent
must not be sent onward as an accepted atomic proposition without review or a
new improved decomposition run. `unchanged` means no split, not byte-identical text.

`text` is normalized proposition wording, **not a verbatim quotation**. Exact
quotations are in `source_parts` with role and canonical-transcript char_start/
char_end offsets. `source_quote` retains the entire original candidate. Normalized
text copies source clauses or uses named, versioned policy outcome transformations;
no quantities, entities or dates are filled in. Attributed source claims retain
attribution in both wording and metadata; they are not adopted as facts.

Each proposition has its own UUID, parent_candidate_id, kind, transformation,
source_parts, segment IDs, enclosing ASR timestamps, attribution/context and a
heuristic needs_context flag. Generic “the policy” remains unresolved context.
Shared subjects may cause overlapping or broad time ranges; no word alignment is
claimed. Valid spans do not by themselves prove semantic faithfulness.

Every run preserves the entire claim extraction snapshot and SHA-256, source IDs,
selected candidate IDs, provider/rules version, pipeline version, parameters,
processing times and warnings. Model/prompt versions are null for this rule
provider. Terminal runs are immutable; retries create a new run. Records live in
`storage/{video_id}/decompositions/{run_id}.json`, inside the existing named Docker
volume. Keep that volume; do not use `docker compose down -v` to update the app.

### Limits and errors

English only; one run per process; POST waits for completion. Maximum 100 selected
candidates, 4000 characters per candidate for grammar handling (longer candidates
need review), 10 clauses and at most 20 propositions per candidate. The existing
MAX_CLAIM_TRANSCRIPT_CHARS also bounds source input (default 100000). The current
rules make no external calls; a future remote adapter needs explicit timeouts.
No durable jobs, restart recovery, pagination or multi-process coordination is added.

- 404: unknown video, extraction, candidate or decomposition; no completed source.
- 409: source extraction incomplete/failed or source snapshot/quote inconsistent.
- 422: malformed UUID/body, extra fields, duplicate IDs, or unsupported language.
- 413: too many candidates or source transcript over the configured limit.
- 503: busy decomposition capacity or storage error.
- 201 with failed status: invalid_decomposition_output or decomposition_failed.
  A failed retry does not hide previous completed results.

### Validation and remaining work

```powershell
python -m pytest backend/tests -q
python evaluation/decomposition/evaluate.py
```

The 24 synthetic evaluation cases are authored regression/development examples,
not independent/held-out real-video labels. Exact output matched 12/15 clear cases;
all 9 annotated ambiguous cases abstained. Overall resolution coverage is 12/24,
and proposition recall is 21/27. See evaluation/decomposition/README.md for full
metric definitions and errors. General semantic understanding remains limited.
No verification, Evidence Confidence, bias scoring, retrieval or frontend is added.
Next milestone: M5 multi-source evidence retrieval with saved passages/provenance.

## Milestone 5 evidence retrieval

M5 retrieves candidate passages, **not verdicts**. Start with a completed M4 run.
Copy actual proposition IDs from `results[].propositions[].id` (not candidate or
video IDs). POST `/videos/{video_id}/retrievals` with:

```json
{
  "proposition_ids": ["YOUR_PROPOSITION_UUID"],
  "decomposition_run_id": "YOUR_DECOMPOSITION_RUN_UUID",
  "mode": "search"
}
```

The UUID placeholders must be replaced. Omit `decomposition_run_id` to select the
latest completed decomposition. Up to three propositions can be selected per run.
Search uses Brave Web Search; obtain a key and set `BRAVE_SEARCH_API_KEY` in the
untracked `.env` beside Compose, then `docker compose up --build`. No new Python
packages are required. The key never enters run records or source requests.
Check the provider's current plan and storage rights for your intended usage:
https://brave.com/search/api/ . Source-site content permissions are separate.
Missing configuration yields `search_not_configured` in a saved failed run;
HTTP 201 only means that the run was created.

For a no-key trial, explicitly provide HTTPS sources:

```json
{
  "proposition_ids": ["YOUR_PROPOSITION_UUID"],
  "mode": "manual_urls",
  "source_urls": {
    "YOUR_PROPOSITION_UUID": ["https://docs.python.org/3/faq/general.html"]
  }
}
```

Choose URLs relevant to your actual proposition; this example is useful for a
Python-history claim only. Manual mode records `manual-urls-v1`, not automated
search. It accepts up to five URLs per proposition. For a proposition flagged
`needs_context`, add a `contexts` mapping such as
`{"YOUR_PROPOSITION_UUID": "Specific policy name, country and calendar years"}`.
This is separately recorded unverified user context, not a rewrite or factual
confirmation of the source claim. Without it, that result is `needs_context` and
no search occurs. Context detection is heuristic; inspect all selected assertions.

- GET `/videos/{video_id}/retrievals` lists saved runs.
- GET `/videos/{video_id}/retrievals/{run_id}` reads an exact historical run.
- `sources` contains canonical extracted text, hashes, final URL and page-declared
  metadata. Dates/publisher can be absent; metadata is unverified. Primary/secondary
  classification, source type and independence remain `unknown` in this baseline.
- `results[].passages` contains exact substrings and character offsets into saved
  text, plus lexical token overlap scores. These scores are not Evidence Confidence.
- `hits` retains discovery metadata separately; snippets are never promoted into
  passages if a page cannot be fetched. `attempts` records failures and duplicates.
- Result states: `retrieved`, `no_passages`, `needs_context`, `partial`, `failed`.
  Run `completed` means orchestration finished, not that sufficient evidence exists.
  All-failed requests save a failed run. Retries preserve terminal histories.

Identical text snapshots link with `duplicate_of_source_id`; duplicate canonical
URLs share a fetched snapshot within a run. This does not detect syndicated stories
or establish source independence. M7 will address common-origin grouping.

### Retrieval bounds and limitations

Only public HTTPS port 443, UTF-8 HTML/XHTML/plain text; no JS rendering, PDFs,
Brotli/deflate responses, logins or paywall bypass. Gzip is supported with separate
compressed and decompressed byte caps. Redirects are revalidated; public
DNS addresses are pinned for the connection while TLS verifies the original host.
No environment proxy is used. A network requiring a proxy may fail explicitly.
Source bodies are limited to 2 MB, extracted text to 200,000 characters, and each
source contributes at most three 1,000-character windows. HTML extraction omits
script/style/template content but may retain navigation and boilerplate.

Socket timeout / elapsed read budget is 10 seconds per fetch and up to three
redirects. A 90-second run budget stops admission of further network operations;
it is not a hard worker deadline. OS DNS and slow header parsing can exceed that
budget. Only one retrieval runs per API process. Histories are unpaginated and
store full bounded text snapshots locally, so disk use grows. Durable jobs,
retention, network isolation and public deployment hardening remain future work.

Run deterministic tests with `python -m pytest backend/tests -q` and the six-case
synthetic passage evaluation with `python evaluation/retrieval/evaluate.py`.
The evaluation is a development regression, not live search/semantic accuracy.
An optional no-key network trial is `python evaluation/retrieval/live_smoke.py`;
both URLs belong to the Python organization and do not demonstrate independent
corroboration. CI runs this trial separately with a saved artifact; external site
failure is non-blocking and must be inspected separately from the test job status.
Brave's request/response contract is tested with fixtures; a real credentialed
search trial remains required before claiming complete live-search validation.

## Milestone 6: evidence relationships

M6 builds on M5. While their PRs are open, the `milestone-6-evidence-mapping` branch
includes both. This stage interprets saved passages against individual propositions;
it does not compute final verdicts, Evidence Confidence or source independence.

Add these to your existing root `.env` (keep your Brave settings):

```dotenv
OPENAI_API_KEY=your_private_openai_api_key
MAPPING_MODEL=your_available_structured_output_model_id
```

Choose an available OpenAI model supporting Chat Completions with `json_schema`
structured outputs; use a dated model snapshot for reproducibility. The model is
explicitly configured, with no hidden fallback. See the [provider documentation](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat).
Brave searches the web; this separate API analyzes claim/passage relationships.
Mapping sends selected claim text, source quotes, user context, passages and page
metadata to OpenAI and can incur API charges. It does not send the video or full
source pages. Keep keys out of git and screenshots. `store=false` is requested;
that flag is not a claim of zero provider retention. No new SDK is required.

From the repository folder in PowerShell:

```powershell
docker compose up --build -d --force-recreate
```

Open http://localhost:8000/docs:

1. Use the **video ID from the actual upload response**, not Swagger's example.
2. GET `/videos/{video_id}/retrievals` and choose a completed M5 run containing passages.
3. Copy that run's top-level `id` and 1–12 IDs from `results[].passages[].id`.
4. POST `/videos/{video_id}/evidence-mappings`:

```json
{
  "retrieval_run_id": "ACTUAL_RETRIEVAL_RUN_UUID",
  "passage_ids": ["ACTUAL_PASSAGE_UUID"]
}
```

Those two IDs are different: one identifies the retrieval run, the other a saved
passage within it. Each passage already links to its atomic proposition.

A result contains `proposition_id`, `passage_id`, `source_id`, `citation_url`, exact
quote offsets, and `decision` with `relationship`, `explanation`, `evidence_quote`,
`caveats` and `causal_basis`. Relationships are SUPPORTS, CONTRADICTS, QUALIFIES,
CONTEXT or IRRELEVANT. Ambiguity can yield `needs_review` with a null relationship.
Inspect the quoted evidence; exact citations do not guarantee correct interpretation.

HTTP 201 means a run was saved. Check its `status` and each result's `error_code`:
- `mapping_not_configured`: missing API key or model setting.
- `mapping_auth_failed` / `mapping_access_denied`: check credentials/model access.
- `mapping_rate_limited`: provider quota/rate limit; no automatic paid retry.
- `mapping_incomplete`: model output did not finish; no partial answer accepted.
- `invalid_evidence_quote`: quotation was not an exact substring; rejected.
- `unsupported_causal_mapping`: claimed causal support without explicit causal basis.

GET `/videos/{video_id}/evidence-mappings` lists history; append `/{run_id}` to read
one run. Re-running creates a new record. Inputs, prompt/model versions, returned
model, token usage and source snapshots are retained. Synchronous runs are limited
to one at a time; another request receives 503. Local JSON histories are unpaginated.
Missing configuration fails explicitly; there is no fake offline semantic result.

Tests (from repository root after installing `./backend[dev]`):

```bash
python -m pytest backend/tests -q
```

See [M6 design](docs/milestone-6.md) and [optional semantic evaluation](evaluation/mapping/README.md).
Live model accuracy and a credentialed end-to-end trial remain acceptance work.

## Milestone 7: rank evidence and inspect source dependence

M7 consumes an existing completed or partial M6 mapping run. It is deterministic:
no additional API key, model call or web request is needed for ranking itself.
The `milestone-7-evidence-ranking` branch includes M6, which had been merged into
the M5 branch after M5 reached main. This milestone's PR targets main and brings
both M6 and M7 into the review. No merge is performed automatically.

For a preview from PowerShell in the repository folder:

```powershell
git fetch origin
git switch milestone-7-evidence-ranking
git pull
docker compose up --build -d --force-recreate
```

At http://localhost:8000/docs, GET `/videos/{video_id}/evidence-mappings`. Copy the
**top-level mapping run `id`** of a completed or partial result. POST
`/videos/{video_id}/evidence-rankings` with the same video ID and:

```json
{
  "mapping_run_id": "ACTUAL_MAPPING_RUN_UUID"
}
```

Do not use a video ID, retrieval ID or passage ID in `mapping_run_id`.
HTTP 201 means the record was created; inspect `status` and `error_code`.
GET `/videos/{video_id}/evidence-rankings` lists runs; add `/{run_id}` to read one.

Inspect `results[]` for each proposition:
- `ranked`: claim evidence first, context next. SUPPORTS, CONTRADICTS and QUALIFIES
  have equal priority. Contradictions are always retained.
- `unranked`: irrelevant, failed or needs-review mappings, preserved for inspection.
- `useful_source_count` and `useful_dependence_group_count`: neither is a count of
  verified independent confirmations. Independence remains `unknown`.

Within each relationship tier, the base order is declared directness (direct,
indirect, unknown), declared source role (primary, secondary, unknown), descending
lexical relevance, then passage UUID. One passage per dependence group is shown
before a second round from the same groups, within that tier. Every passage remains
visible. Each ranked row includes `reasons`, original relationship, source metadata,
assessment provenance and a group ID. Ranking is not an Evidence Confidence score.
No date, publisher reputation or political bonus is used. Unknown metadata stays unknown.

`groups[]` exposes member source IDs and pairwise links:
- Identical final URL or identical nonempty source text.
- Suspected near-copy text: at least 100 tokens and 50 distinct 5-token shingles,
  with Jaccard similarity >= 0.90.
- Optional shared origin declarations from the caller, explicitly unverified.

Groups include transitive links. Near-copy matching may confuse repeated boilerplate
with syndication and miss paraphrases. Different URLs/domains do not establish
independence. Original citations and M6 results remain in `mapping_snapshot`.

Optional human annotations (omit them for the first trial):

```json
{
  "mapping_run_id": "ACTUAL_MAPPING_RUN_UUID",
  "assessments": {
    "ACTUAL_PASSAGE_UUID": {
      "directness": "direct",
      "source_role": "primary",
      "char_start": 0,
      "char_end": 24,
      "quote": "EXACT SAVED PASSAGE TEXT!",
      "rationale": "Explain why this passage directly reports the original measurement."
    }
  },
  "origins": {
    "ACTUAL_SOURCE_UUID": {
      "origin_url": "https://original.example/report",
      "char_start": 30,
      "char_end": 54,
      "quote": "EXACT ATTRIBUTION QUOTE!!",
      "rationale": "Explain the source's attribution to the original report."
    }
  }
}
```

The example IDs, text and offsets are placeholders: replace them with actual saved
source text. Offsets are zero-based character positions in the source snapshot,
with an exclusive end. Assessment quotes must lie inside the selected passage;
origin quotes may be anywhere in that saved source. Exact quote checks establish
provenance only, not whether the caller's interpretation is correct. These inputs
are retained as `user_supplied_unverified`; they never overwrite source metadata.
An origin URL is not fetched. Provide public HTTPS URLs. Foreign IDs, invalid URLs
and mismatched quotes return 422. Tampered source lineage returns 409.

See [M7 design](docs/milestone-7.md) and [source-pair evaluation](evaluation/ranking/README.md).
Test with `python -m pytest backend/tests -q` from the repository root after installing
`./backend[dev]`. Next milestone: evidence-based verification, separate from ranking.

## Longer uploaded videos

Development defaults now allow **30 minutes / 500 MiB**, with a **600-second timeout
per FFmpeg/FFprobe subprocess** and **1800 seconds for transcription**, including
model loading. Processing time is separate from media duration; slower CPUs may
need a larger transcription timeout. This configuration is not a 30-minute
end-to-end performance guarantee. Uploads and transcription remain synchronous.

Your existing `.env` overrides new defaults. Change only these four lines, preserving
all API keys and other settings:

```dotenv
MAX_DURATION_SECONDS=1800
MAX_VIDEO_BYTES=524288000
PROCESS_TIMEOUT_SECONDS=600
TRANSCRIPTION_TIMEOUT_SECONDS=1800
```

After pulling this change, apply it with:

```powershell
docker compose up --build -d --force-recreate
```

For later `.env`-only adjustments, `docker compose up -d --force-recreate` is enough.
Do not replace your existing `.env` with the example file. Direct Python runs require
these values in the process environment; `.env` is not loaded automatically.
Existing duration/size validation stays enabled and environment overrides still work.
Later claim extraction retains its separate 100,000-character default transcript
limit; raising upload limits does not automatically increase downstream limits.

Live processing remains a later milestone: bounded audio chunks, continuous
transcription context, background jobs and incremental result delivery. Longer file
uploads do not implement livestream capture or real-time checking.

## Milestone 8: evidence-based verification statuses

M8 summarizes the **selected retrieved evidence** for each atomic proposition. It
uses the saved M6 relationships and M7 source groups; it makes no new model/search
call and needs no additional key. It does not assign a universal true/false verdict
or Evidence Confidence. A Supported result may have only one source; independent
corroboration is not implied.

To preview the unmerged milestone from the repository folder:

```powershell
git fetch origin
git switch milestone-8-evidence-verification
git pull
docker compose up --build -d --force-recreate
```

Open http://localhost:8000/docs. GET `/videos/{video_id}/evidence-rankings` and copy
the **top-level `id` of a completed ranking run**. POST `/videos/{video_id}/verifications`
using that same actual video ID and:

```json
{
  "ranking_run_id": "ACTUAL_RANKING_RUN_UUID"
}
```

Use the ranking run ID, not a mapping, passage or video ID. GET
`/videos/{video_id}/verifications` lists history; append `/{run_id}` to inspect one.
HTTP 201 means a run was saved. `status: completed` means processing finished, not
that every proposition has enough evidence. Check each result's `evidence_status`.

The policy applies these rules in order:

| Selected evidence | Evidence status |
| --- | --- |
| CONTRADICTS and either SUPPORTS or QUALIFIES | Conflicting Evidence |
| Any selected mapping failed or needs review (without a known conflict) | Insufficient Evidence |
| CONTRADICTS, without support/qualification | Contradicted |
| QUALIFIES, with or without SUPPORTS | Partially Supported |
| SUPPORTS, without contradiction/qualification | Supported |
| Only context/irrelevant evidence, or no selected mappings | Insufficient Evidence |

Contradictions cannot be outvoted by repeated articles. Conflicts remain visible even
within one dependence group. Ranking position, lexical scores and unverified quality
annotations do not determine the status. Missing evidence never means false.

Each result includes the proposition and parent candidate IDs, original source quote,
video timestamps, rule ID, explanation, exact evidence quotations/offsets, URLs,
page metadata, inherited M6 explanations/caveats and group relationships. No combined
verdict is assigned across the parts of a compound statement.

**Inspect `coverage` and `limitations`.** Unmapped M5 passages are counted but remain
outside this explicitly selected evidence set; a Supported result does not claim
all retrieved passages were checked. Every proposition selected by M5 appears,
including ones without selected M6 passages, which receive Insufficient Evidence.
Failed/needs-review M6 selections are listed and block an unopposed status. Source
independence stays unknown; group counts are not independent-confirmation counts.

Upstream model interpretations can be wrong. Exact quotes prove where text came
from, not whether the model understood its dates, quantities, attribution or causal
meaning correctly. M8 preserves those limitations and performs no fresh temporal
or causal adjudication. Inspect the saved snapshot before using a result.

Missing run IDs return 404; failed/in-progress rankings or inconsistent snapshots
return 409. Unknown M7 algorithm versions/parameters return `unsupported_ranking_version`;
create a ranking with a supported version rather than editing stored records.
Concurrent verification returns 503; unexpected policy failures are saved with
`verification_failed`. New attempts create new histories; old results are retained.

See [M8 design](docs/milestone-8.md) and [policy evaluation](evaluation/verification/README.md).
From the root after installing `./backend[dev]`:

```bash
python -m pytest backend/tests -q
python evaluation/verification/evaluate.py
```

M9 adds the separate Evidence Confidence algorithm. The frontend remains M10.


## Milestone 9: Evidence Confidence

Create a separate score run from a **completed M8 verification run**:

```http
POST /videos/{video_id}/confidence-runs
Content-Type: application/json

{"verification_run_id": "YOUR_COMPLETED_M8_RUN_UUID"}
```

Use the actual upload video UUID in the path and the actual verification response
`id` in the body, not a Swagger example UUID. List saved runs with
`GET /videos/{video_id}/confidence-runs`; fetch one by appending its returned `id`.
In Swagger, expand POST, choose **Try it out**, enter both IDs, then **Execute**.
Check the run's `status`; HTTP 201 alone does not mean scoring succeeded.

Each proposition exposes `evidence_confidence` (display **Evidence Confidence: N%**),
its unchanged evidence status, five weighted `components`, `raw_score`, all applicable
`caps`, `unknown_signals`, `calibrated: false`, and limitations. Inspect exact quotes
in `verification_snapshot.results[].citations`. This is an evidence adequacy heuristic,
**not the probability that the proposition is true**. A well-evidenced contradiction
can receive the same score as equally strong support.

Version `evidence-confidence-v1` scores mapping resolution, retrieved-passage coverage,
lexical relevance, useful dependence groups and agreement at 20 points each.
Unknown quality/independence/temporal adequacy caps the score at 75; one decisive group
or conflict caps it at 50; unresolved selected mappings or incomplete retrieval caps
it at 25; no decisive evidence gives zero. Suspected copies share a group and cannot
outvote contradictory evidence. No publisher reputation or political bias is scored.
Unverified directness/primary-source annotations do not earn bonuses. These weights
and caps are provisional and need human evaluation; they are not calibrated statistics.
See [the full scoring contract](docs/milestone-9.md).

No new key or environment setting is needed. After checking out this implementation:

```sh
docker compose up --build -d --force-recreate
```

Open http://localhost:8000/docs. For local automated verification from the repo root:

```sh
python -m pip install -e './backend[dev]'
python -m pytest backend/tests -q
```

FFmpeg/FFprobe are required for media integration tests. The opt-in real ASR test
requires the transcription extras and its speech fixture; CI supplies both. M9 tests
make no external model calls. Terminal runs are immutable and store the source
snapshot/hash, algorithm version, parameters and timestamps. Known M7/M8 versions are
replayed before scoring; changed lineage is rejected with HTTP 409. Local JSON and
synchronous per-process admission remain development limitations. M10 is the dashboard.


## Milestone 10: dashboard

From this branch (or main after merging its PR), run:

```sh
docker compose up --build -d --force-recreate
```

Open **http://localhost:3000**. Existing videos in the Compose `media` volume appear
in the sidebar. Do not run `docker compose down -v` if you want to retain them.
No additional AI key is needed for the frontend. Keep the existing `OPENAI_API_KEY`,
`MAPPING_MODEL`, and `BRAVE_SEARCH_API_KEY` values in the backend/root `.env`.

1. **Upload:** choose a supported file, then Upload & extract audio. Wait for completion.
2. **Transcript:** Transcribe video; inspect timestamped text, then Detect check-worthy claims.
3. **Claims:** select candidates and Decompose selected claims. Select 1–3 atomic
   propositions, supply missing context, and choose Brave search or your HTTPS URLs.
4. **Evidence:** review passages and retrieval errors. Select 1–12 passages and Map
   selected evidence. This step calls the configured external model and can incur cost.
   Inspect relationships, then Rank evidence & group sources.
5. **Findings:** Verify selected evidence, then Calculate Evidence Confidence.
   Expand source provenance, assessment limitations and score components. Download
   the selected run JSON when you need its complete reproducibility snapshot.

The app carries UUIDs for you. Click a saved video to resume; the selected video's
URL also survives a page reload. Stage history selectors restore matching parent
runs and clear later stages. An older confidence run never attaches to a newer
verification. Histories include failures and processing records; HTTP 201 alone
is not treated as success. If a connection drops, use **Refresh saved runs** before
submitting again. There is no automatic retry, cancellation, durable job recovery,
percentage progress or live video processing in this milestone.

### Frontend development without Docker

Use Node.js 24 and npm. Start the backend using the local setup instructions above.
In a second terminal, from the repository root:

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:3000. For a different backend address, copy
`frontend/.env.example` to `frontend/.env.local` and edit
`NEXT_PUBLIC_API_BASE_URL`. This browser-visible variable must **never contain a key**.
For Docker, set it in the root `.env`, then rebuild the frontend; it is embedded at
build time. The address is resolved by your browser, so `http://backend:8000` is not
an appropriate browser address. Exact allowed browser origins are configured on the
backend with `CORS_ORIGINS` (comma-separated); defaults include localhost and
127.0.0.1 on port 3000. Backend keys remain server-side.

Both Compose services bind to loopback. This remains a local, unauthenticated
single-user development system. CORS is not authentication. Run history loads full
snapshots, and the JSON video listing scans metadata; large histories and
multi-user production deployment require further work in M11.

### Dashboard tests

Install backend development dependencies and frontend dependencies first. With
ports 3000/8000 free, run from `frontend/`:

```sh
npm run build
npm run typecheck
npx playwright install chromium
npm test
```

On Linux, browser system dependencies may require `npx playwright install --with-deps chromium`.
The test runner starts a temporary synthetic backend and the production frontend.
Media, ASR, search, fetch and mapping providers are test substitutes; HTTP, storage,
claim/decomposition rules, ranking, verification and confidence are production code.
Nothing is written into your development media volume and no paid model calls occur.
The `python` command must resolve to the environment with backend dev dependencies;
optionally set `PYTHON` to its interpreter path. CI runs the browser tests, saves
screenshots/reports, and builds both Docker services.

The dashboard does not yet include video playback/seeking, authentication, editing
heuristic propositions, custom ranking annotations, live input or background jobs.
The full source snapshots and detailed metadata remain available in exported JSON.
See [Milestone 10](docs/milestone-10.md) for the scope and validation record.

## Review complex claims and manage uploaded videos

If automatic decomposition says **needs review**, open the Claims tab and click
**Review this statement**, or select candidates and choose **Review selected manually**.
Edit/split the propositions while preserving the speaker, conditions, negation, dates,
and quantities. Keep **Needs search context** checked when the subject/time/place is
unclear. Check the meaning-preservation acknowledgement and click **Approve & enable
search**. Then select the new atomic propositions and retrieve evidence; provide any
required search context. Approval makes a proposition searchable, not verified.
Original transcripts and old runs are retained unchanged.

Optional **Suggest with AI** creates editable, unverified drafts. Configure
`OPENAI_API_KEY` and `DECOMPOSITION_MODEL` in your local `.env`; an empty decomposition
model falls back to `MAPPING_MODEL`. Use a model available to your account that supports
Chat Completions structured outputs. Selected quotations are sent to that provider only
when requested. Manual review needs no AI credentials. Brave search still requires
`BRAVE_SEARCH_API_KEY`; manual evidence URLs remain an alternative.

After updating the code or environment, rebuild from the repository root:

```powershell
docker compose up --build -d
```

Open http://localhost:3000. **Delete this video** removes the selected video's original,
audio, transcripts, evidence and all saved runs. **Clear all videos** in the sidebar
removes every uploaded video and its runs. Both require browser confirmation and keep
downloaded transcription models. Finish active processing before deletion. If disk
cleanup is incomplete, the dashboard reports it; fix storage permissions and retry clear.
Deletion has no undo. The app remains a local, single-process development system without
user authentication; do not expose these endpoints publicly.

See [review and deletion design](docs/review-and-deletion.md) for limits and API details.

### Clickable search context and source assessments

After selecting atomic propositions, use **Suggested search context** beside each
manual field. Click to append a quotation or search direction, then edit as needed.
Suggestions preserve relative dates and do not guess missing places/years. They require
no API key. Accepted text is saved in the retrieval run as unverified user context.

Retrieved passages and final citations include **Source trust assessment: Not rated**.
Expand it to inspect available metadata and missing reliability signals. Numeric trust
scores are withheld because current page-declared metadata is not verified credibility
evidence. This is separate from Evidence Confidence. See
[context and source assessments](docs/context-and-source-assessment.md).

### Screen evidence and build findings

Atomic propositions now use prominent selection cards and context suggestion buttons.
**Automatically screen retrieved evidence** is on by default: clicking Retrieve evidence
also sends up to 12 passages to the configured mapping model (provider charges may apply).
Turn it off for manual passage selection. Screening balances selected propositions and
uses lexical match only to choose candidates, never as a verdict. Remaining passages
are marked Not screened; they are not silently treated as irrelevant.

Evidence cards show relationship labels and explanations. Support, contradiction and
qualification share the highest display priority; background and irrelevant passages
remain inspectable. **Build findings & confidence** runs ranking, verification and the
versioned confidence calculation together using all passages in the selected mapping
run. It preserves contradictions and unresolved items. Existing manual controls remain.
Findings show experimental confidence bands and explain mapping failures, missing
coverage and lack of decisive evidence. Insufficient Evidence remains a valid outcome,
not a false verdict; the score measures evidence adequacy, not probability of truth.

## Milestone 11: background jobs (first increment)

The dashboard's **Background processing** panel offers **Analyze video in background**
(transcription → claims → atomic decomposition, then pauses for review) and **Build
findings in background** (ranking → verification → confidence from the selected mapping).
Refresh or close the browser while the backend continues. Use **Open saved results**
when a job finishes. Docker must remain running. Existing manual controls remain.

Queued jobs can be cancelled. Running jobs block video deletion and cannot yet be
cancelled safely. On backend restart, queued jobs resume; an in-progress job becomes
Interrupted and requires **Retry unfinished stages**. Successful stage checkpoints are
reused. A provider call interrupted before its checkpoint may have incurred cost and
may be repeated on explicit retry. There is no automatic replay of interrupted calls.

API: POST `/videos/{id}/jobs` returns 202 with `{key: UUID, action, input}`. GET the job
or list `/videos/{id}/jobs` for progress. Actions also support individual transcript,
claims, atoms, retrieval, mapping, ranking, verification and confidence stages. Supply
explicit parent run IDs. A repeated key/input returns the same job; changed input is 409.
Retry: POST `/videos/{id}/jobs/{job_id}/retry` with a new `{key: UUID}`. Cancel queued:
POST `/videos/{id}/jobs/{job_id}/cancel`. No secrets belong in job input.

This adapter supports **one Linux/Docker API process per storage directory**, enforced
by an OS lock, and at most 100 queued/running jobs. No new dependency or `.env` setting
is needed. Rebuild with `docker compose up --build -d`. Native Windows users should use
Docker. Upload transfer/FFmpeg extraction still wait in the upload request. This is not
yet a Redis queue, separate worker deployment, semantic cache or live-video feature.
See [Milestone 11 plan and limitations](docs/milestone-11.md).

### Publisher reliability ratings

Evidence and Findings now show attributed publication-level ratings separately from
Evidence Confidence. The default registry is empty: **Unrated** means no rating data
has been supplied, not low reliability. Different providers are shown separately with
original labels, dates and methodology links; ratings do not change claim verdicts.

To populate ratings, supply authorized data in `config/publisher-ratings.json`, following
[the registry schema and setup guide](docs/publisher-ratings.md). Docker mounts this file
read-only; restart the backend after registry changes. No provider subscription or API
key is required for an empty registry, and no third-party dataset is bundled. New
verification runs retain snapshots; old runs never silently adopt newer ratings.

**Milestone 11: reuse a completed transcript.** On the Transcript tab, leave
**Reuse matching transcript** checked to reuse a completed run for this upload,
or uncheck it to run speech recognition again. Background Analyze and Transcript
jobs also try reuse by default; job input `{"reuse_completed":false}` forces a
fresh run. Direct `POST /videos/{video_id}/transcriptions` remains fresh by
default. Send `{"language":"en","reuse_completed":true}` to opt in: HTTP 200
returns the original run (same ID, timestamps, and history); 201 creates a run.

Reuse checks the saved WAV bytes, requested language (including auto-detect),
model and requested revision, resolved model commit, provider/engine/adapter
versions and decoding settings. Model aliases follow the locally cached revision
used by the worker; this lookup does not download a model. Legacy runs lacking
matching provenance, failed runs and unknown provider identities are cache misses.
Reuse is scoped to one video ID; deleting the upload removes its transcript history.
Other pipeline stages still run normally.

### Share the full app online from Windows

From PowerShell in this repository, with Docker Desktop running (Compose 2.24.4+
and Linux containers), run `.\deploy\share\start.ps1`. The first build can take
several minutes. Send the printed HTTPS link and username to a trusted demo guest;
send the session password privately. No port forwarding, domain, hosting account
or server rental is required. Keep the laptop awake, online and Docker running.
If PowerShell blocks the repository script, review it first and use
`powershell -ExecutionPolicy RemoteSigned -File .\deploy\share\start.ps1`.

A temporary Cloudflare Quick Tunnel connects to a password-protected reverse
proxy. Both the dashboard and API require the login. Each start rotates the password
and requests a new temporary URL. Guests have full application access **inside the
demo**, including uploads, deletes and any paid provider calls enabled by your
.env. Start with a short clip under 50 MiB. The separate Compose project has its own
media volume; your existing local library is neither shared nor copied. With no
API keys you can still upload, transcribe and extract claims.

To take the link offline, run `.\deploy\share\stop.ps1`. This keeps the demo
data for the next session. This is for attended demos, not always-on production
hosting. If the tunnel cannot connect on campus, try a network that permits
Cloudflare Tunnel or ask campus IT. See https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/.

### Continue a reviewed selection in the background

Under Atomic propositions, select 1–3 propositions and supply the needed context
or manual URLs. With automatic screening enabled, choose **Retrieve through
confidence in background**. This explicitly starts search or URL retrieval and
sends up to 12 passages and their claims to the configured mapping provider.
Search and model charges may apply. Keep the backend running. Refreshing the
page is safe after acceptance. Use **Open this run** on the job card for its
specific saved results.

The `reviewed_findings` job takes the retrieval input with an explicit
`decomposition_run_id`. It pauses at `review_evidence` for missing or partial
retrieval, partial mapping or abstentions. Inspect these results manually.
Failed and interrupted operations require explicit retry. Completed stages
are reused on retry, but an interrupted external call may be billed again.
This workflow uses the existing single worker. It does not introduce a cache
for live evidence or change publisher ratings or confidence scoring.
