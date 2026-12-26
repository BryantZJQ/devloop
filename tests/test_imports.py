import base64
import io

import pytest
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfWriter
from test_workspace import client_for, get, write


def upload(c, name, body, status=200):
    return write(
        c, "/imports", {"name": name, "content": base64.b64encode(body).decode()}, status=status
    )


def test_preview_is_local_opt_in_and_understands_markdown_and_reports(tmp_path):
    with client_for(tmp_path / "notes") as c:
        preview = upload(c, "缓存笔记.md", "# 缓存\n\n更新后删除".encode())
        assert preview["text"].endswith("更新后删除")
        assert get(c, "/notes")["total"] == 0
        report = upload(
            c,
            "tests.xml",
            b'<testsuite><testcase name="a"/><testcase name="b"><failure/></testcase></testsuite>',
        )
        assert "a" not in report["text"] and "b" in report["text"]
        assert "失败 1" in report["text"]
        upload(c, ".env.txt", b"token=secret", 422)
        pdf = PdfWriter()
        pdf.add_blank_page(width=200, height=200)
        out = io.BytesIO()
        pdf.write(out)
        upload(c, "blank.pdf", out.getvalue(), 422)


@pytest.mark.parametrize("ext", ["png"])
def test_image_import_extracts_text_without_network(tmp_path, ext):
    image = Image.new("RGB", (460, 115), "white")
    ImageDraw.Draw(image).text(
        (22, 18), "DevLoop 2026", font=ImageFont.load_default(size=48), fill="black"
    )
    out = io.BytesIO()
    image.save(out, format=ext)
    with client_for(tmp_path / "ocr") as c:
        result = upload(c, "note." + ext, out.getvalue())
        assert "2026" in result["text"]


def test_text_pdf_preview_retains_page_and_masks_private_lines(tmp_path):
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    writer = PdfWriter()
    page = writer.add_blank_page(width=400, height=400)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
    )
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 24 350 Td (Cache Aside) Tj 0 -22 Td (password=FAKE_ONLY) Tj ET")
    page.replace_contents(stream)
    pdf = io.BytesIO()
    writer.write(pdf)
    with client_for(tmp_path / "pdf") as c:
        preview = upload(c, "reference.pdf", pdf.getvalue())
        assert "第 1 页" in preview["text"] and "Cache Aside" in preview["text"]
        assert "FAKE_ONLY" not in preview["text"] and "隐藏敏感行" in preview["text"]
