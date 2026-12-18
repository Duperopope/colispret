from pathlib import Path
import argparse,json,os,subprocess,wave,math
from array import array
here=Path(__file__).resolve().parent
parser=argparse.ArgumentParser(description='Synthétiser la narration du film commercial Tata Golden.')
parser.add_argument('lang',choices=['fr','ary'])
parser.add_argument('--work',type=Path,required=True)
parser.add_argument('--tts',default='pocket-tts')
parser.add_argument('--darija-model',type=Path)
parser.add_argument('--scene',type=int,choices=range(7),action='append')
args=parser.parse_args()
root=args.work.resolve()
root.mkdir(parents=True,exist_ok=True)
material=json.loads((here/'storyboard.json').read_text())
frtts=args.tts
environ={**os.environ,'OMP_NUM_THREADS':'2','RAYON_NUM_THREADS':'2'}
def run(cmd): subprocess.run(cmd,check=True,env=environ)
def stamp(lang,i,text):
 raw=root/f'{lang}-{i}.raw.wav'; out=root/f'{lang}-{i}.wav'
 if lang=='fr':
  run([frtts,'generate','--language','french_24l','--voice','estelle','--output-path',raw,'--text',text])
 else:
  from piper_tts import PiperVoice,SynthesisConfig
  if not args.darija_model: parser.error('Indiquez --darija-model pour la narration darija.')
  voice=PiperVoice.load(args.darija_model)
  with wave.open(str(raw),'wb') as audio: voice.synthesize_wav(text,audio,syn_config=SynthesisConfig(length_scale=1.08))
 arr=array('h',subprocess.run(['ffmpeg','-nostdin','-v','error','-i',raw,'-af','highpass=f=68','-ar','24000','-ac','1','-f','s16le','-'],check=True,capture_output=True).stdout)
 block=240
 active=[i for i in range(0,len(arr),block) if sum(x*x for x in arr[i:i+block])>block*150**2]
 if len(active)<40: raise RuntimeError(f'No speech: {lang}/{i}')
 arr=arr[max(0,active[0]-7*block):active[-1]+13*block]
 gain=min(.89*32767/max(map(abs,arr)),.115*32767/math.sqrt(sum(x*x for x in arr)/len(arr)))
 buf=array('h',(round(x*gain) for x in arr)).tobytes()
 with wave.open(str(out),'wb') as f: f.setparams((1,2,24000,0,'NONE','not compressed'));f.writeframes(buf)
 print(lang,i,len(arr)/24000,flush=True)
lang=args.lang
for i,s in enumerate(material[lang]):
 if args.scene is None or i in args.scene: stamp(lang,i,s['voice'])
