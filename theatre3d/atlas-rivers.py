"""Clip reference rivers from the same Natural Earth archive as atlas-data.py."""
from pathlib import Path
import sys,json,io,zipfile
here=Path(__file__).resolve().parent
sys.path.append(str(here/'.gis'))
import shapefile
from shapely.geometry import shape,box
data=[]
name='ne_10m_rivers_lake_centerlines'
with zipfile.ZipFile(here/'.gis'/('10m_physical_'+name+'.zip')) as z:
    source=shapefile.Reader(**{k:io.BytesIO(z.read(name+'.'+k)) for k in ['dbf','shp','shx']})
    bounds=(13,28,34,37)
    for record in source.iterShapeRecords(bbox=bounds,fields=['name']):
        label=record.record['name']
        if label not in ['Nile','Suez Canal','Rosetta Branch','Damietta Branch','Ismailiya Canal']:continue
        g=shape(record.shape.__geo_interface__).intersection(box(*bounds)).simplify(.002)
        for line in getattr(g,'geoms',[g]):
            data.append([label,[[round(x,5),round(y,5)] for x,y in line.coords]])
(here/'atlas-rivers.json').write_text(json.dumps(data,separators=(',',':')))
