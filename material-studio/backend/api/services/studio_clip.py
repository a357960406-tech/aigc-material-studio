"""Prepare a local video excerpt. Originals stay on the user's machine."""

import subprocess
import tempfile
from pathlib import Path

import imageio_ffmpeg

from api.services import studio as media

LIMIT = 50 * 1024 * 1024
FORMATS = {".mp4": "mov", ".mov": "mov", ".webm": "matroska"}


def prepare(data: bytes, suffix: str, start: float, profile):
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        original = folder / ("input" + suffix)
        original.write_bytes(data)
        path = folder / "excerpt.mp4"
        # Use the same 3 MB import budget as the rest of the studio. Keep orientation,
        # discard sound, embedded text, and metadata such as the capture location.
        try:
            subprocess.run(
                [
                    imageio_ffmpeg.get_ffmpeg_exe(),
                    "-nostdin",
                    "-loglevel",
                    "error",
                    "-xerror",
                    "-protocol_whitelist",
                    "file",
                    "-f",
                    FORMATS[suffix],
                    "-ss",
                    str(start),
                    "-i",
                    str(original),
                    "-t",
                    "8",
                    "-map",
                    "0:v:0",
                    "-map_metadata",
                    "-1",
                    "-map_chapters",
                    "-1",
                    "-an",
                    "-vf",
                    "fps=24,scale=w='min(iw,1280)':h='min(ih,1280)':"
                    "force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
                    "-c:v",
                    "libx264",
                    "-threads",
                    "2",
                    "-pix_fmt",
                    "yuv420p",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    "-maxrate",
                    "2300k",
                    "-bufsize",
                    "2400k",
                    "-movflags",
                    "+faststart",
                    str(path),
                ],
                check=True,
                timeout=45,
                stderr=subprocess.DEVNULL,
            )
            frames = imageio_ffmpeg.read_frames(str(path))
            try:
                info = next(frames)
            finally:
                frames.close()
            width, height = info["size"]
            duration = round(info["duration"], 2)
        except (subprocess.SubprocessError, OSError, RuntimeError, StopIteration, KeyError) as exc:
            raise media.Rejected("视频无法解码，请更换文件或调整开始时间。") from exc
        if not 1 <= duration <= 8.05 or path.stat().st_size > media.LIMIT:
            raise media.Rejected("请至少保留 1 秒可播放片段，或降低原视频的码率。")
        samples = media.frames(path, "video/mp4")
        checks = media.inspect_media(samples, profile)
        details = dict(seconds=duration, width=width, height=height, checks=checks)
        return details, path.read_bytes(), samples[0].read_bytes()
