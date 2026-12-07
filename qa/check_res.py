# 只读资源核验（exe 三步第②步）：
# 连接本地服务器 18923，解析 index.html + mini/mini.html 的全部本地 src/href，
# 逐个断言 HTTP 200 且 md5 与磁盘源码一致。打印资源口径（网页/磁盘）。
# 用法：exe 运行中时 ./.venv/Scripts/python qa/check_res.py
import hashlib
import os
import re
import urllib.request

D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # shenlian-basin/
BASE = "http://127.0.0.1:18923/"


def md5_b(b):
    return hashlib.md5(b).hexdigest()


def md5_f(p):
    with open(p, "rb") as f:
        return hashlib.md5(f.read()).hexdigest()


def local_refs(html_text, html_rel):
    refs = re.findall(r'(?:src|href)\s*=\s*["\']([^"\']+)["\']', html_text)
    out = []
    for r in refs:
        if r.startswith(("http", "data:", "#", "mailto:", "javascript:")):
            continue
        if html_rel == "index.html":
            path = r
        else:  # mini/mini.html -> ref 相对 mini/ 目录
            path = os.path.normpath(os.path.join("mini", r)).replace("\\", "/")
        out.append(path)
    return out


total_web = 0
ok = 0
bad = []
for html in ("index.html", "mini/mini.html"):
    with open(os.path.join(D, html), "r", encoding="utf-8") as f:
        text = f.read()
    refs = local_refs(text, html)
    allpaths = [html] + refs
    total_web += len(allpaths)
    for p in allpaths:
        url = BASE + p
        src = os.path.join(D, p)
        try:
            req = urllib.request.urlopen(url, timeout=10)
            code = req.getcode()
            data = req.read()
        except Exception as e:
            bad.append((p, "FETCH-ERR", str(e)))
            continue
        if code != 200:
            bad.append((p, code, ""))
            continue
        if not os.path.exists(src):
            bad.append((p, "NO-SRC-ON-DISK", ""))
            continue
        if md5_b(data) != md5_f(src):
            bad.append((p, "MD5-MISMATCH", ""))
            continue
        ok += 1
    print("%s: %d refs + self = %d" % (html, len(refs), len(allpaths)))

disk = total_web + 1  # + core/sim.js（仅磁盘辅助件，非网页引用）
print("web resources total = %d  served-ok = %d" % (total_web, ok))
print("disk total (web + core/sim.js) = %d" % disk)
if bad:
    print("BAD:")
    for b in bad:
        print("  ", b)
    raise SystemExit(1)
print("RES PASS")
