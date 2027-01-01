from types import SimpleNamespace as Obj
from uuid import uuid4

from fastapi.testclient import TestClient
from app.main import create_app
from app.jobs.reviewed import screening_ids, reviewed_mapping
from test_jobs import until
from test_mapping import Provider
from test_retrieval import setup, Search


def test_selection_is_balanced_and_bounded():
    results = [Obj(passages=[Obj(id=(i, j), lexical_relevance=j) for j in range(7)])
               for i in range(3)]
    assert screening_ids(results) == [(i, j) for j in range(6, 2, -1) for i in range(3)]


def test_abstention_pauses():
    result = Obj(status="retrieved", passages=[Obj(id=1, lexical_relevance=1)])
    runs = {"retrieval": Obj(id=2, results=[result]),
            "mapping": Obj(status="completed", results=[Obj(status="needs_review")])}
    assert reviewed_mapping(lambda stage, payload: runs[stage], {}) is None


def test_reviewed_job(setup):
    config, _, base, source, proposition, search, fetcher = setup
    provider = Provider()
    video = base.split("/")[-1]
    with TestClient(create_app(config, search_provider=search, source_fetcher=fetcher,
                               mapping_provider=provider)) as client:
        payload = {"key": str(uuid4()), "action": "reviewed_findings",
                   "input": {"proposition_ids": [proposition["id"]]}}
        assert client.post(base + "/jobs", json=payload).status_code == 422
        payload["input"]["decomposition_run_id"] = source["id"]
        response = client.post(base + "/jobs", json=payload)
        assert response.status_code == 202, response.text
        result = until(client, video, response.json()["id"])
        assert result["status"] == "completed", result
        assert set(result["outputs"]) == {"retrieval", "mapping", "ranking", "verification", "confidence"}
        assert client.post(base + "/jobs", json=payload).json()["id"] == result["id"]
        assert len(search.calls) == len(provider.calls) == 1


def test_empty_search_stops_before_mapping(setup):
    config, _, base, source, proposition, _, fetcher = setup
    provider = Provider()
    with TestClient(create_app(config, search_provider=Search(hits=[]), source_fetcher=fetcher,
                               mapping_provider=provider)) as client:
        response = client.post(base + "/jobs", json={
            "key": str(uuid4()), "action": "reviewed_findings",
            "input": {"decomposition_run_id": source["id"], "proposition_ids": [proposition["id"]]},
        })
        result = until(client, base.split("/")[-1], response.json()["id"])
        assert result["status"] == "needs_review", result
        assert result["stage"] == "review_evidence"
        assert set(result["outputs"]) == {"retrieval"}
        assert not provider.calls
