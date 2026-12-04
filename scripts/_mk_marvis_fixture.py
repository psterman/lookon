# -*- coding: utf-8 -*-
import os
import sqlite3
from pathlib import Path

root = Path(__file__).resolve().parents[1]
p = root / "tests" / "fixtures" / "marvis-mini.db"
p.parent.mkdir(parents=True, exist_ok=True)
if p.exists():
    p.unlink()
c = sqlite3.connect(str(p))
c.executescript(
    """
    create table conversations (
      conversation_id text, title text, status text, created_at text, updated_at text
    );
    create table messages (
      conversation_id text, response_id text, message_id text, message_seq integer,
      role text, content text, metadata text, tool_calls text, created_at text
    );
    insert into conversations values (
      'c1','合成会话','active','2026-01-01T00:00:00.000Z','2026-01-01T00:01:00.000Z'
    );
    insert into messages values (
      'c1','r1','m1',1,'user','你好 Marvis','{}',null,'2026-01-01T00:00:01.000Z'
    );
    insert into messages values (
      'c1','r1','m2',2,'assistant','中间稿','{}',null,'2026-01-01T00:00:02.000Z'
    );
    insert into messages values (
      'c1','r1','m3',3,'assistant','最终回答','{"isFinal":true}',null,'2026-01-01T00:00:03.000Z'
    );
    """
)
c.commit()
c.close()
print("wrote", p, p.stat().st_size)
