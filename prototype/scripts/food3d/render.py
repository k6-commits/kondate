"""
食べものの絵を撮る。
  python render.py --out /tmp/raw [--size 640] [--samples 96] [名前 …]
bpy（Blender の Python 版）の入った Python で動かす。作り方は README.md の「3D の絵」を参照。
"""
import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import studio  # noqa: E402
import allergen  # noqa: E402,F401
import body  # noqa: E402,F401
import meat  # noqa: E402,F401
import pantry  # noqa: E402,F401
import quick  # noqa: E402,F401
import scenes  # noqa: E402,F401
import veg  # noqa: E402,F401
from foods import FOODS  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('names', nargs='*')
    ap.add_argument('--out', required=True)
    ap.add_argument('--size', type=int, default=640)
    ap.add_argument('--samples', type=int, default=96)
    ap.add_argument('--threads', type=int, default=0)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    unknown = [n for n in a.names if n not in FOODS]
    if unknown:
        sys.exit(f'知らない名前: {unknown}\nある名前: {sorted(FOODS)}')
    for name in a.names or list(FOODS):
        t = time.time()
        fn, opts = FOODS[name]
        studio.reset()
        fn()
        o = dict(opts)
        size = int(a.size * o.pop('scale', 1))
        studio.shoot(os.path.join(a.out, f'{name}.png'), size=size, samples=a.samples, threads=a.threads, **o)
        print(f'DONE {name} {time.time() - t:.1f}s', flush=True)


main()
