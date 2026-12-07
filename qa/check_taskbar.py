# 只读检查：枚举所有「深炼盆*」顶层窗口，打印标题/扩展样式/是否可见。
# 用于验证 launch.py 的 _tune_taskbar_windows 是否生效：
#   主窗（深炼盆*，非小窗）应含 WS_EX_APPWINDOW（0x40000，保证任务栏按钮）
#   小窗（深炼盆·状态）应含 WS_EX_TOOLWINDOW（0x80，隐藏出任务栏）
import ctypes

u = ctypes.windll.user32
GWL_EXSTYLE = -20
WS_EX_APPWINDOW = 0x00040000
WS_EX_TOOLWINDOW = 0x00000080
EnumProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
res = []


def cb(hwnd, _l):
    n = u.GetWindowTextLengthW(hwnd)
    if n:
        buf = ctypes.create_unicode_buffer(n + 1)
        u.GetWindowTextW(hwnd, buf, n + 1)
        t = buf.value
        if t.startswith("深炼盆"):
            ex = u.GetWindowLongW(hwnd, GWL_EXSTYLE)
            res.append((t, hex(ex & 0xFFFFFFFF), bool(ex & WS_EX_APPWINDOW),
                        bool(ex & WS_EX_TOOLWINDOW), bool(u.IsWindowVisible(hwnd))))
    return True


proc = EnumProc(cb)
u.EnumWindows(proc, 0)
if not res:
    print("NO 深炼盆 window found（exe 未运行？）")
else:
    for t, ex, app, tool, vis in res:
        print(f"title={t!r}\n  exstyle={ex}  APPWINDOW={app}  TOOLWINDOW={tool}  visible={vis}")
    print("total:", len(res))
