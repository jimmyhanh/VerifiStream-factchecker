from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from io import BytesIO

from app.publishers.idiap import _merge, main
from app.publishers.registry import PublisherRegistry, RegistryData

CSV = b"""source,bias,factual_reporting
example.org,left,high
www.example.org,right,high
example.net,right,low
example.net,left,high
example.com,neutral,mixed
"""


class TestIdiap(TestCase):
    def test_historical_fallback(self):
        registry = PublisherRegistry()
        now = datetime.now(timezone.utc)
        data = _merge(registry.data, CSV, now)
        self.assertEqual(len(data.publishers), 2)
        with TemporaryDirectory() as folder:
            path = Path(folder) / "test.json"
            path.write_bytes(data.model_dump_json().encode())
            saved = PublisherRegistry(path)
            rating = saved.lookup("https://www.example.org/news")["ratings"][0]
            self.assertIn("Historical", rating["provider"])
            self.assertEqual(rating["original_label"], "high")
            self.assertEqual(rating["freshness"], "Assessment date unknown")
            self.assertEqual(saved.lookup("https://example.net")["status"], "unrated")
            self.assertEqual(saved.lookup("https://sub.example.org")["status"], "unrated")
            self.assertNotIn('"bias"', data.model_dump_json())

        curated = data.publishers[0].model_copy(deep=True)
        curated.ratings[0].provider = "Curated"
        base = RegistryData(version="v1", publishers=[curated])
        merged = _merge(base, CSV, now)
        self.assertEqual(merged.publishers[0], curated)
        self.assertEqual(len(merged.publishers), 2)
        self.assertEqual(len(base.publishers), 1)

    def test_bad_download_preserves_previous_registry(self):
        with TemporaryDirectory() as folder:
            base = Path(folder) / "base.json"
            base.write_text(PublisherRegistry().data.model_dump_json())
            output = Path(folder) / "existing.json"
            output.write_text("preserved")
            with patch("sys.argv", ["import", "--base", str(base), "--output", str(output)]), \
                    patch("urllib.request.urlopen", return_value=BytesIO(CSV)), \
                    self.assertRaisesRegex(ValueError, "checksum"):
                main()
            self.assertEqual(output.read_text(), "preserved")
