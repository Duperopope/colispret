"""Generate only the French destination voice inserts, with the established Estelle preset."""
import argparse, json
from pathlib import Path
import soundfile as sf
import torch
from pocket_tts import TTSModel

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('output',type=Path)
parser.add_argument('--agency-release',action='store_true')
args=parser.parse_args()
args.output.mkdir(parents=True,exist_ok=True)
torch.set_num_threads(2)
torch.set_num_interop_threads(1)
tts=TTSModel.load_model(language='french_24l')
voice=tts.get_state_for_audio_prompt('estelle')
lines=json.loads(Path(__file__).with_name('destinations-narration-fr.json').read_text())
clips={f'fr-dest-{i}':s for i,s in enumerate(lines)}
if args.agency_release:
 hours=json.loads(Path(__file__).with_name('agency-hours.json').read_text())
 groups=json.loads(Path(__file__).with_name('agency-city-narration-fr.json').read_text())
 assert len(groups)==4 and all(len(card)==3 for card in groups)
 clips={'fr-hours':hours['fr']['voice'],**{f'fr-card{i+1}-{j+1}':text for i,card in enumerate(groups) for j,text in enumerate(card)}}
for i,(key,s) in enumerate(clips.items()):
 torch.manual_seed(2310+i)
 wav=tts.generate_audio(voice,s,frames_after_eos=7).numpy().squeeze()
 output=args.output/(key+'.wav')
 sf.write(output,wav,tts.sample_rate)
 print(output.name, round(len(wav)/tts.sample_rate,2),flush=True)
