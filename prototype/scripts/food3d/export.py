# 撮った絵（render.py の PNG）を、画面で使う WebP（src/ui/art/）にする。
#
#   python export.py --src 撮った絵のフォルダ [--out ../../src/ui/art] [名前…]
#
# - 食材・料理は 192px、メニューなどに使う場面は 256px、はじめの画面の並び（hero）は横 1120px（まわりの余白は切る）。
# - 大きさの合計を出す（ホーム画面に置く版は、全部を先に入れておくので、合計を 1MB ほどに収める）。
import argparse
import pathlib

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
SCENES = {
    'calendar', 'dinner', 'basket', 'cups', 'bento', 'purse', 'eatout', 'talk', 'pot', 'timer', 'notebook', 'fridge', 'bell',
    'tape', 'dumbbell', 'heart',
}
WIDE = {'hero': 1120}


def trimmed(im: Image.Image, pad: int) -> Image.Image:
    """透明な余白を切る（影のごく薄い所は残す）。"""
    alpha = im.getchannel('A').point(lambda a: 255 if a > 6 else 0)
    box = alpha.getbbox()
    if not box:
        return im
    x0, y0, x1, y1 = box
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))


def convert(src: pathlib.Path, out: pathlib.Path) -> int:
    name = src.stem
    im = Image.open(src).convert('RGBA')
    if name in WIDE:
        im = trimmed(im, 4)
        width = WIDE[name]
        size = (width, round(im.height * width / im.width))
        quality = 80
    else:
        side = 256 if name in SCENES else 192
        size = (side, side)
        quality = 80 if name in SCENES else 78
    im = im.resize(size, Image.LANCZOS)
    dest = out / f'{name}.webp'
    im.save(dest, 'WEBP', quality=quality, alpha_quality=80, method=6)
    return dest.stat().st_size


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', required=True, type=pathlib.Path)
    ap.add_argument('--out', default=HERE.parent.parent / 'src' / 'ui' / 'art', type=pathlib.Path)
    ap.add_argument('names', nargs='*')
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    files = sorted(p for p in args.src.glob('*.png') if '.' not in p.stem)
    if args.names:
        files = [p for p in files if p.stem in set(args.names)]
    sizes = {p.stem: convert(p, args.out) for p in files}
    for name, size in sorted(sizes.items(), key=lambda kv: -kv[1])[:8]:
        print(f'{size / 1024:6.1f} KB  {name}')
    print(f'{len(sizes)} 枚、合計 {sum(sizes.values()) / 1024:.0f} KB → {args.out}')


if __name__ == '__main__':
    main()
