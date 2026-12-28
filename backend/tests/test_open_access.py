import pytest


@pytest.mark.parametrize("path", [
    "/students", "/scopes", "/pull-requests", "/dashboard/summary", "/sync-status", "/reports/csv",
])
def test_routes_need_no_login(client, path):
    assert "Authorization" not in client.headers
    assert client.get("/api" + path).status_code == 200


@pytest.mark.parametrize("method,path", [("POST", "/auth/login"), ("POST", "/auth/logout"), ("GET", "/auth/me")])
def test_login_routes_are_gone(client, method, path):
    assert client.request(method, "/api" + path).status_code == 404
