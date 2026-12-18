"""Render only the new mascot cut of the existing 64s film. No TTS/audio writes."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse, csv, io, json, subprocess

repo = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--work', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
work, output = args.work.resolve(), args.output.resolve()
output.mkdir(parents=True, exist_ok=True)
fps = 24
# Published MP4 keyframes and the exact first frames of caption changes.
edges = [0,78,301,505,721,901,1100,1328,1536]
cuts = {'fr': [72,77,45,65,71,107,85], 'ary': [95,112,66,77,75,131,118]}

def run(*cmd, capture=False):
    return subprocess.run([str(x) for x in cmd], check=True,
                          stdout=subprocess.PIPE if capture else None).stdout
def ff(*params, capture=False):
    return run('ffmpeg', '-nostdin', '-v', 'error', '-y', *params, capture=capture)
def audio_fingerprint(file):
    return ff('-i',file,'-map','0:a:0','-c:a','copy','-f','hash','-hash','sha256','-',capture=True).strip()
def first_frames(file):
    return ff('-i',file,'-map','0:v:0','-frames:v',edges[1],'-f','framemd5','-',capture=True).splitlines()
def keyframes(file):
    raw=run('ffprobe','-v','error','-select_streams','v:0','-show_entries',
        'frame=key_frame,best_effort_timestamp_time','-of','csv=p=0',file,capture=True)
    return [round(float(row[1])*fps) for row in csv.reader(io.StringIO(raw.decode())) if row and row[0]=='1']
flags = ['-an','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf',22,'-threads',2,'-movflags','+faststart']

def remaster(lang):
    suffix='-ary' if lang=='ary' else ''
    old_mp4=repo/'public'/('presentation-trajet'+suffix+'.mp4')
    old_webm=repo/'public'/('presentation-trajet'+suffix+'.webm')
    assert keyframes(old_mp4)==edges[:-1], 'Unexpected original scene timing'
    opening=work/f'{lang}-mascot-opening.mp4'
    ff('-i',old_mp4,'-map','0:v:0','-frames:v',edges[1],'-c:v','copy',opening)
    timeline=[opening]
    for i,(l,r) in enumerate(zip(edges[1:],edges[2:])):
        total=(r-l)/fps
        t=cuts[lang][i]/fps
        first=work/f'{lang}-{i}-0.png';second=work/f'{lang}-{i}-1.png'
        stills=work/f'{lang}-mascot-scene-{i}.txt'
        stills.write_text(f"file '{first}'\noption framerate 24\nduration {t:.6f}\n"
                          f"file '{second}'\noption framerate 24\nduration {total-t:.6f}\n"
                          f"file '{second}'\noption framerate 24\n")
        tail=.47 if i==6 else .13
        fade=f"fade=t=in:st=0:d=0.13:color=0x102c29,fade=t=out:st={total-tail:.5f}:d={tail}:color=0x102c29"
        dest=work/f'{lang}-mascot-v{i}.mp4'
        inp=['-safe',0,'-f','concat','-i',stills]
        if i in (2,6):
            if i==2:
                # Match the published original branded vehicle cutout and motion.
                layer=work/'truck-layer.png'
                x0,x1=(739,780) if lang=='fr' else (48,90)
                x=f'{x0}+({x1}-{x0})*t/{total}'
                y='312+1.4*sin(9*t)'
            else:
                layer=work/'mascot-layer.png'
                x='863' if lang=='fr' else '181'
                y='244-16*sin(PI*clip((t-2.4)/.92,0,1))*sin(PI*clip((t-2.4)/.92,0,1))'
            fx=f"[0:v]fps=24,format=yuv420p[base];[base][1:v]overlay=x='{x}':y='{y}':eof_action=repeat,{fade},setsar=1"
            ff(*inp,'-i',layer,'-filter_complex_threads',2,'-filter_complex',fx,'-frames:v',r-l,*flags,dest)
        else:
            ff(*inp,'-vf',f'fps=24,setsar=1,{fade}','-frames:v',r-l,*flags,dest)
        timeline.append(dest)
    listing=work/f'{lang}-mascot-timeline.txt'
    listing.write_text('\n'.join(f"file '{x}'" for x in timeline)+'\n')
    stem=output/('presentation-trajet-mascotte'+suffix)
    mp4=stem.with_suffix('.mp4')
    webm=stem.with_suffix('.webm')
    ff('-safe',0,'-f','concat','-i',listing,'-i',old_mp4,
       '-map','0:v:0','-map','1:a:0','-c','copy','-movflags','+faststart',mp4)
    # Copy the published Opus packets once; use WebM video as the matching visual fallback.
    ff('-i',mp4,'-i',old_webm,'-map','0:v:0','-map','1:a:0',
       '-c:v','libvpx-vp9','-crf',32,'-b:v','0','-deadline','good','-cpu-used',6,
       '-threads',2,'-row-mt',1,'-c:a','copy',webm)
    assert audio_fingerprint(old_mp4)==audio_fingerprint(mp4), 'MP4 audio changed'
    assert audio_fingerprint(old_webm)==audio_fingerprint(webm), 'WebM audio changed'
    assert first_frames(old_mp4)==first_frames(mp4), 'The MP4 opening must remain pixel-identical'
    assert keyframes(mp4)==edges[:-1], 'MP4 scene timing changed'
    print(lang, 'pistes audio identiques, ouverture MP4 identique,', mp4.stat().st_size,webm.stat().st_size,flush=True)

with ThreadPoolExecutor(2) as pool:
    list(pool.map(remaster,('fr','ary')))
