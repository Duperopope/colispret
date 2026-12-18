"""Extract and outline the original Tata Golden van with its authentic markings."""
import argparse,subprocess
from pathlib import Path
from PIL import Image,ImageDraw
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('work',type=Path)
opts=parser.parse_args()
opts.work.mkdir(parents=True,exist_ok=True)
root=Path(__file__).resolve().parents[2]
frame=opts.work/'original-truck-frame.png'
subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-ss','19.45','-i',
                str(root/'public/presentation-colispret.mp4'),'-frames:v','1',str(frame)],check=True)
crop=(785,314,1145,482)
image=Image.open(frame).convert('RGBA').crop(crop)
s=4
alpha=Image.new('L',(s*image.width,s*image.height),0)
draw=ImageDraw.Draw(alpha)
def coords(geom):
 return tuple((v-crop[n%2])*s for n,v in enumerate(geom))
draw.rounded_rectangle(coords((788.5,317.25,1014.5,444)),radius=10*s,fill=255)
draw.polygon([coords(point) for point in [(788.5,424),(1013,424),(1016,345),(1099.5,345),
 (1141.8,413),(1141.8,448.9),(789,448.9)]],fill=255)
draw.ellipse(coords((805.5,411.7,874.2,479)),fill=255)
draw.ellipse(coords((1037.9,411.7,1106.4,479)),fill=255)
image.putalpha(alpha.resize(image.size,Image.Resampling.LANCZOS))
image.save(opts.work/'original-truck.png',optimize=True)
frame.unlink()
