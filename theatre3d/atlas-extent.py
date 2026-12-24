"""Project only the outer edge of the mainland cells, for geographic context."""
import json,math
from pathlib import Path
import numpy as np
from scipy.interpolate import RBFInterpolator
from shapely.geometry import Polygon
from shapely.ops import unary_union
here=Path(__file__).resolve().parent
points=[p for p in json.loads((here/'atlas-places.json').read_text()) if p['hex'][0]!='M']
warp=RBFInterpolator(np.array([p['xy'] for p in points]),np.array([p['ll'] for p in points]))
cells=json.loads((here.parent/'vendor/cna/data/map/hexes.json').read_text())['hexes']
def hexagon(id):
    r,c=int(id[1:3]),int(id[3:])
    x=('ABCDE'.index(id[0])*33+c)*2+(r%2==0)
    y=(61-r)*3+4
    return Polygon([(x+u,y+v) for u,v in [(0,-2),(1,-1),(1,1),(0,2),(-1,1),(-1,-1)]])
shape=unary_union([hexagon(cell['id']) for cell in cells if cell['sheet']!='M'])
assert shape.geom_type=='Polygon'
xy=np.array(shape.exterior.coords)*[math.sqrt(3)/2,.5]
edge=Polygon(warp(xy)).simplify(.053)
assert edge.is_valid
print('Extent',edge.bounds,'vertices',len(edge.exterior.coords))
(here/'atlas-extent.json').write_text(json.dumps(np.array(edge.exterior.coords).round(5).tolist()))
