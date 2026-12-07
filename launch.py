# 深炼盆 · exe 入口（契约 §9）：pywebview 窗口加载 index.html
# v1.25 窗口/桌面体验：
#   ① 主窗 frameless（自绘标题栏，见 ui/chrome.js）+ easy_drag
#   ② 独立状态小窗 mini/mini.html（frameless + on_top + 默认隐藏，不跑游戏逻辑避免双实例抢存档）
#   ③ JsApi 桥（JS 端 window.pywebview.api）：minimize/maximize/quit/set_mini/close_mini/pushStatus
#   全部窗口操作/只读推送，不碰游戏数值 → sim 零漂移
# v1.26 系统托盘（桌面体验续）：
#   ④ 主窗/小窗都不占任务栏（WS_EX_TOOLWINDOW），改用系统托盘角标承载「深炼盆」入口
#   ⑤ ctypes Shell_NotifyIconW 托盘图标：message-only 窗口 + 后台 GetMessage 消息循环线程；
#      左键=打开主界面，右键=菜单（打开主界面/打开状态小窗/退出游戏）
#   ⑥ 「缩小」语义改：点关闭/最小化不再 minimize，而是 hide() 缩到托盘（进程继续跑、离线照结算）
#   ⑦ 小窗不再随游戏自动打开：由游戏页「状态小窗」按钮（toggle_mini）或托盘右键菜单显式打开
#   托盘全部 try/except 守卫，失败（非 Windows/无图标）静默降级，绝不影响主流程
# v1.31-fix 小窗体验（用户两项诉求）：
#   ⑧ 小窗「主窗」按钮改切换：主窗可见→hide() 缩到托盘；隐藏→显示+置前（JsApi.toggle_main）。
#      可见性判定优先 Win32 IsWindowVisible（真值源），非 Windows/找不到窗回退 Python 标志位
#      （minimize_main/show_main/toggle_main 三处记账，同 _maxed/_mini_visible 惯例）。
#      _find_hwnd 加 exclude 参数：小窗标题「深炼盆·状态」与主窗同前缀，主窗定位必须排除小窗
#      （旧 show_main 兜底定位存在误命中小窗的潜伏 bug，一并修）。
#   ⑨ 小窗位置跨启动记忆：%LOCALAPPDATA%\ShenLianPen\window.json {"mini":[x,y]}。
#      写=quit() 前精存一次 + daemon 线程 3s 轮询 GetWindowRect 增量写（原子 tmp+os.replace，
#      变化才写）——正常退出与硬杀（Stop-Process/崩溃）都能拿到「关游戏时的位置」；
#      读=下次启动 load_mini_pos()，钳制到主屏可见区（至少 40px 露出，防副屏拔除落点飞出），
#      缺失/损坏→默认 (90,120)。
import ctypes
import json
import os
import socketserver
import sys
import threading
import time

import webview

# pywebview 内置本地服务器（Bottle + ThreadingMixIn）继承 TCPServer，默认
# request_queue_size=5（listen backlog）。页面一次并发拉多个资源时 accept 队列
# 溢出 → 个别 js 连接被拒（ERR_CONNECTION_REFUSED）→ 对应 UI 模块加载失败。
# 放大 backlog 到 128 消除该竞态。必须在 webview.start() 前设置（类属性运行时读取）。
socketserver.TCPServer.request_queue_size = 128


def asset(path: str) -> str:
    # PyInstaller 打包后资源在 _MEIPASS 临时目录；开发期=项目根目录
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, path)


def storage_dir() -> str:
    # 契约 §9：存档目录 %LOCALAPPDATA%\ShenLianPen（WebView2 的 localStorage 落此）
    # 注：不依赖 os.expanduser（当前 Python 环境该函数缺失）；Windows 上 LOCALAPPDATA/USERPROFILE 恒在。
    base = os.environ.get("LOCALAPPDATA") or os.environ.get("USERPROFILE") or os.getcwd()
    p = os.path.join(base, "ShenLianPen")
    os.makedirs(p, exist_ok=True)
    return p


# ---------- v1.26 窗口/托盘 Win32（Windows）----------
# 用户诉求（v1.26）：任务栏不放游戏图标，改用系统托盘角标承载入口。
# 手法：主窗+小窗都清 WS_EX_APPWINDOW、加 WS_EX_TOOLWINDOW → 双双隐藏出任务栏/Alt+Tab，
# 桌面只留一个系统托盘「深炼盆」图标。点主窗关闭/最小化不再 minimize，而是 hide() 缩到托盘
# （进程继续跑、离线照常结算），左键托盘图标=开主界面。
# 定位窗口：ctypes EnumWindows 按标题——主窗标题随 pushStatus 会变，用前缀「深炼盆」匹配，
# 小窗用精确标题「深炼盆·状态」匹配（排除法）。后台线程轮询到两窗都建好再改样式，全 try/except 守卫。
_GWL_EXSTYLE = -20
_WS_EX_APPWINDOW = 0x00040000
_WS_EX_TOOLWINDOW = 0x00000080
_SW_RESTORE = 9
_SWP_NOSIZE = 0x0001
_SWP_NOMOVE = 0x0002
_SWP_NOZORDER = 0x0004
_SWP_NOACTIVATE = 0x0010
_SWP_FRAMECHANGED = 0x0020
_MAIN_TITLE_PREFIX = "深炼盆"
_MINI_TITLE = "深炼盆·状态"


