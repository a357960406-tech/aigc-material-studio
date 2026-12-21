import json
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.routers import studio
from api.services import studio as media

SAMPLES = Path(__file__).resolve().parents[2] / "frontend/public/template-previews"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(studio, "DB", tmp_path / "test.sqlite3")
    monkeypatch.setattr(media, "local_vision", lambda _: {"faces": 0, "words": [], "labels": []})
    app = FastAPI()
    app.include_router(studio.router)
    with TestClient(app, base_url="http://testserver/api/studio/") as session:
        yield session


def brief(kind="产品图"):
    return dict(
        request_id=str(uuid4()),
        kind=kind,
        style="极简棚拍",
        market="美国",
        product="蘑菇台灯",
        selling="圆弧灯罩",
        source="自有素材",
    )


def photo():
    return {"file": ("lamp.webp", (SAMPLES / "studio-0.webp").read_bytes(), "image/webp")}


def test_library(client):
    data = brief()
    templates = client.get("catalog").json()["templates"]
    assert len(templates) == 28
    scenes = [t for t in templates if t["kind"] == "场景图"]
    assert len({t["style"] for t in scenes}) == 12
    assert len({t["title"] for t in scenes}) == 12
    assert not set(t["title"] for t in scenes).intersection(
        t["title"] for t in templates if t["kind"] == "产品图"
    )
    assert all((SAMPLES / t.get("cover", t["base"] + ".webp")).is_file() for t in scenes)
    for _ in range(2):
        assert client.post("jobs", data=data, files=photo()).status_code == 202
    (item,) = client.get("assets").json()
    assert item["parameters"]["输出"].startswith("1∶1")
    assert client.get("assets/" + item["id"] + "/file").content == photo()["file"][1]
    assert (
        client.get("assets/" + item["id"] + "/file", headers={"Range": "bytes=0-3"}).content
        == b"RIFF"
    )
    change = {"feedback": "保留这个构图", "revision": 0}
    assert client.patch("assets/" + item["id"], json=change).status_code == 200
    assert client.patch("assets/" + item["id"], json=change).status_code == 409
    assert client.get("assets").json()[0]["feedback"] == change["feedback"]


def test_rejected(client, monkeypatch):
    for field, value in [
        ("product", "客户Logo"),
        ("source", ""),
        ("selling", "全网第一"),
        ("market", "xyz"),
    ]:
        assert client.post("jobs", data={**brief(), field: value}, files=photo()).status_code == 422
    client.post("jobs", data=brief(), files={"file": ("x.jpg", b"bad", "image/jpeg")})
    monkeypatch.setattr(media, "local_vision", lambda _: {"faces": 1, "words": []})
    client.post("jobs", data=brief(), files=photo())
    assert client.get("assets").json() == []


@pytest.mark.parametrize(
    "kind,reference", [("场景图", False), ("产品图", True), ("短视频", False), ("短视频", True)]
)
def test_model_flow(client, monkeypatch, kind, reference):
    calls = []

    def make_image(self, **options):
        calls.append("image")
        assert bool(options["image_paths"]) == reference
        return [SAMPLES / "studio-0.webp"]

    def make_video(self, **options):
        calls.append("video")
        assert Path(options["image_path"]).is_file()
        Path(options["save_path"]).write_bytes((SAMPLES / "citrus.mp4").read_bytes())

    monkeypatch.setattr(media, "configured", lambda model: True)
    monkeypatch.setattr(media.ImageClient, "generate_image", make_image)
    monkeypatch.setattr(media.VideoClient, "generate_video", make_video)
    monkeypatch.setattr(
        media.VLM,
        "query",
        lambda self, **opts: '{"compliance":100,"relevance":90,"style":80,"issues":[]}',
    )
    data = {**brief(kind), "mode": "ai"}
    assert client.post("jobs", data=data, files=photo() if reference else None).status_code == 202
    status = client.get("jobs/" + data["request_id"]).json()
    assert status["state"] == "ready", status
    assert status["asset"]["scores"]["综合"] == 91.5
    assert calls == (
        ["image"] if kind != "短视频" else ["video"] if reference else ["image", "video"]
    )


