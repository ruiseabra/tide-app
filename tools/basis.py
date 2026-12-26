"""python tools/basis.py outdir : the time part of the tides, tabulated from pyfes 2000-2060 for app/calc.js"""
import sys, json, numpy as np, pyfes
from pyfes import evaluate_tide_from_constituents as ev
names='2N2 Eps2 J1 K1 K2 L2 Lambda2 M2 M3 M4 M6 M8 MKS2 MN4 MS4 MSf Mf Mm MSqm Mtm Mu2 N2 N4 Nu2 O1 P1 Q1 R2 S1 S2 S4 Sa Ssa T2'.split()
out=sys.argv[1]
z={k:(0.,0.) for k in names}
t=np.arange('1999-12-01','2061-02-01',np.timedelta64(10*1440,'m'),dtype='datetime64[us]')
def E(t,lat): s,l=ev(z,t,lat); return s+l
# latitude dependence of the equilibrium part
tt=np.datetime64('2010-01-01','us')+np.arange(400)*np.timedelta64(17*3600,'s')
M=np.column_stack([E(tt,0.),E(tt,90.)])
for la in(10,-10,35,-35,-55,70):
    c,res,_,_=np.linalg.lstsq(M,E(tt,float(la)),rcond=None); s=np.sin(np.radians(la)); print(la,c,abs(M@c-E(tt,float(la))).max(),(1-3*s*s),s)
print('E0 max',abs(M).max(0))
# linear phase speeds: fit from fine series; then slow residual R
K=len(names)
def Z(times):
    out=np.empty((K,times.size),complex); s0,l0=ev(z,times,0.)
    for j,k in enumerate(names):
        p=[]
        for ph in(0.,90.):
            c=dict(z); c[k]=(1.,ph); s,l=ev(c,times,0.); p.append(s+l-s0-l0)
        out[j]=p[0]+1j*p[1]     # f cos(V+u), f sin(V+u)
    return out
t0=np.datetime64('2000-01-01','us')
# speed: phase advance over 1 h, refined by long baselines
def ang(a): return np.angle(a)
w=None
base=np.array([0,1,6,48,24*20,24*365,24*3650,24*6793*3],float) # hours; the last ones are multiples of the nodal cycle
zz=Z(t0+(base*3600e6).astype('timedelta64[us]'))
w=ang(zz[:,1]/zz[:,0])/1.0
for i in(2,3,4,5,6,7):
    d=ang(zz[:,i]/zz[:,0]); w=(d+2*np.pi*np.round((w*base[i]-d)/(2*np.pi)))/base[i]
print(dict(zip(names,np.round(np.degrees(w),6))))
step=5; n=int(61*365.25/step)+3
tk=t0+(np.arange(n)*step*86400e6).astype('timedelta64[us]')-np.timedelta64(step,'D')
hrs=(tk-t0)/np.timedelta64(1,'h')
R=Z(tk)*np.exp(-1j*w[:,None]*hrs)
print('max phase wander',np.abs(np.unwrap(np.angle(R),axis=1)).max(1).round(2))
tq=np.arange('1999-12-28','2060-12-30',np.timedelta64(6,'h'),dtype='datetime64[us]')
e0,e90=E(tq,0.),E(tq,90.)
fine=[names.index(k) for k in('K1','K2','M2','O1','Q1')]
nf=int(61*365.25*2)+10
tf=tk[0]+(np.arange(nf)*12).astype('timedelta64[h]')
Rf=(Z(tf)*np.exp(-1j*w[:,None]*((tf-t0)/np.timedelta64(1,'h'))))[fine]
pk=lambda R:np.stack([R.real,R.imag],1).astype('<f4')
pk(R).tofile(out+'/basisR.bin'); pk(Rf).tofile(out+'/basisF.bin')
np.column_stack([np.round(e0*1e4),np.round(e90*1e4)]).T.astype('<i2').tofile(out+'/basisE.bin')
print('E int max',np.abs(e90*1e4).max())
sl=np.radians(np.arange(-90,91,1.)); 
co=np.array([np.linalg.lstsq(M,E(tt,float(a)),rcond=None)[0] for a in np.arange(-90,91,1.)])
json.dump(dict(names=names,speed=w.tolist(),t0R=float((tk[0]-np.datetime64(0,'us'))/np.timedelta64(1,'s')),stepR=step*86400,nR=n,fine=fine,stepF=43200,nF=nf,t0=946684800,
  t0E=float((tq[0]-np.datetime64(0,'us'))/np.timedelta64(1,'s')),stepE=21600,nE=len(tq),scaleE=1e-4,eqlat=co.round(6).tolist()),open(out+'/basis.json','w'))
# check
tc=np.datetime64('2006-03-01')+(np.random.default_rng(1).random(4000)*54*365.25*86400e6).astype('timedelta64[us]')
true=Z(tc); h=(tc-t0)/np.timedelta64(1,'h'); x=(tc-tk[0])/np.timedelta64(1,'s')/(step*86400); i=np.floor(x).astype(int); f=x-i
ap=(R[:,i]*(1-f)+R[:,i+1]*f)*np.exp(1j*w[:,None]*h)
print('max basis error per unit',np.abs(ap-true).max(1).round(5))

x=(tc-tk[0])/np.timedelta64(1,'s')/43200; i=np.floor(x).astype(int); f=x-i
for q,k in enumerate(fine):
    a=(Rf[q,i]*(1-f)+Rf[q,i+1]*f)*np.exp(1j*w[k]*h); print(names[k],np.abs(a-true[k]).max())
