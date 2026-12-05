"""Build a tiny OpenCode v2 opencode.db fixture for Node tests.

Mirrors desktop layout: session_message.data.content often empty; prose in session_part;
user prompt also in metadata.displayText.
"""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "tests" / "fixtures" / "opencode-mini" / "opencode.db"


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    if OUT.exists():
        OUT.unlink()
    con = sqlite3.connect(OUT)
    con.executescript(
        """
        create table session_v2(
          id text primary key,
          project_id text,
          directory text,
          title text,
          version text,
          time_created integer,
          time_updated integer,
          time_archived integer
        );
        create table session_message(
          id text primary key,
          session_id text not null,
          type text not null,
          seq integer not null,
          time_created integer,
          time_updated integer,
          data text not null
        );
        create table session_part(
          message_id text not null,
          session_id text not null,
          ordinal integer not null,
          type text not null,
          call_id text,
          time_created integer,
          time_updated integer,
          data text not null,
          primary key (message_id, ordinal)
        );
        """
    )
    con.execute(
        """insert into session_v2(id, project_id, directory, title, version, time_created, time_updated, time_archived)
           values(?,?,?,?,?,?,?,?)""",
        (
            "ses_fixture_1",
            "proj",
            "/tmp/demo",
            "OpenCode fixture",
            "2.0.0",
            1700000000000,
            1700000005000,
            None,
        ),
    )
    con.execute(
        """insert into session_message(id, session_id, type, seq, time_created, time_updated, data)
           values(?,?,?,?,?,?,?)""",
        (
            "msg_u1",
            "ses_fixture_1",
            "user",
            1,
            1700000000000,
            1700000000000,
            json.dumps(
                {
                    "metadata": {"displayText": "hello opencode"},
                    "time": {"created": 1700000000000},
                }
            ),
        ),
    )
    con.execute(
        """insert into session_message(id, session_id, type, seq, time_created, time_updated, data)
           values(?,?,?,?,?,?,?)""",
        (
            "msg_a1",
            "ses_fixture_1",
            "assistant",
            2,
            1700000001000,
            1700000001000,
            json.dumps(
                {
                    "time": {"created": 1700000001000},
                    "agent": "build",
                    "content": [],
                }
            ),
        ),
    )
    con.execute(
        """insert into session_part(message_id, session_id, ordinal, type, call_id, time_created, time_updated, data)
           values(?,?,?,?,?,?,?,?)""",
        (
            "msg_a1",
            "ses_fixture_1",
            0,
            "text",
            None,
            1700000001000,
            1700000001000,
            json.dumps({"type": "text", "text": "opencode assistant reply"}),
        ),
    )
    con.commit()
    con.close()
    print("wrote", OUT)


if __name__ == "__main__":
    main()
