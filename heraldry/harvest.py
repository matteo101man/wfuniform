"""Complete the requested finite inventory, resuming the SQL checkpoint on rerun."""
import datetime,json,subprocess,sys,time
from pathlib import Path
from publish import HERE,save

def stage(name,flags):
    started=datetime.datetime.now().astimezone().isoformat()
    save(HERE/"run.json",{"stage":name,"started":started,"state":"running"})
    for attempt in range(3):
        code=subprocess.call([sys.executable,"-u",str(HERE/"tioh_items.py"),*flags])
        if not code:return
        if attempt<2:time.sleep(5*2**attempt)
    raise RuntimeError(f"{name} failed with exit status {code}")
if __name__=="__main__":
    try:
        stage("Leaf item inventory",["--retry-errors"])
        stage("Retry unresolved leaves",["--retry-errors"])
        stage("Item descriptions and dimensions",["--details"])
        stage("Retry unresolved descriptions",["--details","--retry-errors"])
        coverage=json.loads((HERE/"coverage.json").read_text(encoding="utf8"))
        save(HERE/"run.json",{"stage":"Finished","state":"partial" if coverage["liveLeafErrors"] or coverage["detailErrors"] else "complete","ended":datetime.datetime.now().astimezone().isoformat()})
    except Exception as exc:
        save(HERE/"run.json",{"stage":"Stopped","state":"error","error":str(exc)})
        raise

