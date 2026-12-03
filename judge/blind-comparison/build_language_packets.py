"""Create self-contained language-selectable copies. The registered study files are read-only inputs."""
import json
from html.parser import HTMLParser
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
EXHIBIT = HERE.parents[1] / "exhibit"

class PacketText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.strings = set()
        self.skipped = None

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "pre", "code"}:
            self.skipped = tag

    def handle_endtag(self, tag):
        if tag == self.skipped:
            self.skipped = None

    def handle_data(self, data):
        if self.skipped is None:
            self.strings.add(" ".join(data.split()))

def packet_page(page):
    catalog = PacketText()
    catalog.feed(page)
    catalog.strings.add("Download requested. Return the CSV privately to the facilitator.")
    dictionaries = {}
    for code in ("es", "pt"):
        source = (EXHIBIT / "locales" / (code + ".js")).read_text(encoding="utf8")
        full = json.loads(source.split(" = ", 1)[1].rstrip(";\n"))
        dictionaries[code] = {text: full[text] for text in sorted(catalog.strings) if text in full}
    # Only the assigned packet's text is embedded. The answer key is never bundled.
    data = json.dumps(dictionaries, ensure_ascii=False).replace("<", "\\u003c")
    css = (EXHIBIT / "language.css").read_text(encoding="utf8")
    script = (EXHIBIT / "language.js").read_text(encoding="utf8")
    return page.replace("</html>", f'<style>{css}</style><script>window.blackoutLocales={data};</script><script>{script}</script></html>')

def main():
    output = HERE / "localized"
    output.mkdir(exist_ok=True)
    for source in sorted((HERE / "study/materials").glob("*-reviewer.zip")):
        with ZipFile(source) as original, ZipFile(output / source.name, "w") as translated:
            for name in original.namelist():
                content = original.read(name)
                if name == "START-HERE.html":
                    content = packet_page(content.decode()).encode()
                translated.writestr(ZipInfo(name), content, compress_type=ZIP_DEFLATED)
        print("Built", source.name)

if __name__ == "__main__":
    main()
