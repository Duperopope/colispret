"""Recreate the original 1.38-second Tata Golden sonic logo as WAV.

Encode the resulting WAV for the web:
ffmpeg -i tata-golden-signature.wav -c:a libmp3lame -b:a 64k src/tata-golden-signature.mp3
"""
import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
DURATION = 1.38
ROOT = Path.cwd()
raw = [0.0] * round(DURATION * RATE)
rand = random.Random(16832)


def pluck(at, midi, weight, duration, brightness=1):
    frequency = 440 * 2 ** ((midi-69)/12)
    start = round(at * RATE)
    for k in range(min(round(duration*RATE), len(raw)-start)):
        t = k/RATE
        a = min(1.,t/.010)**1.5 * math.exp(-t*6.7)
        phase=2*math.pi*frequency*t
        body = math.sin(phase)
        body += .28 * brightness * math.exp(-t*6) * math.sin(2.001*phase + .3)
        body += .19 * brightness * math.exp(-t*13) * math.sin(3.008*phase + .9)
        body += .09 * brightness * math.exp(-t*19) * math.sin(4.016*phase + .3)
        body += .048 * math.exp(-t*120) * (rand.random()*2-1)
        raw[start+k] += weight*a*body

# Ta  ta  Gol den: four distinct articulations, with a descending tonic arrival.
for at,note,weight in [(0.035,64,.55),(.223,67,.53),(.434,74,.68),(.669,72,.72)]:
    pluck(at,note,weight,.72)
# Very quiet tonic body, part of the final articulation rather than a fifth note.
pluck(.670,60,.205,.70,.38)
pluck(.671,67,.105,.63,.40)

# Short filtered reflections and a no-click tail.
original=raw[:]
for delay,gain in ((.043,.08),(.071,.061),(.114,.042),(.181,.024)):
    d=round(delay*RATE)
    for i in range(d,len(raw)):
        raw[i] += gain*(.6*original[i-d]+.4*original[max(0,i-d-1)])
for i in range(round(1.05*RATE),len(raw)):
    raw[i] *= .5*(1+math.cos(math.pi*(i/RATE-1.05)/(DURATION-1.05)))
gain = (10**(-2.2/20))/max(abs(x) for x in raw)
with wave.open(str(ROOT/'tata-golden-signature.wav'),'wb') as out:
    out.setparams((1,2,RATE,0,'NONE','not compressed'))
    out.writeframes(b''.join(struct.pack('<h',round(x*gain*32767)) for x in raw))
