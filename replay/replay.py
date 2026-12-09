"""Render the original exhibit deterministically and compare independent candidate frames."""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
W, H = 1280, 720

def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def samples(duration, cues, step):
    points = {0: {"first"}, duration: {"last"}}
    def put(ms, label):
        if math.isfinite(ms) and -1e-6 <= ms <= duration + 1e-6:
            points.setdefault(min(duration,max(0,round(ms,3))), set()).add(label)
    for part in (1, 2, 3):
        put(duration * part / 4, f"quarter-{part}")
    for i, cue in enumerate(sorted(set(cues)), 1):
        for delta, side in ((-1,"before"),(0,"at"),(1,"after")):
            put(cue + delta, f"renderer-cue-{i}-{side}")
    if step:
        if math.ceil(duration / step) > 12000:
            raise ValueError("Too many frames; increase --step-ms")
        for i in range(1,math.ceil(duration / step)):
            put(i * step, "dense")
    return [(ms, sorted(labels)) for ms, labels in sorted(points.items())]

SNAPSHOT = """stage=>{
 const box=stage.getBoundingClientRect(), out=[];
 const props=['transform','transform-origin','opacity','clip-path','mask','filter','display',
 'visibility','backdrop-filter','background','fill','stroke','font-family','font-size','font-weight',
 'font-style','letter-spacing','line-height','text-anchor','object-fit','mix-blend-mode'];
 const round=v=>+v.toFixed(4);
 const bits=el=>{
  const r=el.getBoundingClientRect(), cs=getComputedStyle(el);
  const clean=v=>v.length>600&&v.includes('data:')?'[embedded asset; see manifest]':v;
  const attrs=Object.fromEntries([...el.attributes].filter(a=>!['style','src','href','xlink:href'].includes(a.name)).map(a=>[a.name,a.value]));
  const matrix=el.getScreenCTM?.();
  const geometry=matrix?[matrix.a,matrix.b,matrix.c,matrix.d,matrix.e-box.x,matrix.f-box.y].map(round):null;
  const text=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.data).join('');
  const local=el instanceof SVGGraphicsElement?(()=>{try{const b=el.getBBox();return [b.x,b.y,b.width,b.height].map(round)}catch{return null}})():null;
  return {tag:el.localName,attrs,styles:Object.fromEntries(props.map(p=>[p,clean(cs.getPropertyValue(p))])),bounds:[r.x-box.x,r.y-box.y,r.width,r.height].map(round),localBounds:local,svgToStage:geometry,...(text.trim()?{text}:{}),...(el.localName==='img'?{image:[el.naturalWidth,el.naturalHeight]}:{})};
 };
 function walk(el,id,parent){
  out.push({id,parent,painterOrder:out.length,...bits(el)});
  [...el.children].forEach((e,i)=>walk(e,id+'.'+i,id));
 }
 walk(stage,'0',null);
 return out;
}"""

def capture(args):
    from playwright.sync_api import sync_playwright
    setup = read(ROOT / "REPLAY.json")
    ref = ROOT / "REFERENCE.html"
    contract = ROOT / "REPLAY.json"
    all_items = setup["exhibits"]
    items = [i for i in all_items if args.exhibit is None or i["exhibit"] in args.exhibit]
    if not items or args.exhibit and len(items) != len(set(args.exhibit)):
        raise ValueError("Unknown --exhibit; read REPLAY.json")
    if args.step_ms is not None and (not math.isfinite(args.step_ms) or args.step_ms <= 0):
        raise ValueError("--step-ms must be positive")
    folder = args.out.resolve()
    if folder.exists() and (not folder.is_dir() or any(folder.iterdir())):
        raise ValueError("Capture output folder is not empty. Keep it or supply a fresh --out.")
    report = {"schema":1,"referenceSha256":sha(ref),"contractSha256":sha(contract),"viewport":[W,H],"dpr":1,"timeUnit":"ms","requestedExhibits":[i["exhibit"] for i in items],"exhibits":[]}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True, args=["--disable-background-networking","--disable-component-update"])
        report.update({"browser":args.channel or "playwright-chromium","browserVersion":browser.version,"platform":sys.platform})
        page = browser.new_page(viewport={"width":W,"height":H}, device_scale_factor=1, offline=True, reduced_motion="no-preference")
        errors, network = [], []
        page.on("pageerror", lambda error:errors.append(str(error)))
        page.on("request", lambda request: network.append(request.url) if request.url.startswith(("http:","https:")) else None)
        page.goto(ref.as_uri())
        page.add_style_tag(content="body>header,aside,.stage-caption,.controls,.em-controls,#motion-description{display:none!important}main,main>.visual,#motion,.exhibit-motion,.em-stage{margin:0!important;padding:0!important;width:1280px!important;max-width:none!important;display:block!important}.em-stage{height:720px!important}")
        page.wait_for_function("window.MuseumReplay && typeof window.MuseumReplay.sample==='function'")
        stage = page.locator("#motion .em-stage")
        for item in items:
            ix = item["exhibit"]
            state = page.evaluate("ix=>MuseumReplay.sample(ix,0)",ix)
            duration = state["durationMs"]
            section = {"exhibit":ix, "id":item["id"], "durationMs":duration, "renderer":state["kind"], "frames":[]}
            for ms, labels in samples(duration, state["cues"], args.step_ms):
                shot = f"exhibit-{ix:02d}/t-{round(ms*1000):09d}us.png"
                data = shot.replace(".png", ".json")
                file = folder / shot
                file.parent.mkdir(parents=True, exist_ok=True)
                state = page.evaluate("([ix,ms])=>MuseumReplay.sample(ix,ms)",[ix,ms])
                if state["durationMs"] != duration or state["elapsedMs"] != ms:
                    raise RuntimeError("Renderer returned a mismatched timeline")
                stage.screenshot(path=str(file),animations="disabled",scale="css")
                layers = stage.evaluate(SNAPSHOT)
                write(folder / data, {"exhibit":ix,**state,"layers":layers})
                section["frames"].append({"timeMs":ms,"labels":labels,"png":shot,"geometry":data,"sha256":sha(file)})
            report["exhibits"].append(section)
            print(f"{ix:02d} {item['id']}: {len(section['frames'])} samples / {duration} ms / {state['kind']}",flush=True)
        if network or errors:
            raise RuntimeError(f"Offline reference attempted network or raised JS errors ({len(network)}/{len(errors)})")
        browser.close()
    write(folder / "report.json", report)
    return 0

