# v1.31-fix 小窗位置记忆 QA 工具（纯 ctypes 零依赖，venv/系统 python 均可跑）：
#   python qa/check_mini_pos.py get          → 小窗当前 rect {"hwnd":bool,"rect":{x,y,w,h}}
#   python qa/check_mini_pos.py move X Y     → SetWindowPos 把小窗移到 X,Y（模拟用户拖拽，测试位置记忆链路）
#   python qa/check_mini_pos.py state        → window.json 内容（%LOCALAPPDATA%\ShenLianPen\window.json）
# 只碰窗口位置与位置状态文件，不碰游戏数值/存档 → 零漂移。
import ctypes
import json
import os
import sys

MINI_TITLE = "深炼盆·状态"


def find_mini():
    user32 = ctypes.windll.user32
    gwtl = user32.GetWindowTextLengthW
    gwtl.argtypes = [ctypes.c_void_p]
    gwtl.restype = ctypes.c_int
    gwt = user32.GetWindowTextW
    gwt.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_int]
    gwt.restype = ctypes.c_int
    EnumProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    found = {"h": 0}

    def cb(hwnd, _l):
        n = gwtl(hwnd)
        if n:
            buf = ctypes.create_unicode_buffer(n + 1)
            gwt(hwnd, buf, n + 1)
            if buf.value == MINI_TITLE:
                found["h"] = hwnd
                return False
        return True

    proc = EnumProc(cb)  # 持引用防 GC
    user32.EnumWindows(proc, 0)
    return found["h"]


class Rect(ctypes.Structure):
    _fields_ = [("l", ctypes.c_long), ("t", ctypes.c_long),
                ("r", ctypes.c_long), ("b", ctypes.c_long)]


def rect_of(hwnd):
    user32 = ctypes.windll.user32
    gr = user32.GetWindowRect
    gr.argtypes = [ctypes.c_void_p, ctypes.POINTER(Rect)]
    gr.restype = ctypes.c_int
    r = Rect()
    if not gr(hwnd, ctypes.byref(r)):
        return None
    return {"x": r.l, "y": r.t, "w": r.r - r.l, "h": r.b - r.t}


def state_path():
    # 与 launch.py storage_dir() 同口径（不依赖 os.expanduser）
    base = os.environ.get("LOCALAPPDATA") or os.environ.get("USERPROFILE") or os.getcwd()
    return os.path.join(base, "ShenLianPen", "window.json")


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "get"
    if cmd == "get":
        h = find_mini()
        print(json.dumps({"hwnd": bool(h), "rect": rect_of(h) if h else None},
                         ensure_ascii=False))
    elif cmd == "move" and len(sys.argv) >= 4:
        h = find_mini()
        if not h:
            print(json.dumps({"ok": False, "err": "未找到小窗（exe 未启动或窗口未建）"},
                             ensure_ascii=False))
            return
        x, y = int(sys.argv[2]), int(sys.argv[3])
        user32 = ctypes.windll.user32
        swp = user32.SetWindowPos
        swp.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int, ctypes.c_int,
                        ctypes.c_int, ctypes.c_int, ctypes.c_uint]
        swp.restype = ctypes.c_int
        ok = bool(swp(h, 0, x, y, 0, 0, 0x0004 | 0x0010))  # SWP_NOZORDER|SWP_NOACTIVATE
        print(json.dumps({"ok": ok, "rect": rect_of(h)}, ensure_ascii=False))
    elif cmd == "state":
        p = state_path()
        if not os.path.exists(p):
            print(json.dumps({"exists": False, "path": p}, ensure_ascii=False))
            return
        with open(p, "r", encoding="utf-8") as f:
            print(json.dumps({"exists": True, "data": json.load(f), "path": p},
                             ensure_ascii=False))
    else:
        print("usage: get | move X Y | state")


if __name__ == "__main__":
    main()