def test_missing_credentials_and_failed_assessment(client, monkeypatch):
    monkeypatch.setattr(media, "configured", lambda _: False)
    data = {**brief(), "mode": "ai"}
    assert client.post("jobs", data=data).status_code == 409
    monkeypatch.setattr(media, "configured", lambda _: True)
    monkeypatch.setattr(
        media.ImageClient, "generate_image", lambda self, **opts: [SAMPLES / "studio-0.webp"]
    )
    monkeypatch.setattr(
        media.VLM,
        "query",
        lambda self, **opts: (
            '{"compliance":95,"relevance":90,"style":80,"issues":["客户品牌标识"]}'
        ),
    )
    assert client.post("jobs", data=data).status_code == 202
    result = client.get("jobs/" + data["request_id"]).json()
    assert result["state"] == "failed" and "客户品牌标识" in result["error"]
    assert client.get("assets").json() == []


@pytest.mark.parametrize("kind", ["产品图", "场景图", "短视频"])
def test_save_template(client, kind):
    item = dict(kind=kind, title="通勤系列", style="自然生活", selling="  轻便易携带  ")
    for blank in ["", "  \n　"]:
        assert client.post("templates", json={**item, "selling": blank}).status_code == 422
    for _ in range(2):
        assert client.post("templates", json=item).status_code == 200
    assert client.post("templates", json={**item, "selling": "其他需求"}).status_code == 409
    assert client.get("catalog").json()["saved"] == [{**item, "selling": "轻便易携带"}]


def test_import_batch_history_and_recovery(client):
    base = brief()
    files = [("file", photo()["file"]), ("extra_files", ("bad.jpg", b"invalid", "image/jpeg"))]
    result = client.post("jobs", data=base, files=files)
    assert result.status_code == 202
    ids = result.json()["ids"]
    assert len(ids) == 2
    assert client.post("jobs", data=base, files=files).json()["ids"] == ids
    assert client.post("jobs", data=base, files=photo()).status_code == 409
    bad, good = client.get("jobs").json()
    assert bad["state"] == "failed" and not bad["blocked"] and "file" not in bad
    assert good["state"] == "ready" and good["batch"] == bad["batch"]
    assert len(client.get("assets").json()) == 1
    assert client.get(f"assets/{bad['id']}/file").status_code == 404
    retry = {**brief(), "parent_id": bad["id"]}
    assert client.post("jobs", data=retry, files=photo()).status_code == 202
    new = client.get("jobs").json()[0]
    assert new["series"] == good["series"] and new["parent"] == bad["id"]
    with studio.database() as db:
        db.execute("UPDATE jobs SET state='running' WHERE id=?", (bad["id"],))
    assert client.get("jobs").json()[1]["state"] == "running"
    studio.recover_jobs()
    assert "重启" in client.get("jobs").json()[1]["error"]


def test_guard_history_keeps_no_bytes(client):
    data = {**brief(), "selling": "世界第一"}
    assert client.post("jobs", data=data, files=photo()).status_code == 422
    (record,) = client.get("jobs").json()
    assert record["blocked"] and "广告禁用语" in record["error"]
    assert "file" not in record
    with studio.database() as db:
        assert db.execute("SELECT data FROM jobs").fetchone()[0] is None


def test_batch_ai_styles_dedup_and_scores(client, monkeypatch):
    calls = []
    monkeypatch.setattr(media, "configured", lambda _: True)

    def generate(meta, reference, folder):
        calls.append(meta["style"])
        path = folder / "result.webp"
        path.write_bytes((SAMPLES / "studio-0.webp").read_bytes())
        return path, "image/webp"

    monkeypatch.setattr(media, "generate", generate)
    monkeypatch.setattr(
        media.VLM,
        "query",
        lambda self, **opts: '{"compliance":79,"relevance":100,"style":90,"issues":[]}',
    )
    base = {**brief(), "mode": "ai", "extra_styles": ["自然生活", "卖点留白"]}
    for _ in range(2):
        assert client.post("jobs", data=base).status_code == 202
    assert calls == ["极简棚拍", "自然生活", "卖点留白"]
    jobs = client.get("jobs").json()
    assert len(jobs) == 3 and all(j["blocked"] for j in jobs)
    assert jobs[0]["scores"]["综合"] == 89.1 and "画面合规" in jobs[0]["error"]
    assert jobs[0]["rating"]["weights"]["风格适配"] == 25
    assert client.get("assets").json() == []
    assert client.post("jobs", data={**base, "extra_styles": ["极简棚拍"]}).status_code == 422


