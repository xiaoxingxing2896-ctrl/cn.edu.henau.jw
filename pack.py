#!/usr/bin/env python3
"""Update manifest.json file hash and build a deterministic .eduplugin archive."""

import argparse
import hashlib
import json
import pathlib
import shutil
import zipfile

PLUGIN_DIR = pathlib.Path(__file__).resolve().parent
REPO_ROOT = PLUGIN_DIR.parent.parent
INDEX_PATH = PLUGIN_DIR / "index.js"
MANIFEST_PATH = PLUGIN_DIR / "manifest.json"
DIST_DIR = PLUGIN_DIR / "dist"
BUNDLED_DIR = REPO_ROOT / "app" / "src" / "main" / "assets" / "bundled-academic"


def sync_bundled(out_path: pathlib.Path, manifest: dict, pkg_sha: str) -> None:
    BUNDLED_DIR.mkdir(parents=True, exist_ok=True)
    target_asset = "henau.eduplugin"
    target_path = BUNDLED_DIR / target_asset
    shutil.copyfile(out_path, target_path)

    overrides_path = BUNDLED_DIR / "school-overrides.json"
    overrides = {
        "format": 1,
        "entries": [
            {
                "id": manifest["id"],
                "type": manifest["school"]["academicSystem"],
                "asset": target_asset,
                "sha256": pkg_sha,
            }
        ],
    }
    overrides_path.write_text(
        json.dumps(overrides, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Synced: {target_path}")
    print(f"Updated: {overrides_path}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Update manifest.json file hash and build a deterministic .eduplugin archive."
    )
    parser.add_argument(
        "--sync-bundled",
        action="store_true",
        help="Copy built plugin to app/src/main/assets/bundled-academic/henau.eduplugin and update school-overrides.json",
    )
    args = parser.parse_args()

    index_bytes = INDEX_PATH.read_bytes()
    index_sha = hashlib.sha256(index_bytes).hexdigest()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    manifest["files"] = {"index.js": index_sha}
    manifest_text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    MANIFEST_PATH.write_text(manifest_text, encoding="utf-8")
    manifest_bytes = manifest_text.encode("utf-8")

    DIST_DIR.mkdir(parents=True, exist_ok=True)
    out_path = DIST_DIR / f"{manifest['id']}-{manifest['version']}.eduplugin"

    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, data in (("manifest.json", manifest_bytes), ("index.js", index_bytes)):
            info = zipfile.ZipInfo(filename=name, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, data)

    pkg_sha = hashlib.sha256(out_path.read_bytes()).hexdigest()
    print(f"Built: {out_path}")
    print(f"Size: {out_path.stat().st_size} bytes")
    print(f"index.js sha256: {index_sha}")
    print(f"package sha256: {pkg_sha}")
    if args.sync_bundled:
        sync_bundled(out_path, manifest, pkg_sha)


if __name__ == "__main__":
    main()
