import json,subprocess,math,statistics as S,sys
st=json.load(open('raw/stations.json'))
o=lambda c:f'raw/{c}00IND_R_20261820000_01D_30S_MO.rnx'
NAV='raw/DEHD00IND_R_20261820000_01D_MN.rnx'
def enu(ref,X,Y,Z):
    lat,lon=math.radians(ref[3]),math.radians(ref[4]);dx,dy,dz=X-ref[0],Y-ref[1],Z-ref[2]
    e=-math.sin(lon)*dx+math.cos(lon)*dy;n=-math.sin(lat)*math.cos(lon)*dx-math.sin(lat)*math.sin(lon)*dy+math.cos(lat)*dz
    return math.hypot(e,n)
base_conf="""pos1-frequency=l1+l2
pos1-elmask=15
pos1-navsys={sys}
pos1-ionoopt={iono}
pos1-tropopt={trop}
pos2-armode={ar}
pos2-gloarmode=off
pos2-arthres=3
pos2-arlockcnt=10
pos2-arelmask=20
out-solformat=xyz
"""
CFGS={
 'A_default':dict(sys=1,iono='brdc',trop='saas',ar='continuous'),
 'B_gps_gal_ifree':dict(sys=9,iono='dual-freq',trop='est-ztd',ar='continuous'),
 'C_multi_ifree':dict(sys=45,iono='dual-freq',trop='est-ztd',ar='fix-and-hold'),
 'D_multi_ststec':dict(sys=45,iono='est-stec',trop='est-ztd',ar='fix-and-hold'),
}
out={}
for rover in ['NTHR','KULH','ROO3','MORI','RUDR']:
  for name,c in CFGS.items():
    for mode in ['kinematic','static']:
      open('/tmp/c.conf','w').write(base_conf.format(**c)+f'pos1-posmode={mode}\n')
      subprocess.run(['rnx2rtkp','-k','/tmp/c.conf','-r',*map(str,st['DEHD'][:3]),'-o','/tmp/t.pos',o(rover),o('DEHD'),NAV],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
      rows=[l.split() for l in open('/tmp/t.pos') if not l.startswith('%') and l.strip()]
      if not rows: continue
      h=[enu(st[rover],*map(float,r[2:5])) for r in rows]; q=[int(r[5]) for r in rows]
      rms=math.sqrt(S.fmean([x*x for x in h])) if mode=='kinematic' else h[-1]
      fix=sum(1 for x in q if x==1)/len(q)
      out[f'{rover}|{name}|{mode}']=dict(h=round(rms,4),fix=round(fix,3))
      print(rover,name,mode,'%.3f'%rms,'fix %.0f%%'%(fix*100),flush=True)
json.dump(out,open('results/tuning.json','w'),indent=1)
