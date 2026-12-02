from app.api.images import detect_extension


def test_detects_real_image_signatures():
    assert detect_extension(b"\xff\xd8\xff\xe0" + b"0" * 20) == "jpg"
    assert detect_extension(b"\x89PNG\r\n\x1a\n" + b"0" * 20) == "png"
    assert detect_extension(b"RIFF\x00\x00\x00\x00WEBPVP8 ") == "webp"


def test_rejects_other_files():
    assert detect_extension(b"<?php echo 1; ?>") is None
    assert detect_extension(b"GIF89a") is None
    assert detect_extension(b"") is None
