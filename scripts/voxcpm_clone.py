#!/usr/bin/env python3
import argparse
import inspect
import json
import os
import sys
from pathlib import Path


def emit(payload):
    print("VOXCPM_RESULT_JSON=" + json.dumps(payload, ensure_ascii=False), flush=True)


def main():
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    os.environ.setdefault("HF_HUB_ENABLE_HF_TRANSFER", "0")
    parser = argparse.ArgumentParser(description="Generate a VoxCPM2 cloned voice preview.")
    parser.add_argument("--reference-audio", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--text", required=True)
    parser.add_argument("--model-id", default="openbmb/VoxCPM-0.5B")
    parser.add_argument("--device", default="auto")
    parser.add_argument("--cache-dir", default="")
    parser.add_argument("--control", default="")
    parser.add_argument("--prompt-text", default="")
    parser.add_argument("--cfg-value", type=float, default=2.0)
    parser.add_argument("--inference-timesteps", type=int, default=10)
    parser.add_argument("--normalize", action="store_true")
    parser.add_argument("--denoise", action="store_true")
    parser.add_argument("--no-optimize", action="store_true")
    parser.add_argument("--local-files-only", action="store_true")
    args = parser.parse_args()

    reference = Path(args.reference_audio)
    if not reference.exists():
        raise FileNotFoundError(f"Reference audio not found: {reference}")
    prompt_text = args.prompt_text.strip()
    if not prompt_text:
        raise RuntimeError("当前 VoxCPM 版本需要填写“参考音频逐字稿”才能按参考音频复刻。请在页面里填写参考音频实际说的话。")

    try:
        from voxcpm import VoxCPM
        import soundfile as sf
    except ModuleNotFoundError as exc:
        missing = exc.name or "voxcpm"
        raise RuntimeError(
            f"缺少 Python 依赖 {missing}。请先执行：python3 -m pip install voxcpm soundfile"
        ) from exc

    text = args.text.strip()
    if args.control.strip() and not text.startswith("("):
        text = f"({args.control.strip()}){text}"

    pretrained_sig = inspect.signature(VoxCPM.from_pretrained)
    pretrained_kwargs = {}
    if "load_denoiser" in pretrained_sig.parameters:
        pretrained_kwargs["load_denoiser"] = args.denoise
    if "cache_dir" in pretrained_sig.parameters:
        pretrained_kwargs["cache_dir"] = args.cache_dir or None
    if "local_files_only" in pretrained_sig.parameters:
        pretrained_kwargs["local_files_only"] = args.local_files_only
    if "optimize" in pretrained_sig.parameters:
        pretrained_kwargs["optimize"] = not args.no_optimize
    if "device" in pretrained_sig.parameters:
        pretrained_kwargs["device"] = args.device or "auto"
    model = VoxCPM.from_pretrained(args.model_id, **pretrained_kwargs)

    generate_sig = inspect.signature(model.generate)
    generate_kwargs = {
        "text": text,
        "cfg_value": args.cfg_value,
        "inference_timesteps": args.inference_timesteps,
        "normalize": args.normalize,
        "denoise": args.denoise,
    }
    if "reference_wav_path" in generate_sig.parameters:
      generate_kwargs["reference_wav_path"] = str(reference)
    if prompt_text and "prompt_wav_path" in generate_sig.parameters:
        generate_kwargs["prompt_wav_path"] = str(reference)
    if prompt_text and "prompt_text" in generate_sig.parameters:
        generate_kwargs["prompt_text"] = prompt_text
    generate_kwargs = {key: value for key, value in generate_kwargs.items() if key in generate_sig.parameters}
    wav = model.generate(**generate_kwargs)

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(output), wav, model.tts_model.sample_rate)
    emit({
        "success": True,
        "filePath": str(output),
        "sampleRate": int(model.tts_model.sample_rate),
        "model": "VoxCPM",
        "modelId": args.model_id,
        "device": args.device,
    })


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        emit({"success": False, "error": str(exc)})
        sys.exit(1)
