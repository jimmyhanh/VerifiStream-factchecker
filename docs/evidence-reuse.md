# Reusing recent evidence

In Atomic propositions, uncheck **Reuse matching evidence** to run a new
search or fetch the supplied URLs again. The dashboard opts in for manual
and reviewed background retrieval. AI screening can still incur charges.

POST /videos/{video_id}/retrievals accepts an optional reuse_recent boolean
(default false). A hit returns HTTP 200 with the original ID, timestamps and
passages. A new run returns 201. The same option in a retrieval or
reviewed_findings job input is evaluated when execution reaches retrieval.
Job status includes reused_evidence. Retry checkpoints retain their original
inputs even after expiry. Start a new job to refresh them.

Only fully retrieved selections with passages qualify. The key includes the
video, decomposition and snapshot hash, ordered proposition IDs, context,
mode, manual URLs, discovery provider, versions and extraction parameters.
A refresh invalidates the previous match before starting. Reuse checks the
saved run digest and a 15-minute lifetime from start. Hits never extend it.
The backend retains up to 128 references per process. Restarting clears the
index. Deleting a video removes the underlying runs. No provider response is
copied into separate cache storage. Screening and verdicts still run anew.
