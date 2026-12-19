"""Insert the four localized destination cards without re-rendering the approved MP4 shots."""
from array import array
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse, math, subprocess, wave

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--work',type=Path,required=True)
parser.add_argument('--source',type=Path,required=True,help='Existing project root')
parser.add_argument('--output',type=Path,required=True)
parser.add_argument('--languages',nargs='+',choices=['fr','ary'],default=['fr','ary'])
parser.add_argument('--voice-dir',type=Path,help='New narration WAVs, mandatory for final Darija')
parser.add_argument('--reuse-webm-picture',type=Path,help='Use only a previously verified WebM picture from exactly these illustrations and timing')
parser.add_argument('--draft-preserve-ary',action='store_true',help='Only for visual testing, never for publishing')
args=parser.parse_args()
work=args.work.resolve()
output=args.output.resolve()
source=args.source.resolve()
output.mkdir(parents=True,exist_ok=True)
fps,rate=24,24000
frames_before,old_frames,card_frames=721,1536,144
cards_count=4
cut=frames_before/fps
added=card_frames*cards_count/fps
total=old_frames/fps+added
edges=[78,301,505,721,901,1100,1328,1536]
flags=['-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf',22,'-threads',2,'-movflags','+faststart']

def run(*cmd,capture=False):
 return subprocess.run([str(x) for x in cmd],check=True,
     stdout=subprocess.PIPE if capture else None).stdout
def ff(*params,capture=False):
 return run('ffmpeg','-nostdin','-v','error','-y',*params,capture=capture)
def audio_pcm(*params):
 return array('h',ff(*params,'-ar',rate,'-ac',1,'-f','s16le','-',capture=True))
def video_hashes(file):
 raw=ff('-i',file,'-map','0:v:0','-an','-f','framemd5','-',capture=True)
 return [line.rsplit(b',',1)[-1].strip() for line in raw.splitlines() if not line.startswith(b'#')]
def voices(clip,budget):
 if not clip.exists(): raise ValueError(f'Piste manquante : {clip}')
 samples=audio_pcm('-i',clip,'-af','highpass=f=66,lowpass=f=10700')
 block=240
 active=[i for i in range(0,len(samples),block) if sum(x*x for x in samples[i:i+block])>block*180**2]
 if len(active)<37: raise ValueError(f'Piste inaudible : {clip}')
 samples=samples[max(0,active[0]-7*block):active[-1]+13*block]
 tempo=max(1., (len(samples)/rate)/budget)
 if tempo>1.24: raise ValueError(f'Plan trop court ({len(samples)/rate:.2f}s pour {budget:.2f}s) : {clip}')
 if tempo>1.002:
  samples=paced(samples,tempo,clip.stem)
 peak=max(map(abs,samples))
 rms=math.sqrt(sum(v*v for v in samples)/len(samples))
 gain=min(.9*32766/peak,.115*32766/rms)
 return array('h',(round(v*gain) for v in samples))
def paced(samples,tempo,key):
 temp=work/(key+'-dest-paced.pcm')
 temp.write_bytes(samples.tobytes())
 return audio_pcm('-f','s16le','-ar',rate,'-ac',1,'-i',temp,'-af',f'atempo={tempo:.5f}')
def music(t,window=total):
 chord_index=int(t/3.8)%4
 overtone=[(110.,130.81,164.81,220.),(87.31,130.81,174.61,220.),(98.,146.83,196.,246.94),(82.41,123.47,164.81,207.65)][chord_index]
 x=t%3.8; a=min(1.,x/.25,(3.8-x)/.32)
 base=sum(math.sin(math.tau*f*t+.22*j)*(.95-.16*j) for j,f in enumerate(overtone))*.004*a
 tick=t%.475; note=overtone[[0,2,1,3,2,1,3,1][int(t/.475)%8]]*2
 note_v=min(1,tick/.031)*math.exp(-tick*12)
 pluck=.011*note_v*(math.sin(math.tau*note*tick)+.25*math.sin(math.tau*note*2*tick))
 env=min(1.,t/.6,max(0.,(window-t)/1.2))
 return int((base+pluck)*env*32767)
def add_voice(track,clip,start,end):
 speech=voices(clip,end-start-.60)
 offset=round((start+.30)*rate)
 if offset+len(speech)>round((end-.20)*rate):
  raise ValueError(f'Pas de coupe de fin : {clip}')
 track[offset:offset+len(speech)]=array('h',(max(-32766,min(32766,track[offset+i]+v)) for i,v in enumerate(speech)))
 print(clip.name, f'{len(speech)/rate:.2f}s',flush=True)
