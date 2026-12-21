"""Single-machine studio: persist each asset, its provenance and feedback together."""

import asyncio
import hashlib
import json
import logging
import os
import sqlite3
import tempfile
from contextlib import contextmanager
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4, uuid5

from fastapi import (
    APIRouter,
    BackgroundTasks,
    File,
    Form,
    Header,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from api.routers import studio_settings
from api.services import studio as media
from api.services import studio_clip as clips
from api.services import studio_plan as plans
from api.services.studio_document import extract_brief
from config import settings

router = APIRouter(prefix="/api/studio", tags=["营销素材"])
router.include_router(studio_settings.router)
logger = logging.getLogger(__name__)
DB = Path(os.environ.get("SFA_STUDIO_DB") or Path(settings.BASE_DIR) / "data/studio.sqlite3")


@contextmanager
def database():
    DB.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        with db:
            db.execute("""CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, state TEXT NOT NULL,
                metadata TEXT NOT NULL, data BLOB, error TEXT, feedback TEXT DEFAULT '',
                revision INTEGER DEFAULT 0, created TEXT DEFAULT CURRENT_TIMESTAMP
            )""")
            db.execute("""CREATE TABLE IF NOT EXISTS studio_inbox (
                recipient TEXT NOT NULL, id TEXT NOT NULL, sent TEXT DEFAULT CURRENT_TIMESTAMP,
                seen INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(recipient, id)
            )""")
            db.execute("""CREATE TABLE IF NOT EXISTS saved_templates (
                kind TEXT NOT NULL, title TEXT NOT NULL, style TEXT NOT NULL,
                selling TEXT NOT NULL, PRIMARY KEY(kind, title)
            )""")
            db.execute("""CREATE TABLE IF NOT EXISTS studio_products (
                sku TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL,
                PRIMARY KEY(sku,version)
            )""")
            db.execute("""CREATE TABLE IF NOT EXISTS studio_drafts (
                id TEXT PRIMARY KEY, data TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP
            )""")
            db.execute("""CREATE TABLE IF NOT EXISTS studio_clips (
                base TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, metadata TEXT NOT NULL,
                data BLOB NOT NULL, poster BLOB NOT NULL
            )""")
            if not any(
                row["name"] == "visual" for row in db.execute("PRAGMA table_info(saved_templates)")
            ):
                db.execute(
                    "ALTER TABLE saved_templates ADD COLUMN visual TEXT NOT NULL DEFAULT '{}'"
                )
            yield db
    finally:
        db.close()


def recover_jobs():
    # The desktop server runs a single process. Never repeat a paid call after a restart.
    with database() as db:
        db.execute(
            "UPDATE jobs SET state='failed', error=? WHERE state='running'",
            ("上次处理因服务重启中断，请核对调用记录后重试。",),
        )
        db.execute("UPDATE studio_inbox SET sent=CURRENT_TIMESTAMP WHERE sent IS NULL")


# Versioned notices are delivered once per local profile, independent of sample assets.
NOTICES = {
    "vial-storyboard-v1": {
        "title": "短视频分镜支持替换实拍",
        "body": "在创作台切换到短视频，点击「换成实拍」，就能用车间实拍片段替换内置示例。原片随时可以恢复。",
        "target": "video",
    },
    "reuse-v1": {
        "title": "从生成历史继续创作",
        "body": "打开任务详情，复用原来的商品信息、模板和参数。遇到校验未通过的任务，也可以查看原因后修改重试。",
        "target": "history",
    },
    "feedback-v1": {
        "title": "在素材库记录采纳反馈",
        "body": "标记素材是否被采纳，记录未采纳的原因，方便下次筛选和调整创作方案。",
        "target": "library",
    },
}


@router.get("/notifications")
def notifications(x_studio_inbox: UUID = Header()):
    recipient = str(x_studio_inbox)
    with database() as db:
        db.executemany(
            "INSERT OR IGNORE INTO studio_inbox(recipient,id) VALUES(?,?)",
            [(recipient, key) for key in reversed(NOTICES)],
        )
        result = []
        for row in db.execute(
            """SELECT n.id,n.sent,n.seen,j.state,j.metadata,j.error FROM studio_inbox n
               LEFT JOIN jobs j ON j.id=n.id
               WHERE n.recipient=? AND n.sent IS NOT NULL ORDER BY n.sent DESC,n.rowid DESC""",
            (recipient,),
        ):
            key = row["id"]
            info = dict(id=key, created=row["sent"], read=bool(row["seen"]))
            if key in NOTICES:
                result.append({**info, "kind": "system", **NOTICES[key]})
            elif row["state"] in ("ready", "failed"):
                meta = json.loads(row["metadata"])
                ready = row["state"] == "ready"
                outcome = "已入库" if ready else "校验未通过" if meta.get("blocked") else "处理失败"
                title = f"{meta['product']} · {meta['type']}{outcome}"
                label = "AI 生成" if meta.get("mode") == "ai" else "成品导入"
                result.append(
                    {
                        **info,
                        "kind": "personal",
                        "target": "job",
                        "title": title,
                        "body": row["error"] or f"{label} · {meta['template']} · {meta['market']}",
                    }
                )
        return result


class ReadNotifications(BaseModel):
    ids: list[str] = Field(min_length=1)


@router.patch("/notifications/read")
def mark_read(body: ReadNotifications, x_studio_inbox: UUID = Header()):
    with database() as db:
        db.executemany(
            "UPDATE studio_inbox SET seen=1 WHERE recipient=? AND id=? AND sent IS NOT NULL",
            [(str(x_studio_inbox), key) for key in set(body.ids)],
        )
    return {"ok": True}


class SavedTemplate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    kind: str
    title: str = Field(min_length=1, max_length=32)
    style: str
    selling: str = Field(min_length=1, max_length=3000)
    visual: dict[str, str] = Field(default_factory=dict)


@router.post("/templates")
def save_template(item: SavedTemplate):
    if not plans.valid_visual(item.kind, item.visual) or not any(
        t["kind"] == item.kind and t["style"] == item.style for t in media.CATALOG["templates"]
    ):
        raise HTTPException(422, "请选择当前素材类型对应的模板。")
    with database() as db:
        db.execute(
            "INSERT OR IGNORE INTO saved_templates(kind,title,style,selling,visual) VALUES(?,?,?,?,?)",
            (item.kind, item.title, item.style, item.selling, json.dumps(item.visual)),
        )
        saved = db.execute(
            "SELECT style,selling,visual FROM saved_templates WHERE kind=? AND title=?",
            (item.kind, item.title),
        ).fetchone()
        if (saved["style"], saved["selling"], json.loads(saved["visual"])) != (
            item.style,
            item.selling,
            item.visual,
        ):
            raise HTTPException(409, "该类型下已有同名模板，请换个名称。")
    return item


def find_profile(db, campaign):
    if not campaign.sku:
        return None
    if campaign.sku in plans.PRODUCTS and campaign.version == 1:
        return plans.PRODUCTS[campaign.sku]
    row = db.execute(
        "SELECT data FROM studio_products WHERE sku=? AND version=?",
        (campaign.sku, campaign.version),
    ).fetchone()
    if not row:
        raise HTTPException(422, "找不到该版本的商品资料，请重新选择。")
    return plans.Product.model_validate_json(row["data"])


@router.post("/products")
def save_product(item: plans.Product):
    item.sku = item.sku.upper()
    if item.sku in plans.PRODUCTS:
        raise HTTPException(409, "示例编号不可修改，请换一个商品编号。")
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        latest = db.execute(
            "SELECT MAX(version) FROM studio_products WHERE sku=?", (item.sku,)
        ).fetchone()[0]
        if item.version != (latest or 0):
            raise HTTPException(409, "该编号已存在或商品资料已更新，请重新选择。")
        item.version += 1
        db.execute(
            "INSERT INTO studio_products VALUES (?,?,?)",
            (item.sku, item.version, item.model_dump_json()),
        )
    return item


def compile_plan(db, item):
    preset = next(
        (
            t
            for t in media.CATALOG["templates"]
            if t["kind"] == item.kind and t["style"] == item.style
        ),
        None,
    )
    if (
        not preset
        or item.market not in media.CATALOG["markets"]
        or (item.campaign.shots and item.kind != "短视频")
        or not plans.valid_visual(item.kind, item.campaign.visual)
    ):
        raise HTTPException(422, "请检查模板、目标市场和分镜。")
    profile = find_profile(db, item.campaign)
    return plans.build(item, preset, profile)


@router.post("/plan")
def preview(item: plans.PlanInput):
    with database() as db:
        plan = compile_plan(db, item)
        return {**plan, "missing": [v for v in plan["models"].values() if not media.configured(v)]}


@router.post("/drafts")
def save_draft(item: plans.PlanInput):
    if not item.product or not item.selling:
        raise HTTPException(422, "请填写商品名称和核心卖点。")
    with database() as db:
        plan = compile_plan(db, item)
        if plan["flags"]:
            raise HTTPException(422, "请先调整方案。" + "、".join(plan["flags"]))
        preset = next(
            t
            for t in media.CATALOG["templates"]
            if t["kind"] == item.kind and t["style"] == item.style
        )
        title = item.template_title or preset["title"]
        if (
            title != preset["title"]
            and not db.execute(
                "SELECT 1 FROM saved_templates WHERE kind=? AND style=? AND title=?",
                (item.kind, item.style, title),
            ).fetchone()
        ):
            raise HTTPException(422, "原模板已更新，请重新选择模板。")
        clip = (
            item.kind == "短视频"
            and item.mode == "import"
            and db.execute(
                "SELECT 1 FROM studio_clips WHERE id=? AND base=?", (item.linked, preset["base"])
            ).fetchone()
        )
        if item.linked and item.linked not in media.CATALOG["sample_files"] and not clip:
            row = db.execute(
                "SELECT metadata FROM jobs WHERE id=? AND state='ready'", (item.linked,)
            ).fetchone()
            if not row or json.loads(row["metadata"])["mime"] not in media.IMAGES:
                raise HTTPException(422, "原素材不可用，请重新选择参考图片。")
        draft = dict(
            linked=item.linked,
            **plan,
            product=item.product,
            selling=item.selling,
            market=item.market,
            type=item.kind,
            style=item.style,
            template=title,
            mode=item.mode,
            source="参考图" if item.reference and item.mode == "ai" else "文字创作",
        )
        data = json.dumps(draft, ensure_ascii=False)
        key = hashlib.sha256(data.encode()).hexdigest()
        db.execute("INSERT OR IGNORE INTO studio_drafts(id,data) VALUES(?,?)", (key, data))
    return {**draft, "id": key}


@router.get("/catalog")
def catalog():
    with database() as db:
        products = [
            json.loads(row["data"])
            for row in db.execute(
                """SELECT data FROM studio_products a WHERE version=(
               SELECT MAX(version) FROM studio_products b WHERE b.sku=a.sku) ORDER BY rowid DESC"""
            )
        ]
        drafts = [
            {**json.loads(row["data"]), "id": row["id"]}
            for row in db.execute("SELECT id,data FROM studio_drafts ORDER BY rowid DESC")
        ]
        saved = []
        for row in db.execute(
            "SELECT kind,title,style,selling,visual FROM saved_templates ORDER BY rowid DESC"
        ):
            record = dict(row)
            visual = json.loads(record.pop("visual"))
            if visual:
                record["visual"] = visual
            saved.append(record)
        overrides = {
            r["base"]: json.loads(r["metadata"])
            for r in db.execute("SELECT base,metadata FROM studio_clips")
        }
    return {
        "saved": saved,
        "products": [*products, *reversed(plans.PRODUCTS.values())],
        "drafts": drafts,
        "channels": list(plans.CHANNELS),
        "goals": list(plans.GOALS),
        "reasons": plans.REASONS,
        "visualOptions": plans.VISUAL,
        "templates": [
            {**t, "clip": overrides[t["base"]]} if t["base"] in overrides else t
            for t in media.CATALOG["templates"]
        ],
        "markets": media.CATALOG["markets"],
        "vision": media.configured(settings.VLM_MODEL),
        "missing": {
            mode: media.missing_models(video, ref)
            for mode, video, ref in [
                ("t2i", False, False),
                ("i2i", False, True),
                ("t2v", True, False),
                ("i2v", True, True),
            ]
        },
    }


class Brief(BaseModel):
    product: str = ""
    selling: str = ""
    filename: str = ""


@router.post("/preflight")
def preflight(brief: Brief):
    return {"flags": media.flags(" ".join(brief.model_dump().values()))}


@router.post("/visual-features")
async def visual_features(request: Request, ai: bool = False):
    mime = request.headers.get("content-type", "")
    if mime not in media.IMAGES:
        raise HTTPException(415, "请选择商品图片。")
    data = bytearray()
    async for chunk in request.stream():
        if len(chunk) + len(data) > media.LIMIT:
            raise HTTPException(413, "图片上限为 3 MB。")
        data.extend(chunk)
    with tempfile.TemporaryDirectory() as folder:
        photo = Path(folder) / ("photo" + media.IMAGES[mime])
        photo.write_bytes(data)
        try:
            return await run_in_threadpool(media.describe, photo, ai)
        except media.Rejected as exc:
            raise HTTPException(422, str(exc)) from exc
        except Exception as exc:
            raise HTTPException(502, "卖点提取失败，请检查模型配置。") from exc


@router.post("/document")
def document(file: UploadFile = File()):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".pdf", ".txt", ".md", ".docx"}:
        raise HTTPException(415, "支持 PDF、DOCX、TXT 或 MD 说明书。")
    data = file.file.read(5 * 1024 * 1024 + 1)
    if not 0 < len(data) <= 5 * 1024 * 1024:
        raise HTTPException(413, "请选择 5 MB 以内的非空说明书。")
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / ("spec" + ext)
        path.write_bytes(data)
        try:
            return extract_brief(path)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc


def progress(meta, stage):
    meta["stage"] = stage
    with database() as db:
        db.execute(
            "UPDATE jobs SET metadata=? WHERE id=? AND state='running'",
            (json.dumps(meta, ensure_ascii=False), meta["id"]),
        )


# Bound concurrent work without occupying the request threads while waiting.
slots = asyncio.Semaphore(2)


async def run_job(meta, data, mime):
    async with slots:
        await run_in_threadpool(process_job, meta, data, mime)


def inspect_for_product(meta, samples):
    avoid = (meta.get("profile") or {}).get("avoid")
    if avoid:
        return media.inspect_media(samples, lambda text: plans.prohibited(text, avoid))
    return media.inspect_media(samples)


def process_job(meta, data, mime):
    job_id = meta["id"]
    try:
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            path = None
            original = None
            if data:
                progress(meta, "检查上传素材")
                path = folder / ("upload" + (media.IMAGES | media.VIDEOS)[mime])
                path.write_bytes(data)
                uploaded = media.frames(path, mime)
                meta["checks"] = inspect_for_product(meta, uploaded)
                original = uploaded[0]
            if meta["mode"] == "ai":
                progress(meta, "生成视频" if meta["type"] == "短视频" else "生成图片")
                path, mime = media.generate(meta, path, folder)
                if path.stat().st_size > 64 * 1024 * 1024:
                    raise media.Rejected("生成文件超过 64 MB，请缩短视频或降低分辨率。")
                progress(meta, "检查生成结果")
                samples = media.frames(path, mime)
                meta["checks"] = inspect_for_product(meta, samples)
                progress(meta, "质量评分")
                meta["scores"] = (
                    media.evaluate(meta, samples, original)
                    if original
                    else media.evaluate(meta, samples)
                )
                meta["name"] = path.name
                data = path.read_bytes()
            meta.update(
                mime=mime, file=f"/api/studio/assets/{job_id}/file", status="已入库", stage="已入库"
            )
            with database() as db:
                db.execute(
                    "UPDATE jobs SET state='ready', metadata=?, data=? WHERE id=?",
                    (json.dumps(meta, ensure_ascii=False), data, job_id),
                )
                db.execute("UPDATE studio_inbox SET sent=CURRENT_TIMESTAMP WHERE id=?", (job_id,))
            return
    except media.Rejected as exc:
        reason = str(exc)
        meta["blocked"] = isinstance(exc, media.Blocked)
    except Exception:
        logger.exception("Studio task failed: %s", job_id)
        reason = "处理失败，请检查文件、模型配置及服务状态后重试。"
    # Keep the brief and assessment, never the bytes of a rejected file.
    with database() as db:
        db.execute(
            "UPDATE jobs SET state='failed', metadata=?, error=? WHERE id=?",
            (json.dumps(meta, ensure_ascii=False), reason, job_id),
        )
        db.execute("UPDATE studio_inbox SET sent=CURRENT_TIMESTAMP WHERE id=?", (job_id,))