def _find_hwnd(title, exact=True, exclude=None):
    """EnumWindows 按标题定位窗口句柄：exact=True 精确匹配，否则前缀匹配。
    exclude=需排除的精确标题（v1.31-fix：小窗「深炼盆·状态」与主窗同前缀，主窗定位必须排除）。失败返 0。"""
    if not hasattr(ctypes, "windll"):
        return 0
    try:
        user32 = ctypes.windll.user32
        # 窗口文本 API 显式声明 HWND 为 c_void_p（64 位句柄按默认 c_int 会溢出）
        gwtl = user32.GetWindowTextLengthW
        gwtl.argtypes = [ctypes.c_void_p]
        gwtl.restype = ctypes.c_int
        gwt = user32.GetWindowTextW
        gwt.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_int]
        gwt.restype = ctypes.c_int
        EnumProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
        found = {"h": 0}

        def _cb(hwnd, _l):
            n = gwtl(hwnd)
            if n:
                buf = ctypes.create_unicode_buffer(n + 1)
                gwt(hwnd, buf, n + 1)
                t = buf.value
                if exclude and t == exclude:
                    return True  # 命中排除项→继续枚举
                if (exact and t == title) or (not exact and t.startswith(title)):
                    found["h"] = hwnd
                    return False  # 命中即停
            return True  # 继续枚举

        proc = EnumProc(_cb)  # 持有引用防止回调被 GC
        user32.EnumWindows(proc, 0)
        return found["h"]
    except Exception:
        return 0


def _set_window_exstyle(hwnd, add_flags=0, remove_flags=0):
    user32 = ctypes.windll.user32
    ex = user32.GetWindowLongW(hwnd, _GWL_EXSTYLE)
    ex = (ex | add_flags) & ~remove_flags
    user32.SetWindowLongW(hwnd, _GWL_EXSTYLE, ex)
    user32.SetWindowPos(
        hwnd, 0, 0, 0, 0, 0,
        _SWP_NOSIZE | _SWP_NOMOVE | _SWP_NOZORDER | _SWP_NOACTIVATE | _SWP_FRAMECHANGED,
    )


def _tune_taskbar_windows():
    # 后台线程：轮询 EnumWindows 找到主窗+小窗后各改一次扩展样式，然后退出（daemon，不阻塞退出）。
    if not hasattr(ctypes, "windll"):  # 非 Windows 直接跳过（不影响浏览器双通道）
        return
    try:
        user32 = ctypes.windll.user32
        EnumProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
        main_hwnd = 0
        mini_hwnd = 0
        for _ in range(300):  # 最长 ~15s（两窗 1-2s 内建好即早退）
            found = {"main": 0, "mini": 0}

            def _cb(hwnd, _l):
                n = user32.GetWindowTextLengthW(hwnd)
                if n:
                    buf = ctypes.create_unicode_buffer(n + 1)
                    user32.GetWindowTextW(hwnd, buf, n + 1)
                    t = buf.value
                    if t == _MINI_TITLE:
                        found["mini"] = hwnd
                    elif t.startswith(_MAIN_TITLE_PREFIX):
                        found["main"] = hwnd
                return True  # 继续枚举

            proc = EnumProc(_cb)  # 持有引用防止回调被 GC
            user32.EnumWindows(proc, 0)
            if found["main"]:
                main_hwnd = found["main"]
            if found["mini"]:
                mini_hwnd = found["mini"]
            if main_hwnd and mini_hwnd:
                break
            time.sleep(0.05)
        # v1.26：主窗也隐藏出任务栏（改由系统托盘图标承载入口）。
        # 清掉 WinForms 默认 WS_EX_APPWINDOW（它会压过 TOOLWINDOW 仍占任务栏），再加 WS_EX_TOOLWINDOW。
        if main_hwnd:
            _set_window_exstyle(main_hwnd, add_flags=_WS_EX_TOOLWINDOW,
                                remove_flags=_WS_EX_APPWINDOW)
        # 小窗同样是悬浮辅助件 → 隐藏出任务栏/Alt+Tab。
        if mini_hwnd:
            _set_window_exstyle(mini_hwnd, add_flags=_WS_EX_TOOLWINDOW,
                                remove_flags=_WS_EX_APPWINDOW)
    except Exception:
        # 任何异常都不影响主流程（窗口仍正常，任务栏样式保持默认）
        pass


# ---------- v1.31-fix 小窗位置记忆（window.json）----------
# 用户诉求：上一次关游戏时小窗在哪，下次打开就在哪。
# 写：quit() 前精存一次 + daemon 线程 3s 轮询增量写（硬杀/崩溃也有 ≤3s 内的位置）。
# 读：启动时 load_mini_pos() 钳制到主屏可见区（防多显示器拔除后落点飞出屏幕）。
class _Rect(ctypes.Structure):
    _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long),
                ("right", ctypes.c_long), ("bottom", ctypes.c_long)]


def _get_rect(hwnd):
    """GetWindowRect → (x, y, w, h)。隐藏窗也可读（返回最后落点）。失败返 None。"""
    try:
        user32 = ctypes.windll.user32
        gr = user32.GetWindowRect
        gr.argtypes = [ctypes.c_void_p, ctypes.POINTER(_Rect)]
        gr.restype = ctypes.c_int
        r = _Rect()
        if not gr(hwnd, ctypes.byref(r)):
            return None
        return (r.left, r.top, r.right - r.left, r.bottom - r.top)
    except Exception:
        return None


def _window_state_path():
    # 与存档同目录 %LOCALAPPDATA%\ShenLianPen（storage_dir() 不依赖 os.expanduser）
    return os.path.join(storage_dir(), "window.json")


def _write_window_state(d):
    # 原子写（tmp + os.replace）：避免并发读（下次启动读取）读到半截 JSON
    try:
        p = _window_state_path()
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(d, f)
        os.replace(tmp, p)
    except Exception:
        pass


def _clamp_mini_pos(x, y, w=340, h=234):
    # 钳制到主屏可见区（保证至少 40px 露出可拖回）；非 Windows/屏参非法返 None→用默认位置
    try:
        user32 = ctypes.windll.user32
        sw = user32.GetSystemMetrics(0)
        sh = user32.GetSystemMetrics(1)
        if sw <= 0 or sh <= 0:
            return None
        x = max(40 - w, min(x, sw - 40))
        y = max(0, min(y, sh - 40))
        return (x, y)
    except Exception:
        return None


