"""Build a tiny state.vscdb fixture for unit tests."""
import json
import sqlite3
from pathlib import Path

out = Path("tests/fixtures/cursor-state-mini")
out.mkdir(parents=True, exist_ok=True)
db_path = out / "state.vscdb"
if db_path.exists():
    db_path.unlink()

c = sqlite3.connect(str(db_path))
c.execute(
    """
    CREATE TABLE composerHeaders (
      composerId TEXT PRIMARY KEY,
      workspaceId TEXT,
      createdAt INTEGER,
      lastUpdatedAt INTEGER,
      isArchived INTEGER,
      isSubagent INTEGER,
      recency INTEGER,
      checkpointAt INTEGER,
      subagentTypeName TEXT,
      value TEXT
    )
    """
)
c.execute("CREATE TABLE cursorDiskKV (key TEXT PRIMARY KEY, value BLOB)")
c.execute("CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value BLOB)")

cid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
c.execute(
    "INSERT INTO composerHeaders VALUES (?,?,?,?,?,?,?,?,?,?)",
    (cid, "ws1", 1700000000000, 1700000001000, 0, 0, 1700000001000, 0, "", "{}"),
)
# archived — should be skipped
c.execute(
    "INSERT INTO composerHeaders VALUES (?,?,?,?,?,?,?,?,?,?)",
    ("archived-id", "ws1", 1, 1, 1, 0, 1, 0, "", "{}"),
)

composer = {
    "name": "Fixture chat",
    "fullConversationHeadersOnly": [
        {"bubbleId": "b-user", "type": 1},
        {"bubbleId": "b-asst", "type": 2},
    ],
}
c.execute(
    "INSERT INTO cursorDiskKV VALUES (?, ?)",
    (f"composerData:{cid}", json.dumps(composer).encode("utf-8")),
)
c.execute(
    "INSERT INTO cursorDiskKV VALUES (?, ?)",
    (
        f"bubbleId:{cid}:b-user",
        json.dumps({"type": 1, "text": "hello fixture", "bubbleId": "b-user"}).encode(
            "utf-8"
        ),
    ),
)
c.execute(
    "INSERT INTO cursorDiskKV VALUES (?, ?)",
    (
        f"bubbleId:{cid}:b-asst",
        json.dumps({"type": 2, "text": "hi back", "bubbleId": "b-asst"}).encode("utf-8"),
    ),
)
# poison — must never be selected by whitelist helpers
c.execute(
    "INSERT INTO cursorDiskKV VALUES (?, ?)",
    ("cursorAuth/accessToken", b"SECRET_TOKEN_DO_NOT_READ"),
)
c.execute(
    "INSERT INTO ItemTable VALUES (?, ?)",
    ("cursorAuth/refreshToken", b"SECRET_REFRESH"),
)

c.commit()
c.close()
print("wrote", db_path, "size", db_path.stat().st_size)
