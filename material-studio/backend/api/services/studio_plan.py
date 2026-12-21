"""Build the same campaign brief for local previews, drafts and model calls."""

import re
import unicodedata
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from api.services import studio as media

# Internal creative presets, not platform upload requirements.
CHANNELS = {
    "通用": ("", "保留完整商品，方便后续裁切"),
    "Instagram": ("4∶5 · 1080 × 1350", "弱化道具，突出统一配色和材质层次"),
    "TikTok": ("9∶16 · 1080 × 1920", "开场直接展示商品最有辨识度的细节，避开右侧及底部"),
    "Facebook": ("1∶1 · 1080 × 1080", "在信息流缩略图中保持主体轮廓清晰"),
    "Reddit": ("4∶3 · 1440 × 1080", "用自然光呈现实物，保留细节，避免夸张广告特效"),
}
GOALS = {
    "新品展示": "让买家先看清商品全貌、形态和包装",
    "突出细节": "用近景说明一个可见的商品特征",
    "场景种草": "在自然使用场景中展示商品，不虚构效果",
    "采购询盘": "面向采购决策展示规格与包装，预留联系信息位置",
}
REASONS = ["主体失真", "包装有误", "卖点偏差", "风格不符", "镜头问题", "合规风险", "其他"]


class Model(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class Product(Model):
    sku: str = Field(min_length=1, max_length=40, pattern=r"^[\w.-]+$")
    name: str = Field(min_length=1, max_length=150)
    form: str = Field(min_length=1, max_length=100)
    appearance: str = Field(min_length=1, max_length=300)
    selling: str = Field(min_length=1, max_length=1000)
    avoid: str = Field(default="", max_length=240)
    audience: str = Field(default="", max_length=100)
    version: int = Field(default=0, ge=0)


DEMO = Product(
    sku="DEMO-P01",
    name="肽类冻干粉",
    form="白色干粉，单瓶分装",
    appearance="透明圆柱玻璃瓶、银色瓶盖，白色粉末位于瓶底，保持干燥固态",
    audience="海外化妆品原料采购商",
    selling="展示独立密封包装，拍清瓶底白色粉末的细腻质感。",
    avoid="液滴、液体、滴管、注射、治愈、永久有效",
    version=1,
)


PRODUCTS = {
    p.sku: p
    for p in [
        DEMO,
        Product(
            sku="DEMO-P02",
            name="蓝铜肽",
            form="蓝色粉体，小瓶分装",
            appearance="保持蓝色粉末原色与透明玻璃瓶身",
            audience=DEMO.audience,
            selling="聚焦粉末的蓝色与细腻颗粒，保留玻璃瓶轮廓。",
            avoid="治愈、注射、滴管、永久有效",
            version=1,
        ),
        Product(
            sku="DEMO-P03",
            name="美白肽",
            form="白色粉体，小瓶分装",
            appearance="保持白色粉体、透明瓶身与香槟金瓶盖",
            audience=DEMO.audience,
            selling="突出白色粉体与独立包装，仅展示商品外观。",
            avoid="前后对比、立即美白、永久美白、治愈、注射",
            version=1,
        ),
    ]
}


class Shot(Model):
    scene: str = Field(min_length=1, max_length=200)
    camera: str = Field(min_length=1, max_length=60)
    locked: bool = False


# Empty selections inherit the template and channel. These values are also the
# allow-list for the generated prompts, including requests from saved templates.
SIZES = ["1∶1 · 1080 × 1080", "4∶5 · 1080 × 1350", "9∶16 · 1080 × 1920", "4∶3 · 1440 × 1080"]
VISUAL = {
    "产品图": {
        "背景": ["纯白无缝背景", "浅灰哑光台面", "深色渐变背景"],
        "视角": ["正面平视", "斜上方 45°", "正上方俯拍", "微距特写"],
        "输出": SIZES,
    },
    "场景图": {
        "构图": ["主体靠左，右侧留白", "主体居中，环境环绕", "主体靠右，左侧留白"],
        "景深": ["环境清晰", "背景轻微虚化", "背景大幅虚化"],
        "输出": SIZES,
    },
    "短视频": {},
}


def valid_visual(kind, visual):
    return all(v in VISUAL.get(kind, {}).get(k, []) for k, v in visual.items())


class Campaign(Model):
    visual: dict[str, str] = Field(default_factory=dict)
    engine: Literal["settings", "qwen-seedance"] = "settings"
    channel: str = "通用"
    goal: str = "新品展示"
    sku: str = ""
    version: int = Field(default=0, ge=0)
    shots: list[Shot] | None = Field(default=None, min_length=3, max_length=3)

    @model_validator(mode="after")
    def valid(self):
        if self.channel not in CHANNELS or self.goal not in GOALS:
            raise ValueError("未知的渠道或目标")
        if bool(self.sku) != bool(self.version):
            raise ValueError("商品资料版本缺失")
        return self


class PlanInput(Model):
    kind: str
    style: str
    market: str
    product: str = Field(max_length=150)
    selling: str = Field(max_length=3000)
    campaign: Campaign
    mode: Literal["ai", "import"] = "import"
    reference: bool = False
    linked: str = Field(default="", max_length=64)
    filename: str = Field(default="", max_length=512)
    template_title: str = Field(default="", max_length=32)


def prohibited(text, avoid):
    def normalized(value):
        return re.sub(r"[\s\u200b-\u200d]+", "", unicodedata.normalize("NFKC", value).casefold())

    text = normalized(text)
    return [
        "商品限制 · " + term.strip()
        for term in re.split(r"[,，、;；\n]", avoid)
        if normalized(term) and normalized(term) in text
    ]


def model_route(kind, mode, reference, engine):
    if mode == "import":
        return {}
    settings = media.settings
    route = {}
    custom = engine == "qwen-seedance"
    if kind != "短视频" or not reference:
        route["图片"] = (
            "qwen-image-2.0"
            if custom
            else (settings.IMAGE_IT2I_MODEL if reference else settings.IMAGE_T2I_MODEL)
        )
    if kind == "短视频":
        route["视频"] = "doubao-seedance-2-0-260128" if custom else settings.VIDEO_FIRST_FRAME_MODEL
    route["评测"] = settings.VLM_MODEL
    return route


# Transfer the camera language, never the example product or its actions.
VIDEO = {
    "citrus": ("暖色自然光与干净台面", "侧向跟拍", "快速推近", "缓慢拉远"),
    "serum": ("柔和棚光与磨砂展台", "低机位滑入", "微距移焦", "正面定镜"),
    "espresso": ("晨光下的木质桌面", "俯拍下移", "侧光近摄", "平视拉远"),
    "candlelight": ("暮色与琥珀色轮廓光", "逆光横移", "半环绕", "轻推定格"),
}


def build(item: PlanInput, preset: dict, profile: Product | None):
    c = item.campaign
    channel_size, direction = CHANNELS[c.channel]
    params = dict(preset["parameters"])
    video = item.kind == "短视频"
    shots = []
    if video:
        if "scenes" in preset:
            scene = params["场景"]
            cameras = preset["parameters"]["镜头"].split(" → ")
        else:
            scene, *cameras = VIDEO[preset["base"]]
        details = profile.appearance if profile else "商品表面的纹理、结构与颜色"
        scenes = [
            f"在{scene}中展示商品完整轮廓",
            "特写" + details[:180],
            GOALS[c.goal] + "，最后一秒稳定定格",
        ]
        scenes = preset.get("scenes", scenes)
        shots = (
            [s.model_dump() for s in c.shots]
            if c.shots
            else [{"scene": s, "camera": k, "locked": False} for s, k in zip(scenes, cameras)]
        )
        params.update(
            场景=scene, 镜头=" → ".join(s["camera"] for s in shots), 字幕="预留字幕区，后期添加"
        )
    elif channel_size:
        params["输出"] = channel_size

    params.update(c.visual)
    if item.kind == "产品图" and c.visual.get("视角") == "微距特写":
        params["构图"] = "聚焦卖点细节，保留可辨认的商品轮廓"
    if item.kind == "产品图" and "背景" in c.visual:
        params["色彩"] = "保留商品本色，背景与所选台面协调"
    if item.kind == "场景图" and "景深" in c.visual:
        params["背景"] = re.sub("虚化的?", "", params["背景"])
        params["视角"] = re.sub("，(浅景深|背景虚化)", "", params["视角"])
    text = " ".join(
        [item.product, item.selling, item.filename]
        + [s["scene"] + " " + s["camera"] for s in shots]
    )
    constraints = ""
    issues = []
    if profile:
        if item.product and item.product != profile.name:
            issues.append("名称与商品资料不符，请切换商品或解除关联")
        facts = f"商品形态与规格为{profile.form}。必须保留{profile.appearance}。"
        if profile.audience:
            facts += f"目标受众为{profile.audience}。"
        text += " " + facts
        constraints = facts
        if profile.avoid:
            issues.extend(prohibited(text, profile.avoid))
            constraints += "禁止出现以下内容或表述：" + profile.avoid + "。"
    issues.extend(media.flags(text))
    script = "".join(
        f"{span} 秒，{s['camera']}，{s['scene']}。" for span, s in zip(("0–2", "2–5", "5–8"), shots)
    )
    selling = item.selling.rstrip("。") or "待填写"
    layout = "，".join(f"{k}为{v}" for k, v in params.items())
    prompt = (
        f"面向{item.market}市场，为{item.product or '待填写商品'}制作{item.kind}。"
        f"渠道为{c.channel}，{direction}。目标为{c.goal}，{GOALS[c.goal]}。"
        f"核心卖点为{selling}。{constraints}"
        "保持主体外形和配色，禁止额外标识、人物、认证、未经证实的宣传和水印。"
        f"画面要求为{layout}。{script}"
    )
    return {
        "visual": c.visual,
        "channel": c.channel,
        "goal": c.goal,
        "direction": direction,
        "parameters": params,
        "shots": shots,
        "profile": profile.model_dump() if profile else None,
        "prompt": prompt,
        "flags": list(dict.fromkeys(issues)),
        "engine": c.engine,
        "models": model_route(item.kind, item.mode, item.reference, c.engine),
    }
