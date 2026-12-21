"""Generate Moroccan Darija narration locally with HADRA F1 and a local Vocos model."""
import argparse
from pathlib import Path
import json
import soundfile as sf
import torch
import torchaudio

def read_local(path):
    data, rate = sf.read(path, dtype='float32', always_2d=True)
    return torch.from_numpy(data.T.copy()), rate

# The local WAV decoder avoids depending on platform audio plugins.
torchaudio.load=read_local
from f5_tts.infer.utils_infer import load_model, load_vocoder, preprocess_ref_audio_text, infer_process
from f5_tts.model import DiT

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--weights',type=Path,required=True)
parser.add_argument('--vocab',type=Path,required=True)
parser.add_argument('--vocoder',type=Path,required=True)
parser.add_argument('--reference',type=Path,required=True,help='Curated native Moroccan F1 (Salma) WAV from the attributed source.')
parser.add_argument('--output',type=Path,required=True)
parser.add_argument('--key',action='append')
parser.add_argument('--threads',type=int,default=3)
parser.add_argument('--agency-release',action='store_true')
args=parser.parse_args()
args.output.mkdir(parents=True,exist_ok=True)
if args.agency_release and (args.output/'ary-hours.wav').is_file():
    raise SystemExit('Voix des horaires déjà générée.')
torch.set_num_threads(args.threads)
torch.set_num_interop_threads(1)
shape=dict(dim=1024,depth=22,heads=16,ff_mult=2,text_dim=512,conv_layers=4)
model=load_model(DiT,shape,str(args.weights),vocab_file=str(args.vocab),device='cpu')
vocoder=load_vocoder('vocos',is_local=True,local_path=str(args.vocoder),device='cpu')
ref_audio,ref_text=preprocess_ref_audio_text(str(args.reference),'هوما مخبيين شي حاجة انا متيقن')
source=json.loads(Path(__file__).with_name('destinations-narration-ary.json').read_text())
clips=source['scenes']+source['destinations']
if args.agency_release:
    hours=json.loads(Path(__file__).with_name('agency-hours.json').read_text())
    clips=[dict(key='ary-hours',text=hours['ary']['voice'])]
for index,row in enumerate(clips):
    key=row['key']
    if args.key and key not in args.key:
        continue
    torch.manual_seed(4402+index)
    with torch.inference_mode():
        voice,sr,_=infer_process(
            ref_audio,ref_text,row['text'],model,vocoder,speed=1.,nfe_step=12 if args.agency_release else 20,cfg_strength=2.0,
            sway_sampling_coef=-1.0,device='cpu')
    peak=abs(voice).max()
    if peak>0.98:
        voice=voice*(.98/peak)
    tmp=args.output/(key+'.tmp.wav')
    sf.write(tmp,voice,sr)
    tmp.rename(args.output/(key+'.wav'))
    print(key,round(len(voice)/sr,2),flush=True)
