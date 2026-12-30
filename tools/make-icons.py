"""產生 PWA 圖示（純標準函式庫，超取樣抗鋸齒）。用法：python tools/make-icons.py"""
import math, pathlib, struct, zlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "assets" / "icons"
YEL, INK, TEAL, RIV = (255, 200, 30), (23, 36, 31), (11, 125, 118), (143, 208, 205)

def seg(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - dx * t, py - ay - dy * t)

LINES = [(.30, .60, .425, .36), (.425, .36, .60, .36), (.60, .36, .70, .60), (.425, .36, .50, .60), (.50, .60, .60, .36), (.30, .60, .50, .60), (.37, .30, .46, .30), (.60, .36, .58, .27), (.58, .27, .66, .27)]

def color(x, y, k):
    u, v = (x - .5) / k + .5, (y - .5) / k + .5
    for cx in (.30, .70):
        if abs(math.hypot(u - cx, v - .60) - .125) < .021: return INK
    if any(seg(u, v, *l) < .018 for l in LINES): return INK
    wave = .80 + .022 * math.sin(x * 9.4)
    if y > wave + .055: return TEAL
    if y > wave: return RIV
    return YEL

def png(name, n, k=1.0, radius=0.0, ss=4):
    rows = bytearray()
    for j in range(n):
        rows.append(0)
        for i in range(n):
            r = g = b = a = 0
            for q in range(ss * ss):
                x, y = (i + (q % ss + .5) / ss) / n, (j + (q // ss + .5) / ss) / n
                dx, dy = max(radius - x, x - 1 + radius, 0), max(radius - y, y - 1 + radius, 0)
                if radius and math.hypot(dx, dy) > radius: continue
                c = color(x, y, k); r += c[0]; g += c[1]; b += c[2]; a += 1
            rows += bytes((r // a, g // a, b // a, 255 * a // (ss * ss))) if a else b"\0\0\0\0"
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    (OUT / name).write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b""))

OUT.mkdir(parents=True, exist_ok=True)
png("icon-192.png", 192, radius=.18)
png("icon-512.png", 512, radius=.18, ss=3)
png("icon-maskable-512.png", 512, k=.80, ss=3)
png("apple-touch-icon.png", 180)
