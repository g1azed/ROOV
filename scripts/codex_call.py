#!/usr/bin/env python3
"""Codex(직원) 한 번 호출 래퍼. 지휘자(Claude Code)가 쓴다.

- 셸을 거치지 않는다: 실행 파일과 인수를 배열로 넘긴다(eval·문자열 조합 없음).
- 작업 폴더 하나만 --cd 로 고정, 추가 폴더(--add-dir) 없음, 기본 read-only.
- 새 프로세스 그룹에서 실행하고, 시간 초과 시 그룹 전체(후손 포함)를 종료한다.
- 결과 구분: ok(실제 응답) / empty(빈 응답) / timeout / error(종료 코드).
- 오류 요약은 마지막 몇 줄만, 이메일·키·토큰 형태는 가린다.

사용:
  python3 scripts/codex_call.py --cd <폴더> --model <카탈로그 ID> [--timeout 60] [--sandbox read-only] "<문장>"
모델 ID 확인: <codex> debug models  (설치된 도움말에 있는 공식 카탈로그 명령)
"""
import argparse
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time

CANDIDATES = [
    "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex",
    "/Applications/Codex.app/Contents/Resources/codex",
]

REDACT = [
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "<email>"),
    (re.compile(r"\b(sk|rk|pk)-[A-Za-z0-9_-]{8,}"), "<key>"),
    (re.compile(r"\beyJ[A-Za-z0-9._-]{10,}"), "<token>"),
    (re.compile(r"(?i)(bearer|authorization|api[_-]?key|token)\s*[:=]\s*\S+"), r"\1=<hidden>"),
]


def redact(text: str) -> str:
    for pat, rep in REDACT:
        text = pat.sub(rep, text)
    return text


def find_codex() -> str:
    found = shutil.which("codex")
    if found:
        return found
    for p in CANDIDATES:
        if os.path.isfile(p) and os.access(p, os.X_OK):
            return p
    sys.exit("codex CLI를 찾지 못했습니다 (PATH, ChatGPT 앱 번들 모두 없음).")


def group_alive(pgid: int) -> bool:
    try:
        os.killpg(pgid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cd", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--timeout", type=float, default=60.0)
    ap.add_argument("--sandbox", default="read-only", choices=["read-only", "workspace-write"])
    ap.add_argument("prompt")
    a = ap.parse_args()

    workdir = os.path.realpath(a.cd)
    if not os.path.isdir(workdir):
        sys.exit(f"작업 폴더가 없습니다: {workdir}")

    out_dir = tempfile.mkdtemp(prefix="codex_call_")
    last_msg = os.path.join(out_dir, "last.txt")
    argv = [
        find_codex(), "exec",
        "--sandbox", a.sandbox,
        "--cd", workdir,
        "--model", a.model,
        "--skip-git-repo-check",
        "--ephemeral",
        "--color", "never",
        "--output-last-message", last_msg,
        a.prompt,
    ]

    t0 = time.monotonic()
    proc = subprocess.Popen(
        argv, cwd=workdir, stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        start_new_session=True,  # 새 프로세스 그룹 = 후손까지 한 번에 종료 가능
    )
    pgid = proc.pid
    timed_out = False
    try:
        stdout, stderr = proc.communicate(timeout=a.timeout)
    except subprocess.TimeoutExpired:
        timed_out = True
        os.killpg(pgid, signal.SIGTERM)
        try:
            stdout, stderr = proc.communicate(timeout=5)
        except subprocess.TimeoutExpired:
            os.killpg(pgid, signal.SIGKILL)
            stdout, stderr = proc.communicate()
    elapsed = round(time.monotonic() - t0, 1)

    # 후손이 남았는지 확인 후 남았으면 강제 종료
    leftovers = group_alive(pgid)
    if leftovers:
        try:
            os.killpg(pgid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        time.sleep(0.5)
        leftovers = group_alive(pgid)

    reply = ""
    if os.path.isfile(last_msg):
        with open(last_msg, encoding="utf-8", errors="replace") as f:
            reply = f.read().strip()
    shutil.rmtree(out_dir, ignore_errors=True)

    if timed_out:
        status = "timeout"
    elif proc.returncode != 0:
        status = "error"
    elif not reply:
        status = "empty"
    else:
        status = "ok"

    err_tail = "\n".join(
        (stderr or b"").decode("utf-8", "replace").strip().splitlines()[-6:]
    )
    print(json.dumps({
        "status": status,
        "exit_code": proc.returncode,
        "seconds": elapsed,
        "descendants_left": leftovers,
        "reply": redact(reply),
        "error_summary": redact(err_tail) if status != "ok" else "",
    }, ensure_ascii=False, indent=2))
    return 0 if status == "ok" else 1


if __name__ == "__main__":
    sys.exit(main())