def read_media(file, video):
    if not file:
        return "", "", b""
    mime = file.content_type
    if mime not in (media.VIDEOS if video else media.IMAGES):
        raise HTTPException(415, "文件类型与创作方式不符。")
    data = file.file.read(media.LIMIT + 1)
    if not 0 < len(data) <= media.LIMIT:
        raise HTTPException(413, "请上传 3 MB 以内的非空文件。")
    return Path(file.filename or "upload").name, mime, data


# Never let the demo shortcut bypass the provenance check on an arbitrary upload.
SAMPLE_NAMES = {digest: name for name, digest in media.CATALOG["sample_files"].items()}
SAMPLE_FILES = frozenset(SAMPLE_NAMES)


@router.post("/jobs", status_code=202)
def submit(
    tasks: BackgroundTasks,
    request_id: UUID = Form(),
    kind: str = Form(),
    style: str = Form(),
    template_title: str = Form("", max_length=32),
    market: str = Form(),
    product: str = Form(max_length=150),
    selling: str = Form(max_length=3000),
    source: str = Form(""),
    mode: Literal["import", "ai"] = Form("import"),
    file: UploadFile | None = File(None),
    extra_files: list[UploadFile] | None = File(None),
    extra_styles: list[str] | None = Form(None),
    parent_id: UUID | None = Form(None),
    campaign: str = Form("{}", max_length=10000),
    x_studio_inbox: UUID | None = Header(None),
):
    presets = {t["style"]: t for t in media.CATALOG["templates"] if t["kind"] == kind}
    styles = [style, *(extra_styles or [])]
    files = [file, *(extra_files or [])]
    if (
        not set(styles).issubset(presets)
        or len(set(styles)) != len(styles)
        or market not in media.CATALOG["markets"]
        or not product.strip()
        or not selling.strip()
    ):
        raise HTTPException(422, "请检查模板、商品名称、目标市场和卖点。")
    if (
        (mode == "ai" and extra_files)
        or (mode == "import" and extra_styles)
        or max(len(styles), len(files)) > 4
    ):
        raise HTTPException(422, "每次最多生成 4 种风格，或导入 4 份成品。")
    if not file and mode == "import":
        raise HTTPException(422, "请先上传成品。")
    if file and source not in ("自有素材", "已获授权", "内置示例"):
        raise HTTPException(422, "请确认上传素材的版权来源。")
    video = kind == "短视频"
    inputs = [read_media(f, video and mode == "import") for f in files]
    try:
        selection = plans.Campaign.model_validate_json(campaign)
    except ValidationError as exc:
        raise HTTPException(422, "请检查渠道、目标、商品版本和三段分镜。") from exc
    if not plans.valid_visual(kind, selection.visual):
        raise HTTPException(422, "所选画面参数不适用于当前素材类型。")
    if selection.shots and not video:
        raise HTTPException(422, "只有视频任务可以指定分镜。")
    samples = [SAMPLE_NAMES.get(hashlib.sha256(data).hexdigest()) for _, _, data in inputs]
    if source == "内置示例" and (not all(samples) or len(inputs) != 1):
        raise HTTPException(422, "请选择一个内置示例，或重新确认文件来源。")
    batch_id = str(request_id)
    count = max(len(inputs), len(styles))
    ids = [batch_id] + [str(uuid5(request_id, str(i))) for i in range(1, count)]
    with database() as db:
        # Replays use the historic title and parameter snapshot checked against their
        # parent below, even when a display name in the catalog has since changed.
        if not parent_id and template_title and template_title != presets[style]["title"]:
            saved = db.execute(
                "SELECT 1 FROM saved_templates WHERE kind=? AND title=? AND style=?",
                (kind, template_title, style),
            ).fetchone()
            if not saved:
                raise HTTPException(422, "未找到对应的自定义模板。")
        series = batch_id
        restored = None
        if parent_id:
            parent = db.execute(
                "SELECT metadata FROM jobs WHERE id=?", (str(parent_id),)
            ).fetchone()
            if not parent:
                raise HTTPException(422, "原记录已不存在，请重新选择模板。")
            original = json.loads(parent["metadata"])
            if (
                original["type"] != kind
                or original.get("style", style) != style
                or original["template"] != (template_title or presets[style]["title"])
            ):
                raise HTTPException(422, "复用时请保留原模板和素材类型。")
            if original.get("visual", {}) == selection.visual:
                restored = original.get("parameters")
            series = original.get("series", str(parent_id))
        profile = find_profile(db, selection)
        # Reject the entire batch before any model is invoked.
        names = " ".join(name for name, _, _ in inputs)
        if len(names) > 512:
            raise HTTPException(422, "文件名过长，请缩短。")
        compiled = {}
        for key in styles:
            selected = dict(presets[key])
            if restored and key == style and original.get("channel", "通用") == selection.channel:
                selected["parameters"] = restored
            item = plans.PlanInput(
                kind=kind,
                style=key,
                product=product,
                selling=selling,
                market=market,
                mode=mode,
                reference=bool(file),
                filename=names,
                campaign=selection
                if key == style
                else selection.model_copy(update={"shots": None}),
            )
            compiled[key] = plans.build(item, selected, profile)
        issues = list(dict.fromkeys(issue for x in compiled.values() for issue in x["flags"]))
        reason = "请调整需求或交由设计人员处理。" + "、".join(issues) if issues else None
        # One transaction and a content-bound request ID for the entire batch.
        entries = []
        digest = hashlib.sha256()
        for index, job_id in enumerate(ids):
            name, mime, data = inputs[index if mode == "import" else 0]
            preset = presets[styles[index if mode == "ai" else 0]]
            title = template_title if (index == 0 or mode == "import") else ""
            example_file = samples[index if mode == "import" else 0]
            meta = dict(
                id=job_id,
                product=product.strip(),
                selling=selling.strip(),
                market=market,
                name=name,
                inputName=name,
                type=kind,
                style=preset["style"],
                template=title or preset["title"],
                **compiled[preset["style"]],
                sample=bool(example_file) or selection.sku in plans.PRODUCTS,
                sampleFile=example_file if mode == "import" else None,
                mode=mode,
                source=source if file else "文字创作",
                mime=mime,
                stage="准入检查" if reason else "等待处理",
                blocked=bool(reason),
                series=series,
                parent=str(parent_id) if parent_id else None,
                batch=batch_id,
                position=index + 1,
                count=count,
            )
            encoded = json.dumps(meta, ensure_ascii=False)
            digest.update(hashlib.sha256(encoded.encode()).digest())
            digest.update(hashlib.sha256(data).digest())
            entries.append((meta, encoded, data, mime))
        fingerprint = digest.hexdigest()
        for meta, encoded, data, mime in entries:
            created = db.execute(
                "INSERT OR IGNORE INTO jobs(id,fingerprint,state,metadata,error) VALUES(?,?,?,?,?)",
                (meta["id"], fingerprint, "failed" if reason else "running", encoded, reason),
            ).rowcount
            if not created:
                prev = db.execute(
                    "SELECT fingerprint FROM jobs WHERE id=?", (meta["id"],)
                ).fetchone()
                if prev[0] != fingerprint:
                    raise HTTPException(409, "该任务编号已被使用。")
                continue
            if x_studio_inbox:
                # A pending entry becomes visible in the same transaction as the job result.
                db.execute(
                    """INSERT INTO studio_inbox(recipient,id,sent)
                       VALUES(?,?,CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE NULL END)""",
                    (str(x_studio_inbox), meta["id"], bool(reason)),
                )
            if not reason:
                missing = [
                    model for model in meta["models"].values() if not media.configured(model)
                ]
                if missing:
                    raise HTTPException(409, "请先配置模型凭据：" + "、".join(missing))
                tasks.add_task(run_job, meta, data, mime)
    if reason:
        raise HTTPException(422, reason)
    return {"id": batch_id, "ids": ids}


