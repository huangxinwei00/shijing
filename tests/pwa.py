"""PWA regression suite. Use python tests/pwa.py [--channel msedge]."""

from argparse import ArgumentParser
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from socket import SHUT_RDWR
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
POEM_COUNT = 305
BASE_PATH = "/shijing"


class TestServer(ThreadingHTTPServer):
    # The worker requests six resources concurrently, alongside page traffic.
    request_queue_size = 32


class Handler(SimpleHTTPRequestHandler):
    blocked_path = None
    offline = False

    def do_GET(self):
        if self.offline:
            self.close_connection = True
            self.connection.shutdown(SHUT_RDWR)
            return
        if not self.path.startswith(BASE_PATH + "/"):
            self.send_error(404)
            return
        self.path = self.path[len(BASE_PATH):]
        if self.path == self.blocked_path:
            self.send_error(503)
            return
        super().do_GET()

    def log_message(self, *_):
        pass


@contextmanager
def browser_session(playwright, channel):
    if channel != "msedge" or os.name != "nt":
        browser = playwright.chromium.launch(channel=channel)
        try:
            yield browser
        finally:
            browser.close()
        return

    # Edge can reject Playwright's debugging pipe on Windows. Start an isolated
    # profile and attach over a loopback-only, automatically allocated port.
    candidates = (Path(os.environ[key]) / "Microsoft/Edge/Application/msedge.exe"
                  for key in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA") if key in os.environ)
    edge = next((path for path in candidates if path.is_file()), None)
    if edge is None:
        raise RuntimeError("未找到 Microsoft Edge 安装。")
    with TemporaryDirectory(prefix="shijing-edge-", ignore_cleanup_errors=True) as profile:
        process = subprocess.Popen(
            [str(edge), "--headless=new", "--disable-gpu", "--no-first-run",
             "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
             "--user-data-dir=" + profile, "about:blank"],
            creationflags=subprocess.CREATE_NO_WINDOW,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        try:
            port_path = Path(profile) / "DevToolsActivePort"
            deadline = monotonic() + 15
            while not port_path.is_file() and process.poll() is None and monotonic() < deadline:
                sleep(0.05)
            if not port_path.is_file():
                raise RuntimeError("Edge 未在限定时间内开放本地测试接口。")
            port = int(port_path.read_text(encoding="ascii").splitlines()[0])
            browser = playwright.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
            try:
                yield browser
            finally:
                if browser.is_connected():
                    browser.new_browser_cdp_session().send("Browser.close")
                browser.close()
        finally:
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=10)


def run_pwa_test(base_url, channel):
    errors = []
    with sync_playwright() as playwright, browser_session(playwright, channel) as browser:
        use_edge_profile = channel == "msedge" and os.name == "nt"
        context = browser.contexts[0] if use_edge_profile else browser.new_context()
        context.add_init_script("""(() => {
            if (localStorage.getItem('shijing-v1')) return;
            localStorage.setItem('shijing-v1', JSON.stringify({
                version: 1, trad: false, vertical: false,
                items: {1: {star: true, note: '旧版笔记', state: 1,
                            pos: 1, practicePos: 2, time: 1234}},
            }));
        })()""")
        page = context.pages[0] if use_edge_profile else context.new_page()
        page.set_viewport_size({"width": 375, "height": 780})
        page.set_default_timeout(10_000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base_url + "index.html", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("localStorage.getItem('shijing-v2')")
        migrated = page.evaluate("JSON.parse(localStorage.getItem('shijing-v2')).items['001']")
        assert migrated == {
            "star": True, "note": "旧版笔记", "state": 1, "pos": 1,
            "practicePos": 2, "updatedAt": 1234,
        }, migrated
        page.evaluate("""async () => {
            const pwa = await import('./js/core/pwa.js');
            window.testPwa = pwa;
            if (!await pwa.registerPwa()) throw Error('Service Worker registration failed');
        }""")
        page.wait_for_function("navigator.serviceWorker.controller")

        Handler.blocked_path = "/data/poems/305.json"
        try:
            failure = page.evaluate("""async () => {
                try { await testPwa.downloadOfflineBook(); }
                catch (error) { return error.message; }
            }""")
            assert "305.json" in failure, failure
            partial_status = page.evaluate("testPwa.getOfflineStatus()")
            assert partial_status == {
                "complete": False, "downloaded": POEM_COUNT + 1, "total": POEM_COUNT + 2,
            }, partial_status
        finally:
            Handler.blocked_path = None

        page.goto(base_url + "study.html")
        page.locator("summary", has_text="整本离线使用").click()
        page.locator("#offline-download").click()
        page.wait_for_function("document.querySelector('#offline-status').textContent.includes('全书与索引已缓存')")
        context.set_offline(True)
        # Chromium's worker traffic can bypass the page's emulated network state.
        Handler.offline = True
        for path in ("index.html", "poem.html?id=305&ch=0", "search.html?q=關雎",
                     "review.html", "glossary.html", "study.html", "about.html", "offline.html"):
            response = page.goto(base_url + path)
            assert response.ok and response.from_service_worker, path
            page.locator("main h1").wait_for()
            assert not page.locator("main h1").filter(has_text="页面暂不可用").count(), path
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), path
        for path in ("LICENSE", "DATA_LICENSE.md", "data/index.json", "data/shengshi.json", "data/search-index.json",
                     "data/glossary.json", "data/poems/305.json"):
            assert page.evaluate("(path) => fetch(path).then(response => response.ok)", path), path

        page.goto(base_url + "search.html?q=關雎")
        page.locator("#search-results a").first.click()
        assert "id=001" in page.url, page.url
        page.locator("#note").fill("离线输入即保存")
        page.wait_for_function(
            "JSON.parse(localStorage.getItem('shijing-v2')).items['001'].note === '离线输入即保存'",
        )
        page.reload()
        page.wait_for_function("document.querySelector('#note')?.value === '离线输入即保存'")
        page.locator("#add-review").click()
        page.wait_for_function("JSON.parse(localStorage.getItem('shijing-v2')).srs['001:0']")
        page.goto(base_url + "review.html")
        page.locator("#reveal").click()
        page.locator("[data-grade='2']").click()
        page.wait_for_function("JSON.parse(localStorage.getItem('shijing-v2')).srs['001:0'].lastGrade === 2")
        page.goto(base_url + "poem.html?id=001&ch=0&mode=recite")
        page.locator("[data-mode='2']").click()
        page.locator("#answer").fill("關关雎鳩，在河之洲。窈窕淑女，君子好逑。")
        page.locator("#check-writing").click()
        assert "全部正确" in page.locator("#diff").inner_text()
        page.goto(base_url + "study.html")
        legacy_backup = {
            "version": 1, "trad": False, "vertical": False,
            "items": {"1": {
                "star": True, "note": "双击版备份导入", "state": 2,
                "pos": 1, "practicePos": 2, "time": 5678,
            }},
        }
        page.once("dialog", lambda dialog: dialog.accept())
        page.locator("#file").set_input_files({
            "name": "legacy.json", "mimeType": "application/json",
            "buffer": json.dumps(legacy_backup, ensure_ascii=False).encode("utf-8"),
        })
        page.wait_for_function("document.querySelector('#status')?.textContent === '学习记录已导入'")
        restored = page.evaluate("JSON.parse(localStorage.getItem('shijing-v2')).items['001']")
        assert restored == {
            "star": True, "note": "双击版备份导入", "state": 2,
            "pos": 1, "practicePos": 2, "updatedAt": 5678,
        }, restored
        page.locator("summary", has_text="整本离线使用").click()
        page.locator("#offline-clear").click()
        page.wait_for_function("document.querySelector('#offline-status').textContent.includes('已缓存 0 /')")
        status = page.evaluate("fetch('data/poems/305.json').then(response => response.status)")
        assert status == 503, status
        assert not errors, errors
    print("通过：站点子路径、失败续传、离线下载清除、移动布局、检索、章级复习、默写、笔记和 V1 迁移/导入")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--channel", choices=("chrome", "msedge"), default="chrome")
    channel = parser.parse_args().channel
    with TestServer(("127.0.0.1", 0), partial(Handler, directory=ROOT)) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            run_pwa_test(f"http://127.0.0.1:{server.server_port}{BASE_PATH}/", channel)
        finally:
            Handler.offline = False
            server.shutdown()
            thread.join()
