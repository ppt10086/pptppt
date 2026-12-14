"""Assemble editable native slides. Python 3.9+, standard library only."""
import argparse, hashlib, json, os, re, subprocess
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape
from xml.parsers.expat import ParserCreate

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
P="http://schemas.openxmlformats.org/presentationml/2006/main"
A="http://schemas.openxmlformats.org/drawingml/2006/main"
def require(test,message):
    if not test: raise ValueError(message)

def replace_text(buf, rows):
    if not rows: return buf
    # Byte ranges keep all namespace prefixes, transitions, timing and relationships intact.
    parser=ParserCreate(namespace_separator='|')
    objects={}
    shape=None
    start=None
    def enter(tag,attrs):
        nonlocal shape,start
        if tag==P+'|sp': shape=[]
        if shape is None:return
        if tag==P+'|cNvPr': objects[attrs['id']]=shape
        if tag==A+'|p':shape.append([])
        if tag==A+'|t' and shape:
            j=parser.CurrentByteIndex
            start=buf.index(b'>',j)+1
            if buf[start-2:start]==b'/>':start=None
    def leave(tag):
        nonlocal shape,start
        if tag==P+'|sp':shape=None
        if tag==A+'|t' and start is not None:
            shape[-1].append((start,parser.CurrentByteIndex))
            start=None
    parser.StartElementHandler=enter
    parser.EndElementHandler=leave
    parser.Parse(buf,True)
    ranges=[]
    for row in rows:
        ps=objects[row['shape']]
        new,old=row['replacement'],row['original']
        require(isinstance(new,list) and len(new)==len(ps)==len(old),'Keep paragraph count: '+row['name'])
        for spans,text,before in zip(ps,new,old):
            require(isinstance(text,str) and len(text)<16384,'Text must be a string')
            if text==before:continue
            require(spans and not re.search(r'[\x00-\x1f]',text),'Use one paragraph per entry: '+row['name'])
            for j,(a,b) in enumerate(spans):
                length=len(ET.fromstring(b'<t>'+buf[a:b]+b'</t>').text or '') if j+1<len(spans) else len(text)
                ranges.append((a,b,escape(text[:length]).encode()))
                text=text[length:]
    for a,b,text in sorted(ranges,reverse=True):buf=buf[:a]+text+buf[b:]
    ET.fromstring(buf)
    return buf

def reorder(data,order):
    if order==list(range(1,len(order)+1)):return data
    tags=list(re.finditer(rb'<(?:\w+:)?sldId\s[^>]*?/>',data))
    require(len(tags)==len(order) and sorted(order)==list(range(1,len(tags)+1)),'Check slide IDs')
    for match,num in reversed(list(zip(tags,order))):
        data=data[:match.start()]+tags[num-1].group()+data[match.end():]
    ET.fromstring(data)
    return data

def transfer_morph(pages,patches):
    # A Morph belongs to the incoming boundary. If the title slide moves,
    # preserve the original positional transitions and holds in a pure Morph run.
    if not pages or pages[0]['source']==1:return
    source=sorted(pages,key=lambda p:p['source'])
    slots=[]
    for i,p in enumerate(source):
        data=patches[p['part']]
        if b'<p:timing' in data:return
        tag=rb'<mc:AlternateContent\b[^>]*>(?:(?!</mc:AlternateContent>).)*?<p159:morph\b.*?</mc:AlternateContent>' if i else rb'<p:transition\b[^>]*/>'
        match=re.search(tag,data,re.S)
        if not match:return
        slots.append(match.group())
    updated={}
    for i,p in enumerate(pages):
        part=p['part']
        data=patches[part].replace(slots[p['source']-1],slots[i],1)
        try: ET.fromstring(data)
        except ET.ParseError:return
        updated[part]=data
    patches.update(updated)
    print('Preserved positional Morph sequence')

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('--join',action='store_true')
    args=cli.parse_args()
    plan=json.loads((HERE/'PLAN.json').read_text(encoding='utf-8-sig'))
    edits=json.loads((HERE/'CONTENT.json').read_text(encoding='utf-8-sig'))
    dest=ROOT/'assembled'
    require(not dest.exists(),'Save the previous assembled folder under a different name first.')
    decks=[]
    changes={}
    for row in edits:
        if row['replacement'] is None:continue
        key=(row['instance'],row['page'])
        changes.setdefault(key,[]).append(row)
    for u in plan['units']:
        if not u.get('deck'):
            print('Manual reconstruction required',u['id']);continue
        src=(ROOT/u['deck']).resolve()
        require(src.is_relative_to((ROOT/'exhibits').resolve()) and src.suffix=='.pptx','Unexpected deck path')
        require(hashlib.sha256(src.read_bytes()).hexdigest()==u['sha256'],'Source deck hash mismatch')
        pages=u['pages']
        with ZipFile(src) as original:
            ppt=original.read('ppt/presentation.xml')
            require(len(ET.fromstring(ppt).find('{*}sldIdLst'))==len(pages),'Slide count mismatch')
            patches={'ppt/presentation.xml':reorder(ppt,[p['source'] for p in pages])}
            for p in pages:
                part=p['part']
                patches[part]=replace_text(original.read(part),changes.pop((u['instance'],p['source']),[]))
        transfer_morph(pages,patches)
        decks.append((src,patches))
    require(not changes,'Unmatched replacement')
    if not decks:return
    dest.mkdir()
    for i,(src,patches) in enumerate(decks,1):
        f=dest/f'{i:03}.pptx'
        with ZipFile(src) as origin,ZipFile(f,'x') as out:
            for obj in origin.infolist():
                out.writestr(obj,patches[obj.filename] if obj.filename in patches else origin.read(obj))
        with ZipFile(f) as z:require(z.testzip() is None,'Bad ZIP')
        print(f)
    if args.join:
        require(os.name=='nt','Joining needs Windows and desktop PowerPoint')
        subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-File',str(HERE/'join.ps1')],check=True)
if __name__=='__main__':main()
