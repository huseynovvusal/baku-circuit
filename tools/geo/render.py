import json,math,cairocffi as cairo,numpy as np
t=json.load(open('assets/tracks/baku/track.json'));P=np.array(t['pts'])
osm=json.load(open('tools/geo/baku-osm.geojson'))['features']
LAT0,LON0=t['lat0'],t['lon0'];KX=111320*math.cos(math.radians(LAT0));KY=110574
xy=lambda c:((c[0]-LON0)*KX,-(c[1]-LAT0)*KY)
x0,y0=P.min(0)-250;x1,y1=P.max(0)+250
S=1.0;W=int((x1-x0)*S);H=int((y1-y0)*S)
sf=cairo.ImageSurface(cairo.FORMAT_RGB24,W,H);c=cairo.Context(sf)
tr=lambda p:((p[0]-x0)*S,(p[1]-y0)*S)
c.set_source_rgb(.86,.82,.72);c.paint()
def poly(coords):
  for ring in coords:
    for k,p in enumerate(ring):
      q=tr(xy(p));(c.move_to if k==0 else c.line_to)(*q)
    c.close_path()
def fill(f,rgb):
  g=f['geometry']
  if g['type']=='Polygon':poly(g['coordinates'])
  elif g['type']=='MultiPolygon':[poly(pp) for pp in g['coordinates']]
  else:return
  c.set_source_rgb(*rgb);c.fill()
# sea: south of coastline -> approximate: paint below coastline later; use water polygons
for f in osm:
  p=f['properties']
  if p.get('natural')=='water':fill(f,(.36,.58,.72))
  elif p.get('leisure') in('park','garden') or p.get('natural')=='wood':fill(f,(.62,.74,.5))
def line(coords,w,rgb):
  for k,p in enumerate(coords):
    q=tr(xy(p));(c.move_to if k==0 else c.line_to)(*q)
  c.set_line_width(w);c.set_source_rgb(*rgb);c.stroke()
for f in osm:
  p=f['properties'];g=f['geometry']
  if 'highway' in p and g['type']=='LineString':
    w={'trunk':14,'primary':12,'secondary':9,'tertiary':7}.get(p['highway'],4 if p['highway'] in('residential','service') else 1.5)
    line(g['coordinates'],w,(.95,.93,.88))
  if p.get('natural')=='coastline':line(g['coordinates'],3,(.2,.4,.6))
for f in osm:
  p=f['properties']
  if 'building' in p:
    h=float(str(p.get('height','0')).split()[0] or 0) if str(p.get('height','0')).replace('.','',1).split()[0].isdigit() else 0
    if not h and str(p.get('building:levels','')).isdigit():h=int(p['building:levels'])*3.2
    v=max(.35,.75-min(h,60)/120)
    fill(f,(v*1.05,v*.95,v*.82))
for f in osm:
  p=f['properties'];g=f['geometry']
  if p.get('natural')=='tree' and g['type']=='Point':
    q=tr(xy(g['coordinates']));c.new_path();c.arc(q[0],q[1],3,0,7);c.set_source_rgb(.2,.45,.2);c.fill()
  if p.get('natural')=='tree_row':line(g['coordinates'],3,(.25,.5,.25))
# track
def path(pts,close=True):
  for k,p in enumerate(pts):q=tr(p);(c.move_to if k==0 else c.line_to)(*q)
  if close:c.close_path()
path(P);c.set_line_width(16);c.set_source_rgb(.1,.1,.12);c.stroke()
path(P);c.set_line_width(10);c.set_source_rgb(.35,.35,.38);c.stroke()
path(t['pit'],False);c.set_line_width(5);c.set_source_rgb(.95,.6,.1);c.stroke()
# start line
a=P[0];b=P[2];d=(b-a)/np.hypot(*(b-a));n=np.array([-d[1],d[0]])
c.move_to(*tr(a+n*12));c.line_to(*tr(a-n*12));c.set_line_width(5);c.set_source_rgb(1,1,1);c.stroke()
# direction arrows
for k in range(60,len(P),120):
  a=P[k];d=P[(k+2)%len(P)]-a;d/=np.hypot(*d);n=np.array([-d[1],d[0]])
  for s in(1,-1):pass
  tip=a+d*9;c.move_to(*tr(tip));c.line_to(*tr(a-d*4+n*5));c.line_to(*tr(a-d*4-n*5));c.close_path();c.set_source_rgb(1,.85,.2);c.fill()
# corners
pos=[340,676,1540,1760,2084,2152,2540,2728,2792,2844,2908,3300,3516,3748,4096,4300,4544,4696]
c.select_font_face('DejaVu Sans',0,1);c.set_font_size(22)
for i,m in enumerate(pos,1):
  q=tr(P[m//4]);c.new_path();c.arc(q[0],q[1],15,0,7);c.set_source_rgb(.85,.15,.1);c.fill()
  txt=str(i);e=c.text_extents(txt);c.move_to(q[0]-e[4]/2,q[1]+8);c.set_source_rgb(1,1,1);c.show_text(txt)
c.set_font_size(30);c.set_source_rgb(.1,.1,.1);c.move_to(30,50);c.show_text('Baku City Circuit  ·  OSM + bacinger re-trace  ·  %d m'%round(len(P)*4))
sf.write_to_png('docs/research/baku-track-preview.png')
from PIL import Image,ImageDraw
im=Image.open('docs/research/baku-track-preview.png').convert('RGB');ImageDraw.floodfill(im,(W-150,H-150),(92,148,184),thresh=8);im.save('docs/research/baku-track-preview.png');print(W,H)