def test_document(client):
    import io

    from docx import Document

    def upload(filename, content):
        return client.post("document", files={"file": (filename, content)})

    doc = Document()
    table = doc.add_table(rows=2, cols=2)
    for row, pair in zip(table.rows, [("产品名称", "保温杯"), ("容量", "350 ml")]):
        for cell, value in zip(row.cells, pair):
            cell.text = value
    stream = io.BytesIO()
    doc.save(stream)
    answer = upload("保温杯.docx", stream.getvalue()).json()
    assert answer["product"] == "保温杯" and answer["selling"] == "容量：350 ml"
    answer = upload(
        "info.txt", "品名：保温杯\n核心卖点：可拆洗\n重量：300 克\n电话：000".encode()
    ).json()
    assert "电话" not in answer["selling"] and "可拆洗" in answer["selling"]
    assert upload("bad.docx", b"broken").status_code == 422
    assert upload("bad.png", b"img").status_code == 415


def test_scene_templates_and_replay(client, monkeypatch):
    data = {**brief("场景图"), "style": "湖畔露营夜", "template_title": "湖畔露营夜"}
    assert client.post("jobs", data=data, files=photo()).status_code == 202
    original = client.get("jobs").json()[0]
    assert "露营" in original["parameters"]["背景"]
    preset = next(t for t in media.CATALOG["templates"] if t["base"] == "scene-camp")
    monkeypatch.setitem(preset, "title", "另一个名称")
    replay = {**data, "request_id": str(uuid4()), "parent_id": original["id"]}
    assert client.post("jobs", data=replay, files=photo()).status_code == 202
    assert client.get("jobs").json()[0]["template"] == original["template"]
    assert (
        client.post(
            "jobs", data={**replay, "template_title": "随意伪造"}, files=photo()
        ).status_code
        == 422
    )


def product_data():
    return dict(
        sku="RE-001",
        name="玻璃杯",
        form="圆柱体",
        appearance="透明杯身、木色杯盖",
        audience="小型零售商",
        selling="双层杯壁",
        avoid="金属盖、防摔",
    )


def test_versioned_profiles_and_drafts(client):
    product = client.post("products", json=product_data()).json()
    assert product["version"] == 1
    assert client.post("products", json=product_data()).status_code == 409
    assert client.post("products", json={**product, "sku": "DEMO-P01"}).status_code == 409
    campaign = dict(sku=product["sku"], version=1, channel="Instagram", goal="采购询盘")
    payload = dict(
        product=product["name"],
        kind="产品图",
        style="极简棚拍",
        selling=product["selling"],
        market="美国",
        campaign=campaign,
    )
    preview = client.post("plan", json=payload).json()
    assert preview["parameters"]["输出"].startswith("4∶5")
    assert all(t in preview["prompt"] for t in ["Instagram", "采购询盘", "木色杯盖", "双层杯壁"])
    assert not preview["flags"] and preview["models"] == {}
    for _ in range(2):
        assert client.post("drafts", json=payload).status_code == 200
    assert client.get("jobs").json() == []
    revised = client.post("products", json={**product, "appearance": "蓝色杯身"}).json()
    assert revised["version"] == 2
    catalog = client.get("catalog").json()
    assert catalog["products"][0] == revised
    (draft,) = catalog["drafts"]
    assert draft["profile"] == product
    data = {
        **brief(),
        "product": payload["product"],
        "selling": payload["selling"],
        "campaign": json.dumps(campaign),
    }
    for _ in range(2):
        assert client.post("jobs", data=data, files=photo()).status_code == 202
    (asset,) = client.get("assets").json()
    assert asset["prompt"] == draft["prompt"] and asset["profile"] == product
    assert (
        client.post(
            "jobs", data={**data, "campaign": json.dumps({**campaign, "version": 2})}, files=photo()
        ).status_code
        == 409
    )
    assert client.post("plan", json={**payload, "campaign": {"channel": "??"}}).status_code == 422
    assert client.post("drafts", json={**payload, "selling": " "}).status_code == 422


