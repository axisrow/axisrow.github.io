"""Canonical scanner shared by the public artifact boundary and tests."""
from __future__ import annotations

import html as html_module
import re
import unicodedata
from pathlib import Path
from urllib.parse import unquote

_JS_ESCAPE = re.compile(r"\\(?:u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|/)")
_TAG = re.compile(r"<[^>]*>")
_ATTRIBUTE = re.compile(
    r"""(?:href|src|srcset|poster|alt|title|content|value|aria-[\w-]+|data-[\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""",
    re.IGNORECASE,
)
_INVISIBLE = re.compile(r"[\u00ad\u061c\u180e\u200b-\u200f\u2060-\u2064\u206a-\u206f\ufeff]")


def canonical(text: str) -> str:
    """Everything a browser may turn into visible or navigable text, in one form.

    Escapes come off in the order a stack unwinds them: JavaScript and percent
    escapes first, then HTML entities as many times as they were encoded. What
    is left is normalised to one Unicode form, lower-cased and stripped of
    invisible characters, so an identifier cannot hide behind a look-alike.
    """
    def unescape(match: re.Match[str]) -> str:
        if match.group(0) == "\\/":
            return "/"
        return chr(min(int(next(group for group in match.groups() if group), 16), 0x10FFFF))

    text = unquote(_JS_ESCAPE.sub(unescape, text))
    for _ in range(4):
        unescaped = html_module.unescape(text)
        if unescaped == text:
            break
        text = unescaped
    text = _INVISIBLE.sub("", unicodedata.normalize("NFKC", text)).casefold()
    return " ".join(text.split())


def readings(name: str, text: str) -> set[str]:
    """The canonical forms of one artifact file.

    For markup: the text a visitor reads, joined both ways a tag boundary can
    join words, every attribute a link or image may carry, and the raw source.
    For anything else: the file itself.
    """
    if not name.endswith((".html", ".svg", ".xml")):
        return {canonical(text)}
    attributes = " ".join(m.group(1) or m.group(2) or m.group(3) or "" for m in _ATTRIBUTE.finditer(text))
    pieces = _TAG.sub("\x00", text).split("\x00")
    return {canonical("".join(pieces)), canonical(" ".join(pieces)), canonical(attributes), canonical(text)}


def artifact_leaks(artifact: Path, needles: list[str]) -> list[str]:
    """Built artifact files in which any reading carries one of the needles.

    It reports file names only: on real data both the needle and the text are
    things that must never reach a log.
    """
    wanted = [canonical(needle) for needle in needles]
    found = []
    for path in sorted(artifact.rglob("*")):
        if not path.is_file():
            continue
        name = path.relative_to(artifact).as_posix()
        if any(needle in canonical(name) for needle in wanted):
            found.append(name)
            continue
        try:
            text = path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            continue  # images, fonts, video
        if any(needle in reading for reading in readings(name, text) for needle in wanted):
            found.append(name)
    return found
