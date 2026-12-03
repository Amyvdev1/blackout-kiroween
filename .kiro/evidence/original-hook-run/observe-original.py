"""Read Windows process metadata and exit codes. Never invoke or wrap the hook."""
import ctypes as c
from ctypes import wintypes as w
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import time

k = c.WinDLL("kernel32", use_last_error=True)
n = c.WinDLL("ntdll")

class Entry(c.Structure):
    _fields_ = [("size", w.DWORD), ("usage", w.DWORD), ("pid", w.DWORD),
                ("heap", c.c_size_t), ("module", w.DWORD), ("threads", w.DWORD),
                ("parent", w.DWORD), ("priority", w.LONG), ("flags", w.DWORD),
                ("exe", w.WCHAR * 260)]

class UnicodeString(c.Structure):
    _fields_ = [("length", w.USHORT), ("maximum", w.USHORT), ("buffer", c.c_void_p)]

def api(fn, returns, *args):
    fn.restype, fn.argtypes = returns, list(args)
    return fn

snapshot = api(k.CreateToolhelp32Snapshot, w.HANDLE, w.DWORD, w.DWORD)
first = api(k.Process32FirstW, w.BOOL, w.HANDLE, c.POINTER(Entry))
next_entry = api(k.Process32NextW, w.BOOL, w.HANDLE, c.POINTER(Entry))
close = api(k.CloseHandle, w.BOOL, w.HANDLE)
open_process = api(k.OpenProcess, w.HANDLE, w.DWORD, w.BOOL, w.DWORD)
query = api(n.NtQueryInformationProcess, w.LONG, w.HANDLE, w.ULONG, c.c_void_p, w.ULONG, c.POINTER(w.ULONG))
wait = api(k.WaitForSingleObject, w.DWORD, w.HANDLE, w.DWORD)
exit_code = api(k.GetExitCodeProcess, w.BOOL, w.HANDLE, c.POINTER(w.DWORD))

def processes():
    h = snapshot(2, 0)
    row = Entry()
    row.size = c.sizeof(row)
    result = {}
    try:
        valid = first(h, c.byref(row))
        while valid:
            result[row.pid] = (row.exe.lower(), row.parent)
            valid = next_entry(h, c.byref(row))
    finally:
        close(h)
    return result

def cmdline(h):
    buf = c.create_string_buffer(131072)
    size = w.ULONG()
    if query(h, 60, buf, len(buf), c.byref(size)) < 0:
        return ""
    line = UnicodeString.from_buffer(buf)
    return c.wstring_at(line.buffer, line.length // 2) if line.length else ""

def utc():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")

def main():
    hook = json.loads(Path(".kiro/hooks/verify-intake-evidence-and-plan-explanations.json").read_text(encoding="utf-8-sig"))["hooks"][0]
    print(hook["name"], "| enabled:", hook["enabled"], "|", hook["trigger"])
    print(hook["action"]["command"])
    print("Observing Windows child process exits. Waiting for a Kiro save...", flush=True)
    seen = set(processes())
    pending = {}
    out = Path(__file__).with_name("observed-" + datetime.now().strftime("%H%M%S") + ".jsonl")
    until = time.monotonic() + 300
    while time.monotonic() < until:
        rows = processes()
        for pid in rows.keys() - seen:
            exe, parent = rows[pid]
            if exe != "node.exe":
                continue
            h = open_process(0x101000, False, pid)
            if not h:
                continue
            match = re.search(r"exhibit[/\\](check-spec-trace|check-intake)\.cjs\b", cmdline(h))
            lineage = []
            ancestor = parent
            while ancestor in rows and len(lineage) < 12:
                name, older = rows[ancestor]
                lineage.append({"exe": name, "pid": ancestor})
                if name == "kiro.exe" or ancestor == older:
                    break
                ancestor = older
            if match and any(a["exe"] == "kiro.exe" for a in lineage):
                pending[pid] = (h, dict(script=match.group(0), pid=pid, parent=parent, ancestry=lineage, startedObservedUTC=utc()))
            else:
                close(h)
        seen = set(rows)
        for pid, (h, info) in list(pending.items()):
            if wait(h, 0) != 0:
                continue
            code = w.DWORD()
            if exit_code(h, c.byref(code)):
                info.update(exitCode=code.value, endObservedUTC=utc())
                print(info["endObservedUTC"], info["script"], "exit", code.value, "| parent", info["parent"], flush=True)
                with out.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(info) + "\n")
            close(h)
            del pending[pid]
        time.sleep(.008)

if __name__ == "__main__":
    main()
