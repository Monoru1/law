"""Filmed take -> colour on the left, cut-out on the right, in one mp4 that plays everywhere.

usage: prepare_take.py take.mp4 character.webp out.mp4 [first last]

Needs tools/models/rvm.onnx (Robust Video Matting, rvm_mobilenetv3_fp32.onnx).
The table under the hands comes from the portrait: it never moves.
"""
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

src,base,out,*r=sys.argv[1:]; first,last=(float(r[0]),float(r[1])) if r else (0,99)
S=ort.SessionOptions(); S.intra_op_num_threads=2
s=ort.InferenceSession(Path(__file__).parent / 'models/rvm.onnx',S,providers=['CPUExecutionProvider'])
W,H=816,1088
b=cv2.resize(cv2.imread(base,-1),(W,H),interpolation=cv2.INTER_AREA); ba=b[...,3]
table=np.clip((np.arange(H)[:,None]-H*1150/1448)/(H*24/1448),0,1).astype(np.float32)
p=subprocess.Popen(f'ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s {W*2}x{H} -r 25 -i - -c:v libx264 -crf 20 -preset slow -pix_fmt yuv420p -movflags +faststart {out}'.split(),stdin=subprocess.PIPE)
c=cv2.VideoCapture(src); rec=[np.zeros((1,1,1,1),np.float32)]*4; n=0
while True:
    ok,f=c.read()
    if not ok: break
    t=n/25; n+=1
    f=cv2.cvtColor(cv2.resize(f,(W,H),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2RGB)
    x=f.astype(np.float32).transpose(2,0,1)[None]/255
    for _ in range(6 if n==1 else 1):
        fg,a,*rec=s.run(None,{'src':x,'r1i':rec[0],'r2i':rec[1],'r3i':rec[2],'r4i':rec[3],'downsample_ratio':np.array([.4],np.float32)})
    if not first<=t<=last: continue
    al=np.clip((a[0,0]-.06)/.88,0,1); al=al*(1-table)+ba/255*table
    m=(al*255).astype(np.uint8)
    p.stdin.write(np.hstack([f,cv2.merge([m,m,m])]).tobytes())
p.stdin.close(); p.wait(); print(out,n)