@router.get("/jobs")
def history():
    with database() as db:
        return [
            {**asset(row), "state": row["state"], "error": row["error"]}
            for row in db.execute(
                "SELECT state,error,metadata,feedback,revision,created FROM jobs ORDER BY rowid DESC"
            )
        ]


def asset(row):
    return {
        **json.loads(row["metadata"]),
        "feedback": row["feedback"],
        "revision": row["revision"],
        "created": row["created"],
    }


@router.get("/jobs/{job_id}")
def status(job_id: UUID):
    with database() as db:
        row = db.execute(
            "SELECT state,error,metadata,feedback,revision,created FROM jobs WHERE id=?",
            (str(job_id),),
        ).fetchone()
    if not row:
        raise HTTPException(404, "任务不存在。")
    return {
        "state": row["state"],
        "error": row["error"],
        "asset": asset(row) if row["state"] == "ready" else None,
    }


@router.get("/assets")
def assets():
    with database() as db:
        return [
            asset(row)
            for row in db.execute(
                "SELECT metadata,feedback,revision,created FROM jobs WHERE state='ready' ORDER BY rowid DESC"
            )
        ]


@router.get("/assets/{asset_id}/file")
def content(asset_id: UUID, request: Request):
    with database() as db:
        row = db.execute(
            "SELECT data,metadata FROM jobs WHERE state='ready' AND id=?", (str(asset_id),)
        ).fetchone()
    if not row:
        raise HTTPException(404, "找不到素材。")
    return ranged_response(request, row["data"], json.loads(row["metadata"])["mime"])


