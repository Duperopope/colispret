"""Render localized tutorial narration for the localized screen recordings.

Requires FFmpeg, Piper, kokoro-onnx and the models listed in public/guides/v3/credits.txt.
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

import numpy as np
import onnxruntime as ort
from kokoro_onnx import Kokoro
from piper_tts import PiperVoice, SynthesisConfig

ROOT = Path(__file__).resolve().parents[1]
LANGUAGES = ('fr', 'ary')
RATE = 24000


def ff(*params, out=False):
    return subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', *map(str, params)],
                          check=True, stdout=subprocess.PIPE if out else None).stdout


def silence(seconds):
    return bytes(2 * round(RATE * seconds))


def sentence(voice, text, f, lang):
    if lang == 'fr':
        samples, rate = voice.create(text, voice='ff_siwis', lang='fr-fr', speed=.90,
                                     trim=False, sentence_pause=.36, clause_pause=.16)
        assert rate == RATE
        buf = array('h', (np.clip(samples, -.995, .995)*32767).astype('<i2').tobytes())
    else:
        text = text.translate(str.maketrans('ڭگڤ', 'ققف'))
        with wave.open(str(f), 'wb') as audio:
            voice.synthesize_wav(text, audio, syn_config=SynthesisConfig(length_scale=1.08))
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
    parser.add_argument('--lang', choices=LANGUAGES)
    parser.add_argument('--output', type=Path, default=ROOT/'public/guides/v3')
    args = parser.parse_args()
    scripts = json.loads((ROOT/'tools/team-guide-narration.json').read_text())
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    for idx, lang in enumerate(LANGUAGES):
        if args.lang and args.lang != lang:
            continue
        if lang == 'fr':
            options = ort.SessionOptions()
            options.intra_op_num_threads = 2
            options.inter_op_num_threads = 1
            session = ort.InferenceSession(str(args.models/'kokoro-v1.0.int8.onnx'),
                                           sess_options=options, providers=['CPUExecutionProvider'])
            voice = Kokoro.from_session(session, str(args.models/'voices-v1.0.bin'))
        else:
            voice = PiperVoice.load(args.models/'ary_MA-darija_m1-medium-v2.onnx')
        for topic, steps in scripts.items():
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
                    pcm = sentence(voice, script, tmp/'sentence.wav', lang)
                    voiced = len(pcm)/(2*RATE)
                    duration = max(4, math.ceil((voiced+1.12)*15)/15)
                    track.extend(silence(.3) + pcm + silence(duration-voiced-.3))
                    frames += [f"file '{frame}'", f'duration {duration:.6f}']
                frames += [frames[-2]]
                (tmp/'frames.txt').write_text('\n'.join(frames)+'\n')
                with wave.open(str(tmp/'audio.wav'), 'wb') as audio:
                    audio.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
                    audio.writeframes(track)
                ff('-f', 'concat', '-safe', 0, '-i', tmp/'frames.txt', '-i', tmp/'audio.wav',
                   '-vf', 'fps=15,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', '-crf', 24,
                   '-c:a', 'aac', '-b:a', '80k', '-movflags', '+faststart',
                   '-t', f'{len(track)/(2*RATE):.6f}', out/name)
                print(f'{name} : {len(track)/(2*RATE):.2f}s', flush=True)


if __name__ == '__main__':
    main()
