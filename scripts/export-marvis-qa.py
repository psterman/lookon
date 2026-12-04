#!/usr/bin/env python3
"""把 Marvis 的 data.db 还原成一对一问答（Q/A）格式。

原理：Marvis 的每次用户提问对应一个 response_id；同一个 response_id 下
混有助手思考、工具调用、工具结果和多条最终回答。这里按 response_id 配对，
并选取该轮最后一条 isFinal 的助手消息作为用户看到的最终答案。

输出：
  marvis_qa.jsonl  每行一个问答对象，适合程序处理
  marvis_qa.md     按会话分组的 Markdown，适合人阅读
"""

import argparse
import json
import os
from collections import defaultdict
from datetime import datetime, timezone

def default_marvis_db():
    """Prefer %APPDATA%\\Tencent\\Marvis\\User\\*\\database\\data.db when present."""
    appdata = os.environ.get("APPDATA") or ""
    root = os.path.join(appdata, "Tencent", "Marvis", "User")
    if os.path.isdir(root):
        candidates = []
        for name in os.listdir(root):
            db = os.path.join(root, name, "database", "data.db")
            if os.path.isfile(db):
                candidates.append(db)
        if candidates:
            # Prefer the largest profile (main account), not merely newest mtime.
            candidates.sort(key=lambda p: os.path.getsize(p), reverse=True)
            return candidates[0]
    return os.path.join(root, "database", "data.db")


DEFAULT_DB = default_marvis_db()


def parse_meta(raw):
    if not raw:
        return {}
    try:
        value = json.loads(raw)
        return value if isinstance(value, dict) else {}
    except (ValueError, TypeError):
        return {}


def question_text(row):
    content = (row["content"] or "").strip()
    if content:
        return content
    meta = parse_meta(row["metadata"])
    names = [
        a.get("name") or a.get("path") or "附件"
        for a in meta.get("attachments", [])
        if isinstance(a, dict)
    ]
    if names:
        return "[仅附件] " + ", ".join(names)
    return "[空消息]"


def pick_answer(assistant_rows):
    """返回 (答案文本, 来源标记, 消息行)。"""
    if not assistant_rows:
        return "[该轮无助手回复]", "no_assistant", None

    finals = [r for r in assistant_rows if parse_meta(r["metadata"]).get("isFinal")]
    if finals:
        chosen = max(finals, key=lambda r: (r["message_seq"] or 0, r["created_at"] or ""))
        return (chosen["content"] or "").strip(), "isFinal", chosen

    finish_reasons = set()
    plain = []
    for r in assistant_rows:
        finish = parse_meta(r["metadata"]).get("finishReason") or parse_meta(r["metadata"]).get("finish_reason")
        if finish:
            finish_reasons.add(str(finish))
        tc = r["tool_calls"]
        has_tool_calls = tc and tc != "[]"
        if not has_tool_calls and (r["content"] or "").strip():
            plain.append(r)
    if plain:
        chosen = max(plain, key=lambda r: (r["message_seq"] or 0, r["created_at"] or ""))
        return (chosen["content"] or "").strip(), "fallback_plain", chosen

    nonempty = [r for r in assistant_rows if (r["content"] or "").strip()]
    if nonempty:
        chosen = max(nonempty, key=lambda r: (r["message_seq"] or 0, r["created_at"] or ""))
        reason = "cancelled" if "cancelled" in finish_reasons else "fallback_last"
        return (chosen["content"] or "").strip(), reason, chosen

    return "[该轮无文本回答]", "empty", assistant_rows[-1]


