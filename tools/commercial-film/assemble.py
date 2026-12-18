from array import array
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse, json, math, subprocess, wave

repo=Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser(description='Assembler les versions MP4 et WebM du film commercial Tata Golden.')
parser.add_argument('--work',type=Path,required=True)
parser.add_argument('--output',type=Path,required=True)
args=parser.parse_args()
root=args.work.resolve()
output=args.output.resolve()
output.mkdir(parents=True,exist_ok=True)
def ff(*args):
 subprocess.run(['ffmpeg','-nostdin','-v','error','-y',*map(str,args)],check=True)
fps,rate=24,24000
opening=3.25
langs=['fr','ary']
material=json.loads((Path(__file__).parent/'storyboard.json').read_text())
count=len(material['fr'])
assert count==len(material['ary'])==7
voice={}
duration={}
for lang in langs:
 for i in range(count):
  clip=root/f'{lang}-{i}.wav'
  if not clip.exists(): raise SystemExit(f'Waiting on voice: {clip}')
  adjusted=root/f'{lang}-{i}-paced.wav'
  ff('-i',clip,'-af','atempo=1.16' if lang=='ary' else 'atempo=.98','-ar',rate,'-ac',1,adjusted)
  with wave.open(str(adjusted)) as f: voice[lang,i]=array('h',f.readframes(f.getnframes()))
  duration[lang,i]=len(voice[lang,i])/rate
steps=[max(5,math.ceil((max(duration[lang,i] for lang in langs)+.91)*fps)/fps) for i in range(count)]
length=opening+sum(steps)
if not 55<=length<=65: raise SystemExit(f'Le film devrait durer entre 55 et 65 s, durée obtenue {length:.2f} s.')
print('SEGMENTS',steps,'TOTAL',length,flush=True)
clip_flags=['-an','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf',22,'-threads',2,'-movflags','+faststart']
ff('-i',repo/'public/kangourou-entree.mp4','-vf','scale=1280:720:flags=lanczos,setsar=1','-t',opening,*clip_flags,root/'opening.mp4')
def caption_transition(lang,i):
 caps=material[lang][i]['captions']
 goal=len(caps[0])/(len(caps[0])+len(caps[1]))*duration[lang,i]
 samples=voice[lang,i]
 win=rate//20
 start=max(.85,goal-.75); stop=min(duration[lang,i]-.8,goal+.75)
 candidates=[]
 for pos in range(round(start*rate),round(stop*rate),round(rate*.025)):
  local=samples[max(0,pos-win):pos+win]
  power=sum(v*v for v in local)/max(1,len(local))
  penalty=abs(pos/rate-goal)*1e5
  candidates.append((power+penalty,pos/rate))
 cut=min(candidates)[1] if candidates else goal
 return round((.31+cut)*fps)/fps
def music(t):
 chord_index=int(t/3.8)%4
 overtone=[(110.,130.81,164.81,220.),(87.31,130.81,174.61,220.),(98.,146.83,196.,246.94),(82.41,123.47,164.81,207.65)][chord_index]
 x=t%3.8; a=min(1.,x/.25,(3.8-x)/.32)
 base=sum(math.sin(math.tau*f*t+.22*j)*(.95-.16*j) for j,f in enumerate(overtone))*.004*a
 tick=t%.475; note=overtone[[0,2,1,3,2,1,3,1][int(t/.475)%8]]*2
 noteV=min(1,tick/.031)*math.exp(-tick*12)
 pluck=.011*noteV*(math.sin(math.tau*note*tick)+.25*math.sin(math.tau*note*2*tick))
 env=min(1.,t/.6,max(0.,(length-t)/1.2))
 return (base+pluck)*env
def assemble(lang):
 prefix=root/f'out-{lang}'
 track=array('h',[0])*round(length*rate)
 timeline=[root/'opening.mp4']
 timestamp=opening
 for i,secs in enumerate(steps):
  line=voice[lang,i]
  off=round((timestamp+.31)*rate)
  track[off:off+len(line)]=line
  timestamp+=secs
  dest=root/f'{lang}-v{i}.mp4'
  t=caption_transition(lang,i)
  first=root/f'{lang}-{i}-0.png';second=root/f'{lang}-{i}-1.png'
  stills=root/f'{lang}-scene-{i}.txt'
  stills.write_text(f"file '{first}'\noption framerate 24\nduration {t:.6f}\nfile '{second}'\noption framerate 24\nduration {secs-t:.6f}\nfile '{second}'\noption framerate 24\n")
  tail=.47 if i==count-1 else .13
  fade=f"fade=t=in:st=0:d=0.13:color=0x102c29,fade=t=out:st={secs-tail:.5f}:d={tail}:color=0x102c29"
  inp=['-safe',0,'-f','concat','-i',stills]
  if i==2:
   x0,x1=(739,780) if lang=='fr' else (48,90)
   fx=f"[0:v]fps=24,format=yuv420p[base];[base][1:v]overlay=x='{x0}+({x1}-{x0})*t/{secs}':y='312+1.4*sin(9*t)':eof_action=repeat,{fade},setsar=1"
   ff(*inp,'-i',root/'truck-layer.png','-filter_complex_threads',2,'-filter_complex',fx,'-t',secs,*clip_flags,dest)
  else:
   ff(*inp,'-vf',f'fps=24,setsar=1,{fade}','-t',secs,*clip_flags,dest)
  timeline.append(dest)
 wav=prefix.with_suffix('.wav')
 with wave.open(str(wav),'wb') as f:
  f.setparams((1,2,rate,0,'NONE','not compressed'))
  f.writeframes(array('h',(max(-32766,min(32766,round(x+32767*music(i/rate)))) for i,x in enumerate(track))).tobytes())
 listing=prefix.with_suffix('.txt');listing.write_text('\n'.join(f"file '{x}'" for x in timeline)+'\n')
 stem=output/('presentation-trajet'+('-ary' if lang=='ary' else ''))
 ff('-safe',0,'-f','concat','-i',listing,'-i',wav,'-c:v','copy','-c:a','aac','-b:a','112k','-movflags','+faststart','-t',length,stem.with_suffix('.mp4'))
 ff('-i',stem.with_suffix('.mp4'),'-c:v','libvpx-vp9','-crf',32,'-b:v','0','-deadline','good','-cpu-used',6,'-threads',2,'-row-mt',1,'-c:a','libopus','-b:a','72k',stem.with_suffix('.webm'))
 print(lang, stem.with_suffix('.mp4').stat().st_size,stem.with_suffix('.webm').stat().st_size,flush=True)
with ThreadPoolExecutor(2) as pool: list(pool.map(assemble,langs))