def test_guard_covers_script_and_server_submission(client, monkeypatch):
    product = client.get("catalog").json()["products"][-1]
    c = dict(sku=product["sku"], version=product["version"], channel="TikTok")
    payload = dict(
        kind="短视频",
        product=product["name"],
        style="质感细节",
        market="英国",
        selling=product["selling"],
        campaign=c,
    )
    plan = client.post("plan", json=payload).json()
    assert not plan["flags"]
    assert len(plan["shots"]) == 3 and "液滴" not in plan["parameters"]["镜头"]
    c["shots"] = plan["shots"]
    c["shots"][1]["scene"] = "突出液 滴"
    assert client.post("plan", json=payload).json()["flags"] == ["商品限制 · 液滴"]
    assert client.post("drafts", json=payload).status_code == 422
    data = {**brief("短视频"), "product": product["name"], "mode": "ai", "campaign": json.dumps(c)}
    assert client.post("jobs", data=data).status_code == 422
    assert client.get("jobs").json()[0]["blocked"]
    c["shots"].pop()
    assert client.post("plan", json=payload).status_code == 422
    monkeypatch.setattr(media, "local_vision", lambda _: {"faces": 0, "words": ["注射"]})
    del c["shots"]
    assert (
        client.post(
            "jobs",
            data={**brief(), "product": product["name"], "campaign": json.dumps(c)},
            files=photo(),
        ).status_code
        == 202
    )
    assert client.get("jobs").json()[0]["blocked"]
    assert client.get("assets").json() == []


def test_shot_prompt_and_reference_assessment(client, monkeypatch):
    monkeypatch.setattr(media, "configured", lambda model: True)
    calls = []

    def video(self, **kwargs):
        calls.append(kwargs)
        Path(kwargs["save_path"]).write_bytes((SAMPLES / "citrus.mp4").read_bytes())

    def rate(self, **kwargs):
        assert Path(kwargs["image_paths"][0]).name == "upload.sample.jpg"
        assert len(kwargs["image_paths"]) > 1
        assert "银色边缘" in kwargs["prompt"]
        return '{"compliance":94,"relevance":92,"style":95,"issues":[]}'

    monkeypatch.setattr(media.VideoClient, "generate_video", video)
    monkeypatch.setattr(media.VLM, "query", rate)
    campaign = dict(
        channel="TikTok",
        goal="突出细节",
        shots=[
            dict(scene="台灯亮起", camera="推近", locked=True),
            dict(scene="银色边缘", camera="环绕"),
            dict(scene="灯罩全景", camera="后退"),
        ],
    )
    data = {**brief("短视频"), "campaign": json.dumps(campaign), "mode": "ai"}
    assert client.post("jobs", data=data, files=photo()).status_code == 202
    (job,) = client.get("jobs").json()
    assert job["state"] == "ready", job["error"]
    (call,) = calls
    assert call["prompt"] == job["prompt"] and call["model"] == job["models"]["视频"]
    assert "2–5 秒，环绕，银色边缘" in call["prompt"] and call["duration"] == 8
    assert job["shots"][0]["locked"] and "图片" not in job["models"]


def test_feedback_decisions_and_demo_origin(client):
    fake = {**brief(), "source": "内置示例"}
    assert client.post("jobs", data=fake, files=photo()).status_code == 422
    assert (
        client.post(
            "jobs",
            data=fake,
            files={"file": ("powder.png", (SAMPLES / "powder.png").read_bytes(), "image/png")},
        ).status_code
        == 202
    )
    (item,) = client.get("assets").json()
    assert item["sample"] and item["sampleFile"] == "powder.png"
    url = "assets/" + item["id"]
    payload = {"feedback": "", "adoption": "未采纳", "revision": 0}
    assert client.patch(url, json=payload).status_code == 422
    assert client.patch(url, json={**payload, "reason": "其他"}).status_code == 422
    assert client.patch(url, json={**payload, "reason": "主体失真"}).status_code == 200
    assert client.patch(url, json={**payload, "adoption": "已采纳"}).status_code == 409
    assert client.get("assets").json()[0]["reason"] == "主体失真"
    assert (
        client.patch(url, json={**payload, "adoption": "已采纳", "revision": 1}).status_code == 200
    )
    assert client.get("jobs").json()[0]["reason"] == ""