def load_mini_pos():
    """启动时读小窗上次位置 → (x, y)；文件缺失/损坏/字段非法/钳制失败 → None（用默认位置）。"""
    try:
        with open(_window_state_path(), "r", encoding="utf-8") as f:
            d = json.load(f)
        m = d.get("mini") if isinstance(d, dict) else None
        if isinstance(m, (list, tuple)) and len(m) == 2:
            c = _clamp_mini_pos(int(m[0]), int(m[1]))
            if c:
                return c
    except Exception:
        pass
    return None


def save_mini_pos_now():
    """立即存小窗当前位置（quit() 前调，拿「关游戏时」的精确值；best-effort 不抛异常）。"""
    try:
        hwnd = _find_hwnd(_MINI_TITLE)
        if hwnd:
            r = _get_rect(hwnd)
            if r:
                _write_window_state({"mini": [r[0], r[1]]})
    except Exception:
        pass


def _mini_pos_saver():
    # daemon 线程：每 3s 读小窗位置，变化才写——覆盖 Stop-Process/崩溃等硬杀场景
    # （正常 quit 走 save_mini_pos_now 精存，本线程只是兜底）。
    last = None
    while True:
        try:
            hwnd = _find_hwnd(_MINI_TITLE)
            if hwnd:
                r = _get_rect(hwnd)
                if r and (r[0], r[1]) != last:
                    _write_window_state({"mini": [r[0], r[1]]})
                    last = (r[0], r[1])
        except Exception:
            pass
        time.sleep(3)


# ---------- v1.26 系统托盘图标（Shell_NotifyIconW，Windows）----------
# 左键=打开主界面，右键=弹出菜单（打开主界面/打开状态小窗/退出游戏）。
# 关键：托盘回调消息投递给「创建 message-only 窗口的那个线程」，故窗口创建 + 图标注册 +
# GetMessage 消息循环必须在同一个后台线程内完成（不可在 __main__ 主线程建窗再挪线程）。
# 全 try/except 守卫：任何失败仅导致「无托盘图标」，绝不影响 pywebview 主流程。
_NIM_ADD = 0x0000
_NIM_DELETE = 0x0002
_NIF_MESSAGE = 0x0001
_NIF_ICON = 0x0002
_NIF_TIP = 0x0004
_WM_TRAY = 0x8001          # WM_APP + 1：自定义托盘回调消息
_WM_LBUTTONUP = 0x0202
_WM_LBUTTONDBLCLK = 0x0203
_WM_RBUTTONUP = 0x0205
_WM_COMMAND = 0x0111
_WM_QUIT = 0x0012
_IMAGE_ICON = 1
_LR_LOADFROMFILE = 0x0010
_LR_SHARED = 0x8000
_MF_STRING = 0x0000
_MF_SEPARATOR = 0x0800
_TPM_LEFTALIGN = 0x0000
_TPM_RIGHTBUTTON = 0x0002
_CMD_MAIN = 1001
_CMD_MINI = 1002
_CMD_QUIT = 1003
_HMSG = 0xFFFFFFFFFFFFFFFD  # HWND_MESSAGE（= (HWND)-3）：message-only 窗口父句柄
_TRAY_CLASS = "ShenLianPenTrayWnd"


