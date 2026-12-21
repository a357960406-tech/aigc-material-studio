"""Extract editable product facts locally, without sending the spec to a model."""

import re
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from models.file_reader import FileReader

NAME = re.compile(
    r"^(?:产品名称|商品名称|产品名|品名|名称|型号名称|product(?: name)?|item name)\s*[:：]?\s*(.*)$",
    re.I,
)
FEATURE = re.compile(
    r"^(?:核心卖点|产品(?:特点|亮点|特色|功能|卖点|描述|优势|参数)|主要(?:特点|功能)|"
    r"卖点|亮点|特点|特色|优势|功能|材质|结构|颜色|容量|尺寸|重量|规格|适用场景|"
    r"(?:key )?features?|benefits?|materials?|dimensions?|weight|capacity|colou?rs?)"
    r"(?:\s*[:：]\s*|\s+|$)",
    re.I,
)
SKIP = re.compile(
    r"^(?:警告|注意事项|安全须知|售后|保修|使用方法|联系方式|生产商|地址|电话|网址|目录|warnings?|contact|safety|instructions?)",
    re.I,
)


def extract_brief(path: Path) -> dict:
    if path.suffix == ".docx":
        try:
            with ZipFile(path) as doc:
                if sum(f.file_size for f in doc.infolist()) > 30 * 1024 * 1024:
                    raise ValueError("文档解压后过大，请精简后上传。")
        except BadZipFile as exc:
            raise ValueError("无法打开此 Word 文档。") from exc
    text = FileReader.extract_text(str(path))
    if not text or text.startswith("[错误:") or "\x00" in text:
        raise ValueError("没有读到可用文字，请用包含可选文字的 PDF、DOCX、TXT 或 MD。")
    lines = [
        cleaned for line in text[:100000].splitlines() if (cleaned := line.strip(" \ufeff\t#*•-·|"))
    ]
    product = ""
    features = []
    other = []
    section = False
    skip_next = False
    for i, line in enumerate(lines):
        if skip_next:
            skip_next = False
            continue
        match = NAME.match(line)
        if match:
            name = match.group(1).strip()
            if not name and i + 1 < len(lines) and not FEATURE.match(lines[i + 1]):
                name = lines[i + 1]
                skip_next = True
            product = product or name[:150]
            continue
        if SKIP.match(line):
            section = False
            continue
        if FEATURE.match(line):
            section = True
            if FEATURE.fullmatch(line) and i + 1 < len(lines):
                if FEATURE.match(lines[i + 1]):
                    continue
                line = line.rstrip("：:") + "：" + lines[i + 1]
                skip_next = True
            features.append(line)
        elif section and re.match(r"^(?:\d+[.、）)]|[①-⑨])", line):
            features.append(line)
        else:
            other.append(line)
    if not features and not product and other and len(other[0]) <= 50 and len(other) > 1:
        product = re.sub(r"\s*(产品)?(说明书|产品手册)$", "", other.pop(0))
    selling = "\n".join(dict.fromkeys((features or other)[:8]))[:1200]
    if not selling and not product:
        raise ValueError("未提取到商品信息，请检查说明书内容。")
    return {"product": product, "selling": selling, "excerpt": not features}
