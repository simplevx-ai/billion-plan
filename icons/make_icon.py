# 아이콘: 남색 바탕 + 네 칸으로 나눈 동전 더미(민트·노랑·보라·파랑) + 위로 가는 선 — '10억을 나눠 담기'
from PIL import Image, ImageDraw
import os
def make(size, pad):
    s = size; im = Image.new('RGBA', (s, s), (20, 33, 61, 255)); d = ImageDraw.Draw(im)
    u = (s - 2 * pad) / 100.0
    X = lambda v: pad + v * u
    cols = [(61, 90, 128), (46, 196, 182), (142, 91, 214), (217, 154, 0)]
    hs = [26, 42, 58, 78]
    for i, (c, h) in enumerate(zip(cols, hs)):
        x0 = 8 + i * 22
        d.rounded_rectangle([X(x0), X(96 - h), X(x0 + 17), X(96)], radius=max(1, int(3 * u)), fill=c)
    d.line([X(10), X(52), X(36), X(38), X(58), X(26), X(90), X(6)], fill=(244, 196, 48), width=max(2, int(5 * u)), joint='curve')
    return im
here = os.path.dirname(os.path.abspath(__file__))
make(192, 22).save(os.path.join(here, 'icon-192.png'))
make(512, 58).save(os.path.join(here, 'icon-512.png'))
make(512, 110).save(os.path.join(here, 'icon-maskable-512.png'))
print('ok')