class _TrayPoint(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


class _TrayMsg(ctypes.Structure):
    # 64 位真实 MSG 布局：lParam=8 字节（LPARAM=LONG_PTR）。旧版误用 c_long(4B)→time/pt 错位、
    # lParam 高位截断。改 c_ssize_t(8B) 对齐真实结构（低 16 位=鼠标消息，高位=坐标）。
    _fields_ = [
        ("hwnd", ctypes.c_void_p),
        ("message", ctypes.c_ulong),
        ("wParam", ctypes.c_void_p),
        ("lParam", ctypes.c_ssize_t),
        ("time", ctypes.c_ulong),
        ("pt", _TrayPoint),
    ]


class _TrayNid(ctypes.Structure):
    # NOTIFYICONDATAW：W 版用 c_wchar 字段；cbSize 取本结构实际大小（系统按此读取）
    _fields_ = [
        ("cbSize", ctypes.c_ulong),
        ("hwnd", ctypes.c_void_p),
        ("uID", ctypes.c_ulong),
        ("uFlags", ctypes.c_ulong),
        ("uCallbackMessage", ctypes.c_ulong),
        ("hIcon", ctypes.c_void_p),
        ("szTip", ctypes.c_wchar * 128),
        ("dwState", ctypes.c_ulong),
        ("dwStateMask", ctypes.c_ulong),
        ("szInfo", ctypes.c_wchar * 256),
        ("uVersion", ctypes.c_ulong),
        ("szInfoTitle", ctypes.c_wchar * 64),
        ("dwInfoFlags", ctypes.c_ulong),
        ("guidItem", ctypes.c_ulong * 16),
        ("hBalloonIcon", ctypes.c_void_p),
    ]


class _TrayClassW(ctypes.Structure):
    _fields_ = [
        ("style", ctypes.c_ulong),
        ("lpfnWndProc", ctypes.c_void_p),
        ("cbClsExtra", ctypes.c_long),
        ("cbWndExtra", ctypes.c_long),
        ("hInstance", ctypes.c_void_p),
        ("hIcon", ctypes.c_void_p),
        ("hCursor", ctypes.c_void_p),
        ("hbrBackground", ctypes.c_void_p),
        ("lpszMenuName", ctypes.c_wchar_p),
        ("lpszClassName", ctypes.c_wchar_p),
    ]


# WndProc 返回 LRESULT（64 位=8 字节带符号）；参数 HWND/UINT/WPARAM(8B)/LPARAM(8B 带符号)
_WNDPROC_T = ctypes.WINFUNCTYPE(
    ctypes.c_ssize_t, ctypes.c_void_p, ctypes.c_uint,
    ctypes.c_size_t, ctypes.c_ssize_t,
)


class TrayIcon:
    """系统托盘图标：封装 message-only 窗口 + 消息循环线程 + 右键菜单。线程安全降级，失败静默。"""

    def __init__(self, icon_path, tip, actions):
        # actions: dict，键 main/mini/quit → 无参可调用（由 __main__ 在 start 前填好）
        self._icon_path = icon_path
        self._tip = tip
        self._actions = actions
        self._hinstance = None
        self._hwnd = 0
        self._hicon = 0
        self._nid = _TrayNid()
        self._wndproc_ref = None
        self._dwp = None  # 已设 argtypes/restype 的 DefWindowProcW（64 位 lParam 防溢出）
        self._thread = None
        self._thread_id = 0
        self._added = False
        self._stop = False

    # ---- 事件分发（在托盘线程的 WndProc 内被调用）----
    def _do(self, key):
        fn = self._actions.get(key)
        if callable(fn):
            try:
                fn()
            except Exception:
                pass

    def _wnd_proc(self, hwnd, msg, wparam, lparam):
        try:
            if msg == _WM_TRAY:
                # 托盘回调字段（Shell_NotifyIconW）：wParam=图标 uID（本例=1），lParam 低位才是
                # 鼠标消息（WM_LBUTTONUP/DBLCLK/RBUTTONUP），高位=光标坐标。旧版误读 wParam→up 恒=1
                # 永不命中→双击开游戏/右键菜单都失效（v1.26-fix 用户报障根因）。
                up = lparam & 0xFFFF
                if up in (_WM_LBUTTONUP, _WM_LBUTTONDBLCLK):
                    self._do("main")
                elif up == _WM_RBUTTONUP:
                    self._show_menu(hwnd)
                return 0
            if msg == _WM_COMMAND:
                cmd = wparam & 0xFFFF
                if cmd == _CMD_MAIN:
                    self._do("main")
                elif cmd == _CMD_MINI:
                    self._do("mini")
                elif cmd == _CMD_QUIT:
                    self._do("quit")
                return 0
        except Exception:
            pass
        # 必须用已设 argtypes/restype 的 DefWindowProcW：64 位 lParam 若按默认 c_int 转会
        # OverflowError → 异常被吞 → DefWindowProcW 未完成窗口数据分配 → CreateWindowExW 返 NULL。
        try:
            if self._dwp is not None:
                return self._dwp(hwnd, msg, wparam, lparam)
        except Exception:
            pass
        return 0

    def _show_menu(self, hwnd):
        # 全部 Win32 调用显式设 argtypes/restype：64 位句柄（HMENU/HWND）按默认 c_int 会被截断
        # → 句柄损坏 → 菜单操作静默失败。故每个 API 都按其签名精确声明。
        try:
            user32 = ctypes.windll.user32
            cpm = user32.CreatePopupMenu
            cpm.restype = ctypes.c_void_p
            hmenu = cpm()
            if not hmenu:
                return
            am = user32.AppendMenuW
            am.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_wchar_p]
            am.restype = ctypes.c_int
            am(hmenu, _MF_STRING, _CMD_MAIN, "打开主界面")
            am(hmenu, _MF_STRING, _CMD_MINI, "打开状态小窗")
            am(hmenu, _MF_SEPARATOR, 0, None)
            am(hmenu, _MF_STRING, _CMD_QUIT, "退出游戏")
            pt = _TrayPoint()
            gcp = user32.GetCursorPos
            gcp.argtypes = [ctypes.c_void_p]
            gcp.restype = ctypes.c_int
            gcp(ctypes.byref(pt))
            sfw = user32.SetForegroundWindow
            sfw.argtypes = [ctypes.c_void_p]
            sfw.restype = ctypes.c_void_p
            sfw(hwnd)
            tpm = user32.TrackPopupMenu
            tpm.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int,
                            ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p]
            tpm.restype = ctypes.c_int
            tpm(hmenu, _TPM_LEFTALIGN | _TPM_RIGHTBUTTON, pt.x, pt.y, 0, hwnd, None)
            pm = user32.PostMessageW
            pm.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t]
            pm.restype = ctypes.c_int
            pm(hwnd, 0, 0, 0)  # 确保菜单被系统消费/收起
            dm2 = user32.DestroyMenu
            dm2.argtypes = [ctypes.c_void_p]
            dm2.restype = ctypes.c_int
            dm2(hmenu)
        except Exception:
            pass

    # ---- 托盘线程：建 message-only 窗口 → 注册图标 → 跑消息循环（同线程）----
    def _run(self):
        if not hasattr(ctypes, "windll"):
            return
        self._capture_thread_id()  # 先记下线程号，stop() 才能 PostThreadMessage WM_QUIT
        user32 = ctypes.windll.user32
        shell32 = ctypes.windll.shell32
        try:
            # hInstance：设 restype=c_void_p 取完整 64 位句柄（默认 c_int 会截断成负数）
            gh = ctypes.windll.kernel32.GetModuleHandleW
            gh.restype = ctypes.c_void_p
            self._hinstance = gh(None)
            # 图标：从磁盘 .ico 加载（_MEIPASS 内已随 --add-data assets 打包）
            li = user32.LoadImageW
            li.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_uint,
                           ctypes.c_int, ctypes.c_int, ctypes.c_uint]
            li.restype = ctypes.c_void_p
            self._hicon = li(None, self._icon_path, _IMAGE_ICON, 0, 0,
                             _LR_LOADFROMFILE | _LR_SHARED)
            # WndProc（持有引用防 GC；生命周期=托盘图标存在期间）
            self._wndproc_ref = _WNDPROC_T(self._wnd_proc)
            # DefWindowProcW：64 位 lParam 若按默认 c_int 转会 OverflowError，异常被吞后窗口数据
            # 未分配 → CreateWindowExW 返 NULL。必须在建窗前配好并在 WndProc 内使用。
            dwp = user32.DefWindowProcW
            dwp.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t]
            dwp.restype = ctypes.c_ssize_t
            self._dwp = dwp
            wc = _TrayClassW()
            wc.style = 0
            wc.lpfnWndProc = ctypes.cast(self._wndproc_ref, ctypes.c_void_p)
            wc.hInstance = self._hinstance
            wc.lpszClassName = _TRAY_CLASS
            rc = user32.RegisterClassW
            rc.argtypes = [ctypes.c_void_p]
            rc.restype = ctypes.c_uint
            rc(ctypes.byref(wc))
            # 普通隐藏窗口（父=None，style=0 无 WS_VISIBLE → 不可见、不占 Z 序/任务栏，但仍可置前）。
            # 不用 HWND_MESSAGE：message-only 窗无法 SetForegroundWindow → TrackPopupMenu 弹不出菜单
            # （v1.26-fix 右键无菜单的另一根因）。普通隐藏窗能 SetForegroundWindow，菜单可靠弹出。
            cwe = user32.CreateWindowExW
            cwe.argtypes = [ctypes.c_ulong, ctypes.c_wchar_p, ctypes.c_wchar_p,
                            ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                            ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p,
                            ctypes.c_void_p, ctypes.c_void_p]
            cwe.restype = ctypes.c_void_p
            self._hwnd = cwe(0, _TRAY_CLASS, "ShenLianPenTray", 0,
                             0, 0, 0, 0, None, None, self._hinstance, None)
            # 注册托盘图标
            self._nid.cbSize = ctypes.sizeof(_TrayNid)
            self._nid.hwnd = self._hwnd
            self._nid.uID = 1
            self._nid.uFlags = _NIF_MESSAGE | _NIF_ICON | _NIF_TIP
            self._nid.uCallbackMessage = _WM_TRAY
            self._nid.hIcon = self._hicon
            self._nid.szTip = self._tip
            sni = shell32.Shell_NotifyIconW
            sni.argtypes = [ctypes.c_ulong, ctypes.c_void_p]
            sni.restype = ctypes.c_int
            self._added = bool(sni(_NIM_ADD, ctypes.byref(self._nid)))
            if not self._added:
                return
        except Exception:
            return
        # 消息循环：GetMessage 归零(WM_QUIT)/-1(错误)即退出
        msg = _TrayMsg()
        gm = user32.GetMessageW
        gm.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint, ctypes.c_uint]
        gm.restype = ctypes.c_int
        tm = user32.TranslateMessage
        tm.argtypes = [ctypes.c_void_p]
        dm = user32.DispatchMessageW
        dm.argtypes = [ctypes.c_void_p]
        while not self._stop:
            r = gm(ctypes.byref(msg), 0, 0, 0)
            if r == 0 or r == -1:
                break
            tm(ctypes.byref(msg))
            dm(ctypes.byref(msg))
        self.remove()

    def start(self):
        self._thread = threading.Thread(target=self._run, name="tray", daemon=True)
        self._thread.start()

    def remove(self):
        if self._added and hasattr(ctypes, "windll"):
            try:
                sni = ctypes.windll.shell32.Shell_NotifyIconW
                sni.argtypes = [ctypes.c_ulong, ctypes.c_void_p]
                sni.restype = ctypes.c_int
                sni(_NIM_DELETE, ctypes.byref(self._nid))
                self._added = False
            except Exception:
                pass

    def stop(self):
        """退出前清理：移除图标 + 通知消息循环线程退出。可跨线程调用（best-effort）。"""
        self._stop = True
        self.remove()
        if self._thread_id and hasattr(ctypes, "windll"):
            try:
                ctypes.windll.kernel32.PostThreadMessageW(self._thread_id, _WM_QUIT, 0, 0)
            except Exception:
                pass

    def _capture_thread_id(self):
        # 供 _run 线程捕获自身线程号（PostThreadMessage WM_QUIT 用）
        try:
            self._thread_id = ctypes.windll.kernel32.GetCurrentThreadId()
        except Exception:
            self._thread_id = 0


