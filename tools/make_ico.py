# 深炼盆 · 图标工具：assets/icon.png -> 多尺寸 .ico（零依赖，仅标准库）
# 用法：python tools/make_ico.py <in.png> <out.ico> [sizes...]
# 默认尺寸 16 24 32 48 64 128 256；全部为 32 位 BGRA BMP entry（兼容性最好）。
# 背景：Windows 上 PyInstaller --icon 只认 .ico，项目 venv 无 PIL，故纯 Python 生成。
import struct
import sys
import zlib


def read_png(path):
    """解码 8-bit 非隔行 PNG（colortype 0/2/4/6），返回 (w, h, RGBA bytes)。"""
    d = open(path, "rb").read()
    if d[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("不是 PNG 文件")
    pos = 8
    w = h = ctype = None
    idat = b""
    while pos + 8 <= len(d):
        (length,) = struct.unpack(">I", d[pos:pos + 4])
        tag = d[pos + 4:pos + 8]
        data = d[pos + 8:pos + 8 + length]
        if tag == b"IHDR":
            w, h, depth, ctype, comp, filt, inter = struct.unpack(">IIBBBBB", data)
            if depth != 8 or inter != 0:
                raise ValueError("仅支持 8-bit 非隔行 PNG")
        elif tag == b"IDAT":
            idat += data
        elif tag == b"IEND":
            break
        pos += 12 + length
    if not w or not idat:
        raise ValueError("缺少 IHDR/IDAT")
    if ctype not in (0, 2, 4, 6):
        raise ValueError("不支持的 colortype %d" % ctype)
    bpp = {0: 1, 2: 3, 4: 2, 6: 4}[ctype]
    raw = zlib.decompress(idat)
    stride = w * bpp
    out = bytearray(h * stride)
    prev = bytearray(stride)
    i = 0
    for y in range(h):
        f = raw[i]
        i += 1
        line = bytearray(raw[i:i + stride])
        i += stride
        if f == 1:      # Sub
            for x in range(bpp, stride):
                line[x] = (line[x] + line[x - bpp]) & 255
        elif f == 2:    # Up
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif f == 3:    # Average
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif f == 4:    # Paeth
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                b = prev[x]
                c = prev[x - bpp] if x >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        elif f != 0:    # None
            raise ValueError("bad filter %d" % f)
        out[y * stride:(y + 1) * stride] = line
        prev = line
    # 归一化为 RGBA
    px = bytearray(w * h * 4)
    n = w * h
    if ctype == 2:
        for j in range(n):
            s, t = j * 3, j * 4
            px[t] = out[s]
            px[t + 1] = out[s + 1]
            px[t + 2] = out[s + 2]
            px[t + 3] = 255
    elif ctype == 6:
        px[:] = out
    elif ctype == 0:
        for j in range(n):
            v = out[j]
            t = j * 4
            px[t] = px[t + 1] = px[t + 2] = v
            px[t + 3] = 255
    else:  # 4: gray+alpha
        for j in range(n):
            v, a = out[j * 2], out[j * 2 + 1]
            t = j * 4
            px[t] = px[t + 1] = px[t + 2] = v
            px[t + 3] = a
    return w, h, bytes(px)


def box_downscale(px, w, h, tw, th):
    """面积平均（box filter）缩放，图标缩小足够用。"""
    out = bytearray(tw * th * 4)
    sx, sy = w / float(tw), h / float(th)
    for ty in range(th):
        y0, y1 = int(ty * sy), max(int(ty * sy) + 1, int((ty + 1) * sy))
        for tx in range(tw):
            x0, x1 = int(tx * sx), max(int(tx * sx) + 1, int((tx + 1) * sx))
            r = g = b = n = 0
            for y in range(y0, y1):
                row = y * w * 4
                for x in range(x0, x1):
                    i = row + x * 4
                    r += px[i]
                    g += px[i + 1]
                    b += px[i + 2]
                    n += 1
            t = (ty * tw + tx) * 4
            out[t] = r // n
            out[t + 1] = g // n
            out[t + 2] = b // n
            out[t + 3] = 255
    return bytes(out)


def bmp_entry(px, w, h):
    """ICO BMP entry：BITMAPINFOHEADER + bottom-up BGRA + 全 0 AND 掩码。"""
    hdr = struct.pack("<IiiHHIIiiII", 40, w, h * 2, 1, 32, 0, 0, 0, 0, 0, 0)
    rows = []
    for y in range(h - 1, -1, -1):
        row = bytearray()
        base = y * w * 4
        for x in range(w):
            i = base + x * 4
            row.append(px[i + 2])
            row.append(px[i + 1])
            row.append(px[i])
            row.append(255)
        rows.append(bytes(row))
    mask_row = b"\x00" * (((w + 31) // 32) * 4)
    return hdr + b"".join(rows) + mask_row * h


def write_ico(entries, path):
    n = len(entries)
    header = struct.pack("<HHH", 0, 1, n)
    directory = b""
    data = b""
    offset = 6 + 16 * n
    for w, h, d in entries:
        directory += struct.pack("<BBBBHHII", w % 256, h % 256, 0, 0, 1, 32, len(d), offset)
        offset += len(d)
        data += d
    open(path, "wb").write(header + directory + data)


def main():
    if len(sys.argv) < 3:
        print("用法：python tools/make_ico.py <in.png> <out.ico> [sizes...]")
        sys.exit(1)
    src, dst = sys.argv[1], sys.argv[2]
    sizes = [int(s) for s in sys.argv[3:]] or [16, 24, 32, 48, 64, 128, 256]
    w, h, px = read_png(src)
    if w != h:
        s = min(w, h)
        ox, oy = (w - s) // 2, (h - s) // 2
        cropped = bytearray(s * s * 4)
        for y in range(s):
            cropped[y * s * 4:(y + 1) * s * 4] = px[((y + oy) * w + ox) * 4:((y + oy) * w + ox + s) * 4]
        w = h = s
        px = bytes(cropped)
    entries = []
    for sz in sorted(set(sizes)):
        p = px if sz == w else box_downscale(px, w, h, sz, sz)
        entries.append((sz, sz, bmp_entry(p, sz, sz)))
    write_ico(entries, dst)
    print("[make_ico] %s -> %s  sizes=%s  %d bytes" % (src, dst, [e[0] for e in entries], len(open(dst, "rb").read())))


if __name__ == "__main__":
    main()
