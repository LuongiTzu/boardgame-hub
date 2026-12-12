"""Build small WebP assets from the current role illustrations (requires Pillow)."""
from pathlib import Path

from PIL import Image, ImageOps

ART = Path(__file__).resolve().parents[1] / "public" / "art"
TILE = 96
# Focal points in the visible part of each illustration, after trimming transparent margins.
FOCUS = {
    "arsonist": (.46, .12), "bounty": (.53, .40), "cupid": (.60, .30),
    "detective": (.53, .34), "elder": (.48, .40), "elderWolf": (.53, .60),
    "graveWolf": (.54, .32), "guard": (.50, .30), "halfWolf": (.50, .31),
    "medium": (.43, .32), "shaman": (.34, .30), "villager": (.50, .36), "witch": (.43, .44),
}


def crop(source, size, zoom):
    im = Image.open(source).convert("RGBA")
    im = im.crop(im.getchannel("A").getbbox())
    fx, fy = FOCUS.get(source.stem, (.50, .44))
    side = max(1, round(min(im.size) * zoom))
    left = max(0, min(im.width - side, round(im.width * fx - side / 2)))
    top = max(0, min(im.height - side, round(im.height * fy - side / 2)))
    return im.crop((left, top, left + side, top + side)).resize((size, size), Image.Resampling.LANCZOS)


roles = ART / "roles"
# The runtime uses this same alphabetical order for individual roles.
singles = sorted(p.stem for p in roles.glob("*.webp") if "2" not in p.stem and p.stem not in {"day", "night"})
faces = [(name,) for name in singles] + [("hunter", "witch"), ("wolf", "villager")]
assert len(faces) == 20, "Update the atlas layout and hard deck when the role count changes"
atlas = Image.new("RGB", (5 * TILE, 4 * TILE), "#21364b")
for index, names in enumerate(faces):
    width = TILE // len(names)
    for offset, name in enumerate(names):
        tile = ImageOps.fit(crop(roles / (name + ".webp"), TILE, .85), (width, TILE))
        atlas.paste(tile, (index % 5 * TILE + offset * width, index // 5 * TILE), tile)
atlas.save(ART / "arena-role-tiles.webp", quality=84, method=6)

portraits = ART / "portraits"
portraits.mkdir(exist_ok=True)
for name in ("arsonist", "bounty", "cupid", "detective", "elder", "elderWolf", "graveWolf", "medium", "shaman"):
    crop(roles / (name + ".webp"), 384, 1).save(portraits / (name + ".webp"), quality=86, method=6)