# ---------- v1.41 B5 联机：PvpNetServer（斗法 PVP WS 直连，无中心服务器、双方本地权威）----------
# host 端=桌面 exe 起 websockets.sync 服务（daemon 线程，仿 TrayIcon 全守卫）；client 端=浏览器/桌面
# JS new WebSocket 直连。协议（文本 JSON）：hello/start/turn/end/quit，心跳 ping_interval=5 /
# ping_timeout=15（贴合设计 5s/15s；对端无响应库抛异常→作废）。收帧回调经 evaluate_js 投给主窗 JS
# net 桥（window.XGameDufaUI.net.onPeer），守卫式同 pushStatus 先例。
# 全 try/except：bind 失败/库缺失/任何异常仅「联机不可用」（self.ok=False 静默降级），绝不影响主流程。
PVP_PORT = 18925


class PvpNetServer:
    """斗法 PVP host 端 WS 服务。单客户端（新连接替换旧连接）；线程安全 best-effort，失败静默。"""

    def __init__(self, main=None):
        self._main = main
        self._server = None
        self._thread = None
        self._conn = None
        self._conn_lock = threading.Lock()
        self.ok = False         # serve 绑定成功（端口可用/库可导入）
        self.listening = False  # serve_forever 线程在跑
        self.peer = False       # 当前有对端连接
        self._stopped = False
        self.autohost = False   # --pvp-autohost E2E 模式：关键帧 print(flush=True) 供后台输出读取

    # ---- 收帧（websockets.sync 每连接独立线程内调用）----
    def _dispatch_json(self, msg):
        # E2E 自动托管模式：关键帧日志（收）
        if self.autohost:
            try:
                print("[pvp-automode] recv " + str(msg.get("t") or "?"), flush=True)
            except Exception:
                pass
        # 投给主窗 JS net 桥（守卫式照 pushStatus 先例；主窗忙/已关失败仅丢帧，best-effort）
        if not self._main:
            return
        try:
            self._main.evaluate_js(
                "window.XGameDufaUI && XGameDufaUI.net && XGameDufaUI.net.onPeer(%s)"
                % json.dumps(msg, ensure_ascii=False)
            )
        except Exception:
            pass

    def _dispatch_text(self, text):
        try:
            msg = json.loads(text)
        except Exception:
            return
        if isinstance(msg, dict):
            self._dispatch_json(msg)

    def _handler(self, conn):
        # 单客户端：新连接替换旧连接（旧连接关闭后其 finally 不会误发 quit——self._conn 已非旧 conn）
        with self._conn_lock:
            old = self._conn
            self._conn = conn
            self.peer = True
        if old is not None:
            try:
                old.close()
            except Exception:
                pass
        try:
            while not self._stopped:
                msg = conn.recv()  # 心跳超时对端无响应→抛异常→finally 作废通知
                if msg is None:
                    break
                if isinstance(msg, str):
                    self._dispatch_text(msg)
        except Exception:
            pass
        finally:
            with self._conn_lock:
                if self._conn is conn:
                    self._conn = None
                    self.peer = False
                    gone = True
                else:
                    gone = False
            if gone and not self._stopped:
                # 对端掉线（主动断开/心跳超时）→ 投 quit 帧，JS 侧走 pvpVoid（本局作废不计数）
                self._dispatch_json({"t": "quit"})

    # ---- 生命周期 ----
    def _run(self):
        try:
            self.listening = True
            self._server.serve_forever()
        except Exception:
            pass
        finally:
            self.listening = False

    def start(self):
        try:
            from websockets.sync.server import serve
        except Exception:
            self.ok = False
            return
        self._stopped = False
        try:
            # sync serve 构造期即 bind：端口占用→抛异常→静默降级（self.ok=False）
            self._server = serve(
                self._handler, host="0.0.0.0", port=PVP_PORT,
                ping_interval=5, ping_timeout=15,
            )
            self.ok = True
        except Exception:
            self.ok = False
            self._server = None
            return
        self._thread = threading.Thread(target=self._run, name="pvpnet", daemon=True)
        self._thread.start()

    def send_text(self, text):
        # E2E 自动托管模式：关键帧日志（发）
        if self.autohost:
            try:
                print("[pvp-automode] send " + str(json.loads(text).get("t") or "?"), flush=True)
            except Exception:
                pass
        # 回推当前连接（无连接静默丢弃；发送线程与收帧线程分离，best-effort）
        with self._conn_lock:
            conn = self._conn
        if conn is None:
            return
        try:
            conn.send(str(text))
        except Exception:
            pass

    def stop(self):
        # 退出/重开前清理：停 server + 关当前连接。可跨线程调用（best-effort）。
        self._stopped = True
        try:
            if self._server is not None:
                self._server.shutdown()
        except Exception:
            pass
        self._server = None
        with self._conn_lock:
            conn = self._conn
            self._conn = None
            self.peer = False
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass


class JsApi:
    """主窗/小窗 JS（window.pywebview.api）可调的桥方法。全部只读/窗口操作，不碰游戏数值。"""

    def __init__(self):
        self._main = None
        self._mini = None
        self._maxed = False
        self._mini_visible = False  # v1.26：小窗显隐态（供 toggle_mini 翻转；初始隐藏）
        self._main_visible = True   # v1.31-fix：主窗显隐态记账（初始可见；toggle_main Win32 不可用时的回退判据）
        self._tray = None           # v1.26：托盘图标句柄（供 quit 前清理）
        self._pvp = None            # v1.41 B5：斗法联机 WS 服务（首次 pvpHost 懒启动，见 PvpNetServer）

    def _bind(self, main, mini):
        self._main = main
        self._mini = mini

    def minimize_main(self):
        # v1.26：「缩小」不再 minimize，而是 hide() 缩到系统托盘（进程续跑、离线照结算）。
        if self._main:
            try:
                self._main.hide()
                self._main_visible = False  # v1.31-fix：显隐记账（toggle_main 回退判据）
            except Exception:
                pass

    def show_main(self):
        # v1.26：托盘左键/右键菜单「打开主界面」——显窗 + 置前。
        if not self._main:
            return
        self._main_visible = True  # v1.31-fix：显隐记账（toggle_main 回退判据）
        try:
            self._main.show()
        except Exception:
            pass
        try:
            self._main.set_focus()
        except Exception:
            pass
        # Win32 兜底：pywebview show 在部分焦点策略下不置前，这里再 SW_RESTORE + 置前一次
        try:
            # exclude=_MINI_TITLE：小窗标题同「深炼盆」前缀，不排除会误命中小窗（v1.31-fix 修潜伏 bug）
            hwnd = _find_hwnd(_MAIN_TITLE_PREFIX, exact=False, exclude=_MINI_TITLE)
            if hwnd:
                user32 = ctypes.windll.user32
                sw = user32.ShowWindow
                sw.argtypes = [ctypes.c_void_p, ctypes.c_int]
                sw.restype = ctypes.c_int
                sw(hwnd, _SW_RESTORE)
                user32.keybd_event(0x12, 0, 0, 0)  # ALT 按下（绕开焦点抢占限制）
                sfw = user32.SetForegroundWindow
                sfw.argtypes = [ctypes.c_void_p]
                sfw.restype = ctypes.c_void_p
                sfw(hwnd)
                user32.keybd_event(0x12, 0, 2, 0)  # ALT 抬起
        except Exception:
            pass

    def toggle_main(self):
        # v1.31-fix：小窗「主窗」按钮——切换语义：主窗可见→hide() 缩到托盘；隐藏→显示+置前
        # （复用 show_main 同款路径）。可见性判定优先 Win32 IsWindowVisible（真值源，排除同前缀小窗），
        # 非 Windows/枚举不到主窗时回退 Python 标志位 _main_visible（minimize/show 两侧已记账）。
        visible = self._main_visible
        try:
            hwnd = _find_hwnd(_MAIN_TITLE_PREFIX, exact=False, exclude=_MINI_TITLE)
            if hwnd:
                iwv = ctypes.windll.user32.IsWindowVisible
                iwv.argtypes = [ctypes.c_void_p]
                iwv.restype = ctypes.c_int
                visible = bool(iwv(hwnd))
        except Exception:
            pass
        if visible:
            try:
                if self._main:
                    self._main.hide()
            except Exception:
                pass
            self._main_visible = False
        else:
            self.show_main()

    def maximize_toggle(self):
        if not self._main:
            return
        try:
            if self._maxed:
                self._main.restore()
                self._maxed = False
            else:
                self._main.maximize()
                self._maxed = True
        except Exception:
            pass

    def set_mini(self, action):
        if not self._mini:
            return
        try:
            if action == "show":
                self._mini.show()
                self._mini_visible = True
            else:
                self._mini.hide()
                self._mini_visible = False
        except Exception:
            pass

    def show_mini(self):
        # v1.26：游戏页「状态小窗」按钮 + 托盘右键菜单「打开状态小窗」共用——直接打开（悬浮于桌面）。
        # 关闭走小窗自带的 × 按钮（close_mini）或托盘；本方法只负责打开，避免与 JS 侧显隐态失步。
        self.set_mini("show")

    def close_mini(self):
        self.set_mini("hide")

    def quit(self):
        # v1.26：先清托盘图标（移除角标 + 停消息循环线程），再销毁双窗。
        # 双窗销毁后 webview.start() 随最后一窗关闭返回 → 进程退出（daemon 线程随之结束）。
        try:
            save_mini_pos_now()  # v1.31-fix：退出前精存小窗最终位置（跨启动位置记忆，best-effort）
        except Exception:
            pass
        if self._tray:
            try:
                self._tray.stop()
            except Exception:
                pass
        if self._pvp:  # v1.41 B5：退出前停联机服务（关 server + 连接）
            try:
                self._pvp.stop()
            except Exception:
                pass
        for w in (self._mini, self._main):
            if w:
                try:
                    w.destroy()
                except Exception:
                    pass

    # ---------- v1.41 B5 联机：net_* 桥（JS pvpHost/pvpJoin/netOut 调用；只读/转发，不碰游戏数值） ----------
    def net_host(self):
        # 首次 pvpHost 懒启动 PvpNetServer（daemon 线程）。返回 {ok, port}。
        try:
            if self._pvp is None:
                self._pvp = PvpNetServer(self._main)
            if not self._pvp.ok and not self._pvp.listening:
                self._pvp.start()
            return {"ok": self._pvp.ok, "port": PVP_PORT}
        except Exception:
            return {"ok": False, "port": PVP_PORT}

    def net_status(self):
        # {ok, listening, peer}：JS 防假 host（host 未就绪时 toast 提示）
        try:
            if self._pvp is None:
                return {"ok": False, "listening": False, "peer": False}
            return {"ok": self._pvp.ok, "listening": self._pvp.listening, "peer": self._pvp.peer}
        except Exception:
            return {"ok": False, "listening": False, "peer": False}

    def net_send(self, text):
        # JS→对端文本帧转发（host 方向；无连接静默丢弃）
        try:
            if self._pvp is not None:
                self._pvp.send_text(str(text))
        except Exception:
            pass

    def net_stop(self):
        # 停联机服务（关 server + 连接；再次 pvpHost 会重新 start）
        try:
            if self._pvp is not None:
                self._pvp.stop()
        except Exception:
            pass

    def pvp_log(self, text):
        # v1.41 E2E：JS 侧诊断回传（--pvp-autohost 时打 stdout；正常模式 no-op）
        try:
            if self._pvp is not None and self._pvp.autohost:
                print("[pvp-js] " + str(text)[:200], flush=True)
        except Exception:
            pass

    def pushStatus(self, payload):
        # payload: dict {title, lines}（pywebview 自动反序列化；容错 str 再解析）
        if isinstance(payload, (bytes, str)):
            try:
                payload = json.loads(payload)
            except Exception:
                return
        if not isinstance(payload, dict):
            return
        title = payload.get("title") or "深炼盆"
        if self._main:
            try:
                self._main.set_title(title)
            except Exception:
                pass
        lines = payload.get("lines")
        if lines and self._mini:
            try:
                self._mini.evaluate_js(
                    "window.__setSt && window.__setSt(%s)" % json.dumps(lines, ensure_ascii=False)
                )
            except Exception:
                pass