def build_pairs(conn):
    conn.row_factory = __import__("sqlite3").Row
    conversations = {
        r["conversation_id"]: dict(r)
        for r in conn.execute(
            "select conversation_id,title,status,created_at,updated_at from conversations"
        )
    }

    rows = list(
        conn.execute(
            "select conversation_id,response_id,message_id,message_seq,role,"
            "content,metadata,tool_calls,created_at from messages "
            "where role in ('user','assistant') order by conversation_id,message_seq"
        )
    )

    groups = defaultdict(lambda: {"user": None, "assistant": []})
    for r in rows:
        g = groups[(r["conversation_id"], r["response_id"])]
        if r["role"] == "user" and g["user"] is None:
            g["user"] = r
        elif r["role"] == "assistant":
            g["assistant"].append(r)

    pairs = []
    for (conv_id, resp_id), g in groups.items():
        user = g["user"]
        if user is None:
            continue
        answer, source, assistant = pick_answer(g["assistant"])
        conv = conversations.get(conv_id, {})
        pairs.append(
            {
                "conversation_id": conv_id,
                "conversation_title": conv.get("title") or "(无标题)",
                "conversation_created_at": conv.get("created_at"),
                "response_id": resp_id,
                "question": question_text(user),
                "answer": answer,
                "answer_source": source,
                "question_time": user["created_at"],
                "answer_time": assistant["created_at"] if assistant else None,
                "assistant_message_id": assistant["message_id"] if assistant else None,
            }
        )

    pairs.sort(
        key=lambda p: (
            p["conversation_created_at"] or "",
            p["question_time"] or "",
            p["response_id"],
        )
    )
    return pairs, conversations


def write_jsonl(path, pairs):
    with open(path, "w", encoding="utf-8") as f:
        for p in pairs:
            f.write(json.dumps(p, ensure_ascii=False) + "\n")


def write_markdown(path, pairs):
    by_conv = defaultdict(list)
    for p in pairs:
        by_conv[p["conversation_id"]].append(p)

    lines = [
        "# Marvis 对话导出：一对一问答",
        "",
        f"- 生成时间：{datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds')}",
        f"- 会话数：{len(by_conv)}",
        f"- 问答对数：{len(pairs)}",
        "- 配对依据：同一个 `response_id` 下的 user 消息与最后一条 `isFinal` 助手消息",
        "",
    ]
    for conv_id, items in by_conv.items():
        title = items[0]["conversation_title"]
        lines.extend(
            [
                "## " + title,
                "",
                f"`{conv_id}` · {len(items)} 轮",
                "",
            ]
        )
        for i, p in enumerate(items, 1):
            lines.extend(
                [
                    f"### 第 {i} 轮",
                    "",
                    "**问：**",
                    "",
                    p["question"] or "[空]",
                    "",
                    "**答：**",
                    "",
                    p["answer"] or "[空]",
                    "",
                    f"<sub>{p['question_time']} · {p['response_id']} · 来源: {p['answer_source']}</sub>",
                    "",
                    "---",
                    "",
                ]
            )
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def main():
    ap = argparse.ArgumentParser(
        description="从 Marvis data.db 导出 marvis_qa.jsonl（供过目导入；勿让插件直接选 AppData）"
    )
    default_out = os.path.join(os.path.expanduser("~"), "marvis_qa_export")
    ap.add_argument("--db", default=DEFAULT_DB, help="data.db 路径")
    ap.add_argument(
        "--out",
        default=default_out,
        help=f"输出目录（默认 {default_out}，Chrome 可选）",
    )
    args = ap.parse_args()

    db_path = os.path.abspath(args.db)
    out_dir = os.path.abspath(args.out)
    os.makedirs(out_dir, exist_ok=True)

    import sqlite3

    uri = "file:" + db_path.replace("\\", "/") + "?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    try:
        pairs, _ = build_pairs(conn)
    finally:
        conn.close()

    jsonl_path = os.path.join(out_dir, "marvis_qa.jsonl")
    md_path = os.path.join(out_dir, "marvis_qa.md")
    write_jsonl(jsonl_path, pairs)
    write_markdown(md_path, pairs)

    print(f"问答对: {len(pairs)}")
    print(f"JSONL: {jsonl_path}")
    print(f"Markdown: {md_path}")
    from collections import Counter

    print("答案来源统计:", dict(Counter(p["answer_source"] for p in pairs)))


if __name__ == "__main__":
    main()