def ranged_response(request, data, mime):
    total = len(data)
    headers = {"Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff"}
    code = 200
    if requested := request.headers.get("range"):
        try:
            unit, spec = requested.split("=", 1)
            left, right = spec.split("-", 1)
            start = int(left) if left else max(0, total - int(right))
            end = min(total - 1, int(right)) if left and right else total - 1
            if unit != "bytes" or not 0 <= start <= end:
                raise ValueError()
        except ValueError:
            return Response(status_code=416, headers={"Content-Range": f"bytes */{total}"})
        data = data[start : end + 1]
        headers["Content-Range"] = f"bytes {start}-{end}/{total}"
        code = 206
    return Response(data, status_code=code, media_type=mime, headers=headers)


@router.get("/clips/{clip_id}/file")
def clip_file(clip_id: UUID, request: Request):
    with database() as db:
        row = db.execute("SELECT data FROM studio_clips WHERE id=?", (str(clip_id),)).fetchone()
    if not row:
        raise HTTPException(404, "实拍示例已更换，请刷新。")
    return ranged_response(request, row["data"], "video/mp4")


@router.get("/clips/{clip_id}/poster")
def clip_poster(clip_id: UUID):
    with database() as db:
        row = db.execute("SELECT poster FROM studio_clips WHERE id=?", (str(clip_id),)).fetchone()
    if not row:
        raise HTTPException(404, "实拍封面已更换，请刷新。")
    return Response(row["poster"], media_type="image/jpeg")


