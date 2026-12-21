"""Export the marketing workspace alone, with built-in data and no live API."""

import argparse
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "frontend"
BACKEND = ROOT / "backend"


def builtins(tmp):
    # Never read a working profile, live job database or provider environment.
    for key in list(os.environ):
        if key.startswith("SFA_"):
            del os.environ[key]
    os.environ["SFA_CONFIG"] = str(tmp / "config.yaml")
    os.environ["SFA_STUDIO_DB"] = str(tmp / "empty.sqlite3")
    sys.path.insert(0, str(BACKEND))
    from api.routers import studio
    from api.services import studio_plan as plans
    from fastapi import Response

    from fastapi.encoders import jsonable_encoder

    catalog = jsonable_encoder(studio.catalog())
    settings = studio.studio_settings.view(Response())
    if (
        catalog["saved"]
        or catalog["drafts"]
        or any(t.get("clip") for t in catalog["templates"])
        or any(p["sku"] not in plans.PRODUCTS for p in catalog["products"])
    ):
        raise ValueError("The public catalog must contain only built-in records")
    # Only expose the default model names. No local registry or provider configuration.
    selected = settings["selected"]
    models = {
        key: [m for m in choices if m["id"] == selected[key]][:1]
        for key, choices in settings["options"].items()
    }
    notices = {
        **studio.NOTICES,
        "vial-storyboard-v1": {
            "title": "体验 8 秒产品短片",
            "body": "打开短视频创作台，点击「体验案例」，查看小瓶封盖的三个镜头。可以修改运镜和画面说明，保存自己的分镜方案。",
            "target": "video",
        },
    }
    return {
        "catalog": catalog,
        "notices": notices,
        "channels": plans.CHANNELS,
        "goals": plans.GOALS,
        "video": plans.VIDEO,
        "rules": studio.media.RULES,
        "settings": dict(
            options=models,
            selected=selected,
            fixed=settings["fixed"],
            locked=[],
            credentials={},
        ),
    }


def package_demo(output, base):
    if base and not re.fullmatch(r"/[a-zA-Z0-9_-]+", base):
        raise ValueError("Expected a single absolute subdirectory such as /studio")
    if output.exists() and any(output.iterdir()):
        raise SystemExit("Choose a new or empty directory for the public export")
    with TemporaryDirectory() as folder:
        tmp = Path(folder)
        data = builtins(tmp)
        app = tmp / "frontend"
        app.mkdir()
        (app / "node_modules").symlink_to(
            FRONTEND / "node_modules", target_is_directory=True
        )
        for name in (
            "package.json",
            "package-lock.json",
            "tsconfig.json",
            "postcss.config.mjs",
            "config/brand.ts",
        ):
            (app / name).parent.mkdir(exist_ok=True)
            shutil.copyfile(FRONTEND / name, app / name)
        for directory in ("app", "app/settings"):
            (app / directory).mkdir()
            for f in (FRONTEND / directory).iterdir():
                if f.suffix in (".ts", ".tsx", ".css"):
                    shutil.copyfile(f, app / directory / f.name)
        (app / "next.config.mjs").write_text(
            "export default {basePath:process.env.NEXT_PUBLIC_STUDIO_BASE, output:'export', trailingSlash:true, images:{unoptimized:true}, devIndicators:false};\n"
        )
        public = app / "public"
        previews = public / "template-previews"
        previews.mkdir(parents=True)
        manifest = json.loads((BACKEND / "templates/studio.json").read_text())
        files = set(manifest["sample_files"])
        for t in data["catalog"]["templates"]:
            files.add(t.get("cover") or t["base"] + ".webp")
            if t["kind"] == "短视频":
                files.add(t["base"] + ".mp4")
            if "example" in t:
                files.add(t["example"]["file"])
        # Include only the local clips used by the social gallery.
        for clip in ("social-espresso", "social-serum", "social-candlelight", "life", "studio"):
            files.add(clip + ".mp4")
        for name in sorted(files):
            if Path(name).name != name or not name.endswith(
                (".mp4", ".webp", ".png", ".jpg")
            ):
                raise ValueError(name)
            source = FRONTEND / "public/template-previews" / name
            digest = manifest["sample_files"].get(name)
            if digest and hashlib.sha256(source.read_bytes()).hexdigest() != digest:
                raise ValueError(f"Unexpected built-in sample {name}")
            shutil.copyfile(source, previews / name)
        (public / "demo.json").write_text(
            json.dumps(data, ensure_ascii=False), encoding="utf-8"
        )
        print(
            f"Exporting {len(data['catalog']['templates'])} templates and {len(files)} files",
            flush=True,
        )
        env = {
            k: v
            for k, v in os.environ.items()
            if not k.startswith(("SFA_", "NEXT_PUBLIC_"))
        }
        env.update(
            NEXT_PUBLIC_STUDIO_DEMO="1",
            NEXT_PUBLIC_STUDIO_BASE=base,
            NEXT_TELEMETRY_DISABLED="1",
        )
        subprocess.run(
            ["npm", "run", "build", "--", "--webpack"], cwd=app, env=env, check=True
        )
        shutil.copytree(app / "out", output, dirs_exist_ok=True)
        (output / ".nojekyll").touch()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "output", type=Path, help="An empty directory for the static site"
    )
    parser.add_argument("--base", default="", help="Public subdirectory, e.g. /studio")
    args = parser.parse_args()
    package_demo(args.output.resolve(), args.base)
