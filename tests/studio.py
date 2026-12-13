"""Exercise the hosted Studio contract against the real household grants."""

from uuid import uuid4


def exercise(app, role, account):
    clients = [app.test_client(), app.test_client()]
    code = [str(uuid4()), str(uuid4())]
    _, household = account(code[0])
    second, _ = account(code[1], household)
    origin = {"Origin": "http://localhost"}
    native = {"X-Companion-Request": "1"}
    with role("companion_web"):
        login = clients[0].get("/join")
        invalid = clients[0].post("/join", data={"code": "invalid"}, headers=origin)
        assert (login.status_code, invalid.status_code) == (200, 401)
        for response in (login, invalid):
            assert "<h1>Chowchow Labs</h1>" in response.text
            assert "Chow Chow journal" in response.text
        for client, key in zip(clients, code):
            assert client.get("/").location == "/join"
            assert (
                client.post("/join", data={"code": key}, headers=origin).status_code
                == 303
            )
            assert "Skip to journal" in client.get("/patient/studio/").text
        owner, viewer = clients
        snapshot = owner.get("/api/journal").json
        state = snapshot["state"]
        profile = state["profile"]
        state["profiles"][profile] = "Test journal"
        state["entries"] = [
            dict(
                id="entry-1",
                p=profile,
                title="Test walk",
                date="2026-12-02",
                time="14:30",
                type="Measurement",
                metric="walking",
                value=20,
                unit="min",
            )
        ]
        state["threads"] = [dict(id="thread", p=profile, messages=[])]
        res = owner.put("/api/journal", json=snapshot, headers=origin)
        assert res.status_code == 200, res.text
        assert (
            owner.put("/api/journal", json=snapshot, headers=origin).status_code == 409
        )
        assert owner.get("/api/journal").json["state"]["entries"] == state["entries"]
        assert viewer.get("/api/journal").json["state"]["entries"] == []
        pid = owner.get("/api/me").json["profiles"][0]["id"]
        grant = "/api/profiles/" + pid + "/access"
        assert (
            owner.post(
                grant,
                json={"account_id": second, "permission": "viewer"},
                headers=native,
            ).status_code
            == 200
        )
        shared = viewer.get("/api/journal").json
        assert shared["state"]["entries"] == state["entries"]
        shared["state"]["entries"] = []
        assert (
            viewer.put("/api/journal", json=shared, headers=origin).status_code == 403
        )
        assert (
            owner.post(
                grant,
                json={"account_id": second, "permission": "remove"},
                headers=native,
            ).status_code
            == 200
        )
        assert viewer.get("/api/journal").json["state"]["entries"] == []
        assert (
            viewer.put("/api/journal", json=shared, headers=origin).status_code == 409
        )
        assert (
            owner.put(
                "/api/journal",
                json=snapshot,
                headers={"Origin": "https://unrelated.example"},
            ).status_code
            == 403
        )
        fresh = owner.get("/api/journal").json
        fresh["state"]["entries"] = []
        assert owner.put("/api/journal", json=fresh, headers=origin).status_code == 200
        assert not owner.get("/api/profiles/" + pid + "/entries").json["items"]
