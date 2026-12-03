"""Run the independent review checks against this checkout, one command at a time."""
import argparse
import functools
import os
import re
import subprocess
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PORTFOLIO = ['check-answer-preview', 'check-county-release-dec02', 'check-general-review',
             'check-studio', 'check-tool-directory', 'check-real-cases', 'check-luxury-edition', 'check-all-screens']
EXHIBIT = ['check-live-parity', 'check-live-sweep', 'check-server-engine', 'check-incident-replay', 'check-backlog',
           'experiment-intake-boundary', 'check-intake', 'check-spec-trace', 'check-properties', 'check-plan-explanations',
           'check-verify-ui', 'check-first-visit', 'check-judge-path', 'check-workspace', 'check-ui',
           'check-design', 'check-motion', 'check-server-ui', 'check-incident-ui', 'check-answer-claims',
           'check-judge-prediction', 'check-judge-trial', 'check-counterexample', 'check-languages']
PYTHON = [['-m', 'unittest', 'discover', '-s', 'tests'], ['exhibit/build.py', '--check'],
          ['comparison/run_comparison.py'], ['comparison/check_server_preflight.py'],
          ['judge/build_entry.py', '--check'], ['exhibit/record-server-http.py', '--check'],
          ['review/check_readme_reproduce.py'], ['judge/check_kiro_writes.py'],
          ['judge/machine-comparison/compare.py', '--check'], ['judge/trace-replay/reproduce.py']]

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

class ReviewServer(ThreadingHTTPServer):
    request_queue_size = 128

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--retry', nargs='+', choices=EXHIBIT+PORTFOLIO,
                        help='Append fresh results for named checks to the existing transcript')
    retry = parser.parse_args().retry
    results = ROOT / 'review' / 'check-output.txt'
    with tempfile.TemporaryDirectory() as temp, ReviewServer(
        ('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT))
    ) as server, results.open('a' if retry else 'w', encoding='utf8', newline='\n') as log:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        scratch = Path(temp)
        (scratch / 'results').mkdir()
        base = 'http://127.0.0.1:' + str(server.server_port)
        entries = [('python ' + ' '.join(a), [sys.executable, *a]) for a in PYTHON]
        for name in EXHIBIT:
            script = 'exhibit/' + name + '.cjs'
            entries.append(('node ' + script, ['node', script]))
        entries.append(('node judge/trace-replay/check.cjs', ['node', 'judge/trace-replay/check.cjs']))
        for name in PORTFOLIO:
            script = 'judge/' + name + '.cjs'
            source = (ROOT / script).read_text(encoding='utf-8-sig')
            source = source.replace('http://127.0.0.1:8792', base)
            source = source.replace('../exhibit', (ROOT / 'exhibit').as_posix(), 1) if name in ('check-general-review','check-county-release-dec02','check-answer-preview') else source
            dest = scratch / (name + '.cjs')
            dest.write_text(source, encoding='utf8')
            args = ['node', str(dest)]
            if name == 'check-answer-preview':
                args.append(base + '/exhibit/verify.html')
            entries.append(('node ' + script, args))
        bad = 0
        for label, args in entries:
            if retry and Path(label.split()[-1]).stem not in retry:
                continue
            print('RUN', label, flush=True)
            try:
                proc = subprocess.run(args, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                      timeout=420, env={**os.environ, 'PYTHONIOENCODING':'utf-8'})
                output = proc.stdout
                status = 'PASS' if proc.returncode == 0 else 'FAIL (exit %s)' % proc.returncode
            except subprocess.TimeoutExpired as exc:
                output = exc.stdout or b''
                status = 'FAIL (420-second timeout)'
            except OSError as exc:
                output = str(exc).encode()
                status = 'NOT RUN'
            report = output.decode('utf8', errors='replace').replace('\r\n', '\n').replace(str(scratch), '<runner>')
            for path, labelpath in [(str(ROOT), '<checkout>'), (str(Path.home()), '<user-home>')]:
                report = re.sub(re.escape(path), lambda _:labelpath, report, flags=re.I)
                report = re.sub(re.escape(path.replace(chr(92), '/')), lambda _:labelpath, report, flags=re.I)
            log.write(('## Retry: ' if retry else '## ') + label + ' | ' + status + '\n' + report.rstrip() + '\n\n')
            log.flush()
            print(status, label, flush=True)
            bad += status != 'PASS'
        server.shutdown()
    return int(bool(bad))

if __name__ == '__main__':
    raise SystemExit(main())
