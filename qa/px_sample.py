# v1.51 L7 像素采样：纯 Python 解 PNG，找指定矩形内最亮像素（验证丹成弹窗境界名/称号是否真实渲染）。
# 用法: python qa/px_sample.py <png> <x0> <y0> <x1> <y1> [top_n]
import struct
import sys
import zlib


def load_png(path):
    with open(path, "rb") as f:
        data = f.read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "not a png"
    pos = 8
    width = height = bitd = ctype = None
    idat = b""
    while pos < len(data):
        ln = struct.unpack(">I", data[pos:pos + 4])[0]
        tag = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + ln]
        if tag == b"IHDR":
            width, height, bitd, ctype = struct.unpack(">IIBB", chunk[:10])
        elif tag == b"IDAT":
            idat += chunk
        elif tag == b"IEND":
            break
        pos += 12 + ln
    assert bitd == 8, "only 8-bit supported"
    ch = {0: 1, 2: 3, 4: 2, 6: 4}[ctype]
    raw = zlib.decompress(idat)
    stride = width * ch
    out = bytearray(width * height * ch)
    prev = bytearray(stride)
    p = 0
    for y in range(height):
        ft = raw[p]
        p += 1
        line = bytearray(raw[p:p + stride])
        p += stride
        if ft == 1:
            for i in range(ch, stride):
                line[i] = (line[i] + line[i - ch]) & 255
        elif ft == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif ft == 3:
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 255
        elif ft == 4:
            for i in range(stride):
                a = line[i - ch] if i >= ch else 0
                b = prev[i]
                c = prev[i - ch] if i >= ch else 0
                pp = a + b - c
                pa = abs(pp - a)
                pb = abs(pp - b)
                pc = abs(pp - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 255
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return width, height, ch, bytes(out)


def main():
    path, x0, y0, x1, y1 = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
    top_n = int(sys.argv[6]) if len(sys.argv) > 6 else 12
    w, h, ch, px = load_png(path)
    print("size=%dx%d ch=%d" % (w, h, ch))
    hits = []
    for y in range(max(0, y0), min(h, y1 + 1), 2):
        for x in range(max(0, x0), min(w, x1 + 1), 2):
            o = (y * w + x) * ch
            r, g, b = px[o], px[o + 1], px[o + 2]
            lum = int(r * 0.299 + g * 0.587 + b * 0.114)
            hits.append((lum, x, y, r, g, b))
    hits.sort(reverse=True)
    for lum, x, y, r, g, b in hits[:top_n]:
        print("y=%d x=%d rgb(%d,%d,%d) lum=%d" % (y, x, r, g, b, lum))
    print("maxLum=%d" % (hits[0][0] if hits else -1))


if __name__ == "__main__":
    main()
