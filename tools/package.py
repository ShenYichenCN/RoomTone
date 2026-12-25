"""Package an already tested Windows build, leaving existing releases intact."""
from pathlib import Path
import hashlib, zipfile, sys, shutil, re
root = Path(__file__).resolve().parents[1]
name = 'RoomTone-Windows-x64-2026.12.26'
web = 'https://github.com/pigeon633/RoomTone/blob/v2026.12.26/'
def sha(f):
    return hashlib.sha256(f.read_bytes()).hexdigest()
def copy(folder, source, dest=None):
    target = folder/(dest or source.name)
    target.parent.mkdir(exist_ok=True, parents=True)
    shutil.copyfile(source,target)
    if sha(source) != sha(target):
        raise ValueError(source)
def package(output, build):
    base = output/name
    archive = output/(name+'.zip')
    if archive.exists() or base.exists():
        raise FileExistsError(name)
    base.mkdir(parents=True)
    files = ['RoomTone.exe','RoomTone-Browser.exe','roomtone-engine.exe',
        'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll',
        'WebView2Loader.dll','WebView2-LICENSE.txt','components.sha256','LICENSE',
        'NOTICE.txt','THIRD_PARTY.md','COPYRIGHT-library.html']
    for file in files:
        copy(base,build/'Windows'/file,'Windows/'+file)
    for line in (base/'Windows/components.sha256').read_text('ascii').splitlines():
        value, filename = line.split('  ')
        if filename not in files or sha(base/'Windows'/filename) != value.lower():
            raise ValueError(filename)
    for item in ('roomtone_acoustic.dll','roomtone_acoustic.dll.lib'):
        copy(base,build/'cargo/release'/item,'SDK/'+item)
    copy(base,root/'Engine/Source/compat/roomtone_acoustic_v1.h','SDK/roomtone_acoustic_v1.h')
    for directory, glob in [('Examples','*.rtp'),('Exchange','*')]:
        for file in (root/'Studio'/directory).glob(glob):
            if file.is_file():
                copy(base,file,directory+'/'+file.name)
    for file in ('catalog.json','dependencies.json'):
        copy(base,root/'data'/file,'data/'+file)
    for item in ('USER_GUIDE','EXCHANGE'):
        text = (root/'docs'/(item+'.md')).read_text('utf8').replace('../Studio/Exchange/','Exchange/')
        (base/(item+'.md')).write_text(text,'utf8',newline='\n')
    terms = base/'Windows/THIRD_PARTY.md'
    text = re.sub(r'\]\(((?:Studio|evidence)/[^)]+)\)',lambda m: ']('+web+m[1]+')',terms.read_text('utf8'))
    terms.write_text(text.replace('](data/','](../data/'),'utf8',newline='\n')
    (base/'START.md').write_text((root/'tools/START.md').read_text('utf8').replace('../LICENSE','Windows/LICENSE'),'utf8',newline='\n')
    manifest = base/'SHA256SUMS.txt'
    manifest.write_text(''.join(sha(p)+'  '+p.relative_to(base).as_posix()+'\n'
        for p in sorted(base.rglob('*')) if p.is_file()),'utf8',newline='\n')
    with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for p in sorted(base.rglob('*')):
            if p.is_file():
                z.write(p,p.relative_to(output).as_posix())
    with zipfile.ZipFile(archive) as z:
        for p in z.namelist():
            if z.read(p) != (output/p).read_bytes():
                raise ValueError(p)
        print(len(z.namelist()),'members verified')
    print(sha(archive),archive.name)
if __name__ == '__main__':
    package(Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'build/packages',
            Path(sys.argv[2]).resolve() if len(sys.argv)>2 else root/'build')
