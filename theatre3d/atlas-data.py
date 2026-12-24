"""Acquire GIS data once for the optional atlas rebuild. The game runs offline."""
import io, zipfile, base64, sys, hashlib, json, math, requests, concurrent.futures
from pathlib import Path
here=Path(__file__).resolve().parent
cache=here/'.gis'
cache.mkdir(exist_ok=True)
sys.path.append(str(cache))
import numpy as np, shapefile, rasterio
from shapely.geometry import shape,box,mapping
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from scipy.ndimage import map_coordinates, distance_transform_edt
from scipy.interpolate import RBFInterpolator
manifest={}
def get(url):
    path=cache/url.split('amazonaws.com/')[1].replace('/','_')
    if not path.exists():
        for i in range(3):
            try:
                res=requests.get(url,timeout=35)
                res.raise_for_status()
                path.write_bytes(res.content)
                break
            except requests.RequestException:
                if i==2:raise
    manifest[url]=hashlib.sha256(path.read_bytes()).hexdigest()
    return path

def vectors(name,category='physical'):
    with zipfile.ZipFile(get('https://naturalearth.s3.amazonaws.com/10m_'+category+'/ne_10m_'+name+'.zip')) as z:
        return shapefile.Reader(**{k:io.BytesIO(z.read('ne_10m_'+name+'.'+k)) for k in ['dbf','shp','shx']})
bounds=(13,28,34,37)
clip=box(*bounds)
W,H=3840,1952
def terrain():
    tiles=256
    def Y(lat):return (1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)*.5*tiles
    xx=(np.linspace(13,34,W,endpoint=False)+10.5/W+180)*tiles/360
    yy=Y(np.linspace(37,28,H,endpoint=False)-4.5/H)
    x0,x1=int(xx.min()-.01),int(xx.max()+.01)
    y0,y1=int(yy.min()-.01),int(yy.max()+.01)
    h=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),dtype='float32')
    def load(xy):
        x,y=xy
        f=get(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/8/{x}/{y}.png')
        with rasterio.open(f) as ds:r,g,b=ds.read([1,2,3]).astype('float32')
        i,j=(y-y0)*256,(x-x0)*256
        h[i:i+256,j:j+256]=r*256+g+b/256-32768
    jobs=[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]
    with concurrent.futures.ThreadPoolExecutor(7) as t:
        list(t.map(load,jobs))
    print(len(jobs),'terrain tiles')
    return map_coordinates(h,np.meshgrid((yy-y0)*256-.5,(xx-x0)*256-.5,indexing='ij'),order=1)
def mask(name):
    geoms=[]
    with vectors(name) as v:
        for a in v.iterShapes(bbox=bounds):
            g=shape(a.__geo_interface__)
            if not g.is_valid:g=g.buffer(0)
            g=g.intersection(clip)
            if not g.is_empty:geoms.append(mapping(g))
    return rasterize(geoms,out_shape=(H,W),transform=from_bounds(*bounds,W,H),dtype='uint8')
def center(h):
    r,c=int(h[1:3]),int(h[3:])
    return [(('ABCDE'.index(h[0])*33 if h[0]!='M' else 1)+c+.5*(r%2==0))*3**.5,((61 if h[0]!='M' else 18)-r)*1.5+2]
# Published Natural Earth point names matched to the game's labels.
matches=[
 ('A4827','Banghazi','Benghazi'),('B5925','Darnah','Derna'),('C4807','Tubruq','Tobruk'),
 ('C4021','Salum','Sollum'),('D3714','Matruh','Mersa Matruh'),('E3613','Alexandria','Alexandria'),
 ('E1730','Cairo','Cairo'),('C0127','Siwa','Siwa'),('A1816','El Agheila','El Agheila'),
 ('M0805','Valletta','Valletta'),('A2629','Ajdabiya','Agedabia'),('C1014','Al Jaghbub','Giarabub'),
 ('E4019','Rashid','Rosetta')]
def prepare():
    with vectors('populated_places','cultural') as v:
        coords={r.record['NAME']:[round(k,5) for k in r.shape.points[0]] for r in v.iterShapeRecords(fields=['NAME'],bbox=bounds)}
    places=[dict(hex=h,name=label,xy=center(h),ll=coords[key],source=key) for h,key,label in matches]
    (here/'atlas-places.json').write_text(json.dumps(places,indent=1))
    a=terrain()
    land=mask('land')*(1-mask('lakes'))
    rivers=mask('rivers_lake_centerlines')
    print(a.min(),a.max(),land.mean(),rivers.sum(),flush=True)
    def write(name,arr):arr.tofile(cache/(name+'.bin'))
    write('ground',np.rint(a).astype('<i2'))
    write('water',land+rivers*2)
    # Use a thin plate spline for a decorative relief layer only. Extend the
    # nearest dry sample at misaligned coasts. Malta is a separate inset.
    links=[p for p in places if p['hex'][0]!='M']
    warp=RBFInterpolator(np.array([p['xy'] for p in links]),np.array([p['ll'] for p in links]))
    ix=distance_transform_edt(land==0,return_distances=False,return_indices=True)
    dry=a[tuple(ix)].clip(-150,950)
    def project(scale):
        z,x=np.mgrid[0:108*scale,0:300*scale]/scale
        yy,xx=np.mgrid[0:110,0:303]
        proj=warp(np.c_[xx.ravel(),yy.ravel()]).reshape(110,303,2)
        lon,lat=[map_coordinates(g,[z,x],order=1) for g in proj.transpose(2,0,1)]
        h=map_coordinates(dry,[(37-lat)*H/9-.5,(lon-13)*W/21-.5],order=1,mode='nearest')
        h[(z<30)&(x<20)]=0
        return h
    write('warped',np.rint(project(10)).astype('<i2'))
    low=np.rint((project(4)[:384,:1168]+160)/5).clip(0,255).astype('uint8')
    (here/'elevation.js').write_text('// Regional elevation in 5 m steps, terrain inputs in atlas-sources.json\nexport default "'+base64.b64encode(low.tobytes()).decode()+'"\n')
    (here/'atlas-sources.json').write_text(json.dumps(manifest,indent=1,sort_keys=True))
if __name__=='__main__':prepare()
