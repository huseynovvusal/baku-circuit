import json,math,numpy as np
t=json.load(open('assets/tracks/baku/track.json'));P=np.array(t['pts']);nm=t['names']
osm=json.load(open('tools/geo/baku-osm.geojson'))['features']
LAT0,LON0=t['lat0'],t['lon0'];KX=111320*math.cos(math.radians(LAT0));KY=110574
xy=lambda c:((c[0]-LON0)*KX,-(c[1]-LAT0)*KY)
pit=[f for f in osm if f['properties'].get('name')=='Pit Lane'][0]
pp=np.array([xy(c) for c in pit['geometry']['coordinates']])
# orient: pit lane direction must match track direction
mid=pp[len(pp)//2];i=np.hypot(*(P-mid).T).argmin()
d_tr=P[(i+3)%len(P)]-P[i];d_pit=pp[len(pp)//2+1]-pp[len(pp)//2-1]
if np.dot(d_tr,d_pit)<0:P=P[::-1];nm=nm[::-1];i=len(P)-1-i
P=np.roll(P,-i,0);nm=nm[i:]+nm[:i]
area=0.5*np.sum(P[:,0]*np.roll(P[:,1],-1)-np.roll(P[:,0],-1)*P[:,1])
print('signed area (y-down, >0 = clockwise on screen):',round(area))
h=np.unwrap(np.arctan2(*(np.roll(P,-2,0)-np.roll(P,2,0)).T[::-1]))
dh=np.gradient(h)  # per 4 m
k=np.convolve(np.r_[dh[-6:],dh,dh[:6]],np.ones(7)/7,'same')[6:-6]
# find corners: contiguous runs where |k| > thr
thr=math.radians(1.2)
on=np.abs(k)>thr;runs=[];j=0;n=len(P)
while j<n:
  if on[j]:
    s=j
    while j<n and on[j] and np.sign(k[j])==np.sign(k[s]):j+=1
    ang=math.degrees(h[min(j,n-1)]-h[s]);runs.append((s,j,ang))
  else:j+=1
runs=[r for r in runs if abs(r[2])>20]
for c,(s,e,a) in enumerate(runs,1):
  m=(s+e)//2;print(f'T{c:2d} at {m*4:5d} m  {"L" if a<0 else "R"} {abs(a):5.0f}°  {nm[m]}')
json.dump({'pts':P.round(2).tolist(),'names':nm,'lat0':LAT0,'lon0':LON0,'corners':[[int((s+e)//2),'L' if a<0 else 'R',round(abs(a))] for s,e,a in runs],'pit':pp.round(2).tolist()},open('assets/tracks/baku/track.json','w'))