@router.put("/clips/{base}")
def set_clip(
    base: str,
    file: UploadFile = File(),
    source: Literal["自有素材", "已获授权"] = Form(),
    start: float = Form(0, ge=0, le=86400),
    expected: str = Form("", max_length=36),
    request_id: UUID | None = Form(None),
):
    template = next(
        (
            t
            for t in media.CATALOG["templates"]
            if t["base"] == base and t["kind"] == "短视频" and t.get("example")
        ),
        None,
    )
    if not template:
        raise HTTPException(404, "请选择可替换的短视频示例。")
    name = Path(file.filename or "").name
    suffix = Path(name).suffix.lower()
    if suffix not in clips.FORMATS or len(name) > 240:
        raise HTTPException(415, "请选择 MP4、MOV 或 WebM 文件，并使用简短文件名。")
    data = file.file.read(clips.LIMIT + 1)
    if not 0 < len(data) <= clips.LIMIT:
        raise HTTPException(413, "实拍视频不能为空或超过 50 MB。")
    if hashlib.sha256(data).hexdigest() in SAMPLE_FILES:
        raise HTTPException(422, "这是内置示例，请选择自己的实拍片段。")
    profile = plans.PRODUCTS[template["example"]["sku"]]
    try:
        media.require_clean(name)
        details, video, poster = clips.prepare(
            data, suffix, start, lambda text: plans.prohibited(text, profile.avoid)
        )
    except media.Rejected as exc:
        raise HTTPException(422, str(exc)) from exc
    clip_id = str(uuid4())
    meta = dict(
        **details,
        id=clip_id,
        name=name,
        source=source,
        start=start,
        requestId=str(request_id or uuid4()),
    )
    # Never overwrite the original template, library jobs or in-flight previews.
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        old = db.execute("SELECT id FROM studio_clips WHERE base=?", (base,)).fetchone()
        if (old["id"] if old else "") != expected:
            raise HTTPException(409, "示例已被更换，请刷新后重试。")
        db.execute(
            "INSERT OR REPLACE INTO studio_clips(base,id,metadata,data,poster) VALUES(?,?,?,?,?)",
            (base, clip_id, json.dumps(meta, ensure_ascii=False), video, poster),
        )
    return meta