def test_demo_catalog_and_bound_drafts(client):
    import hashlib

    catalog = client.get("catalog").json()
    products = {p["sku"]: p for p in catalog["products"]}
    cases = [t for t in catalog["templates"] if "example" in t]
    assert len(cases) == 12
    for t in cases:
        sample = t["example"]
        product = products[sample["sku"]]
        path = SAMPLES / sample["file"]
        assert path.stat().st_size <= media.LIMIT
        assert hashlib.sha256(path.read_bytes()).hexdigest() in studio.SAMPLE_FILES
        data = dict(
            kind=t["kind"],
            style=t["style"],
            product=product["name"],
            selling=sample["selling"],
            linked=path.name,
            market="美国",
            campaign=dict(sku=product["sku"], version=1, channel=sample["channel"]),
        )
        saved = client.post("drafts", json=data)
        assert saved.status_code == 200, saved.text
        assert saved.json()["linked"] == path.name
        if t["kind"] == "短视频":
            assert [shot["scene"] for shot in saved.json()["shots"]] == t["scenes"]
    assert client.post("drafts", json={**data, "linked": "../invalid"}).status_code == 422
    created = client.post("jobs", data=brief(), files=photo()).json()
    assert (
        client.post("drafts", json={**data, "linked": created["id"]}).json()["linked"]
        == created["id"]
    )


def test_project_engine(client, monkeypatch):
    for kind, ref in [("产品图", False), ("产品图", True), ("短视频", False), ("短视频", True)]:
        item = dict(
            kind=kind,
            style="极简棚拍",
            product="商品",
            selling="展示细节",
            market="德国",
            mode="ai",
            reference=ref,
            campaign={"engine": "qwen-seedance"},
        )
        plan = client.post("plan", json=item).json()
        if kind == "产品图" or not ref:
            assert plan["models"]["图片"] == "qwen-image-2.0"
        else:
            assert "图片" not in plan["models"]
        if kind == "短视频":
            assert "seedance" in plan["models"]["视频"]
    monkeypatch.setattr(media, "configured", lambda model: False)
    assert (
        client.post(
            "jobs", data={**brief(), "mode": "ai", "campaign": json.dumps(item["campaign"])}
        ).status_code
        == 409
    )
    assert client.get("jobs").json() == []


def test_batch_uses_each_video_storyboard(client, monkeypatch):
    monkeypatch.setattr(media, "configured", lambda _: True)

    def stop(meta, reference, folder):
        raise media.Rejected("仅验证分镜")

    monkeypatch.setattr(media, "generate", stop)
    campaign = {"shots": [dict(scene=f"主模板画面{i}", camera="推近") for i in range(3)]}
    data = {
        **brief("短视频"),
        "mode": "ai",
        "style": "小瓶封盖",
        "extra_styles": ["冻干延时"],
        "campaign": json.dumps(campaign),
    }
    assert client.post("jobs", data=data).status_code == 202
    jobs = {j["style"]: j for j in client.get("jobs").json()}
    assert jobs["小瓶封盖"]["shots"][0]["scene"] == "主模板画面0"
    assert "结霜" in jobs["冻干延时"]["shots"][1]["scene"]
    assert "主模板画面" not in jobs["冻干延时"]["prompt"]


def test_upload_with_demo_product_is_not_stock_footage(client):
    data = {
        **brief("短视频"),
        "style": "小瓶封盖",
        "product": "肽类冻干粉",
        "campaign": json.dumps({"sku": "DEMO-P01", "version": 1}),
    }
    file = ("vial-line.mp4", (SAMPLES / "citrus.mp4").read_bytes(), "video/mp4")
    assert client.post("jobs", data=data, files={"file": file}).status_code == 202
    job = client.get("jobs").json()[0]
    assert job["sample"] and job["sampleFile"] is None


