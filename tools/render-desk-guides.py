"""Render both languages from 420×728 authenticated fixture screenshots.

Requires ffmpeg, pocket-tts (French french_24l / estelle), and Piper plus the
ary_MA-darija_m1-medium-v2 model. For reproducible captures use the staged UI
with synthetic roles/QR records. Input PNG names: scan-fr-01.png, fr-01.png
for declarations, and corresponding ary files.
"""
from pathlib import Path
import argparse
import json
import math
import os
import subprocess
from tempfile import TemporaryDirectory
import wave

ROOT = Path(__file__).resolve().parents[1]
RATE = 24000

def ff(*args, out=False):
    return subprocess.run(['ffmpeg','-nostdin','-v','error','-y',*map(str,args)],
                          check=True, stdout=subprocess.PIPE if out else None).stdout

def render(steps, topic, lang, root, args):
    piper = None
    if lang == 'ary':
        from piper_tts import PiperVoice, SynthesisConfig
        piper = PiperVoice.load(args.darija_model)
    with TemporaryDirectory() as working:
        tmp=Path(working)
        audio=bytearray()
        frames=[]
        for i,words in enumerate(steps,1):
            frame=(root/f'{topic}-{lang}-{i:02}.png') if topic=='scan' else (root/f'{lang}-{i:02}.png')
            assert frame.is_file(), frame
            clip=tmp/'voice.wav'
            if piper:
                with wave.open(str(clip),'wb') as wav:
                    piper.synthesize_wav(words[1].translate(str.maketrans('ڭگڤ','ققف')),wav,
                                         syn_config=SynthesisConfig(length_scale=1.08))
            else:
                subprocess.run([args.pocket,'generate','--language','french_24l','--voice','estelle',
                                '--output-path',str(clip),'--text',words[0]],check=True)
            pcm=ff('-i',clip,'-af','highpass=f=75,loudnorm=I=-17:TP=-1.5:LRA=7',
                   '-ar',RATE,'-ac',1,'-f','s16le','-',out=True)
            spoken=len(pcm)/(2*RATE)
            assert spoken>=0.5
            duration=max(4.5,math.ceil((spoken+1.16)*15)/15)
            padding=round((duration-spoken)*RATE)
            before=min(padding,round(RATE*.30))
            audio.extend(bytes(before*2)+pcm+bytes((padding-before)*2))
            frames += [f"file '{frame.resolve()}'",f'duration {duration:.6f}']
        frames.append(frames[-2])
        (tmp/'frames.txt').write_text('\n'.join(frames)+'\n')
        with wave.open(str(tmp/'audio.wav'),'wb') as wav:
            wav.setparams((1,2,RATE,0,'NONE','not compressed'));wav.writeframes(audio)
        name=args.output/f'{topic}-{lang}.mp4'
        ff('-f','concat','-safe',0,'-i',tmp/'frames.txt','-i',tmp/'audio.wav',
           '-vf','fps=15,format=yuv420p','-c:v','libx264','-preset','fast','-crf',24,
           '-c:a','aac','-b:a','80k','-movflags','+faststart',
           '-t',f'{len(audio)/(2*RATE):.6f}',name)
        print(name, f'{len(audio)/(2*RATE):.2f}s',flush=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scanner',type=Path,required=True)
    parser.add_argument('--register',type=Path,required=True)
    parser.add_argument('--darija-model',type=Path,required=True)
    parser.add_argument('--pocket',default=os.environ.get('POCKET_TTS','pocket-tts'))
    parser.add_argument('--output',type=Path,default=ROOT/'public/guides/v4')
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    scripts=json.loads((ROOT/'tools/team-guide-desk-scenes.json').read_text())
    for topic,root in [('scan',args.scanner),('declarations',args.register)]:
        for lang in ['fr','ary']:
            render(scripts[topic],topic,lang,root,args)

if __name__=='__main__':
    main()
