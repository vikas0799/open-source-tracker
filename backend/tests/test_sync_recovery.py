"""Syncs that must finish: unavailable repositories, renames and missing code counts."""
import datetime
import json
import sys
from pathlib import Path

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from app.database.session import Base, utcnow
from app.models import PullRequest, Student
from app.services.github_client import GitHubApiError, GitHubClient, GitHubRateLimitError
from app.services.sync_service import SyncService
from scripts.sync_batch import run_batch

COUNTS = dict(commits=3, additions=120, deletions=8, changed_files=5, merged_by="maintainer",
              base_branch="main", head_branch="fix")


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine, autoflush=False) as session:
        yield session


@pytest.fixture
def student(db):
    student = Student(github_username="stu", profile_url="test", last_synced_at=utcnow() - datetime.timedelta(hours=5))
    db.add(student)
    db.commit()
    return student


def stored_pr(db, student, number, **values):
    pr = PullRequest(**{**dict(
        student_id=student.id, github_id=number, github_node_id=f"PR_{number}", repository_full_name="org/repo",
        repository_owner="org", repository_name="repo", pr_number=number, title="Stored", html_url="test",
        state="open", status="OPEN", author_username="stu", created_at_github=utcnow(),
    ), **values})
    db.add(pr)
    db.commit()
    return pr


def search_item(number):
    return dict(id=number, node_id=f"PR_{number}", number=number, state="open", title="Found", user={"login": "stu"},
                created_at="2026-12-01T20:00:00Z", pull_request={"merged_at": None},
                html_url=f"https://github.com/org/repo/pull/{number}",
                repository_url="https://api.github.com/repos/org/repo")


class Client(GitHubClient):
    def __init__(self, items=(), detail_error=None, counts=None, token="example"):
        super().__init__(token=token)
        self.items, self.detail_error, self.counts, self.requested = list(items), detail_error, counts or {}, []

    def search_pull_requests(self, **kwargs):
        return {"total_count": len(self.items), "items": self.items, "incomplete_results": False}

    def get_pull_request_details(self, owner, repo, number):
        raise self.detail_error

    def get_pull_request_counts(self, node_ids):
        self.requested.append(node_ids)
        if isinstance(self.counts, Exception):
            raise self.counts
        return {node: self.counts[node] for node in node_ids if node in self.counts}


@pytest.mark.parametrize("status", [403, 404, 410, 451])
def test_unavailable_repository_does_not_requeue_the_student_forever(db, student, status):
    pr = stored_pr(db, student, 7)
    before = student.last_synced_at
    client = Client(detail_error=GitHubApiError("gone", status_code=status))
    assert run_batch(db, client)["completed"] == 1
    db.refresh(student)
    assert student.last_synced_at > before
    assert run_batch(db, client)["enqueued"] == 0
    db.refresh(pr)
    assert pr.status == "OPEN"


@pytest.mark.parametrize("error", [GitHubApiError("down", status_code=502), GitHubApiError("connection failed")])
def test_temporary_failure_is_still_retried(db, student, error):
    stored_pr(db, student, 7)
    before = student.last_synced_at
    assert SyncService(db, Client(detail_error=error)).sync_student(student.id)["status"] == "PARTIAL"
    assert student.last_synced_at == before


def test_counts_fill_new_and_previously_stored_prs(db, student):
    old = stored_pr(db, student, 1, state="closed", status="MERGED")
    done = stored_pr(db, student, 2, state="closed", status="MERGED", base_branch="main", additions=9)
    client = Client([search_item(3)], counts={"PR_1": COUNTS, "PR_3": COUNTS})
    assert SyncService(db, client).sync_student(student.id)["status"] == "SUCCESS"
    new = db.query(PullRequest).filter_by(pr_number=3).one()
    for pr in (old, new):
        db.refresh(pr)
        assert {name: getattr(pr, name) for name in COUNTS} == COUNTS
    assert client.requested == [["PR_3", "PR_1"]]
    assert done.additions == 9
    # Only pull requests that changed or still lack counts are requested again.
    client.items = []
    client.detail_error = GitHubApiError("gone", status_code=404)
    SyncService(db, client).sync_student(student.id)
    assert len(client.requested) == 1


def test_updated_pr_refreshes_its_counts(db, student):
    pr = stored_pr(db, student, 4, base_branch="main", additions=1)
    SyncService(db, Client([search_item(4)], counts={"PR_4": COUNTS})).sync_student(student.id)
    db.refresh(pr)
    assert pr.additions == 120


@pytest.mark.parametrize("error, requests", [
    (GitHubRateLimitError("limit"), 1), (GitHubApiError("down", status_code=502), 3), (httpx.ReadError("reset"), 3),
])
def test_missing_counts_never_fail_the_sync_or_erase_known_values(db, student, error, requests):
    known = stored_pr(db, student, 1, base_branch="main", additions=9)
    client = Client([search_item(n) for n in range(1, 220)], counts=error)
    assert SyncService(db, client).sync_student(student.id)["status"] == "SUCCESS"
    db.refresh(known)
    assert known.additions == 9 and known.base_branch == "main"
    assert len(client.requested) == requests
    assert max(map(len, client.requested)) == 50


def test_counts_are_skipped_without_a_token(db, student):
    client = Client([search_item(1)], token="")
    assert SyncService(db, client).sync_student(student.id)["status"] == "SUCCESS"
    assert client.requested == []


def test_client_reads_counts_in_order_and_skips_unavailable_prs(monkeypatch):
    def respond(self, request):
        assert request.method == "POST" and str(request.url) == "https://api.github.com/graphql"
        assert json.loads(request.content)["variables"] == {"ids": ["PR_a", "PR_b", "PR_c"]}
        pr = dict(additions=4, deletions=2, changedFiles=1, baseRefName="main", headRefName="x" * 200,
                  commits={"totalCount": 6}, mergedBy=None)
        return httpx.Response(200, json={"data": {"nodes": [pr, None, {**pr, "mergedBy": {"login": "lead"}}]},
                                         "errors": [{"type": "NOT_FOUND"}]})

    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", respond)
    counts = GitHubClient(token="example").get_pull_request_counts(["PR_a", "PR_b", "PR_c"])
    assert list(counts) == ["PR_a", "PR_c"]
    assert counts["PR_a"] == dict(commits=6, additions=4, deletions=2, changed_files=1, merged_by=None,
                                  base_branch="main", head_branch="x" * 150)
    assert counts["PR_c"]["merged_by"] == "lead"


def test_client_rejects_a_response_without_data(monkeypatch):
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", lambda self, request: httpx.Response(
        200, json={"data": None, "errors": [{"type": "RATE_LIMITED"}]}))
    with pytest.raises(GitHubApiError):
        GitHubClient(token="example").get_pull_request_counts(["PR_a"])


def test_client_follows_renamed_repositories(monkeypatch):
    def respond(self, request):
        assert request.headers["Authorization"] == "Bearer example"
        if request.url.path == "/repos/old/name/pulls/1":
            return httpx.Response(301, headers={"Location": "https://api.github.com/repositories/5/pulls/1"})
        assert request.url.path == "/repositories/5/pulls/1"
        return httpx.Response(200, json={"number": 1})

    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", respond)
    assert GitHubClient(token="example").get_pull_request_details("old", "name", 1) == {"number": 1}
