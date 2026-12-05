"""Build a tiny Orca agent-session-journal.db fixture (outcomes CRDT + legacy rows)."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "tests" / "fixtures" / "orca-journal-mini" / "agent-session-journal.db"


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    if OUT.exists():
        OUT.unlink()
    con = sqlite3.connect(OUT)
    con.execute("pragma user_version = 4")
    con.executescript(
        """
        create table agent_session_records(
          session_id text primary key,
          record_json text not null
        );
        create table journal_rows(
          session_id text not null,
          epoch text not null,
          seq integer not null,
          ts integer,
          row_json text not null,
          primary key (session_id, epoch, seq)
        );
        create table journal_sessions(
          session_id text primary key,
          workspace_id text,
          epoch text
        );
        create table journal_outcome_generations(
          generation integer primary key,
          session_id text not null,
          epoch text not null
        );
        create table journal_outcome_epochs(
          session_id text not null,
          epoch text not null,
          generation integer not null,
          format integer,
          through_seq integer,
          prefix_seq integer,
          primary key (session_id, epoch)
        );
        create table journal_outcomes(
          generation integer not null,
          seq integer not null,
          field text not null,
          entry_key text not null,
          format integer,
          ordinal text not null,
          value_json text,
          deleted integer not null default 0
        );
        """
    )
    sid = "ses_orca_1"
    epoch = "ep-fixture-1"
    record = {
        "schemaVersion": 2,
        "sessionId": sid,
        "title": "Orca fixture",
        "provider": "codex",
        "createdAt": 1700000000000,
        "updatedAt": 1700000009000,
        "location": {"workspaceId": "ws_fixture", "cwd": "/tmp/orca-demo"},
    }
    con.execute(
        "insert into agent_session_records(session_id, record_json) values(?,?)",
        (sid, json.dumps(record)),
    )
    # Pointer row only (must NOT become a message)
    con.execute(
        "insert into journal_rows(session_id, epoch, seq, ts, row_json) values(?,?,?,?,?)",
        (
            sid,
            epoch,
            1,
            1700000000000,
            json.dumps({"v": 5, "kind": "outcomes", "epoch": epoch, "seq": 1, "ts": 1700000000000}),
        ),
    )
    con.execute(
        "insert into journal_sessions(session_id, workspace_id, epoch) values(?,?,?)",
        (sid, "ws_fixture", epoch),
    )
    con.execute(
        "insert into journal_outcome_generations(generation, session_id, epoch) values(?,?,?)",
        (1, sid, epoch),
    )
    con.execute(
        "insert into journal_outcome_epochs(session_id, epoch, generation, format, through_seq, prefix_seq) values(?,?,?,?,?,?)",
        (sid, epoch, 1, 3, 4, 0),
    )

    def item(item_id, revision, body, sequence, ts):
        return {
            "itemId": item_id,
            "revision": revision,
            "body": body,
            "sequence": sequence,
            "observedAt": ts,
            "turnScope": {"kind": "thread"},
        }

    patches = [
        # draft then higher revision for same itemId
        (
            1,
            1,
            "items",
            json.dumps("orca:u1"),
            3,
            "s1:0",
            json.dumps(
                item(
                    "orca:u1",
                    0,
                    {"kind": "message", "role": "user", "blocks": [{"type": "text", "text": "hello orca draft"}]},
                    1,
                    1700000001000,
                )
            ),
            0,
        ),
        (
            1,
            2,
            "items",
            json.dumps("orca:u1"),
            3,
            "s2:0",
            json.dumps(
                item(
                    "orca:u1",
                    2,
                    {"kind": "message", "role": "user", "blocks": [{"type": "text", "text": "hello orca"}]},
                    2,
                    1700000002000,
                )
            ),
            0,
        ),
        (
            1,
            3,
            "items",
            json.dumps("orca:a1"),
            3,
            "s3:0",
            json.dumps(
                item(
                    "orca:a1",
                    0,
                    {
                        "kind": "message",
                        "role": "assistant",
                        "blocks": [
                            {"type": "text", "text": "orca assistant reply"},
                            {"type": "tool-call", "name": "bash", "arguments": {"cmd": "ls"}},
                        ],
                    },
                    3,
                    1700000003000,
                )
            ),
            0,
        ),
        (
            1,
            4,
            "items",
            json.dumps("orca:status1"),
            3,
            "s4:0",
            json.dumps(
                item(
                    "orca:status1",
                    0,
                    {"kind": "status", "text": "journal_bound_exceeded", "tone": "error"},
                    4,
                    1700000004000,
                )
            ),
            0,
        ),
        # turn item should be ignored
        (
            1,
            5,
            "items",
            json.dumps("legacy:turn1"),
            3,
            "s5:0",
            json.dumps(
                item(
                    "legacy:turn1",
                    1,
                    {"kind": "turn", "turnId": "t1", "state": "completed"},
                    5,
                    1700000005000,
                )
            ),
            0,
        ),
    ]
    con.executemany(
        "insert into journal_outcomes(generation,seq,field,entry_key,format,ordinal,value_json,deleted) values(?,?,?,?,?,?,?,?)",
        patches,
    )
    con.commit()
    con.close()
    print("wrote", OUT)


if __name__ == "__main__":
    main()
