# 深炼盆 · 打包脚本（契约 §9）
# 铁律：构建解释器必须是项目 .venv；检测到 PATH 兜底立即退出。
# 教训（lingban 事件）：PATH 上的 pyinstaller 与项目 Python 版本不一致时，
# 打包日志全绿但产物 ABI 不匹配，组件静默不可用。
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
VENV = os.path.join(HERE, ".venv")


def fail(msg: str) -> None:
    print("[build] 错误：" + msg)
    print("[build] 修复：先建项目 venv")
    print("        python -m venv .venv")
    print("        .venv\\Scripts\\pip install -r requirements.txt pyinstaller")
    print("[build] 再运行：.venv\\Scripts\\python build.py")
    sys.exit(1)


# 解释器必须是项目 venv（禁止 PATH 兜底）
if os.path.abspath(sys.prefix) != os.path.abspath(VENV):
    fail("当前解释器不是项目 venv（%s）" % sys.executable)

cmd = [
    sys.executable, "-m", "PyInstaller",
    "--onefile", "--windowed",
    "--name", "ShenLianPen",
    "--noconfirm",
    "--add-data", "index.html" + os.pathsep + ".",
    "--add-data", "css" + os.pathsep + "css",
    "--add-data", "core" + os.pathsep + "core",
    "--add-data", "data" + os.pathsep + "data",
    "--add-data", "systems" + os.pathsep + "systems",
    "--add-data", "ui" + os.pathsep + "ui",
    "--add-data", "mini" + os.pathsep + "mini",   # v1.25 任务栏状态小窗（独立入口 mini/mini.html）
    "--add-data", "assets" + os.pathsep + "assets",
    # v1.41 B5：websockets（斗法联机 WS server）——hooks-contrib 有 hook-websockets，但
    # websockets.sync.server 为动态导入路径显式声明防漏收（17.4 纯 Python 主体+C 加速可选）
    "--hiddenimport", "websockets.sync.server",
]
# 图标：Windows 上 PyInstaller --icon 只认 .ico；项目 venv 无 PIL，
# 用零依赖的 tools/make_ico.py 从 assets/icon.png 生成多尺寸 .ico（png 更新时自动重生成）。
icon_png = os.path.join(HERE, "assets", "icon.png")
icon_ico = os.path.join(HERE, "assets", "icon.ico")
if os.path.exists(icon_png):
    if not os.path.exists(icon_ico) or os.path.getmtime(icon_png) > os.path.getmtime(icon_ico):
        r = subprocess.run([sys.executable, os.path.join(HERE, "tools", "make_ico.py"), icon_png, icon_ico], cwd=HERE)
        if r.returncode != 0 or not os.path.exists(icon_ico):
            fail("icon.ico 生成失败（tools/make_ico.py）")
    cmd += ["--icon", icon_ico]
else:
    print("[build] 提示：assets/icon.png 不存在，本次不打包图标")
cmd.append("launch.py")

print("[build] " + " ".join(cmd))
r = subprocess.run(cmd, cwd=HERE)
if r.returncode != 0:
    fail("PyInstaller 退出码 %d" % r.returncode)
print("[build] 完成：dist\\ShenLianPen.exe")
print("[build] 下一步实跑校验：双击 exe → 首开流程 → 关窗重开存档续接（契约 §9）")
