"""Re-render French only, using Estelle (Pocket TTS) and four-second demo slides."""
import argparse
from array import array
import json
import math
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave

ROOT = Path(__file__).resolve().parents[1]
RATE = 24000
FPS = 15
START = 0.24
END = 0.60


def run(cmd, *args, capture=False):
    return subprocess.run([str(x) for x in (cmd, *args)], check=True,
                          stdout=subprocess.PIPE if capture else None).stdout


def ff(*args, capture=False):
    return run('ffmpeg', '-nostdin', '-v', 'error', '-y', *args, capture=capture)


def silence(duration):
    return bytes(2 * round(duration * RATE))


def synthesize(tts, words, wav):
    run(tts, 'generate', '--language', 'french_24l', '--voice', 'estelle',
        '--output-path', wav, '--text', words)
    pcm = array('h', ff('-i', wav, '-af', 'highpass=f=75', '-ar', RATE, '-ac', 1,
                        '-f', 's16le', '-', capture=True))
    block = RATE // 100
    active = [i for i in range(0, len(pcm), block)
              if sum(x*x for x in pcm[i:i+block]) > block * 145**2]
    if len(active) < 20:
        raise ValueError(f'Voix manquante ou trop basse : {words}')
    # Preserve consonants before/after the detected speech; remove only model padding.
    pcm = pcm[max(0, active[0]-7*block):active[-1]+8*block]
    peak = max(map(abs, pcm))
    rms = math.sqrt(sum(x*x for x in pcm)/len(pcm))
    gain = min(.90*32767/peak, .11*32767/rms)
    return array('h', (round(x*gain) for x in pcm)).tobytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tts', default='pocket-tts')
    parser.add_argument('--source', type=Path, default=ROOT/'public/guides/v1',
                        help='Folder of French videos with one frame per slide detectable at 4*i + .3s')
    parser.add_argument('--output', type=Path, default=ROOT/'public/guides/v4')
    parser.add_argument('--topic', action='append', help='Repeat to render specific topics only')
    args = parser.parse_args()
    scripts = json.loads((ROOT/'tools/team-guide-narration.json').read_text())
    topics = args.topic or list(scripts)
    args.output.mkdir(parents=True, exist_ok=True)
    for topic in topics:
        name = f'{topic}-fr.mp4'
        use_frames = []
        track = bytearray()
        with TemporaryDirectory() as d:
            tmp = Path(d)
            for i, (words, _) in enumerate(scripts[topic]):
                frame = tmp/f'{i}.png'
                ff('-ss', f'{4*i+.3:.1f}', '-i', args.source/name,
                   '-frames:v', 1, '-threads', 1, frame)
                if not frame.is_file():
                    raise ValueError(f'Diapositive manquante : {name} #{i+1}')
                pcm = synthesize(args.tts, words, tmp/'sentence.wav')
                voiced = len(pcm)/(2*RATE)
                seconds = math.ceil((START + voiced + END)*FPS)/FPS
                track += silence(START) + pcm + silence(seconds-voiced-START)
                use_frames += [f"file '{frame}'", 'option framerate 15', f'duration {seconds:.6f}']
                print(f'{name} {i+1}: {voiced:.2f}s voix, {seconds-voiced-START:.2f}s de pause', flush=True)
            use_frames += use_frames[-3:-1]
            (tmp/'frames.txt').write_text('\n'.join(use_frames)+'\n')
            with wave.open(str(tmp/'audio.wav'), 'wb') as audio:
                audio.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
                audio.writeframes(track)
            ff('-f', 'concat', '-safe', 0, '-i', tmp/'frames.txt', '-i', tmp/'audio.wav',
               '-vf', 'fps=15,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast',
               '-crf', 24, '-threads', 2, '-c:a', 'aac', '-b:a', '80k', '-movflags',
               '+faststart', '-t', f'{len(track)/(2*RATE):.6f}', args.output/name)


if __name__ == '__main__':
    main()
