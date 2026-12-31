import glob,os
import cv2,json
from ultralytics import YOLO
m=YOLO('yolo11n.pt')
for file in glob.glob('heroes/*.png'):
 im=cv2.imread(file)
 gray=cv2.equalizeHist(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY))
 faces=cv2.CascadeClassifier('anime.xml').detectMultiScale(gray,1.08,5,minSize=(75,75))
 r=m(im,imgsz=1280,verbose=False,conf=.24)[0]
 opts=[]
 for x,y,w,h in faces:
  opts.append((float(w)*2,'anime',list(map(int,[x,y,w,h]))))
 for b in r.boxes:
  name=m.names[int(b.cls.item())]
  if name in ('person','cat','dog'):
   x,y,a,d=map(int,b.xyxy[0].tolist())
   opts.append(((a-x)**.5*(d-y)**.5*b.conf.item(),name,[x,y,a-x,d-y]))
 _,label,box=max(opts,default=(0,'fallback',None))
 with open(file+'.json','w') as f:
  json.dump(dict(x=box[0]+box[2]/2 if box else None,label=label,opts=opts),f)
