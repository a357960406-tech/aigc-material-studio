#include <metal_stdlib>
using namespace metal;
typedef float3 V;
typedef float2 P;
constant float PI=3.14159265;
constant float EPS=.00017;
float rnd(thread uint &s){s^=s<<13;s^=s>>17;s^=s<<5;return float(s)*2.32830644e-10f;}
float hash(V p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(V p){
 V i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
 return mix(mix(mix(hash(i),hash(i+V(1,0,0)),u.x),mix(hash(i+V(0,1,0)),hash(i+V(1,1,0)),u.x),u.y),
 mix(mix(hash(i+V(0,0,1)),hash(i+V(1,0,1)),u.x),mix(hash(i+V(0,1,1)),hash(i+1.),u.x),u.y),u.z);
}
float ease(float x){return smoothstep(0.,1.,x);}
float band(float v,float mid,float rad,float blur){return 1.-smoothstep(rad-blur,rad+blur,abs(v-mid));}
float modc(float a,float b){return a-b*round(a/b);}
struct Hit {float t; V n; int mat; V pos;};
struct Stage {int mode; int shot; float time; float travel; float press; float pitch; float drip; float dry;};
struct Ray {V o,d;float a,b,c;};
Ray cast(V o,V d){return {o,d,1.-d.y*d.y,dot(o.xz,d.xz),dot(o.xz,o.xz)};}
void touch(thread Hit &h,Ray r,float t,V n,int m) {
 if(t>EPS && t<h.t)h={t,n,m,r.o+r.d*t};
}
void disk(thread Hit &h,Ray r,float y,float ri,float ro,int m) {
 float t=(y-r.o.y)/r.d.y;
 if(t>EPS && t<h.t){
   P q=r.o.xz+t*r.d.xz;
   float a=dot(q,q);
   if(a>=ri*ri && a<=ro*ro)touch(h,r,t,V(0,-sign(r.d.y),0),m);
 }
}
void segment(thread Hit &h,Ray r,float y0,float y1,float rad0,float rad1,float s0,float s1,int m) {
 float k=(rad1-rad0)/(y1-y0),slope=k*r.d.y,rad=rad0+k*(r.o.y-y0);
 float a=r.a-slope*slope,b=r.b-rad*slope,c=r.c-rad*rad;
 float det=b*b-a*c;
 if(det<=0.)return;
 float sq=sqrt(det);
 P times=(-b+P(-sq,sq))/a;
 for(int j=0;j<2;j++){
   float t=times[j],y=r.o.y+r.d.y*t;
   if(t>EPS&&t<h.t&&y>=y0&&y<=y1){
     V p=r.o+r.d*t;
     float angle=mix(s0,s1,(y-y0)/(y1-y0));
     V norm=V(normalize(p.xz)*cos(angle),sin(angle)).xzy;
     h={t,norm,m,p};
   }
 }
}
void wall(thread Hit &h,Ray r,float a,float b,float radius,int m){
 float det=r.b*r.b+r.a*(radius*radius-r.c);
 if(det<0.)return;
 P t=(-r.b+P(-1.,1.)*sqrt(det))/r.a;
 for(int i=0;i<2;i++){
  if(t[i]>EPS&&t[i]<h.t){
   V q=r.o+r.d*t[i];
   if(q.y>a&&q.y<b)h={t[i],normalize(V(q.x,0,q.z)),m,q};
  }
 }
}
void tube(thread Hit &h,Ray r,float a,float b,float rad,float bevel,int m){
 if(r.o.y>b&&r.d.y>=0.)return;
 if(r.o.y<a&&r.d.y<=0.)return;
 wall(h,r,a+bevel,b-bevel,rad,m);
 if(bevel>0.){
  segment(h,r,a,a+bevel,rad-bevel,rad,-1.43,0.,m);
  segment(h,r,b-bevel,b,rad,rad-bevel,0.,1.43,m);
 }
 if(r.o.y<=a)disk(h,r,a,0.,rad-bevel,m);
 if(r.o.y>=b)disk(h,r,b,0.,rad-bevel,m);
}
bool bound(Ray r,float maxT,float radius,float low,float high,thread float& lo,thread float& hi){
 float det=r.b*r.b+r.a*(radius*radius-r.c);
 if(det<0.)return false;
 float s=sqrt(det);
 float t0=max(0.,(-r.b-s)/r.a),t1=min(maxT,(-r.b+s)/r.a);
 if(t1<t0)return false;
 float y0=r.o.y+t0*r.d.y,y1=r.o.y+t1*r.d.y;
 lo=min(y0,y1);hi=max(y0,y1);
 return lo<high&&hi>low;
}
// Outer and inner turned profiles. Each ray travels across both glass walls.
void glass(thread Hit &h,Ray r,float lo,float hi){
 wall(h,r,.087,1.151,.5,1);
 wall(h,r,.158,1.145,.461,1);
 if(lo<.17){
  segment(h,r,.007,.019,.419,.461,-1.54,-.97,1);
  segment(h,r,.019,.046,.461,.49,-.97,-.5,1);
  segment(h,r,.046,.087,.49,.5,-.5,0.,1);
  disk(h,r,.007,.36,.419,1);
  segment(h,r,.007,.026,.36,.295,1.31,1.52,1);
  disk(h,r,.026,0.,.295,1);
  segment(h,r,.092,.107,.393,.436,-1.52,-.84,1);
  segment(h,r,.107,.158,.436,.461,-.84,0.,1);
  disk(h,r,.092,0.,.393,1);
 }
 if(hi<1.15)return;
 segment(h,r,1.151,1.20,.5,.494,0.,.245,1);
 segment(h,r,1.20,1.236,.494,.48,.245,.548,1);
 segment(h,r,1.236,1.267,.48,.45,.548,.932,1);
 segment(h,r,1.267,1.295,.45,.405,.932,1.043,1);
 segment(h,r,1.295,1.341,.405,.324,1.043,.998,1);
 segment(h,r,1.341,1.375,.324,.284,.998,.626,1);
 segment(h,r,1.375,1.419,.284,.270,.626,0.,1);
 wall(h,r,1.419,1.509,.270,1);
 segment(h,r,1.509,1.526,.270,.3,0.,-1.34,1);
 segment(h,r,1.526,1.541,.3,.354,-1.34,-.77,1);
 segment(h,r,1.541,1.567,.354,.366,-.77,0.,1);
 wall(h,r,1.567,1.669,.366,1);
 segment(h,r,1.669,1.69,.366,.349,0.,1.55,1);
 disk(h,r,1.69,.232,.349,1);
 wall(h,r,1.418,1.69,.217,1);
 segment(h,r,1.305,1.418,.294,.217,.99,0.,1);
 segment(h,r,1.238,1.305,.41,.294,.94,.99,1);
 segment(h,r,1.197,1.238,.451,.41,.47,.94,1);
 segment(h,r,1.145,1.197,.461,.451,0.,.47,1);
}
void cover(thread Hit &h,Ray r,Stage w,float offset){
 r.o.y-=offset;
 int metalId=w.mode==3?5:3;
 // rolled skirt and crimp
 if(w.mode==0||w.mode==3){
   tube(h,r,1.502,1.757,.380,.014,metalId);
   tube(h,r,1.502,1.533,.374,.009,metalId);
   tube(h,r,1.754,1.768,.365,.004,8);
   tube(h,r,1.765,1.837,.402,.012,w.mode==0?4:5);
   tube(h,r,1.836,1.842,.374,.003,w.mode==0?4:5);
   tube(h,r,1.841,1.844,.326,.0014,w.mode==0?4:5);
 }else if(w.mode==1){
   tube(h,r,1.763,1.841,.353,.009,8);
   tube(h,r,1.64,1.82,.201,.003,8);
 }
}
void vial(thread Hit &h,V o,V d,Stage w,float x,float z,float id){
 Ray r=cast(o-V(x,0,z),d);
 float lo,hi;
 if(!bound(r,h.t,.501,.005,1.9,lo,hi))return;
 if(hi>1.346&&w.mode!=2){
   if(w.mode!=1){
     tube(h,r,1.412,1.713,.216,.016,8);
     tube(h,r,1.69,1.75,.35,.009,8);
   }
   if(w.mode!=0||w.shot!=1||id!=0.||w.time>3.61) cover(h,r,w,0.);
 }
 if(lo<1.692)glass(h,r,lo,hi);
 if(lo<.408){
   float fill=w.mode==2?.348:w.mode==1?.392:.335;
   fill+=.012*sin(27.*id);
   float yt=(fill-r.o.y)/r.d.y;
   V rim=r.o+r.d*clamp(yt,0.,h.t);
   if(yt>0.&&yt<h.t+.08&&dot(rim.xz,rim.xz)<.32){
    V seed=V(id*12.,z*4.3,z*7.1);
    float amp=w.mode==2?1.6:w.mode==1?w.dry:1.;
    float patch=noise(rim*9.+seed)*.054+noise(rim*33.+seed)*.022+noise(rim*108.+seed)*.015;
    float bumpy=amp*(patch-.039);
    disk(h,r,fill+bumpy,0.,.454,2);
   }
   float det=r.b*r.b+r.a*(.454*.454-r.c);
   if(det>=0.){
     float t=(-r.b-sqrt(det))/r.a;
     if(t>EPS&&t<h.t){
       V edge=r.o+r.d*t;
       float amp=w.mode==2?2.:w.mode==1?w.dry:.82;
       float top=fill+amp*(noise(V(edge.x*15.+id,0.,edge.z*15.))*.046+noise(V(edge.x*89.,id,edge.z*89.))*.026-.031);
       if(edge.y>.095&&edge.y<top)h={t,normalize(V(edge.x,0.,edge.z)),2,edge};
     }
   }
   tube(h,r,.095,fill-.023,.448,.012,2);
 }
}
void head(thread Hit &h,V o,V d,Stage w){
 float lo,hi;
 float y=w.press;
 Ray r=cast(o-V(0,y,0),d);
 if(!bound(r,h.t,.682,1.49,5.25,lo,hi))return;
 if(w.shot==1&&w.time<=3.61)cover(h,r,w,0.);
 if(lo<2.58){
   tube(h,r,1.842,1.933,.315,.012,7);
   tube(h,r,1.868,1.945,.475,.008,6);
   tube(h,r,1.913,1.964,.487,.006,7);
   tube(h,r,1.955,2.114,.577,.013,6);
   tube(h,r,2.107,2.137,.535,.004,7);
   tube(h,r,2.131,2.481,.587,.013,6);
   tube(h,r,2.48,2.553,.493,.009,7);
   tube(h,r,2.48,2.529,.506,.006,6);
 }
 tube(h,r,2.535,4.99,.325,.006,6);
 tube(h,r,3.14,3.249,.416,.01,7);
 tube(h,r,3.18,3.27,.482,.01,6);
}

// A small clean-room lighting rig and black side flags. Softbox reflections move in world space.
V studio(V d,V p,float blur,Stage w) {
 float a=atan2(d.x,d.z);
 float x=a+.057*p.x+.018*p.z, y=d.y+.056*p.y;
 float b=.005+blur;
 float top=smoothstep(.26,.9,y);
 V steel=V(.82,.94,1.09);
 V C=mix(V(.005,.009,.013),V(.30,.37,.42),top);
 C+=V(.021,.034,.044)*band(y,.04,.39,.22);
 C+=V(.23,.31,.37)*band(x,-1.51,.72,b+.15);
 C+=V(.34,.42,.46)*band(x,2.45,.37,b+.2);
 C+=V(1.0,1.02,1.)*band(x,-1.15,.31,b+.025)*band(y,.30,.62,b+.07)*3.28;
 C+=V(1.1,1.08,1.)*band(x,-.69,.033,b)*band(y,.2,.72,b)*5.84;
 C+=V(.64,.89,1.19)*band(x,1.91,.143,b+.02)*band(y,.17,.54,b+.03)*3.8;
 C+=V(.83,.96,1.08)*band(x,1.33,.035,b)*band(y,.36,.66,b+.02)*5.4;
 C+=V(.69,.95,1.19)*band(x,-2.68,.107,b+.027)*band(y,.23,.61,b+.03)*4.9;
 C+=steel*band(x,.75,.23,b+.16)*band(y,.10,.77,b+.09)*.38;
 C+=steel*band(x,.33,.052,b+.024)*band(y,.42,.38,b+.09)*2.44;
 C+=steel*band(y,.818,.095,b+.02)*(.45+4.*band(modc(a,.94),.0,.33,b+.01));
 C+=steel*band(y,-.414,.026,b+.018)*.54;
 C+=steel*band(y,-.757,.149,b+.018)*.38;
 if(w.mode==3)C*=V(1.32,1.035,.8);
 if(w.mode==2)C*=V(.8,1.,1.32);
 return C;
}
V back(V p,V d,Stage w){
 if(w.mode==3) return V(1.30,1.07,.84)*(.54+.44*ease(.35+d.y+sin(p.x*.83)*.54));
 if(w.mode==2) return V(.06,.195,.485)*(.32+1.64*ease(.47+d.y+sin(p.x*.55)*.43));
 float x=p.x,y=p.y;
 float u=modc(x,5.3);
 V col=V(.62,.83,.94)*(.37+.38*sin(x*1.12)+.06*cos(y));
 col+=V(.7,.85,1.02)*1.86*band(u,1.95,.43,.036);
 col+=V(.91,.95,1.)*5.7*band(y,3.48,.093,.012);
 col*=1.-.86*band(u,-.56,.12,.019);
 col*=1.-.75*band(y,1.35,.11,.032);
 col+=V(.8,.86,.96)*band(u,-1.68,.02,.009)*3.;
 col+=V(.59,.81,.97)*band(y,.6,.05,.012)*.69;
 col+=V(.6,.85,.95)*6.*band(y,2.68,.06,.01)*band(modc(x,1.45),.0,.024,.01);
 if(w.mode==1)col*=.36;
 return col;
}
void planeZ(thread Hit &h,V o,V d,float z,float ya,float yb,int m){
 float t=(z-o.z)/d.z;
 if(t>EPS&&t<h.t){V q=o+t*d;if(q.y>ya&&q.y<yb)h={t,V(0,0,-sign(d.z)),m,q};}
}
Hit scene(V o,V d,Stage w){
 Hit h={50.,V(0),0,V(0)};
 if(d.y<0.)touch(h,cast(o,d),-o.y/d.y,V(0,1,0),9);
 if(w.mode==0){
  planeZ(h,o,d,.632,-.2,.056,12);
  planeZ(h,o,d,.568,-.2,.056,12);
  planeZ(h,o,d,-.679,0.,.18,6);
  planeZ(h,o,d,-1.37,.32,.462,7);
  planeZ(h,o,d,-1.46,.46,.541,6);
  planeZ(h,o,d,-1.56,.541,.76,12);
  planeZ(h,o,d,-3.85,2.87,3.35,6);
  planeZ(h,o,d,-6.9,-.1,8.,11);
  if(d.z<0.){
   float t=(-1.85-o.z)/d.z;
   if(t>-.54&&t<h.t+.68){
    float x=round((o.x+d.x*t-.75)/3.85)*3.85+.75;
    Ray r=cast(o-V(x,0,-1.85),d);
    wall(h,r,0.,4.91,.18,6);
    tube(h,r,.67,1.17,.369,.019,6);
    tube(h,r,.79,.84,.38,.007,7);
    tube(h,r,2.35,3.25,.338,.025,6);
    wall(h,cast(o-V(x+.33,0,-2.),d),0.,3.35,.072,7);
   }
  }
  if(w.shot==1)head(h,o,d,w);
 }else if(w.mode==1){
  planeZ(h,o,d,-7.,-.1,9.,11);
  if(d.y>0.)touch(h,cast(o,d),(2.43-o.y)/d.y,V(0,-1,0),13);
 }
 if(w.mode>1)planeZ(h,o,d,-6.,-.1,20.,11);
 if(w.mode==2){vial(h,o,d,w,0.,0.,0.);return h;}
 float pitch=w.pitch;
 // Traverse just the nearby columns of the rows visible to the lens.
 int rows=(w.mode==1?5:w.mode==3?3:1);
 for(int j=0;j<rows;j++){
   float z=-float(j)*1.096;
   float t0=(z-o.z)/d.z,span=abs(.503/d.z);
   if(t0+span<0.||t0-span>h.t)continue;
   float enter=max(0.,t0-span);
   float end=min(h.t,t0+span);
   float x0=o.x+enter*d.x;
   float x1=o.x+end*d.x;
   float shift=w.travel+(w.mode==3&&j==1?pitch*.5:0.);
   float id=round((x0-shift)/pitch);
   float dir=sign(d.x);
   for(int i=0;i<5;i++){
     float x=id*pitch+shift;
     if((x-x1)*dir>.504)break;
     vial(h,o,d,w,x,z,id);
     
     id+=dir;
   }
   if(h.t<=t0+span)break;
 }
 return h;
}
V brushed(V E,V p,V q,V n,V d,Stage w,int m){
 float y=q.y;
 float a=atan2(q.x,q.z);
 bool tool=(m==6||m==12);
 float nv=abs(dot(n,d));
 float grain=hash(V(round(a*33.),floor(y*690.),8.))-.5;
 float fine=hash(floor(q*879.))-.5;
 float bright=.5+.5*cos(a*3.1-.3);
 V base=tool?V(.13,.146,.157):V(.35,.365,.37);
 float polish=tool?.39:.16;
 V col=base*(.22+.62*bright+.25*max(0.,n.y)) + E*polish;
 col*=1.+grain*.082+fine*.10;
 if(tool){
  col+=V(.11,.13,.14)*(.48+.44*sin(a*6.038));
  col*=.8+.16*smoothstep(-.23,.21,n.y);
  if(m==6&&p.z>-.6&&y<2.52){
   float slot=band(modc(a,PI/4.),0.,.015,.004)*band(y,1.96,.119,.007);
   col*=1.-.90*slot;
   col*=1.-.49*band(y,2.319,.012,.002);
   col*=1.-.58*band(y,2.364,.008,.002);
   col+=.21*band(y,2.378,.002,.001);
  }
 }else{
   col+=V(.19,.2,.21)*band(a,-.58,.44,.31);
   col*=1.-.26*band(y,1.543,.005,.004);
   col*=1.+.043*sin(a*119.)*band(y,1.527,.025,.01);
   col*=1.-.07*band(y,1.561,.003,.002);
   col*=.93+.08*noise(V(a*18.,y*63.,.5));
   col+=.055*grain;
   col+=.089*band(y,1.55,.002,.002);
   col*=1.-.53*exp(-abs(y-1.757)*37.);
   col*=.74+.26*smoothstep(1.502,1.534,y);
   if(m==5)col*=V(1.5,1.02,.64);
 }
 return col*(.97+.15*pow(1.-nv,4.));
}
V floorMat(V p,V d,Stage w,V E){
 float x=modc(p.x-w.travel,w.pitch),z=p.z;
 float r=length(P(x,z));
 float ao=.09+.91*smoothstep(.41,.812,r);
 V v=V(.22,.257,.292)*(.72+.33*cos(p.z*2.6))+.118*E;
 if(w.mode==0){
   float cut=modc(p.x-w.travel+w.pitch*.25,w.pitch*.50);
   v*=1.-.79*band(cut,0.,.006,.002);
   v+=.22*band(cut,.01,.004,.002);
   if(abs(p.z)>.566)v*=1.-.71*band(abs(p.z),.603,.048,.006);
 }
 if(w.mode==2)v=V(.015,.053,.128)+E*.09;
 if(w.mode==3)v=V(.59,.47,.365)+.08*E;
 float shear=length(P(x-.102,z+.24));
 float soft=1.-.54*(1.-smoothstep(.22,.71,shear));
 if(w.mode==2)soft=1.-.47*(1.-smoothstep(.38,.88,length(P(p.x-.12,p.z+.23))));
 if(w.mode==2)ao=.19+.81*smoothstep(.34,.77,length(p.xz));
 return v*ao*soft;
}

V trace(V o,V d,Stage w){
 V acc=0.,power=1.;
 bool inside=false;
 int glassHits=0;
 for(int j=0;j<13;j++){
  Hit h=scene(o,d,w);
  int m=h.mat;
  V p=o+d*h.t,q=h.pos,n=h.n;
  if(dot(n,d)>0.)n=-n;
  float c=clamp(-dot(n,d),0.,1.);
  V bounce=reflect(d,n);
  if(m==0)return acc+power*studio(d,o,.012,w);
  if(m==11)return acc+power*back(p,d,w);
  if(m==1){
   if(inside)power*=exp(-h.t*V(.409,.219,.206));
   V nt=refract(d,n,inside?1.511:.6618);
   bool tir=dot(nt,nt)<.01;
   float fr=.0415+.9585*pow(1.-(inside?abs(dot(nt,n)):c),5.);
   V light=studio(bounce,p,.003,w);
   if(!inside && p.y>1.24 && bounce.y>.01)light*=.52+.48*(1.-smoothstep(1.22,1.51,p.y));
   if(!tir){
     acc+=power*fr*light*(inside?.52:1.);
     power*=(1.-fr)*V(.992,.996,.997);
     d=nt;inside=!inside;
   }else{
     d=bounce;power*=V(.96,.97,.97);
   }
   if(p.y<.112)power*=V(.907,.933,.945);
   if(w.mode==1&&w.drip>.0){
     float fog=smoothstep(.21,.78,.55*noise(q*54.)+.25*noise(q*9.)+.2*noise(q*196.))*w.drip;
     fog*=.43*(1.-smoothstep(.29,.94,q.y));
     acc+=power*V(.73,.83,1.02)*fog;
     power*=1.-fog;
   }
   o=p+d*.00032;
   if(++glassHits>10)break;
   continue;
  }
  if(m==13){
    float u=modc(p.z,1.16);
    float l=.13+.18*smoothstep(-.61,.68,u)+.69*band(u,.4,.024,.01);
    return acc+power*V(.70,.84,1.0)*l;
  }
  if(m==9){
   V f=floorMat(p,d,w,studio(bounce,p,.18,w));
   if(j<2){
     acc+=power*f;
     power*=V(.19,.203,.209);d=bounce;o=p+.00045*n;
     continue;
   }
   return acc+power*f;
  }
  V E=studio(bounce,p,m==3||m==5?.147:m==4?.09:.051,w);
  V color=V(0);
  if(m==2){
    float grain=noise(q*143.)*.38+noise(q*72.)*.27+noise(q*39.)*.19+noise(q*14.)*.16;
    float edge=smoothstep(.0,.029,p.y-.098);
    float sc=.60+.31*max(dot(n,normalize(V(-.69,.6,.38))),.0)+.22*max(dot(n,normalize(V(.7,.4,.0))),.0);
    float ocl=.42+.55*smoothstep(.094,.18,q.y);
    float grit=.9+.6*(grain-.42)-.19*smoothstep(.62,.77,grain);
    float fleck=noise(q*19.)*.77+noise(q*68.)*.23;
    grit*=1.-.18*band(fleck,.23,.014,.017);
    grit+=.28*(fleck-.46);
    grit+=.12*max(0.,n.y);
    if(q.y>.28)grit+=.33*(noise(q*60.)-.5);
    V plaster=V(1.04,1.04,1.02)*sc*grit*ocl;
    if(w.mode==2)plaster*=V(.008,.135,.89)*(.52+grain);
    if(w.mode==1){
     V start=V(.092,.139,.158)+studio(bounce,p,.07,w)*.124;
     float crust=smoothstep(.16,.39,1.23*w.dry-.45*grain-q.y*.84-.068*noise(q*6.));
     plaster=mix(start,plaster,crust);
    }
    color=plaster;
  }else if(m==4){
    float diff=.45+.52*max(0.,dot(n,normalize(V(-.76,.6,.38))))+.3*max(0.,n.y);
    float ring=length(q.xz);
    color=V(.006,.156,.432)*diff+E*(.036+.14*pow(1.-c,4.));
    color*=1.-.17*band(q.y,1.779,.002,.001);
    color*=1.-.243*band(ring,.327,.005,.002);
    color+=.04*band(ring,.342,.004,.002);
    color+=.016*band(ring,.088,.006,.003);
    color*=1.-.115*band(ring,.368,.002,.002);
    color+=.07*band(q.y,1.831,.002,.001);
    color*=.99+.03*hash(floor(q*365.));
  }else if(m==8){
   color=V(.083,.093,.094)*(.66+.43*n.y)+E*.025;
   color*=1.-.72*band(q.y,1.47,.013,.002);
  }else if(m==7){
   color=V(.012,.016,.02)+E*.045;
  }else{
   color=brushed(E,p,q,n,d,w,m);
  }
  if(w.mode==0&&w.shot!=2&&abs(p.x)<.65&&m!=6&&m!=7&&p.y<1.85)color*=.56+.44*smoothstep(-.13,.32,w.press+1.73-p.y);
  return acc+power*color;
 }
 return acc+power*V(.035,.061,.067);
}
V view(int id,float t,P uv,P lens){
 int sh=t<2.?0:t<5.?1:2;
 float u=sh==0?t*.5:sh==1?(t-2.)/3.:(t-5.)/3.;
 float motion=sin((u-.5)*2.24)*.555+.5;
 Stage w={id,sh,t,0.,.94,id==1?1.085:1.302,0.,0.};
 V o,target;float fov,focus,ap;
 if(id==0){
  if(sh==0){
   w.travel=-1.302*2.32*(1.-motion);
   w.press=.72-.084*motion;
   o=V(4.64-.65*u,2.82-.42*u,3.6+.48*u);
   target=V(1.42+.42*motion,1.0,0);
   fov=.459;ap=.155;focus=length(o-target)-.36;
  }else if(sh==1){
   w.press=.686*(1.-ease((t-2.51)/.802)+ease((t-3.85)/.73))-.002*band(t,3.385,.108,.083);
   o=V(1.52-1.24*motion,1.83-.33*motion,4.92-.57*motion);
   target=V(0,1.689-.063*motion,.0);
   fov=.288;ap=.088;focus=length(o-target)-.344-.045*motion;
  }else{
   w.travel=2.6*motion;
   o=V(-3.91+2.0*motion,1.04+1.63*motion,4.45+.88*motion);
   target=V(.2+1.64*motion,.968,0.);
   fov=.338+.078*motion;ap=.144;focus=length(o-target)-.35;
  }
 }else if(id==1){
  w.dry=ease((t-1.32)/3.79);
  w.drip=ease((t-1.08)/1.88)*(1.-.88*ease((t-3.67)/2.54));
  o=sh==0?V(3.22-u*.91,1.95,4.11):sh==1?V(-.62+1.2*motion,.59+.3*motion,3.40):V(-.15+2.1*motion,1.+.93*motion,4.02+u*.85);
  target=sh==0?V(.4,.91,-.81):sh==1?V(0,.445,.0):V(0,.93,-.1);
  fov=sh==1?.344:.47;ap=.114;focus=length(o-target)-.444;
 }else{
  float a=-.82+t*.193;
  o=V(4.6*sin(a),1.85-.73*sin(t*.7),4.6*cos(a));
  target=V(0,.966,0.);
  fov=.33;ap=.076;focus=length(o-target)-.391;
  if(sh==1){
   o=V(-1.+1.47*u,id==3?2.96+1.4*u:1.37-.91*u,3.65);
   target=V(0,id==3?1.33:.451,0.);
   fov=id==3?.395:.323;
   focus=length(o-target)-.385;
  }
  if(id==3&&sh!=1){o=V(-.41+t*.27,1.57+t*.11,4.50);fov=.453;focus=length(o-target)-.339;}
 }
 V fwd=normalize(target-o),right=normalize(cross(fwd,V(0,1,0))),up=cross(right,fwd);
 V d=fwd+(uv.x*right-uv.y*up)*fov;
 V b=ap*(lens.x*right+lens.y*up);
 return trace(o+b,normalize(d-b/focus),w);
}
kernel void camera(device uchar4 *pixels [[buffer(0)]],constant float4 &info [[buffer(1)]],uint2 pix [[thread_position_in_grid]]){
 uint W=uint(info.z),H=W*16/9,i=pix.y*W+pix.x;
 uint seed=uint(i+1234)*9781u+743u;
 int id=int(info.x);
 float t=info.y;
 int samples=int(info.w);
 V color=0.;
 P uv=(P(pix)-.5*P(W,H))/float(W);
 float phi=6.28318*rnd(seed);
 for(int j=0;j<samples;j++){
   float angle=phi+float(j)*2.39996323;
   P diskpoint=sqrt((float(j)+rnd(seed))/float(samples))*P(cos(angle),sin(angle));
   P coord=uv+P(rnd(seed),rnd(seed))/float(W);
   float tim=clamp(t+(rnd(seed)-.5)*.015,t<2.?0.:t<5.?2.:5.,t<2.?1.999:t<5.?4.999:8.);
   color+=min(view(id,tim,coord,diskpoint),V(3.7));
 }
 V x=max(0.,color/float(samples)-.004)*(1.-.199*dot(uv,uv))*.76;
 x=pow(clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.),V(.4545));
 x=.015+.979*x+.011*(rnd(seed)-.5);
 pixels[i]=uchar4(uchar3(255.*clamp(x,0.,1.)),255);
}
