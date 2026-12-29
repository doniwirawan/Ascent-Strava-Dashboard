# Year in routes: every GPS track of a year draws itself over the ones before it,
# with running km / hours / climb underneath (1080x1920 MP4, 46 s, no sound).
#
#   node tools/year-video/fetch.mjs . 2026 <private>/rides-2026.json
#   python tools/year-video/render.py <private>/rides-2026.json year-2026.mp4
#
# Needs numpy, Pillow, ffmpeg and Windows fonts. Keep the JSON and MP4 out of git:
# the JSON has raw GPS. The video hides 500 m at both ends of every route and an
# off-centre 800 m circle around the most common start (home).
import json,sys,math,subprocess,random,datetime
import numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
src,out=sys.argv[1:3]; stills=len(sys.argv)>3
W,H,FPS,SEC=1080,1920,30,42; M=1080; SS=2; CY=790; R=515; HIDE=500
ORANGE=np.array([255,74,10],float); INK=(17,17,17)
def decode(s):
    i=la=lo=0;o=[]
    while i<len(s):
        v=[]
        for _ in 0,1:
            sh=r=0
            while True:
                b=ord(s[i])-63;i+=1;r|=(b&31)<<sh;sh+=5
                if b<32:break
            v.append(~(r>>1) if r&1 else r>>1)
        la+=v[0];lo+=v[1];o.append((la/1e5,lo/1e5))
    return np.array(o)
acts=sorted(json.load(open(src,encoding='utf8')),key=lambda a:a['date'])
geo=[decode(a['line']) if a.get('line') and not a.get('virtual') else None for a in acts]
allp=np.vstack([g for g in geo if g is not None and len(g)>1])
c0=np.median(allp,0); K=111320; kx=K*math.cos(math.radians(c0[0]))
xy=lambda g:np.c_[(g[:,1]-c0[1])*kx,(g[:,0]-c0[0])*K]
def dens(p):   # even spacing (100 m) so trimming and framing ignore point density
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
    if d[-1]<1: return p[:1]
    t=np.linspace(0,d[-1],max(2,int(d[-1]/100)));return np.c_[np.interp(t,d,p[:,0]),np.interp(t,d,p[:,1])]
P=[dens(xy(g)) if g is not None and len(g)>1 else None for g in geo]
# home = busiest start; hide an off-centre circle round it plus each route's own ends
S=np.array([p[0] for p in P if p is not None])
home=S[np.argmax([(np.hypot(*(S-s).T)<300).sum() for s in S])]
rng=random.Random(str(home)); an=rng.random()*6.283; hc=home+250*np.array([math.cos(an),math.sin(an)])
def trim(p):
    far=lambda q,r:np.hypot(*(p-q).T)>r
    k=far(p[0],HIDE)&far(p[-1],HIDE)&far(hc,800)
    segs=[];cur=[]
    for q,b in zip(p,k):
        if b:cur.append(q)
        elif cur:segs.append(np.array(cur));cur=[]
    if cur:segs.append(np.array(cur))
    return [s for s in segs if len(s)>1]
routes=[trim(p) if p is not None else [] for p in P]
pts=np.vstack([s for r in routes for s in r])
ctr=np.median(pts,0)
for _ in range(20):
    d=np.hypot(*(pts-ctr).T); rad=np.percentile(d,93); inn=pts[d<=rad]; ctr=ctr*.5+.5*(inn.min(0)+inn.max(0))/2
rad=max(np.percentile(np.hypot(*(pts-ctr).T),93),1500)
vis=sum(any((np.hypot(*(s-ctr).T)<rad).any() for s in r) for r in routes)
print(f'{len(acts)} activities, {sum(bool(r) for r in routes)} with routes, {vis} inside frame, radius {rad/1000:.1f} km')
sc=R/rad
px=[[np.c_[(s[:,0]-ctr[0])*sc+M/2,-(s[:,1]-ctr[1])*sc+M/2]*SS for s in r] for r in routes]
yy,xx=np.mgrid[:M,:M]; clip=np.clip((R-np.hypot(xx-M/2,yy-M/2))/2,0,1)
def mask(segs,f,w):
    im=Image.new('L',(M*SS,M*SS));d=ImageDraw.Draw(im);n=sum(map(len,segs));left=f*n;head=None
    for s in segs:
        if left<=0:break
        k=min(len(s),max(2,math.ceil(left)));q=[tuple(v) for v in s[:k]];left-=len(s);head=q[-1]
        d.line(q,fill=255,width=w,joint='curve')
    return im.resize((M,M),Image.BOX),head
