import datetime

from app.models import PullRequest, Student, SyncLog

NOON = datetime.datetime(2026, 12, 28, 12, 0)


def test_api_timestamps_are_marked_as_utc(client, db_session):
    """Browsers read a timestamp without a zone as local time, which is 5.5 hours off in India."""
    student = Student(github_username="clock-test", profile_url="test", last_synced_at=NOON, created_at=NOON)
    db_session.add(student)
    db_session.flush()
    db_session.add_all([
        PullRequest(student_id=student.id, github_id=771100, github_node_id="clock-pr", repository_full_name="org/clock",
                    repository_owner="org", repository_name="clock", pr_number=1, title="Test", html_url="test",
                    state="closed", status="MERGED", author_username="clock-test", created_at_github=NOON, merged_at=NOON),
        SyncLog(student_id=student.id, status="SUCCESS", started_at=NOON, finished_at=NOON),
    ])
    db_session.commit()
    try:
        expected = "2026-12-28T12:00:00Z"
        profile = client.get(f"/api/students/{student.id}").json()
        assert profile["last_synced_at"] == profile["created_at"] == expected
        stats = client.get(f"/api/students/{student.id}/statistics").json()
        assert stats["last_synced_at"] == expected
        assert stats["sync_info"]["last_successful_sync"] == stats["sync_info"]["last_attempted_sync"] == expected
        pr = client.get(f"/api/pull-requests?student_id={student.id}").json()["items"][0]
        assert pr["created_at_github"] == pr["merged_at"] == expected and pr["closed_at"] is None
        log = client.get(f"/api/sync-logs?student_id={student.id}").json()[0]
        assert log["started_at"] == log["finished_at"] == expected
        board = client.get("/api/dashboard/leaderboard?limit=50&sort_by=total").json()
        assert all(row["last_synced_at"] is None or row["last_synced_at"].endswith("Z") for row in board)
        assert client.get("/api/sync-status").json()["last_sync"]["started_at"].endswith("Z")
        assert client.get("/api/scopes").json()[0]["created_at"].endswith("Z")
    finally:
        db_session.delete(student)
        db_session.commit()
