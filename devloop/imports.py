"""Convert a user-selected file to an editable, local text preview. No URL fetching."""

from __future__ import annotations

import base64
import io
import threading
from functools import lru_cache
from pathlib import Path

from .common import PRIVATE_NAME, Problem, scrub

ocr_lock = threading.Lock()


@lru_cache(maxsize=1)
def _ocr_engine():
    from rapidocr_onnxruntime import RapidOCR

    return RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)


def _image(data):
    from PIL import Image

    with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as image:
        if image.width * image.height > 20_000_000:
            raise Problem("图片超过 2000 万像素，请先裁剪。", 413)
        image.verify()
    with ocr_lock:
        lines, _ = _ocr_engine()(data)
    return "\n".join(line[1] for line in lines or [])


def _pdf(data):
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted:
        raise Problem("请先解锁 PDF。", 422)
    parts = []
    for index in range(min(40, len(reader.pages))):
        text = reader.pages[index].extract_text() or ""
        if text.strip():
            parts.append(f"【第 {index + 1} 页】\n{text}")
        if sum(map(len, parts)) >= 60000:
            break
    return "\n\n".join(parts), len(reader.pages) > 40


def _junit(data):
    from defusedxml.ElementTree import fromstring

    suite = fromstring(data, forbid_dtd=True)
    cases = suite.findall(".//testcase")
    if not cases:
        raise Problem("没有读到 JUnit 测试用例。", 422)
    failures = [
        c.attrib.get("name", "未命名")
        for c in cases
        if c.find("failure") is not None or c.find("error") is not None
    ]
    skipped = sum(c.find("skipped") is not None for c in cases)
    passed = len(cases) - len(failures) - skipped
    return "\n".join(
        [
            f"导入的测试报告 · 通过 {passed} · 失败 {len(failures)} · 跳过 {skipped}",
            *["失败用例 " + name[:200] for name in failures[:12]],
        ]
    )


def preview(name: str, content: str):
    if PRIVATE_NAME.search(name):
        raise Problem("请勿导入密钥、配置或私密文件。", 422)
    suffix = Path(name).suffix.lower()
    truncated = False
    try:
        data = base64.b64decode(content, validate=True)
        if len(data) > 8 * 1024 * 1024:
            raise Problem("文件不能超过 8 MB。", 413)
        if suffix in {".txt", ".md", ".mdx", ".markdown"}:
            try:
                text = data.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = data.decode("gb18030")
        elif suffix == ".pdf":
            text, truncated = _pdf(data)
        elif suffix in {".png", ".jpg", ".jpeg", ".webp"}:
            text = _image(data)
        elif suffix == ".xml":
            text = _junit(data)
        else:
            raise Problem("支持 Markdown、TXT、文字 PDF、图片和 JUnit XML。", 422)
    except Problem:
        raise
    except Exception as exc:
        raise Problem("本地解析失败，请检查文件格式或粘贴正文。", 422) from exc
    text = text.replace("\0", "").strip()
    if not text:
        raise Problem("没有提取到文字。扫描版 PDF 请将目标页截图后导入。", 422)
    return {
        "text": scrub(text[:60000]),
        "truncated": truncated or len(text) > 60000,
        "title": Path(name).stem[:160],
        "source": name,
    }
