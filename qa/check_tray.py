# v1.26 系统托盘真机自测（独立于 exe）：
# ① 基础：复用 launch.TrayIcon，验证 Shell_NotifyIconW 真能加进系统托盘（NIM_ADD 成功）并能干净移除（NIM_DELETE）。
# ② 分发（v1.26-fix 新增）：往托盘窗口 PostMessageW(WM_TRAY, uID=1, lParam=鼠标消息)，经托盘线程
#    GetMessage→DispatchMessage→WndProc 真实驱动，断言「双击→main / 右键→_show_menu」被触发。
#    用户报障根因（v1.26）：_wnd_proc 误读 wParam(=uID=1) 当鼠标消息→up 恒=1 永不命中→双击/右键全失效；
#    本测试直接投递真实回调消息证伪该 bug（只验 NIM_ADD 的老版本测不出此问题）。
# 右键 _show_menu 会阻塞在 TrackPopupMenu，故打桩替换为记录器，只验证「分发到 _show_menu 被调用」。
# 全 try/except，失败仅提示不影响其它校验。
import ctypes
import os
import sys
import time

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)

import launch  # noqa: E402  （import 不触发 __main__，无 webview 副作用）

icon = os.path.join(HERE, "assets", "icon.ico")
if not os.path.exists(icon):
    print("TRAY SKIP（无 icon.ico）")
    sys.exit(0)
if not hasattr(ctypes, "windll"):
    print("TRAY SKIP（非 Windows）")
    sys.exit(0)

# 记录器 action：真实 action 会调 pywebview 窗口（独立自测无窗口），换成记录调用。
calls = []
_actions = {"main": lambda: calls.append("main"),
            "mini": lambda: calls.append("mini"),
            "quit": lambda: calls.append("quit")}
tray = launch.TrayIcon(icon, "深炼盆 · 闭关放置（自测）", _actions)
menu_calls = []
tray._show_menu = lambda hwnd: menu_calls.append(hwnd)  # 打桩：防 TrackPopupMenu 阻塞托盘线程
tray.start()

deadline = time.time() + 10
while time.time() < deadline and not tray._added:
    time.sleep(0.1)

was_added = tray._added
hicon = bool(tray._hicon)
hwnd = bool(tray._hwnd)
time.sleep(0.3)  # 确保 NIM_ADD 后紧邻的 GetMessage 消息循环已跑起来

# ---- 分发验证：PostMessage 真实投递托盘回调，经消息循环驱动 WndProc ----
pm = ctypes.windll.user32.PostMessageW
pm.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t]
pm.restype = ctypes.c_int
_WM_TRAY, _DBLCLK, _RCCLK = 0x8001, 0x0203, 0x0205
dbl_ok = rclk_ok = False
if tray._hwnd:
    pm(tray._hwnd, _WM_TRAY, 1, _DBLCLK)  # 双击 → main
    for _ in range(60):
        if "main" in calls:
            dbl_ok = True
            break
        time.sleep(0.1)
    pm(tray._hwnd, _WM_TRAY, 1, _RCCLK)   # 右键 → _show_menu
    for _ in range(60):
        if menu_calls:
            rclk_ok = True
            break
        time.sleep(0.1)

tray.stop()
time.sleep(0.4)
after = tray._added

print("TRAY_ADDED=%s HICON=%s HWND=%s DBL_MAIN=%s RCCLK_MENU=%s AFTER_STOP=%s"
      % (was_added, hicon, hwnd, dbl_ok, rclk_ok, after))
ok = was_added and (not after) and dbl_ok and rclk_ok
print("TRAY PASS" if ok else "TRAY FAIL")
sys.exit(0 if ok else 1)
