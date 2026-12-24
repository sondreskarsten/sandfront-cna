"""Extend the exact original distribution, without replacing any game files."""
from pathlib import Path
import hashlib,zipfile
base=Path(__file__).resolve().parents[1]
def sha(b):return hashlib.sha256(b).hexdigest()
original=base/'Sandfront.zip'
out=base/'Sandfront-3D.zip'
assert sha(original.read_bytes())=='a30d6af31ade183b78d163b178838b33862766ff133c3eb4d34ec5e66e5c62d1'
files=[base/f for f in ['Sandfront-3D.html','Sandfront-Atlas.html','audit.html','audit.csv','server-3d.mjs']]
files.extend(p for p in (base/'theatre3d').iterdir() if p.is_file() and p.stem not in {'tile-inventory','world-before','units-diagnose'} and p.suffix in ('.py','.mjs','.js','.md','.css','.png','.json','.html'))
files.extend(p for p in (base/'audit').rglob('*') if p.is_file() and (p.name=='LICENSE' or p.suffix in ('.py','.mjs','.rs','.md','.json','.log','.png','.html')))
files.extend(sorted((base/'theatre3d'/'rounds').glob('*.json')))
files.extend(sorted((base/'theatre3d'/'rounds').glob('*.preview.png')))
for suffix in ['.council.md','.zoom.png','.board.png','.phone.png']:
    files.extend(sorted((base/'theatre3d'/'rounds').glob('0[89]'+suffix)))
prefix='Sandfront/'
with zipfile.ZipFile(original) as old,zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as package:
    for name in old.namelist():
        assert name.startswith(prefix)
        data=old.read(name)
        assert (base/name[len(prefix):]).read_bytes()==data,name
        package.writestr(name,data)
    for path in sorted(files):
        name=prefix+path.relative_to(base).as_posix()
        assert name not in package.namelist()
        package.write(path,name)
with zipfile.ZipFile(out) as package,zipfile.ZipFile(original) as old:
    assert package.testzip() is None
    assert all(package.read(name)==old.read(name) for name in old.namelist())
    print('Original files unchanged',len(old.namelist()),'total',len(package.namelist()))
    assert not any('/node_modules/' in n or 'captions.' in n for n in package.namelist())
print('SHA256',sha(out.read_bytes()),'bytes',out.stat().st_size)
