"""Opt-in historical fallback from the pinned CLEF 2024 research release."""

import csv
import hashlib
import io
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from app.publishers.registry import Publisher, Rating, RegistryData, domain

MAX_BYTES = 120_045
SHA256 = "809912a7f567fc22c777d681640c852ed8f7df9fb5b08d6553ed7c3adbddad0a"
SOURCE = (
    "https://github.com/idiap/Factual-Reporting-and-Political-Bias-Web-Interactions"
    "/blob/8cd0d8abeeed9fa2eda4f19a678dd7b97369c211/data/mbfc.csv"
)


def _merge(base: RegistryData, raw: bytes, retrieved: datetime) -> RegistryData:
    rows = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")), strict=True)
    if rows.fieldnames != ["source", "bias", "factual_reporting"]:
        raise ValueError("Unexpected Idiap CSV columns")
    labels = defaultdict(set)
    for row in rows:
        host = domain("https://" + row["source"])
        label = row["factual_reporting"]
        if label not in {"high", "mixed", "low"}:
            raise ValueError("Unexpected Idiap label")
        labels[host].add(label)

    # Preserve every curated domain, including intentional empty entries.
    reserved = {host for p in base.publishers for host in p.domains}
    publishers = list(base.publishers)
    for host, choices in sorted(labels.items()):
        if host in reserved or len(choices) != 1:
            continue
        label = next(iter(choices))
        rating = Rating(
            provider="Idiap (2024) · Historical MBFC-derived research labels",
            original_label=label,
            rating_url=SOURCE,
            methodology_url="https://arxiv.org/abs/2410.17655",
            retrieved_at=retrieved,
            reuse_basis="Idiap Research Institute, CLEF 2024 dataset (Apache-2.0 per dataset card).",
        )
        publishers.append(Publisher(
            name=host, domains=[host], domain_evidence_url=SOURCE, ratings=[rating]
        ))
    return RegistryData(
        version=f"{base.version[:65]}+idiap-2024-{SHA256[:12]}",
        publishers=publishers,
    )


def load_fallback(base: RegistryData, path: Path, retrieved: datetime) -> RegistryData:
    with path.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError("Idiap CSV checksum mismatch. Download the pinned file again.")
    return _merge(base, raw, retrieved)


def main():
    import argparse
    from datetime import timezone
    from tempfile import TemporaryDirectory
    from urllib.request import urlopen

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", type=Path, default=Path("/srv/config/publisher-ratings.json"))
    parser.add_argument("--output", type=Path, default=Path("/srv/storage/idiap.local.json"))
    args = parser.parse_args()
    if args.output.resolve() == args.base.resolve():
        parser.error("Choose an output separate from the curated registry")
    base = RegistryData.model_validate_json(args.base.read_bytes())
    url = SOURCE.replace("github.com/", "raw.githubusercontent.com/").replace("/blob/", "/")
    with TemporaryDirectory(dir=args.output.parent) as temp:
        source = Path(temp) / "idiap.csv"
        with urlopen(url, timeout=30) as response:
            source.write_bytes(response.read(MAX_BYTES + 1))
        data = load_fallback(base, source, datetime.now(timezone.utc))
        target = Path(temp) / "registry.json"
        target.write_text(data.model_dump_json(), encoding="utf-8")
        target.replace(args.output)
    print(f"Added {len(data.publishers) - len(base.publishers)} historical domains to {args.output}")


if __name__ == "__main__":
    main()
