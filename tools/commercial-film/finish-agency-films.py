"""Insert verified counter hours into the 82.75s bilingual recut; preserve all its other shots."""
from array import array
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse, json, math, subprocess, wave

a=argparse.ArgumentParser(description=__doc__)
a.add_argument('--source',type=Path,required=True,help='Folder containing both reviewed MP4 previews')
a.add_argument('--work',type=Path,required=True)
a.add_argument('--output',type=Path,required=True)
a.add_argument('--refresh-french-cities',action='store_true',help='Refine the first three French city cards using separately recorded groups')
args=a.parse_args()
source,w,out=(v.resolve() for v in (args.source,args.work,args.output))
out.mkdir(parents=True,exist_ok=True)
fps,rate=24,24000
n,before=1986,1630
city_edges=(569,903,1113,1400,1630)
period=rate//fps
langs=('fr','ary')
def ff(*params,capture=False):
 return subprocess.run(['ffmpeg','-nostdin','-v','error','-y',*map(str,params)],check=True,stdout=subprocess.PIPE if capture else None).stdout
def pcm(*params):
 return array('h',ff(*params,'-ar',rate,'-ac',1,'-f','s16le','-',capture=True))
def hashes(path):
 return [line.rsplit(b',',1)[-1].strip() for line in ff('-i',path,'-map','0:v:0','-an','-f','framemd5','-',capture=True).splitlines() if not line.startswith(b'#')]
def voice(key):
 path=w/'voice'/f'{key}.wav'
 samples=pcm('-i',path,'-af','highpass=f=65')
 width=240
 active=[i for i in range(0,len(samples),width) if sum(x*x for x in samples[i:i+width])>width*150**2]
 if len(active)<27: raise ValueError(f'No clear speech: {key}')
 samples=samples[max(0,active[0]-7*width):active[-1]+20*width]
 peak=max(map(abs,samples))
 rms=math.sqrt(sum(v*v for v in samples)/len(samples))
 gain=min(.79*32766/peak,.115*32766/rms)
 return array('h',(round(v*gain) for v in samples))
def scenery(t,window):
 chord=[(110.,130.81,164.81,220.),(87.31,130.81,174.61,220.),(98.,146.83,196.,246.94),(82.41,123.47,164.81,207.65)][int(t/3.8)%4]
 x=t%3.8
 base=sum(math.sin(math.tau*f*t+.22*j)*(.95-.16*j) for j,f in enumerate(chord))*.004*min(1,x/.25,(3.8-x)/.32)
 tick=t%.475
 note=chord[[0,2,1,3,2,1,3,1][int(t/.475)%8]]*2
 pluck=.011*min(1,tick/.031)*math.exp(-tick*12)*(math.sin(math.tau*note*tick)+.25*math.sin(math.tau*note*2*tick))
 return round(32767*(base+pluck)*min(1,t/.16,max(0,(window-t)/.22)))
def mix(positions,frames):
 result=array('h',(scenery(i/rate,frames/fps) for i in range(frames*period)))
 for start,clip in positions:
  start=round(start*rate)
  assert start+len(clip)+rate*.15 <= len(result)
  result[start:start+len(clip)]=array('h',(max(-32766,min(32766,round(result[start+j]*.72+v))) for j,v in enumerate(clip)))
 return result
speech={lang:voice(lang+'-hours') for lang in langs}
added=max(192,math.ceil((max(len(s) for s in speech.values())/rate+1.25)*fps))
def assemble(lang):
 prefix=source/('tata-golden-'+('darija' if lang=='ary' else 'francais')+'.mp4')
 orig=pcm('-i',prefix,'-map','0:a:0')
 assert len(orig)>=n*period
 orig=orig[:n*period]
 if lang=='fr' and args.refresh_french_cities:
  for i,(l,r) in enumerate(zip(city_edges[:3],city_edges[1:4]),1):
   lines=[voice(f'fr-card{i}-{group}') for group in range(1,4)]
   span=(r-l)/fps
   available=span-1.11
   needed=sum(len(line) for line in lines)/rate
   if needed>available:
    tempo=needed/available*1.013
    if tempo>1.18:raise ValueError(f'City card {i}: not enough room for clear narration ({tempo:.2f}×)')
    normalized=[]
    for group,line in enumerate(lines,1):
     p=w/f'tempo-fr-card{i}-{group}.pcm'
     p.write_bytes(line.tobytes())
     normalized.append(pcm('-f','s16le','-ar',rate,'-ac',1,'-i',p,'-af',f'atempo={tempo:.5f}'))
    lines=normalized
   gap=min(.9,max(.20,(span-sum(len(v) for v in lines)/rate-1.05)/2))
   pos=.34; replacement=[]
   for line in lines:
    replacement.append((pos,line))
    pos+=len(line)/rate+gap
   orig[l*period:r*period]=mix(replacement,r-l)
 first=w/(lang+'-before.mp4')
 last=w/(lang+'-after.mp4')
 mid=w/(lang+'-hours.mp4')
 ff('-i',prefix,'-map','0:v:0','-an','-c:v','copy','-frames:v',before,first)
 ff('-ss',f'{before/fps:.9f}','-i',prefix,'-map','0:v:0','-an','-c:v','copy','-frames:v',n-before,last)
 ff('-loop','1','-framerate',fps,'-i',w/f'agency-hours-{lang}.png',
    '-vf',f'fade=in:0:5:color=0x102c29,fade=out:{added-6}:6:color=0x102c29,setsar=1',
    '-frames:v',added,'-an','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf',22,'-threads',2,mid)
 a=orig[:before*period]; b=orig[before*period:]
 for j in range(160):a[-1-j]=round(a[-1-j]*j/160);b[j]=round(b[j]*j/160)
 joined=a+mix([(.40,speech[lang])],added)+b
 assert len(joined)==(n+added)*period
 audio=w/(lang+'-final.wav')
 with wave.open(str(audio),'wb') as f:
  f.setparams((1,2,rate,0,'NONE','not compressed'));f.writeframes(joined.tobytes())
 listing=w/(lang+'-final.txt')
 listing.write_text(''.join(f"file '{p}'\nduration {size/fps:.10f}\n" for p,size in [(first,before),(mid,added),(last,n-before)]))
 base=out/('presentation-agence-20261221'+('-ary' if lang=='ary' else ''))
 mp4,webm=base.with_suffix('.mp4'),base.with_suffix('.webm')
 ff('-safe',0,'-f','concat','-i',listing,'-i',audio,'-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','112k','-movflags','+faststart',mp4)
 old,new=map(hashes,(prefix,mp4))
 assert len(old)==n and len(new)==n+added
 assert old==new[:before]+new[before+added:],f'Recut pixels changed {lang}'
 ff('-i',mp4,'-c:v','libvpx-vp9','-crf',32,'-b:v','0','-deadline','realtime','-cpu-used',8,'-threads',2,'-row-mt',1,'-c:a','libopus','-b:a','72k',webm)
 assert len(hashes(webm))==len(new),f'Fallback frame count {lang}'
 print(lang,len(new),'frames, validated recap at',before/fps,'s',flush=True)
with ThreadPoolExecutor(2) as pool:list(pool.map(assemble,langs))
(out/'presentation-agence-20261221.json').write_text(json.dumps({'hoursAt':before/fps,'hoursDuration':added/fps,'seconds':(n+added)/fps},indent=2)+'\n')