def compare(args):
    from PIL import Image, ImageChops
    source = args.reference.resolve()
    candidate = args.candidate.resolve()
    out = args.out.resolve()
    if len({source,candidate,out})!=3 or any(a in b.parents for a in (source,candidate,out) for b in (source,candidate,out) if a!=b):
        raise ValueError("Reference, candidate and comparison folders must be separate")
    report = read(source / "report.json")
    if report["referenceSha256"] != sha(ROOT / "REFERENCE.html") or report["contractSha256"] != sha(ROOT / "REPLAY.json"):
        raise ValueError("Reference report was generated from a different ZIP")
    if out.exists() and (not out.is_dir() or any(out.iterdir())):
        raise ValueError("Comparison output folder is not empty; pass a fresh --out")
    expected = [i["exhibit"] for i in read(ROOT/"REPLAY.json")["exhibits"]]
    scope_complete = report["requestedExhibits"] == expected and [e["exhibit"] for e in report["exhibits"]] == expected
    result = {"schema":1, "scopeComplete":scope_complete,"mode":"exact RGB","warning":"Not proof of PPTX origin or editability. Record independent capture and slideshow evidence.","frames":[]}
    for e in report["exhibits"]:
        for frame in e["frames"]:
            rel = Path(frame["png"])
            if rel.is_absolute() or ".." in rel.parts:
                raise ValueError("Invalid capture report path")
            truth, actual = source / rel, candidate / rel
            if sha(truth) != frame["sha256"]:
                raise ValueError(f"Reference frame altered: {rel}")
            row = {"exhibit":e["exhibit"],"timeMs":frame["timeMs"],"png":frame["png"]}
            if not actual.is_file():
                row["status"] = "missing"
            else:
                with Image.open(truth) as a, Image.open(actual) as b:
                    if list(a.size)!=report["viewport"] or a.size!=b.size:
                        row.update(status="wrong-size",actual=list(b.size),expected=report["viewport"])
                    else:
                        diff = ImageChops.difference(a.convert("RGB"), b.convert("RGB"))
                        r,g,b_ = diff.split()
                        maximum = ImageChops.lighter(ImageChops.lighter(r,g),b_)
                        changed = W*H-maximum.histogram()[0]
                        row.update(status="different" if changed else "pass", changedPixels=changed, box=maximum.getbbox())
                        if changed:
                            target=(out / rel).with_suffix(".diff.png")
                            target.parent.mkdir(parents=True,exist_ok=True)
                            maximum.point(lambda p:min(p*4,255)).save(target)
                            row["diff"] = target.relative_to(out).as_posix()
            result["frames"].append(row)
    result["samplePass"]=bool(result["frames"]) and all(r["status"]=="pass" for r in result["frames"])
    result["completePass"]=result["samplePass"] and scope_complete
    write(out/"report.json",result)
    bad=sum(r["status"]!="pass" for r in result["frames"])
    print(f"{len(result['frames'])} frames: {bad} failed; full exhibit scope: {scope_complete}")
    return 0 if result["completePass"] else 1

def main():
    p=argparse.ArgumentParser(description=__doc__)
    commands=p.add_subparsers(dest="command",required=True)
    a=commands.add_parser("capture")
    a.add_argument("--exhibit", type=int, action="append", help="1-based export order; repeat to filter")
    a.add_argument("--channel",choices=("msedge","chrome"))
    a.add_argument("--step-ms", type=float)
    a.add_argument("--out", type=Path,default=ROOT/"reference")
    b=commands.add_parser("compare")
    b.add_argument("--reference",type=Path,default=ROOT/"reference")
    b.add_argument("--candidate",type=Path,default=ROOT/"candidate")
    b.add_argument("--out",type=Path,default=ROOT/"comparison")
    args=p.parse_args()
    try:
        return capture(args) if args.command=="capture" else compare(args)
    except (ValueError,RuntimeError,OSError,ImportError) as exc:
        print(f"ERROR: {exc}",file=sys.stderr)
        return 2
if __name__=="__main__":
    raise SystemExit(main())
