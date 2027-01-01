"""Continue only the user's selected propositions, using saved stage IDs."""


def screening_ids(results):
    # Match the dashboard's round-robin policy, including stable ties.
    queues = [
        sorted(result.passages, key=lambda p: -p.lexical_relevance)
        for result in results
    ]
    selected = []
    for index in range(max(map(len, queues), default=0)):
        for queue in queues:
            if index < len(queue) and queue[index].id not in selected:
                selected.append(queue[index].id)
                if len(selected) == 12:
                    return selected
    return selected


def reviewed_mapping(step, payload):
    retrieval = step("retrieval", payload)
    if not retrieval.results or any(
        r.status != "retrieved" or not r.passages for r in retrieval.results
    ):
        return None
    ids = screening_ids(retrieval.results)
    mapping = step("mapping", {"retrieval_run_id": retrieval.id, "passage_ids": ids})
    if (
        mapping.status != "completed"
        or any(r.status != "mapped" for r in mapping.results)
        or {r.passage_id for r in mapping.results} != set(ids)
    ):
        return None
    return mapping.id
