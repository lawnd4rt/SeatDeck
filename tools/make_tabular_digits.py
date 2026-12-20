"""Makes digits-only copies of the dashboard fonts with equal-width (tabular) numerals, for the Mk II look.
Changing numbers then don't shift sideways. SIL OFL: modified versions get a new name (no Reserved Font Names here).
Usage: python3 tools/make_tabular_digits.py  (writes com.lawnd4rt.seatdeck.sdPlugin/overlay/fonts/sdnum-*.woff2)"""
import pathlib
from fontTools.ttLib import TTFont
from fontTools import subset

FONTS = pathlib.Path(__file__).resolve().parent.parent / "com.lawnd4rt.seatdeck.sdPlugin/overlay/fonts"
SRC = {"orbitron-500": "orbitron-latin-500-normal", "orbitron-700": "orbitron-latin-700-normal",
       "rajdhani-600": "rajdhani-latin-600-normal", "rajdhani-700": "rajdhani-latin-700-normal",
       "oswald-700": "oswald-latin-700-normal", "antonio-700": "antonio-latin-700-normal"}
DIGITS = "0123456789"

for out, src in SRC.items():
    f = TTFont(FONTS / f"{src}.woff2")
    opts = subset.Options(); opts.flavor = "woff2"; opts.layout_features = []; opts.name_IDs = ["*"]
    sub = subset.Subsetter(opts); sub.populate(text=DIGITS); sub.subset(f)
    cmap, hmtx, glyf = f.getBestCmap(), f["hmtx"], f["glyf"]
    names = [cmap[ord(c)] for c in DIGITS]
    wide = max(hmtx[n][0] for n in names)
    for n in names:
        adv, lsb = hmtx[n]
        dx = (wide - adv) // 2
        g = glyf[n]
        if dx and g.numberOfContours:
            g.coordinates.translate((dx, 0)); g.recalcBounds(glyf)
        hmtx[n] = (wide, lsb + dx)
    fam = f"SeatDeck Num {out.split('-')[0].title()}"
    for r in f["name"].names:
        if r.nameID in (1, 16): r.string = fam
        elif r.nameID in (4,): r.string = f"{fam} {out.split('-')[1]}"
        elif r.nameID in (6,): r.string = f"SeatDeckNum{out.split('-')[0].title()}-{out.split('-')[1]}"
    f.save(FONTS / f"sdnum-{out}.woff2")
    print(out, wide)
