#!/usr/bin/env python3
"""Downloads the CC0 textures and skies used by the game and converts them to
compact WebP files, plus skies.json with sun direction and light colours that
are measured from the HDR originals.

  tools/fetch_assets.py [--cache DIR]

Needs: numpy, opencv-python-headless. The results are committed, so this only
has to run again when the lists below change. All sources: polyhaven.com, CC0.
"""
import argparse, json, os, pathlib, urllib.request
import numpy as np
os.environ["OPENCV_IO_ENABLE_OPENEXR"] = "1"
import cv2

ROOT = pathlib.Path(__file__).resolve().parent.parent / "web" / "assets"

# name in game -> (Poly Haven id, size, webp quality)
TEX = {
    "grass": ("aerial_grass_rock", 1024, 78), "soil": ("dirt_aerial_02", 1024, 78),
    "forest": ("forrest_ground_01", 1024, 74), "snow": ("snow_field_aerial", 1024, 80),
    "sand": ("aerial_sand", 1024, 80), "rock": ("dry_ground_rocks", 1024, 76),
    "mud": ("brown_mud_03", 1024, 76), "asphalt": ("asphalt_02", 1024, 76),
    "concrete": ("hangar_concrete_floor", 1024, 76), "plaster": ("worn_plaster_wall", 1024, 76),
    "brick": ("red_brick_03", 512, 78), "panel": ("concrete_panels", 1024, 76),
    "rooftile": ("clay_roof_tiles_02", 512, 80), "rooftin": ("corrugated_iron_02", 512, 80),
    "metal": ("green_metal_rust", 1024, 80), "plate": ("metal_plate", 512, 80),
    "rust": ("rusty_metal_02", 512, 80), "fabric": ("denim_fabric_03", 512, 80),
    "leather": ("brown_leather", 512, 80),
}
SKIES = {
    "clear": "kloofendal_43d_clear_puresky", "partly": "kloofendal_48d_partly_cloudy_puresky",
    "overcast": "kloofendal_overcast_puresky", "misty": "kloofendal_28d_misty_puresky",
    "dawn": "qwantani_sunrise_puresky", "sunset": "belfast_sunset_puresky",
    "dusk": "qwantani_dusk_1_puresky", "night": "qwantani_night_puresky",
    "winter": "snow_field_puresky", "desert": "syferfontein_18d_clear_puresky",
    "storm": "wasteland_clouds_puresky",
}

def get(url, cache):
    f = cache / url.rsplit("/", 1)[1]
    if not f.exists():
        req = urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"})
        f.write_bytes(urllib.request.urlopen(req, timeout=120).read())
    return f

def files(pid, cache):
    f = cache / (pid + ".json")
    if not f.exists():
        req = urllib.request.Request("https://api.polyhaven.com/files/" + pid, headers={"User-Agent": "asset-fetch/1.0"})
        f.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    return json.loads(f.read_text())

def save(img, path, q):
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(path), img, [cv2.IMWRITE_WEBP_QUALITY, q])
    print(f"{path.relative_to(ROOT)}  {path.stat().st_size // 1024} KB")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default="/tmp/warthog-assets")
    cache = pathlib.Path(ap.parse_args().cache)
    cache.mkdir(parents=True, exist_ok=True)
    for name, (pid, size, q) in TEX.items():
        fs = files(pid, cache)
        for kind, key, qq in (("d", "Diffuse", q), ("n", "nor_gl", q + 6)):
            img = cv2.imread(str(get(fs[key]["1k"]["jpg"]["url"], cache)))
            if size != img.shape[0]:
                img = cv2.resize(img, (size, size), interpolation=cv2.INTER_AREA)
            save(img, ROOT / "tex" / f"{name}_{kind}.webp", qq)
    info = {}
    for name, pid in SKIES.items():
        fs = files(pid, cache)
        img = cv2.imread(str(get(fs["tonemapped"]["url"], cache)))
        save(cv2.resize(img, (4096, 2048), interpolation=cv2.INTER_AREA), ROOT / "sky" / f"{name}.webp", 80)
        hdr = cv2.imread(str(get(fs["hdri"]["1k"]["hdr"]["url"], cache)), cv2.IMREAD_UNCHANGED)[:, :, ::-1]
        lum = hdr @ np.array([.2126, .7152, .0722])
        h, w = lum.shape
        y, x = np.unravel_index(np.argmax(cv2.GaussianBlur(lum.astype(np.float32), (0, 0), 3)), lum.shape)
        # same mapping as THREE.EquirectangularReflectionMapping
        phi, th = (x + .5) / w * 2 * np.pi, (y + .5) / h * np.pi
        d = [-np.sin(th) * np.cos(phi), np.cos(th), -np.sin(th) * np.sin(phi)]
        ldr = cv2.resize(img, (1024, 512), interpolation=cv2.INTER_AREA)[:, :, ::-1] / 255.
        lin = np.where(ldr <= .04045, ldr / 12.92, ((ldr + .055) / 1.055) ** 2.4)
        up = lin[: h // 2]
        info[name] = dict(sun=[round(float(v), 4) for v in d],
                          horizon=[round(float(v), 4) for v in lin[int(h * .485):int(h * .5)].mean((0, 1))],
                          zenith=[round(float(v), 4) for v in lin[: h // 8].mean((0, 1))],
                          mean=[round(float(v), 4) for v in up.mean((0, 1))],
                          peak=round(float(lum.max()), 1))
    (ROOT / "sky" / "skies.json").write_text(json.dumps(info, indent=1))
    print(json.dumps(info))

main()