def test_creative_controls_and_restore(client):
    for kind, style, visual in [
        ("产品图", "极简棚拍", {"视角": "正上方俯拍", "背景": "纯白无缝背景"}),
        ("场景图", "寄样开盒", {"构图": "主体靠左，右侧留白", "景深": "环境清晰"}),
    ]:
        visual["输出"] = "1∶1 · 1080 × 1080"
        payload = {
            k: v for k, v in brief(kind).items() if k in {"kind", "product", "market", "selling"}
        }
        campaign = {"channel": "TikTok", "visual": visual}
        payload.update(style=style, campaign=campaign)
        preview = client.post("plan", json=payload).json()
        assert all(
            preview["parameters"][k] == v and v in preview["prompt"] for k, v in visual.items()
        )
        assert client.post("drafts", json=payload).json()["visual"] == visual
        preset = dict(kind=kind, style=style, title="拍摄方案", selling="外观", visual=visual)
        assert client.post("templates", json=preset).status_code == 200
        assert preset in client.get("catalog").json()["saved"]
        data = {**brief(kind), "style": style, "campaign": json.dumps(campaign)}
        assert client.post("jobs", data=data, files=photo()).status_code == 202
        original = client.get("jobs").json()[0]
        assert original["visual"] == visual and original["prompt"] == preview["prompt"]
        data.update(parent_id=original["id"], request_id=str(uuid4()), campaign="{}")
        assert client.post("jobs", data=data, files=photo()).status_code == 202
        assert client.get("jobs").json()[0]["parameters"] == next(
            t["parameters"]
            for t in media.CATALOG["templates"]
            if t["style"] == style and t["kind"] == kind
        )
    for wrong in [{"视角": "正面平视"}, {"背景": "未定义"}, {"输出": "∞"}]:
        campaign = {"visual": wrong}
        assert client.post("plan", json={**payload, "campaign": campaign}).status_code == 422
        assert (
            client.post(
                "jobs",
                data={**brief(kind), "style": style, "campaign": json.dumps(campaign)},
                files=photo(),
            ).status_code
            == 422
        )


def test_local_clip_override_is_scoped_and_reversible(client, monkeypatch):
    def clip():
        return next(
            t for t in client.get("catalog").json()["templates"] if t["base"] == "vial-line"
        )

    original = clip()
    payload = {"source": "已获授权", "start": "0.25"}
    url = "clips/vial-line"

    def upload(name, body, **opts):
        return client.put(url, data={**payload, **opts}, files={"file": (name, body, "video/mp4")})

    assert upload("sample.mp4", (SAMPLES / "vial-line.mp4").read_bytes()).status_code == 422
    assert upload("damaged.mp4", b"invalid").status_code == 422
    movie = (SAMPLES / "serum.mp4").read_bytes()
    assert upload("clip.mp4", movie, source="内置示例").status_code == 422
    assert upload("clip.txt", movie).status_code == 415
    response = upload("clip.mov", movie)
    assert response.status_code == 200, response.text
    meta = response.json()
    assert clip()["clip"] == meta and 1 <= meta["seconds"] <= 8
    assert clip()["example"] == original["example"]
    path = "clips/" + meta["id"]
    part = client.get(path + "/file", headers={"Range": "bytes=4-7"})
    assert part.status_code == 206 and part.content == b"ftyp"
    assert client.get(path + "/poster").headers["content-type"] == "image/jpeg"
    assert len(client.get(path + "/file").content) <= media.LIMIT
    assert upload("clip.mov", movie).status_code == 409
    monkeypatch.setattr(media, "local_vision", lambda _: {"faces": 1, "words": []})
    assert upload("other.mp4", movie, expected=meta["id"]).status_code == 422
    assert clip()["clip"] == meta
    assert client.delete(path).status_code == 200
    assert client.get(path + "/file").status_code == 404
    assert original == clip() and client.get("jobs").json() == []


