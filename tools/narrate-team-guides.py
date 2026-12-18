"""Render localized tutorial narration from the same captions as the UI recorder.

Requires FFmpeg, Piper and the two voice models listed in public/guides/v2/credits.txt.
From repo root: python tools/narrate-team-guides.py --models /path/to/voices
"""
import argparse
from array import array
import json
from pathlib import Path
import math
import subprocess
from tempfile import TemporaryDirectory
import wave

from piper_tts import PiperVoice

ROOT = Path(__file__).resolve().parents[1]
MODELS = {'fr': 'fr_FR-siwis-medium.onnx', 'ary': 'ary_MA-darija_m1-medium-v2.onnx'}
RATE = 24000


def ff(*params, out=False):
    return subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', *map(str, params)],
                          check=True, stdout=subprocess.PIPE if out else None).stdout


def silence(seconds):
    return bytes(2 * round(RATE * seconds))


def sentence(voice, text, f):
    with wave.open(str(f), 'wb') as audio:
        voice.synthesize_wav(text, audio)
    buf = array('h', ff('-i', f, '-ar', RATE, '-ac', 1, '-f', 's16le', '-', out=True))
    peak = max(map(abs, buf))
    rms = math.sqrt(sum(x*x for x in buf)/len(buf))
    if peak < 400 or rms < 140:
        raise ValueError(f'La piste est trop faible : {text}')
    gain = min(0.9*32767/peak, 0.11*32767/rms)
    return array('h', (round(x*gain) for x in buf)).tobytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--models', type=Path, required=True)
    parser.add_argument('--topic')
    args = parser.parse_args()
    captions = json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e',
         "import {captions} from './tools/team-guide-captions.mjs'; console.log(JSON.stringify(captions));"], cwd=ROOT))
    out = ROOT/'public/guides/v2'
    out.mkdir(parents=True, exist_ok=True)
    for idx, (lang, model) in enumerate(MODELS.items()):
        voice = PiperVoice.load(args.models/model)
        for topic, steps in captions.items():
            if args.topic and topic != args.topic:
                continue
            name = f'{topic}-{lang}.mp4'
            source = ROOT/'public/guides/v1'/name
            with TemporaryDirectory() as tmp:
                tmp = Path(tmp)
                track, frames = bytearray(), []
                for i, words in enumerate(steps):
                    frame = tmp/f'{i}.png'
                    ff('-ss', f'{4*i+.3:.1f}', '-i', source, '-frames:v', 1, '-threads', 1, frame)
                    script = words[idx]
                    if lang == 'ary':
                        script = script.replace('QR', 'كيو آر')
                    pcm = sentence(voice, script, tmp/'sentence.wav')
                    voiced = len(pcm)/(2*RATE)
                    duration = max(4, math.ceil((voiced+.68)*15)/15)
                    track.extend(silence(.19) + pcm + silence(duration-voiced-.19))
                    frames += [f"file '{frame}'", f'duration {duration:.6f}']
                frames += [frames[-2]]
                (tmp/'frames.txt').write_text('\n'.join(frames)+'\n')
                with wave.open(str(tmp/'audio.wav'), 'wb') as audio:
                    audio.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
                    audio.writeframes(track)
                ff('-f', 'concat', '-safe', 0, '-i', tmp/'frames.txt', '-i', tmp/'audio.wav',
                   '-vf', 'fps=15,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', '-crf', 24,
                   '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', '-shortest', out/name)
                print(f'{name} : {len(track)/(2*RATE):.2f}s', flush=True)


if __name__ == '__main__':
    main()
