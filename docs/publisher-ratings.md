# Attributed publisher reliability ratings

## Architecture and scope

Use a replaceable local JSON registry of externally supplied publication-level ratings.
No model-generated reputation, political bias or numeric trust score. Exact normalized
domains (only leading www is normalized) match publisher records; no suffix inheritance,
no wildcard matches, no automatic trust for .gov/.edu. Maintainers document domain
ownership evidence. Validation checks structure, not actual ownership or truth.

Each provider retains its original label, optional maintainer category, source and
methodology URLs, assessment date if known, retrieval timestamp and documented reuse
basis. Providers are not averaged. Unknown assessment dates and assessments older than
365 days are visibly flagged; the 365-day cutoff is a display convention, not a measure
of accuracy. An unrated publisher is not low reliability. No score is fed into verification
or Evidence Confidence. A highly rated publication can still publish irrelevant or wrong
articles. These ratings do not prove passage relevance or source independence.

GET /publisher-ratings?url=... returns current registry data without fetching that URL.
The registry is loaded at startup. Invalid configured files fail startup rather than
silently supplying misleading ratings. Missing configuration gives an empty registry.
New completed verification runs capture separate immutable rating snapshots, preserving
existing nested model serialization and hashes. GET /videos/{id}/verifications/{run}/
publisher-ratings returns the snapshot after validating its verification hash. Existing
runs without snapshots show historical information unavailable; current ratings are
never substituted. Snapshot persistence errors are logged without changing the evidence
verdict; the UI explicitly reports unavailable historical ratings. Deleting a video also
removes its snapshots.

## Supplying real ratings

The default config/publisher-ratings.json is intentionally empty. No Ground News,
Ad Fontes, or MBFC data has been imported and no rights to their datasets are implied.
Supply data you have permission to use and display, with attribution and a reuse_basis
explaining that permission (no API keys, contracts or secrets). This field records your
basis; validation does not determine legal permission. Confirm domain associations and
provider labels against the supplied source, and increment registry version on updates.

Schema example (fictional; not a real publisher assessment):

```json
{
  "version": "authorized-import-v1",
  "publishers": [{
    "name": "Fictional test publisher",
    "domains": ["example.org"],
    "domain_evidence_url": "https://example.org/about",
    "ratings": [{
      "provider": "Fictional evaluator",
      "original_label": "High",
      "category": "High",
      "rating_url": "https://ratings.example/review",
      "methodology_url": "https://ratings.example/method",
      "assessed_on": "2020-01-01",
      "retrieved_at": "2020-02-01T00:00:00Z",
      "reuse_basis": "Synthetic example only; replace with your authorized data"
    }]
  }]
}
```

Validate using an installed backend environment:
`python -m app.publishers.registry config/publisher-ratings.json`
Docker Compose mounts config read-only and sets PUBLISHER_RATINGS_FILE automatically.
After editing the registry, run `docker compose restart backend` (initial code update:
`docker compose up --build -d`). Native development can set PUBLISHER_RATINGS_FILE to
an absolute JSON path. Reload Evidence to see current ratings; new Findings capture the
new registry while existing Findings retain their original snapshots. No paid provider
requests or subscriptions are automatically initiated by this feature.

## Validation

Backend tests cover exact matching/spoofed suffixes, untrusted URL schemes, missing
ratings, provider disagreement, invalid registries, original-label preservation, stale
dates, snapshot stability, legacy absence and unchanged confidence compatibility.
Browser test uses a clearly fictional evaluator and example.org to test attribution,
methodology links, saved snapshot labels and reload. Production registry stays empty.

## Optional historical fallback for a local demo

The [Idiap research release](https://huggingface.co/datasets/sergioburdisso/news_media_bias_and_factuality)
accompanies Sánchez-Cortés et al., *Mapping the Media Landscape* (CLEF 2024).
Its three factual reporting labels are historical simplifications. The publisher
card identifies the research source and links to the CSV and paper. Individual
assessment dates are unknown. The dataset card lists Apache 2.0. Keep the
generated registry local and review your intended use before sharing data.

Run from the repository root in PowerShell with Docker Desktop running.

```powershell
docker compose build backend
docker compose run --rm --no-deps backend python -m app.publishers.idiap
# Continue only after a successful import.
$env:COMPOSE_PUBLISHER_RATINGS_FILE = "/srv/storage/idiap.local.json"
docker compose up -d --build
Invoke-RestMethod "http://localhost:8000/publisher-ratings?url=https://reuters.com"
```

The importer downloads only the pinned GitHub CSV, verifies its SHA-256,
and atomically replaces the generated file in the media volume. It leaves
config/publisher-ratings.json intact. With an empty base, 3,920 rows yield
3,875 normalized domains. Six have conflicting labels and are excluded,
leaving 3,869. Reuters should show historical high. Political labels are discarded.
No automatic refresh, subscriptions or live MBFC API calls occur.

Curated domains take precedence at import, even those reserved with no ratings.
After changing the base registry, repeat the import and restart the backend.
The PowerShell setting lasts for this session. To persist it, set
COMPOSE_PUBLISHER_RATINGS_FILE=/srv/storage/idiap.local.json in your local .env
after import. To revert, remove that setting from .env and the shell, then run
`docker compose up -d --force-recreate backend`. Existing verification snapshots
remain unchanged. The demo sharing stack uses separate storage.
