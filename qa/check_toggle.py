# v1.31-fix 单测门禁（venv python 直跑，无 GUI）：
#   ① toggle_main 切换逻辑：假主窗（记录 show/hide/focus 调用）+ _find_hwnd 桩返 0
#      （走 _main_visible 标志位回退路径）→ 可见时调=hide 缩托盘、隐藏时调=show+focus 显前置前。
#   ② window.json 读写回环：_write_window_state → load_mini_pos（正常值原样返回 /
#      超屏值钳制进主屏可见区 / 损坏文件 None / 缺失文件 None）。
# 只测 launch.py 纯逻辑，不启动任何窗口。
import ctypes
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import launch  # noqa: E402


def test_toggle():
    api = launch.JsApi()
    calls = []

    class FakeWin:
        def show(self):
            calls.append("show")

        def hide(self):
            calls.append("hide")

        def set_focus(self):
            calls.append("focus")

        def set_title(self, _t):
            pass

    api._bind(FakeWin(), None)
    api._main_visible = True
    # 桩掉 _find_hwnd → 0：IsWindowVisible 路径不可用 → 走标志位回退（纯逻辑路径）
    launch._find_hwnd = lambda *a, **k: 0
    api.toggle_main()  # 可见 → hide 缩到托盘
    assert api._main_visible is False and calls[-1] == "hide", (calls, api._main_visible)
    api.toggle_main()  # 隐藏 → show + focus 显示置前
    assert api._main_visible is True and "show" in calls and "focus" in calls, \
        (calls, api._main_visible)
    api.toggle_main()  # 再可见 → 再 hide（第三次，hide 共 2 次）
    assert api._main_visible is False and calls.count("hide") == 2, (calls, api._main_visible)
    print("TOGGLE PASS", json.dumps(calls, ensure_ascii=False))


def test_state():
    tmp = tempfile.mkdtemp(prefix="slp_win_")
    # 桩掉状态文件路径到 tmp（不碰真实 %LOCALAPPDATA%）
    launch._window_state_path = lambda: os.path.join(tmp, "window.json")
    # 正常值 → 原样读回
    launch._write_window_state({"mini": [600, 400]})
    got = launch.load_mini_pos()
    assert got is not None and got[0] == 600 and got[1] == 400, got
    # 超屏值 → 钳制进主屏可见区（至少 40px 露出）
    launch._write_window_state({"mini": [999999, -9999]})
    got2 = launch.load_mini_pos()
    sw = ctypes.windll.user32.GetSystemMetrics(0)
    sh = ctypes.windll.user32.GetSystemMetrics(1)
    assert got2 is not None and got2[0] <= sw - 40 and 0 <= got2[1] <= sh - 40, \
        (got2, sw, sh)
    # 损坏文件 → None（启动用默认位置）
    with open(os.path.join(tmp, "window.json"), "w", encoding="utf-8") as f:
        f.write("{not json")
    assert launch.load_mini_pos() is None
    # 缺失文件 → None
    os.remove(os.path.join(tmp, "window.json"))
    assert launch.load_mini_pos() is None
    # 字段非法（非 [x,y]）→ None
    launch._write_window_state({"mini": 42})
    assert launch.load_mini_pos() is None
    print("STATE PASS", json.dumps({"normal": list(got), "clamped": list(got2)},
                                   ensure_ascii=False))


if __name__ == "__main__":
    test_toggle()
    test_state()
    print("CHECK TOGGLE OK")
