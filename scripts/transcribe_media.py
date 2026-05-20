#!/usr/bin/env python3
import argparse
import json
import os
from pathlib import Path

from faster_whisper import WhisperModel


def safe_name(value: str, fallback: str = "media") -> str:
    keep = []
    for ch in value.strip():
        keep.append(ch if ch.isalnum() or ch in "._-" else "_")
    name = "".join(keep).strip("._")[:64]
    return name or fallback


def main() -> int:
    parser = argparse.ArgumentParser(description="Transcribe local audio/video with faster-whisper.")
    parser.add_argument("input", help="audio or video file path")
    parser.add_argument("--output-dir", default=os.environ.get("FEC_COPY_DIR", "."))
    parser.add_argument("--model", default=os.environ.get("FEC_WHISPER_MODEL", "Systran/faster-whisper-tiny"))
    parser.add_argument("--language", default="auto", help="auto, en, zh, ...")
    parser.add_argument("--task", default="transcribe", choices=["transcribe", "translate"])
    args = parser.parse_args()

    input_path = Path(args.input).expanduser()
    if not input_path.exists():
        raise FileNotFoundError(str(input_path))

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    language = None if args.language in ("", "auto") else args.language
    segments_iter, info = model.transcribe(
        str(input_path),
        language=language,
        task=args.task,
        vad_filter=True,
        beam_size=5,
    )
    segments = []
    lines = []
    for segment in segments_iter:
        text = segment.text.strip()
        item = {"start": segment.start, "end": segment.end, "text": text}
        segments.append(item)
        if text:
            lines.append(text)

    transcript = "\n".join(lines).strip()
    stem = safe_name(input_path.stem)
    txt_path = output_dir / f"{stem}_transcript.txt"
    json_path = output_dir / f"{stem}_transcript.json"
    txt_path.write_text(transcript + ("\n" if transcript else ""), encoding="utf-8")
    json_path.write_text(
        json.dumps(
            {
                "input": str(input_path),
                "model": args.model,
                "language": info.language,
                "language_probability": info.language_probability,
                "duration": info.duration,
                "segments": segments,
                "transcript": transcript,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print(json.dumps({"txtPath": str(txt_path), "jsonPath": str(json_path), "transcript": transcript, "language": info.language, "duration": info.duration}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