@router.delete("/clips/{clip_id}")
def reset_clip(clip_id: UUID):
    with database() as db:
        if not db.execute("DELETE FROM studio_clips WHERE id=?", (str(clip_id),)).rowcount:
            raise HTTPException(409, "示例已被更换，请刷新后重试。")
    return {"restored": True}


class Feedback(BaseModel):
    feedback: str = Field(max_length=3000)
    revision: int = Field(ge=0)
    adoption: Literal["未标记", "已采纳", "未采纳"] | None = None
    reason: str = Field(default="", max_length=40)


@router.patch("/assets/{asset_id}")
def feedback(asset_id: UUID, body: Feedback):
    if body.adoption == "未采纳":
        if body.reason not in plans.REASONS or (
            body.reason == "其他" and not body.feedback.strip()
        ):
            raise HTTPException(422, "请选择未采纳原因，选择其他时请补充说明。")
    elif body.reason:
        raise HTTPException(422, "只有未采纳的素材可以记录问题原因。")
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT metadata FROM jobs WHERE state='ready' AND id=? AND revision=?",
            (str(asset_id), body.revision),
        ).fetchone()
        if not row:
            raise HTTPException(409, "素材已更新，请先复制反馈并刷新页面。")
        meta = json.loads(row["metadata"])
        if body.adoption:
            meta.update(adoption=body.adoption, reason=body.reason)
        db.execute(
            "UPDATE jobs SET metadata=?,feedback=?,revision=revision+1 WHERE id=?",
            (json.dumps(meta, ensure_ascii=False), body.feedback, str(asset_id)),
        )
    return {
        "feedback": body.feedback,
        "revision": body.revision + 1,
        "adoption": meta.get("adoption", "未标记"),
        "reason": meta.get("reason", ""),
    }
