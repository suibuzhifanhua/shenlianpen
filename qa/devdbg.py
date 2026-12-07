# 空白页诊断（临时）：dev 模式以 file:// 加载诊断页（与 exe 同协议链路），
# JS 侧经 pywebview js_api 把每步日志写到 qa/dbg_log.txt。
import os

import webview

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
LOG = os.path.join(HERE, "dbg_log.txt")


class Api:
    def wlog(self, msg: str) -> None:
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(msg + "\n")


def main() -> None:
    try:
        os.remove(LOG)
    except OSError:
        pass
    webview.create_window(
        "dbg",
        os.path.join(ROOT, "debug2.html"),
        width=1000,
        height=700,
        js_api=Api(),
    )
    webview.start(storage_path=os.path.join(HERE, "_dbg_storage"))


if __name__ == "__main__":
    main()
