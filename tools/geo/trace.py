import json,math,sys
import numpy as np
osm=json.load(open(sys.argv[1]))['features']
trk=json.load(open(sys.argv[2]))['features'][0]['geometry']['coordinates']
LAT0=40.369;LON0=49.843
KX=111320*math.cos(math.radians(LAT0));KY=110574
def xy(c):return ((c[0]-LON0)*KX,-(c[1]-LAT0)*KY)
DRIVE={'primary','trunk','secondary','tertiary','residential','service','raceway','primary_link','trunk_link','secondary_link','living_street','pedestrian','unclassified'}
segs=[]
for f in osm:
  p=f['properties'];g=f['geometry']
  if p.get('highway') in DRIVE and g['type']=='LineString' and p.get('name')!='Pit Lane':
    pts=[xy(c) for c in g['coordinates']]
    for a,b in zip(pts,pts[1:]):segs.append((a,b,p.get('name') or p.get('name:en') or p['highway']))
A=np.array([s[0] for s in segs]);B=np.array([s[1] for s in segs])
T=np.array([xy(c) for c in trk])
if np.hypot(*(T[0]-T[-1]))>1:T=np.vstack([T,T[:1]])
# densify every 4 m
dense=[]
for a,b in zip(T,T[1:]):
  n=max(1,int(np.hypot(*(b-a))/4))
  for k in range(n):dense.append(a+(b-a)*k/n)
P=np.array(dense)
def snap(p):
  AB=B-A;t=np.clip(((p-A)*AB).sum(1)/np.maximum((AB*AB).sum(1),1e-9),0,1)
  Q=A+AB*t[:,None];d=np.hypot(*(Q-p).T);i=d.argmin();return Q[i],d[i],segs[i][2]
S=[];names=[];dd=[]
for p in P:
  q,d,nm=snap(p)
  S.append(q if d<30 else p);names.append(nm if d<30 else '?');dd.append(d)
S=np.array(S)
# smooth (circular)
for _ in range(6):S=(np.roll(S,1,0)+2*S+np.roll(S,-1,0))/4
# resample to 4m
seg=np.hypot(*np.diff(np.vstack([S,S[:1]]),axis=0).T);L=seg.sum()
cum=np.concatenate([[0],np.cumsum(seg)])
SS=np.vstack([S,S[:1]])
n=int(L/4);u=np.linspace(0,L,n,endpoint=False)
R=np.c_[np.interp(u,cum,SS[:,0]),np.interp(u,cum,SS[:,1])]
idx=np.searchsorted(cum,u,side='right')-1
nm=[names[min(i,len(names)-1)] for i in idx]
print('length m',round(L),'snapped share',round(np.mean(np.array(dd)<30),2),'mean dev',round(float(np.median(dd)),1))
json.dump({'pts':R.round(2).tolist(),'names':nm,'lat0':LAT0,'lon0':LON0},open('assets/tracks/baku/track.json','w'))
