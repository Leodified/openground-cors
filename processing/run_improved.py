"""Improved CORS processing (config D): GPS+Galileo+BeiDou+QZSS, estimated slant ionosphere,
estimated zenith troposphere, 15 deg mask. Kinematic (every 30 s epoch) and 24 h static, base DEHD."""
import json,subprocess,math,statistics as S
st=json.load(open('raw/stations.json'))
o=lambda c:f'raw/{c}00IND_R_20261820000_01D_30S_MO.rnx'
NAV='raw/DEHD00IND_R_20261820000_01D_MN.rnx'
CONF="""pos1-frequency=l1+l2
pos1-elmask=15
pos1-navsys=45
pos1-ionoopt=est-stec
pos1-tropopt=est-ztd
pos2-armode=fix-and-hold
pos2-gloarmode=off
pos2-arthres=3
pos2-arlockcnt=10
pos2-arelmask=20
out-solformat=xyz
"""
def enu(ref,X,Y,Z):
    lat,lon=math.radians(ref[3]),math.radians(ref[4]);dx,dy,dz=X-ref[0],Y-ref[1],Z-ref[2]
    e=-math.sin(lon)*dx+math.cos(lon)*dy;n=-math.sin(lat)*math.cos(lon)*dx-math.sin(lat)*math.sin(lon)*dy+math.cos(lat)*dz
    u=math.cos(lat)*math.cos(lon)*dx+math.cos(lat)*math.sin(lon)*dy+math.sin(lat)*dz
    return e,n,u
res={}
for c in sorted(st, key=lambda c: math.dist(st['DEHD'][:3],st[c][:3])):
    if c in ('DEHD','MUNS'): continue
    km=math.dist(st['DEHD'][:3],st[c][:3])/1000; r={'km':round(km,1)}
    for mode in ['kinematic','static']:
        open('/tmp/d.conf','w').write(CONF+f'pos1-posmode={mode}\n')
        subprocess.run(['rnx2rtkp','-k','/tmp/d.conf','-r',*map(str,st['DEHD'][:3]),'-o',f'results/{c}_D_{mode}.pos',o(c),o('DEHD'),NAV],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        rows=[l.split() for l in open(f'results/{c}_D_{mode}.pos') if not l.startswith('%') and l.strip()]
        en=[enu(st[c],*map(float,x[2:5])) for x in rows]
        if mode=='kinematic':
            # skip the first hour while the filter converges, and report it separately
            conv=en[120:] if len(en)>240 else en
            h=[math.hypot(e,n) for e,n,u in conv]
            r['kin']=round(math.sqrt(S.fmean([x*x for x in h])),4)
            r['kin95']=round(sorted(h)[int(.95*len(h))-1],4)
            r['kin_v']=round(math.sqrt(S.fmean([u*u for e,n,u in conv])),4)
        else:
            e,n,u=en[-1]; r['static']=round(math.hypot(e,n),4); r['static_v']=round(abs(u),4)
    res[c]=r; print(c,r,flush=True)
json.dump(res,open('results/improved.json','w'),indent=1)