if __name__ == "__main__":
    api = JsApi()
    main = webview.create_window(
        "深炼盆",
        asset("index.html"),
        width=1280,
        height=800,
        min_size=(960, 640),
        text_select=True,
        frameless=True,      # 自绘标题栏（ui/chrome.js）；关闭走自定义二选一
        easy_drag=True,       # 配合 CSS -webkit-app-region:drag 拖动
        js_api=api,
    )
    # v1.31-fix：小窗位置跨启动记忆——用上次「关游戏时」的位置（window.json，已钳制主屏可见区），
    # 缺失/损坏→默认 (90,120)；后台 daemon 线程 3s 增量存位置（硬杀兜底，quit 前另有精存）。
    _mp = load_mini_pos()
    # 独立状态小窗：悬浮（on_top）+ 无边框 + 默认隐藏；Python 只读推送，不跑游戏逻辑
    mini = webview.create_window(
        "深炼盆·状态",
        asset("mini/mini.html"),
        width=340,   # v1.27 留白优化：400→340（砍 key/value 间水平留白）
        height=234,  # v1.27 留白优化：250→234（去 space-between 垂直摊开）
        x=_mp[0] if _mp else 90,
        y=_mp[1] if _mp else 120,
        frameless=True,
        on_top=True,
        hidden=True,
        easy_drag=True,
        resizable=False,
        shadow=True,
        js_api=api,
    )
    api._bind(main, mini)

    # v1.26：后台线程修正任务栏（主窗+小窗双双隐藏出任务栏，改由托盘承载），Windows only
    threading.Thread(target=_tune_taskbar_windows, daemon=True).start()
    # v1.31-fix：后台 daemon 线程 3s 增量存小窗位置（跨启动位置记忆，硬杀兜底）
    threading.Thread(target=_mini_pos_saver, daemon=True).start()

    # v1.26：系统托盘图标（左键开主界面 / 右键菜单 打开主界面·打开状态小窗·退出游戏）
    # 全部 try/except 守卫：失败仅「无托盘图标」，绝不影响 pywebview 主流程。
    if hasattr(ctypes, "windll"):  # 仅 Windows 建托盘（非 Windows 无系统托盘概念）
        try:
            tray = TrayIcon(asset("assets/icon.ico"), "深炼盆 · 闭关放置", {
                "main": api.show_main,
                "mini": api.show_mini,
                "quit": api.quit,
            })
            api._tray = tray
            tray.start()
        except Exception:
            api._tray = None

    # v1.41 B5 E2E：--pvp-autohost 自动化钩子（仅 QA 双端联测；正常启动路径零变化，懒启动逻辑未动）。
    # Python 侧轮询注入（不依赖 events.loaded 时序，全程 stdout 可见）：JS ready → pvpHost →
    # 自动打牌器（700ms interval 可出尽出+结束回合，直到一方 HP≤0 settle）。JS 诊断经
    # api.pvp_log 回传（[pvp-js] 前缀）。
    if "--pvp-autohost" in sys.argv:
        try:
            api.net_host()  # 立即启动 server（懒启动幂等）
            api._pvp.autohost = True
            print("[pvp-automode] server start ok=%s port=%d" % (api._pvp.ok, PVP_PORT), flush=True)
        except Exception:
            print("[pvp-automode] server start failed", flush=True)

        _PVP_INJECT = (
            "var PVPLOG=function(m){try{if(window.pywebview&&window.pywebview.api&&window.pywebview.api.pvp_log)"
            "window.pywebview.api.pvp_log(String(m));}catch(e){}};"
            "(function(){try{"
            "if(window.__pvpAuto)return 'already';"
            "if(!(window.XGameDufaUI&&window.XGameDufa&&XGameDufa.pvpHost))return 'wait';"
            "var q=window.XGameDufa.pvpHost();PVPLOG('pvpHost q='+(q?('ok='+!!q.ok+' accepted='+!!q.accepted):'null'));"
            "if(!(q&&(q.ok||q.accepted)))return 'host-fail';"
            "window.__pvpAuto=true;"
            "var iv2=setInterval(function(){try{"
            "var X=window.XGameDufa;"
            "if(!X.state().run||X.state().run.mode!=='pvp'){clearInterval(iv2);"
            "PVPLOG('run ended settle='+(X.state().lastSettle?X.state().lastSettle.result:'?'));return;}"
            "var st=X.state();"
            "if(st.run.phase==='battle'){var plays=0;"
            "for(var i=0;i<10;i++){var s2=X.state();if(!s2.run||s2.run.phase!=='battle')break;"
            "var idx=-1;(s2.run.hand||[]).forEach(function(c,k){var d=window.TABLES.dufa.cards[c.id];"
            "if(idx<0&&d.cost<=s2.run.energy)idx=k;});"
            "if(idx<0)break;var pr=X.playCard(idx);if(!pr.ok)break;plays++;}"
            "var er=X.endTurn();PVPLOG('turn plays='+plays+' endTurn='+(er&&er.ok));}"
            "}catch(e){}},700);"
            "return 'started';"
            "}catch(e){return 'err:'+e;}})()"
        )

        def _autohost_loop():
            # 轮询注入：返回 started/already 即停；wait=JS 未 ready 继续等；err/fail 打日志人工判断
            for i in range(150):  # 最多 5 分钟
                try:
                    r = main.evaluate_js(_PVP_INJECT)
                except Exception as e:
                    r = "eval-err:" + str(e)[:60]
                if r in ("started", "already"):
                    print("[pvp-automode] autoplayer %s (probe %d)" % (r, i), flush=True)
                    return
                if r != "wait" and i % 5 == 0:
                    print("[pvp-automode] probe %d -> %s" % (i, r), flush=True)
                time.sleep(2)
            print("[pvp-automode] host probe timeout", flush=True)

        threading.Thread(target=_autohost_loop, daemon=True).start()

    webview.start(
        storage_path=storage_dir(),
        # P0 修复（2026-11-28 用户报障"重开重新来"）：
        # ① private_mode 默认 True → pywebview 忽略 storage_path，localStorage 不落盘；
        # ② private_mode=True 且未指定 http_port → origin 每次不同 → localStorage 按 origin 隔离读不到上档。
        # 修法：private_mode=False（storage_path 生效）+ 固定 http_port（origin 稳定）双保险。
        # 小窗不写 localStorage，与主窗共享/独立 origin 均无存档冲突。
        private_mode=False,
        http_port=18923,
    )
