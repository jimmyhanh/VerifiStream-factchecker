from datetime import timedelta
from uuid import uuid4
from fastapi.testclient import TestClient
from app.main import create_app
from app.retrieval import service
from test_retrieval import setup, body, Search
from test_mapping import Provider
from test_jobs import until


def test_exact_hit_expiry_and_force_refresh(setup, monkeypatch):
    _, client, base, _, _, search, fetcher = setup
    now = service.utc_now()
    monkeypatch.setattr(service, "utc_now", lambda: now)
    def get(**kwargs):
        return client.post(base + "/retrievals", json=body(setup, **kwargs))
    fresh = get()
    assert fresh.status_code == 201
    cached = get(reuse_recent=True)
    assert cached.status_code == 200 and cached.json() == fresh.json()
    assert "reuse_recent" not in cached.json()["request"]
    assert len(search.calls) == len(fetcher.calls) == 1
    assert len(client.get(base + "/retrievals").json()) == 1
    assert get(reuse_recent=True, contexts={setup[4]["id"]: "new"}).status_code == 201
    assert get(reuse_recent=False).status_code == 201
    assert get().status_code == 201
    now += timedelta(minutes=16)
    assert get(reuse_recent=True).status_code == 201
    assert len(search.calls) == 5


def test_partial_results_and_manual_urls(setup):
    _, client, base, _, proposition, search, fetcher = setup
    def submit(*urls):
        return client.post(base + "/retrievals", json=body(
            setup, reuse_recent=True, mode="manual_urls", source_urls={proposition["id"]: urls}))
    url = "https://example.org/report"
    for _ in range(2):
        assert submit(url, "https://example.org/failed").status_code == 201
    assert submit(url).status_code == 201
    assert submit(url).status_code == 200
    assert submit(url + "2").status_code == 201
    assert not search.calls and len(fetcher.calls) == 6


def test_background_reuses_only_retrieval(setup):
    config, _, base, source, _, search, fetcher = setup
    provider = Provider()
    with TestClient(create_app(config, search_provider=search, source_fetcher=fetcher,
                               mapping_provider=provider)) as client:
        payload = body(setup, decomposition_run_id=source["id"], reuse_recent=True)
        first = client.post(base + "/retrievals", json=payload).json()
        for _ in range(2):
            response = client.post(base + "/jobs", json={
                "key": str(uuid4()), "action": "reviewed_findings", "input": payload})
            job = until(client, base.split("/")[-1], response.json()["id"])
            assert job["status"] == "completed", job
            assert job["reused_evidence"] and job["outputs"]["retrieval"] == first["id"]
        assert len(search.calls) == len(fetcher.calls) == 1
        assert len(provider.calls) == 2