def write_wav(wav,raw):
 with wave.open(str(wav),'wb') as f:
  f.setparams((1,2,rate,0,'NONE','not compressed'))
  f.writeframes(raw.tobytes())
def encode(lang):
 suffix='-ary' if lang=='ary' else ''
 original=source/'public'/('presentation-trajet-mascotte'+suffix+'.mp4')
 ff('-i',original,'-map','0:v:0','-an','-c:v','copy','-f','segment','-segment_times',f'{cut:.9f}',
    '-segment_time_delta','0.001','-reset_timestamps','1',work/f'{lang}-approved-%d.mp4')
 timeline=[(work/f'{lang}-approved-0.mp4',cut)]
 for i in range(cards_count):
  pic=work/f'destinations-{lang}-{i}.png'
  card=work/f'{lang}-card-{i}.mp4'
  # Cut cleanly between cards; short fades only at entry and exit.
  vf=("fade=in:0:5:color=0x102c29" if i==0 else
      f"fade=out:{card_frames-6}:6:color=0x102c29" if i==cards_count-1 else "null")
  ff('-loop','1','-framerate',fps,'-i',pic,'-vf',vf+',setsar=1','-frames:v',card_frames,'-an',*flags,card)
  timeline.append((card,card_frames/fps))
 timeline.append((work/f'{lang}-approved-1.mp4',old_frames/fps-cut))
 listing=work/f'{lang}-dest-timeline.txt'
 listing.write_text(''.join(f"file '{p}'\nduration {d:.10f}\n" for p,d in timeline))
 if lang=='ary' and not args.draft_preserve_ary:
  if not args.voice_dir: raise ValueError('Nouvelle narratrice darija requise.')
  track=array('h',(music(i/rate) for i in range(round(total*rate))))
  for i,(l,r) in enumerate(zip(edges,edges[1:])):
   nudge=added if l>=frames_before else 0
   add_voice(track,args.voice_dir/f'ary-{i}.wav',l/fps+nudge,r/fps+nudge)
  for i in range(cards_count):
   start=cut+i*card_frames/fps
   add_voice(track,args.voice_dir/f'ary-dest-{i}.wav',start,start+card_frames/fps)
 else:
  approved=audio_pcm('-i',original,'-map','0:a:0')
  a,b=round(cut*rate),round(added*rate)
  track=array('h',(music(i/rate,added) for i in range(b)))
  if args.voice_dir:
   for i in range(cards_count):
    clip=args.voice_dir/f'{lang}-dest-{i}.wav'
    if clip.exists():add_voice(track,clip,i*card_frames/fps,(i+1)*card_frames/fps)
  before=approved[:a]; after=approved[a:round(old_frames/fps*rate)]
  # Five milliseconds are enough to connect the tracks without a click.
  feather=120
  for i in range(feather):
   before[-feather+i]=round(before[-feather+i]*(1-i/feather))
   after[i]=round(after[i]*i/feather)
  track=before+track+after
 audio=work/f'{lang}-destinations.wav'
 assert len(track)==round(total*rate)
 write_wav(audio,track)
 stem=output/('presentation-destinations'+suffix)
 mp4=stem.with_suffix('.mp4')
 ff('-safe','0','-f','concat','-i',listing,'-i',audio,'-map','0:v:0','-map','1:a:0',
  '-c:v','copy','-c:a','aac','-b:a','112k','-movflags','+faststart',mp4)
 old,new=map(video_hashes,(original,mp4))
 assert len(old)==old_frames and len(new)==old_frames+cards_count*card_frames, (len(old),len(new))
 assert old==new[:frames_before]+new[frames_before+cards_count*card_frames:], 'Plans approuvés modifiés'
 webm=stem.with_suffix('.webm')
 if args.reuse_webm_picture:
  reuse=args.reuse_webm_picture/(stem.name+'.webm')
  if reuse.resolve()==webm.resolve():raise ValueError('Utilisez des dossiers source et sortie distincts.')
  ff('-i',reuse,'-i',audio,'-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','libopus','-b:a','72k',webm)
  assert video_hashes(reuse)==video_hashes(webm), 'Le repli WebM réutilisé a perdu des images'
 else:
  ff('-i',mp4,'-c:v','libvpx-vp9','-crf',32,'-b:v','0','-deadline','good','-cpu-used',6,
     '-threads',2,'-row-mt',1,'-c:a','libopus','-b:a','72k',webm)
 assert len(video_hashes(webm))==len(new), 'Durée du fallback différente'
 print(lang, 'MP4 et WebM',total,'s, toutes les images du plan original identiques dans MP4,',mp4.stat().st_size,webm.stat().st_size,flush=True)
with ThreadPoolExecutor(2) as pool:list(pool.map(encode,args.languages))