def test_studio_model_settings(client, monkeypatch, tmp_path):
    import config
    from models.config_model import reload_model_config

    old = config.Config.FILE_CONFIG
    path = tmp_path / "studio-settings.yaml"
    with monkeypatch.context() as patch:
        patch.setattr(config, "CONFIG_PATH", path)
        patch.setattr(
            config,
            "env_overrides",
            lambda: {
                "models": {"vlm": "qwen3.6-plus"},
                "api_providers": {"ark": {"api_key": "environment-key"}},
            },
        )
        try:
            config.Config._apply(
                config._coerce_config(
                    {
                        "api_providers": {"deepseek": {"api_key": "other-key"}},
                        "server": {"port": 9020},
                    }
                )
            )
            resp = client.get("model-settings")
            assert resp.status_code == 200 and "environment-key" not in resp.text
            assert "other-key" not in resp.text and "server" not in resp.text
            data = resp.json()
            assert set(data["options"]) == {"image_t2i", "image_it2i", "vlm", "video_first_frame"}
            assert data["fixed"] == {"图片": "dashscope", "视频": "ark"}
            assert data["locked"] == ["vlm"]
            assert data["credentials"]["ark"]["api_key"] == {"set": True, "locked": True}
            assert all(m["provider"] != "openai" for m in data["options"]["image_it2i"])
            for body, code in [
                ({"models": {"vlm": "qwen3.5-plus"}}, 409),
                ({"credentials": {"ark": {"api_key": "new"}}}, 409),
                ({"models": {"image_it2i": "gpt-image-2"}}, 422),
                ({"models": {"llm": "qwen3.5-plus"}}, 422),
                ({"server": {"port": 8080}}, 422),
                ({"credentials": {"dashscope": {"base_url": "other"}}}, 422),
                ({"credentials": {"dashscope": {"api_key": "   "}}}, 422),
            ]:
                assert client.put("model-settings", json=body).status_code == code
            assert not path.exists()
            body = {
                "models": {"image_t2i": "wan2.7-image"},
                "credentials": {"dashscope": {"api_key": "test-key"}},
            }
            saved = client.put("model-settings", json=body)
            assert saved.status_code == 200 and "test-key" not in saved.text
            assert saved.json()["credentials"]["dashscope"]["api_key"]["set"]
            assert media.configured("wan2.7-image")
            assert config.Config.IMAGE_T2I_MODEL == "wan2.7-image"
            assert client.put(
                "model-settings", json={"models": {"image_it2i": "wan2.7-image"}}
            ).is_success
            assert config.load_config()["api_providers"]["dashscope"]["api_key"] == "test-key"
            assert config.load_config()["server"]["port"] == 9020
            assert "other-key" in path.read_text() and "environment-key" not in path.read_text()
        finally:
            patch.undo()
            config.Config._apply(old)
            reload_model_config()


def test_notifications(client):
    owner = {"X-Studio-Inbox": str(uuid4())}
    other = {"X-Studio-Inbox": str(uuid4())}

    def messages(headers=owner):
        response = client.get("notifications", headers=headers)
        assert response.status_code == 200
        return response.json()

    notices = messages()
    assert notices and all(n["kind"] == "system" and not n["read"] for n in notices)
    ids = [n["id"] for n in notices]
    assert client.patch("notifications/read", json={"ids": ids[:1]}, headers=owner).is_success
    assert [n["id"] for n in messages() if n["read"]] == ids[:1]
    assert not any(n["read"] for n in messages(other))

    data = brief()
    files = [("file", photo()["file"]), ("extra_files", ("bad.jpg", b"invalid", "image/jpeg"))]
    result = client.post("jobs", data=data, files=files, headers=owner)
    assert result.status_code == 202
    job_ids = result.json()["ids"]
    assert client.post("jobs", data=data, files=files, headers=other).status_code == 202
    assert len(messages(other)) == len(notices)
    personal = {n["id"]: n for n in messages() if n["kind"] == "personal"}
    assert set(personal) == set(job_ids)
    assert "已入库" in personal[job_ids[0]]["title"]
    assert "处理失败" in personal[job_ids[1]]["title"]
    assert client.patch("notifications/read", json={"ids": job_ids}, headers=other).is_success
    assert not any(n["read"] for n in messages() if n["kind"] == "personal")
    for _ in range(2):
        assert client.patch("notifications/read", json={"ids": job_ids}, headers=owner).is_success
    assert all(n["read"] for n in messages() if n["kind"] == "personal")
    assert not all(n["read"] for n in messages() if n["kind"] == "system")
    assert client.get("notifications").status_code == 422


def test_notification_recovery_and_rejection(client, monkeypatch):
    headers = {"X-Studio-Inbox": str(uuid4())}

    def personal():
        return [
            n
            for n in client.get("notifications", headers=headers).json()
            if n["kind"] == "personal"
        ]

    data = {**brief(), "selling": "世界第一"}
    assert client.post("jobs", data=data, files=photo(), headers=headers).status_code == 422
    assert "校验未通过" in personal()[0]["title"]
    monkeypatch.setattr(studio, "run_job", lambda *_: None)
    task = brief()
    assert client.post("jobs", data=task, files=photo(), headers=headers).status_code == 202
    assert len(personal()) == 1
    client.patch("notifications/read", json={"ids": [task["request_id"]]}, headers=headers)
    studio.recover_jobs()
    interrupted = next(n for n in personal() if n["id"] == task["request_id"])
    assert "重启" in interrupted["body"] and not interrupted["read"]
