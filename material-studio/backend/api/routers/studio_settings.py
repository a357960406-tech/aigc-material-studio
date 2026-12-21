"""Only expose the model slots and credentials used by the marketing studio."""

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from api.services import studio as media
from api.services import studio_plan as plans
from config import PROVIDERS, SECRET_MASK, settings
from models.config_model import get_models_by_type, list_api_models

router = APIRouter(prefix="/model-settings")

# Match the actual adapters, including the reference-image restriction in generate().
IMAGE_SLOTS = {
    "image_t2i": ("t2i", {"ark", "dashscope", "openai"}),
    "image_it2i": ("i2i", {"ark", "dashscope"}),
    "vlm": ("vlm", {"openai", "openai_compatible", "gemini", "dashscope"}),
}


def model_options():
    slots = {
        slot: [
            {"id": m["id"], "label": m.get("name") or m["id"], "provider": m["provider"]}
            for m in get_models_by_type(kind)
            if m.get("provider") in providers
        ]
        for slot, (kind, providers) in IMAGE_SLOTS.items()
    }
    slots["video_first_frame"] = []
    for m in list_api_models("video", ["first_frame_i2v"], verified_only=True):
        caps = m["capabilities"]
        duration = caps.get("duration") or {}
        if (
            m["provider"] not in {"ark", "dashscope", "kling"}
            or (caps.get("ratios") and "9:16" not in caps["ratios"])
            or (caps.get("resolutions") and "720p" not in {s.lower() for s in caps["resolutions"]})
            or not duration.get("min", 0) <= 8 <= duration.get("max", 8)
        ):
            continue
        slots["video_first_frame"].append(
            {
                "id": m["model"],
                "label": m["display_name"].split(" - API ")[0],
                "provider": m["provider"],
            }
        )
    return slots


def view(response: Response):
    response.headers["Cache-Control"] = "no-store"
    slots = model_options()
    # The optional per-task override still uses the default vision model.
    override = plans.model_route("短视频", "ai", False, "qwen-seedance")
    fixed = {k: media.model_provider(override[k]) for k in ("图片", "视频")}
    providers = {m["provider"] for options in slots.values() for m in options} | set(fixed.values())
    locked = settings.ENV_OVERRIDDEN_PATHS
    return {
        "options": slots,
        "selected": {key: settings.CONFIG["models"][key] for key in slots},
        "locked": [key for key in slots if f"models.{key}" in locked],
        "fixed": fixed,
        "credentials": {
            provider: {
                key: {
                    "set": bool(settings.CONFIG["api_providers"][provider].get(key)),
                    "locked": f"api_providers.{provider}.{key}" in locked,
                }
                for key in PROVIDERS[provider]["secrets"]
            }
            for provider in sorted(providers)
            if provider in PROVIDERS
        },
    }


class Changes(BaseModel):
    model_config = ConfigDict(extra="forbid")
    models: dict[str, str] = Field(default_factory=dict)
    credentials: dict[str, dict[str, SecretStr]] = Field(default_factory=dict)


@router.get("")
async def read_models(response: Response):
    return view(response)


@router.put("")
async def update_models(changes: Changes, response: Response):
    current = view(response)
    for key, model in changes.models.items():
        if key in current["locked"]:
            raise HTTPException(409, "该模型由运行环境指定，无法在此修改。")
        if not any(m["id"] == model for m in current["options"].get(key, [])):
            raise HTTPException(422, "所选模型与该创作任务不匹配，请重新选择。")

    updates = {}
    for provider, fields in changes.credentials.items():
        allowed = current["credentials"].get(provider, {})
        for field, secret in fields.items():
            if field not in allowed:
                raise HTTPException(422, "请选择当前创作支持的服务商和密钥类型。")
            if allowed[field]["locked"]:
                raise HTTPException(409, "该密钥由运行环境提供，无需在此填写。")
            value = secret.get_secret_value().strip()
            if (
                not value
                or value == SECRET_MASK
                or len(value) > 4096
                or any(c.isspace() for c in value)
            ):
                raise HTTPException(422, "密钥格式有误，请检查后重新输入。")
            updates.setdefault(provider, {})[field] = value
    if changes.models or updates:
        # Only merge explicitly edited fields. Never copy environment overrides to disk.
        settings.update_config({"models": changes.models, "api_providers": updates})
    return view(response)