F='C:/Windows/Fonts/'
mono=lambda s:ImageFont.truetype(F+'courbd.ttf',s)
blk=ImageFont.truetype(F+'ariblk.ttf',190); unit=ImageFont.truetype(F+'ariblk.ttf',58)
def big(img,txt):
    b=blk.getbbox(txt);t=Image.new('L',(b[2]-b[0],b[3]-b[1]));ImageDraw.Draw(t).text((-b[0],-b[1]),txt,255,font=blk)
    ub=unit.getbbox('KM');uw=ub[2]-ub[0]; w=min(int(t.width*1.3),W-120-uw-16); t=t.resize((w,t.height),Image.LANCZOS)
    x=(W-w-uw-16)//2;y=1370
    img.paste(INK,(x,y),t);ImageDraw.Draw(img).text((x+w+16,y+blk.getbbox('0')[3]-b[1]-ub[3]),'KM',INK,font=unit)
MON='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
word='RIDES' if all('Ride' in a['type'] for a in acts) else 'ACTIVITIES'
def bold(d,xy,t,col,f,anchor): d.text(xy,t,col,font=f,anchor=anchor,stroke_width=1,stroke_fill=col)
def frame(grey,orange,head,top,tot,n):
    base=np.full((M,M,3),255.);g=(grey*clip)[...,None];base=base*(1-g)+np.array([105,105,108.])*g
    if orange is not None:
        o=orange*clip;im=Image.fromarray((o*255).astype('uint8'))
        gl=np.asarray(im.filter(ImageFilter.GaussianBlur(11)),float)/255
        a=np.clip(gl*1.1,0,.55)[...,None];base=base*(1-a)+np.array([255,120,50.])*a
        o=o[...,None];base=base*(1-o)+ORANGE*o
    img=Image.new('RGB',(W,H),'white');img.paste(Image.fromarray(base.astype('uint8')),(0,CY-M//2))
    d=ImageDraw.Draw(img)
    if head:
        x,y=head[0]/SS,head[1]/SS
        if math.hypot(x-M/2,y-M/2)<R: y+=CY-M/2; d.ellipse((x-10,y-10,x+10,y+10),fill=INK)
    bold(d,(W-70,205),top,tuple(map(int,ORANGE)),mono(42),'ra')
    big(img,f'{tot[0]/1000:,.0f}')
    f=mono(34)
    bold(d,(70,1580),f'{n} {word}',INK,f,'la');bold(d,(W/2,1580),f'{tot[1]/3600:,.0f} HOURS',INK,f,'ma');bold(d,(W-70,1580),f'+{tot[2]:,.0f} M',INK,f,'ra')
    return img
w=np.array([(max(a['distance'] or 0,1000))**.5 if r else 6. for a,r in zip(acts,routes)])
ends=np.round(np.cumsum(w)/w.sum()*SEC*FPS).astype(int)
ff=None if stills else subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-crf','17','-preset','medium','-pix_fmt','yuv420p','-movflags','+faststart',out],stdin=subprocess.PIPE)
fn=0
def emit(im):
    global fn
    if stills:
        if fn in (int(SEC*FPS*.3),int(SEC*FPS*.75),SEC*FPS+110): im.save(f'{out}_{fn}.png')
    else: ff.stdin.write(im.tobytes())
    fn+=1
grey=np.zeros((M,M));tot=np.zeros(3);tail=np.zeros((M,M));prev=0
for i,a in enumerate(acts):
    v=np.array([a['distance'] or 0,a['moving_time'] or 0,a['elev'] or 0],float);n=ends[i]-prev;prev=ends[i]
    dt=datetime.date.fromisoformat(a['date'][:10]);top=f"{MON[dt.month-1]} {dt.day}, {v[0]/1000:.1f} KM"
    for k in range(n):
        f=(k+1)/n;tail*=.72;m=None;head=None;o=tail
        need=not stills or fn in(int(SEC*FPS*.3),int(SEC*FPS*.75))
        if need and px[i]: m,head=mask(px[i],f,12);o=np.maximum(tail,np.asarray(m,float)/255)
        if need: emit(frame(grey,o,head,top,tot+v*f,i+1))
        else: fn+=1
    if px[i]:
        full=np.asarray(mask(px[i],1,12)[0],float)/255;tail=np.maximum(tail,full)
        g=np.asarray(mask(px[i],1,6)[0],float)/255;grey=grey+(1-grey)*.5*g
    tot+=v
year=acts[-1]['date'][:4]
for k in range(4*FPS+15):   # finale: the whole year lights up
    t=min(1,k/30);t=t*t*(3-2*t);tail*=.72
    if not stills or fn==SEC*FPS+110: emit(frame(grey*(1-t),np.maximum(tail,np.clip(grey*1.25,0,1)*t),None,f'{year}, ALL {word}',tot,len(acts)))
    else: fn+=1
if ff: ff.stdin.close();sys.exit(ff.wait())
print('totals',tot, 'frames',fn)
