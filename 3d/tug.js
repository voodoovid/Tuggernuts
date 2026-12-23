// Tug in 3D. showTug(canvas, {collar, hat}) draws him; used by the 3D page and by the game's Closet.
import * as THREE from './three.module.min.js';
import {OrbitControls} from './OrbitControls.js';

export async function showTug(canvas,opt={}){
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const SHELLS=11;                              // layers that make up the fur

// ---------- shared movement: every part bends the same way ----------
const U={uYaw:{value:0},uNod:{value:0},uTilt:{value:0},uWag:{value:0},uBreath:{value:0},uShut:{value:0},uTongue:{value:1},uSway:{value:0},uLoll:{value:0}};
const MOVE=`
attribute vec4 aw;
uniform float uYaw,uNod,uTilt,uWag,uBreath,uShut;
mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}
mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
vec3 moveP(vec3 p){
  p=rz(uShut*aw.w)*(p-vec3(4.65,6.95,0.))+vec3(4.65,6.95,0.);
  float b=uBreath*exp(-pow((p.x-.6)/2.,2.))*smoothstep(3.,4.5,p.y)*(1.-aw.x);
  p.z*=1.+.022*b;p.y-=.03*b*smoothstep(6.,4.,p.y);
  p=rz(uNod*aw.y)*rx(uTilt*aw.y)*(p-vec3(3.95,7.3,0.))+vec3(3.95,7.3,0.);
  p=ry(uYaw*aw.x)*(p-vec3(3.05,0.,0.))+vec3(3.05,0.,0.);
  return ry(uWag*aw.z)*(p-vec3(-3.9,0.,0.))+vec3(-3.9,0.,0.);
}
vec3 moveN(vec3 n){return ry(uWag*aw.z)*ry(uYaw*aw.x)*rz(uNod*aw.y)*rx(uTilt*aw.y)*rz(uShut*aw.w)*n;}
`;
function movable(mat,extra={}){
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,U,extra.uniforms||{});
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\n'+MOVE+(extra.vHead||''))
      .replace('#include <beginnormal_vertex>','vec3 objectNormal=moveN(normal);'+(extra.vNormal||''))
      .replace('#include <begin_vertex>','vec3 P0=position;'+(extra.vPos||'')+'vec3 transformed=moveP(P0);');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\n'+(extra.fHead||''));
    for(const[a,b]of extra.frag||[])s.fragmentShader=s.fragmentShader.replace(a,b);
  };
  mat.customProgramCacheKey=()=>extra.key||'move';return mat;
}
const depth=movable(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}));

// ---------- fur ----------
const HIDE={value:0};
function hairTexture(){
  const n=256,d=new Uint8Array(n*n*4);let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;
  for(let i=0;i<n*n*4;i++)d[i]=r()*255;
  const t=new THREE.DataTexture(d,n,n);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;
}
const furMat=movable(new THREE.MeshStandardMaterial({color:0xffffff,roughness:.5}),{key:'fur',uniforms:{uHair:{value:hairTexture()},uHide:HIDE},
  vHead:'attribute vec4 fur,ac;attribute float shell;varying vec3 vRoot,vN0,vFlow,vF0,vC;varying float vH,vAO;',
  vPos:'float len=ac.x*.088;P0+=(normal*.5+fur.xyz*1.3)*len*shell;vRoot=position;vF0=fur.xyz;vN0=normal;vH=shell;vAO=ac.w;vC=vec3(ac.y,ac.z,len);vFlow=normalize(normalMatrix*moveN(fur.xyz));',
  fHead:`uniform sampler2D uHair;uniform float uHide;varying vec3 vRoot,vN0,vFlow,vF0,vC;varying float vH,vAO;
   // hair pattern smeared along the way the coat lies
   vec4 comb(float f,float step_){vec3 a=abs(vN0),p=vRoot*f,q=normalize(vF0)*step_*f;float lod=log2(max(length(fwidth(vRoot))*f*200.,1.));vec2 u,d;
     if(a.x>a.y&&a.x>a.z){u=p.zy;d=q.zy;}else if(a.y>a.z){u=p.xz+.37;d=q.xz;}else{u=p.xy+.71;d=q.xy;}
     vec4 c=vec4(0.);for(int i=0;i<5;i++)c+=textureLod(uHair,u+d*float(i),lod);return clamp((c/5.-.5)*2.+.5,0.,1.);}`,
  frag:[['#include <map_fragment>',`
    vec4 hair=comb(.3,.022);
    float bare=vC.x;
    // cloth lies close, so the fur under it is pressed flat
    if(vH>.01&&uHide>.5){float x=vRoot.x-4.45,y=vRoot.y-7.75,s=(vRoot.x-3.62)*.731+(vRoot.y-6.95)*.682;
      if(uHide<1.5){if(y>mix(mix(.68,.52,smoothstep(.3,.95,x)),uHide<1.2?.45:.02,smoothstep(-.55,-1.3,x))&&abs(vRoot.z)<1.03)discard;}
      else if(vRoot.y>4.3&&vRoot.x>-3.45&&(s<-.4||(s>-.6&&x+.22*y+1.25*smoothstep(-.95,-1.95,y)<.4)))discard;}
    if(vH>.01&&vRoot.x>2.&&vRoot.y>5.&&abs((vRoot.x-3.62)*.731+(vRoot.y-6.95)*.682+.13)<.21)discard; // no hairs through the collar
    if(vH>.01){float tall=clamp((hair.r-.5)*1.3+.66,0.,1.);if(vH>tall||bare>.8)discard;}
    vec3 coat=mix(vec3(.0025),vec3(.021,.020,.0205),vH)*(.55+.9*hair.g);
    vec3 skinC=mix(vec3(.012,.011,.012),vec3(.16,.035,.045),vC.y);
    diffuseColor.rgb=mix(coat,skinC,bare);
    float ao=smoothstep(.0,.95,vAO);diffuseColor.rgb*=mix(.35,1.,ao);`],
   ['#include <roughnessmap_fragment>','float roughnessFactor=mix(.66,.45,bare);'],
   ['#include <normal_fragment_maps>',`{vec3 side=normalize(cross(normal,vFlow));
     normal=normalize(normal+(1.-bare)*(side*(hair.g-.5)*.42+vFlow*((hair.b-.5)*.25+.12)));}`],
   ['#include <aomap_fragment>','{float o=smoothstep(.0,.95,vAO)*mix(.55,1.,vH);reflectedLight.indirectSpecular*=o;reflectedLight.indirectDiffuse*=o;reflectedLight.directSpecular*=mix(.45,1.,o);float dull=mix(.2+.55*vH*hair.b,1.,bare);reflectedLight.directSpecular*=dull;reflectedLight.indirectSpecular*=dull;}']]});

const std=(o,x)=>movable(new THREE.MeshPhysicalMaterial(o),x);
const weave={key:'weave',vHead:'varying vec3 vP;',vPos:'vP=position;',fHead:'varying vec3 vP;',frag:[['#include <map_fragment>','{float w=sin((vP.x+vP.y)*75.)*sin((vP.x-vP.y+vP.z)*75.);diffuseColor.rgb*=.93+.12*w;}']]};
const CU={uCol:{value:new THREE.Color()},uRain:{value:0},uT:{value:0}};
const M={
  navy:std({color:0x1a2742,roughness:.82,sheen:.5,sheenColor:0x3d5078,sheenRoughness:.5},weave),
  web:std({color:0x141f38,roughness:.7},weave),
  black:std({color:0x0b0c0f,roughness:.55}),
  collar:std({color:0xffffff,roughness:.5},{key:'collar',uniforms:CU,vHead:'varying vec3 vP;',vPos:'vP=position;',fHead:'varying vec3 vP;uniform vec3 uCol;uniform float uRain,uT;',
    frag:[['#include <map_fragment>',`{vec3 c=uCol;if(uRain>.5){float h=fract(atan(vP.z,(vP.y-6.95)*.73-(vP.x-3.62)*.68)/6.28318*2.+uT*.12);c=clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);c=c*c*.9+.02;}
      float s=(vP.x-3.62)*.731+(vP.y-6.95)*.682;c*=mix(1.,.72,smoothstep(.014,.0,abs(abs(s+.13)-.105)));diffuseColor.rgb=c;}`]]}),
  rain:std({color:0xffc400,roughness:.42,clearcoat:.3,clearcoatRoughness:.35,side:2}),
  rainD:std({color:0xd99a00,roughness:.5,side:2}),
  wood:std({color:0x7a4a24,roughness:.6}),
  gold:std({color:0xffc94a,roughness:.3,metalness:.55,side:2}),
  cap:std({color:0x2563f0,roughness:.75,side:2}),
  white:std({color:0xffffff,roughness:.9}),
  santa:std({color:0xc4141c,roughness:.8,side:2}),
  pink:std({color:0xff3f78,roughness:.9}),
  ruby:std({color:0xd0142c,roughness:.15,clearcoat:1}),
  green:std({color:0x2c9a3a,roughness:.2,clearcoat:1}),
  red:std({color:0xb81f18,roughness:.85,side:2}),
  nose:std({color:0x0b0a0b,roughness:.36,clearcoat:.45,clearcoatRoughness:.35},{key:'nose',vHead:'varying vec3 vP;',vPos:'vP=position;',fHead:'varying vec3 vP;',
    frag:[['#include <normal_fragment_maps>','{vec3 q=vP*34.;vec3 b=vec3(sin(q.x+2.*sin(q.y)),sin(q.y+2.*sin(q.z)),sin(q.z+2.*sin(q.x)));normal=normalize(normal+b*.07);}'],['#include <aomap_fragment>','{vec3 d=(vec3(vP.x,vP.y,abs(vP.z))-vec3(6.95,7.145,.115))/vec3(.12,.05,.06);float k=smoothstep(.55,1.25,length(d));reflectedLight.directSpecular*=k;reflectedLight.indirectSpecular*=k;reflectedLight.directDiffuse*=k;}']]}),
  tongue:std({color:0xe0868e,roughness:.42,clearcoat:.35,clearcoatRoughness:.3},{key:'tongue',vHead:'attribute vec4 tin;uniform float uTongue,uSway,uLoll;',
    // out: hangs and swings from the lip; in: lies flat behind the teeth
    vPos:'{float s=max(tin.w-1.15,0.);P0.z+=uSway*s*s*.9;P0.x-=abs(uSway)*s*s*.12;P0.x+=uLoll*s*s*.35;P0.y+=uLoll*s*.22;P0=mix(tin.xyz,P0,uTongue);}'}),
  teeth:std({color:0xe9dfca,roughness:.3}),
  claw:std({color:0xb9ab98,roughness:.5}),
  metal:std({color:0xd2d5da,roughness:.22,metalness:1}),
  tag:std({color:0xf4f4f0,roughness:.35,clearcoat:.4}),
  frame:std({color:0xffffff,roughness:.28,clearcoat:.6,clearcoatRoughness:.15},{key:'tortoise',vHead:'varying vec3 vP;',vPos:'vP=position;',fHead:'varying vec3 vP;',   // tortoiseshell, as in the video
    frag:[['#include <map_fragment>','{vec3 q=vP*vec3(9.,15.,9.);float n=sin(q.x+1.7*sin(q.y*.9+q.z))+sin(q.z*1.3+1.9*sin(q.x*.8))+.8*sin(q.y*1.2+2.*sin(q.z*.7+q.x));diffuseColor.rgb=mix(vec3(.022,.005,.003),mix(vec3(.115,.010,.008),vec3(.24,.036,.013),smoothstep(.6,2.,n)),smoothstep(-.9,.5,n));}']]}),
  lens:std({color:0x0c0806,roughness:.05,clearcoat:1,transparent:true,opacity:.9}),
};

// ---------- scene ----------
const R=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:false});
R.setPixelRatio(Math.min(devicePixelRatio,2));R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.15;
R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(26,1,1,200),dog=new THREE.Group();
scene.background=new THREE.Color(0xc9b6dc);scene.add(dog);
{ // the light a glossy black coat reflects: bright sky, two soft windows, dim ground
  const e=new THREE.Scene(),b=(c,i,w,h,x,y,z)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i),side:2}));m.position.set(x,y,z);m.lookAt(0,0,0);e.add(m)};
  e.add(new THREE.Mesh(new THREE.SphereGeometry(30,32,16),new THREE.ShaderMaterial({side:1,vertexShader:'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 v;void main(){float h=v.y;vec3 c=mix(vec3(.16,.14,.17),vec3(.55,.6,.74),smoothstep(-.1,.5,h));gl_FragColor=vec4(c,1.);}'})));
  b(0xffffff,7,16,8,2,16,5);b(0xfff1dc,4,8,9,14,6,14);b(0xdfe8ff,4,8,9,-15,7,-10);b(0xdfe8ff,3,6,10,4,6,-17);
  const p=new THREE.PMREMGenerator(R);scene.environment=p.fromScene(e,.03).texture;scene.environmentIntensity=.8;
}
const sun=new THREE.DirectionalLight(0xfff3e2,3.2);sun.position.set(7,18,11);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-13,right:13,top:9,bottom:-9,near:4,far:42});sun.shadow.bias=-.002;sun.shadow.normalBias=.06;sun.shadow.radius=5;scene.add(sun);
const rim=new THREE.DirectionalLight(0xdfe6ff,1.6);rim.position.set(-9,9,-12);scene.add(rim);
{ // ground: flat colour, plus the real shadow and a soft contact shade
  const g=new THREE.Mesh(new THREE.CircleGeometry(60,48).rotateX(-Math.PI/2),new THREE.ShadowMaterial({color:0x2a1a48,opacity:.42}));g.receiveShadow=true;scene.add(g);
  const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
  const blob=(px,pz,r,a)=>{const u=(px+8)*16,v=(pz+8)*16,q=x.createRadialGradient(u,v,0,u,v,r*16);q.addColorStop(0,`rgba(35,20,62,${a})`);q.addColorStop(1,'rgba(35,20,62,0)');x.fillStyle=q;x.fillRect(0,0,256,256)};
  blob(0,0,5.2,.42);blob(3.1,.92,1.3,.6);blob(3.5,-.92,1.3,.6);blob(-3.3,.92,1.3,.6);blob(-3.3,-.92,1.3,.6);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(16,16).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));m.position.y=.012;scene.add(m);
}

const part=(g,m,shadow=true)=>{const o=new THREE.Mesh(g,m);o.frustumCulled=false;o.castShadow=shadow;o.receiveShadow=true;o.customDepthMaterial=depth;dog.add(o);return o};
// small hard parts are placed once, then carry the same bend weights as the body
function fixed(g,mat4,w,m){g=g.index?g.toNonIndexed():g;g.applyMatrix4(mat4);const n=g.attributes.position.count,a=new Uint8Array(n*4);for(let i=0;i<n;i++)for(let q=0;q<3;q++)a[i*4+q]=w[q]*255;g.setAttribute('aw',new THREE.BufferAttribute(a,4,true));return part(g,m)}
const RIGID=[1,1,0],T=(x,y,z,rx=0,ry=0,rz=0)=>new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),new THREE.Vector3(1,1,1));
function frameAt(p,n,d){const N=new THREE.Vector3(...n),D=new THREE.Vector3(d[0],d[1],0);D.addScaledVector(N,-D.dot(N)).normalize();return new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(D,N),D,N).setPosition(...p)}
function slab(w,h,r,t){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);const g=new THREE.ExtrudeGeometry(s,{depth:t,bevelEnabled:true,bevelSize:.02,bevelThickness:.02,bevelSegments:2,curveSegments:6});g.translate(0,0,-t/2);return g}

const look={value:new THREE.Vector3(1,0,0)},lid={value:0};let tongue,harness=[],studs=[],hats={},shades=[],coats=[];
const ghost=movable(new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false}));
function build(J,buf){
  const G={};
  for(const p of J.parts){
    const g=p.fur!==undefined?new THREE.InstancedBufferGeometry():new THREE.BufferGeometry(),A=(n,C,o,s,k)=>g.setAttribute(n,new THREE.BufferAttribute(new C(buf,o,p.n*s),s,k));
    const unpack=(o,s)=>new THREE.BufferAttribute(Float32Array.from(new Int16Array(buf,o,p.n*s),v=>v/3000),s);g.setAttribute('position',unpack(p.pos,3));A('normal',Int8Array,p.nor,4,true);A('aw',Uint8Array,p.w,4,true);
    g.setIndex(new THREE.BufferAttribute(new(p.i32?Uint32Array:Uint16Array)(buf,p.idx,p.ni),1));
    if(p.fur!==undefined){A('fur',Int8Array,p.fur,4,true);A('ac',Uint8Array,p.c,4,true);g.setAttribute('shell',new THREE.InstancedBufferAttribute(Float32Array.from({length:SHELLS},(_,i)=>i/(SHELLS-1)),1));g.instanceCount=SHELLS}
    if(p.tin!==undefined)g.setAttribute('tin',unpack(p.tin,4));
    G[p.name]=g;
  }
  for(const n of['body','head']){part(G[n],furMat,false);
    // one plain copy casts the shadow, so the fur layers are only drawn once
    const g=new THREE.BufferGeometry();for(const a of['position','normal','aw'])g.setAttribute(a,G[n].attributes[a]);g.setIndex(G[n].index);part(g,ghost).receiveShadow=false;coats.push(G[n])}
  harness.push(part(G.harness,M.navy),part(G.webbing,M.web),part(G.flap,M.web));part(G.collar,M.collar);
  part(G.nose,M.nose);tongue=part(G.tongue,M.tongue);part(G.teeth,M.teeth);part(G.claws,M.claw);

  // eyes: the iris is drawn toward wherever Tug is looking
  const eyeMat=std({color:0xffffff,roughness:.06,clearcoat:1,clearcoatRoughness:.02},{key:'eye',uniforms:{uLook:look,uLid:lid},vHead:'attribute vec3 ec;varying vec3 vE;varying float vS;',vPos:'vE=normalize(position-ec);vS=sign(ec.z);',
    fHead:'uniform vec3 uLook;uniform float uLid;varying vec3 vE;varying float vS;',frag:[['#include <map_fragment>',`{vec3 e=normalize(vE);vec3 lk=normalize(uLook+vec3(0.,0.,vS*.14));float a=acos(clamp(dot(e,lk),-1.,1.));float f=.5+.5*sin(atan(e.y,e.z*1.3)*46.);
      vec3 amber=mix(vec3(.47,.28,.105),vec3(.2,.1,.03),smoothstep(.35,.7,a)+.18*f);
      vec3 c=mix(vec3(.004),amber,smoothstep(.34,.41,a));c=mix(c,vec3(.018,.010,.008),smoothstep(.66,.8,a));
      if(e.y>.62-uLid*1.5)c=vec3(.006);diffuseColor.rgb=c;}`]]});
  const [hx,hy]=J.H,[ex,ey,ez]=J.EYE;
  for(const s of[1,-1]){const g=new THREE.SphereGeometry(.205,40,28).toNonIndexed(),c=[hx+ex-.02,hy+ey,s*(ez-.01)];g.setAttribute('ec',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3).map((_,i)=>c[i%3]),3));fixed(g,T(...c),RIGID,eyeMat)}

  // buckles, both sides
  const at=J.at;
  for(const s of[1,-1])for(const[k,h]of[['b1',.34],['b2',.34],['b3',.5],['b4',.26]]){const a=at[k],p=[a.p[0],a.p[1],a.p[2]*s],n=[a.n[0],a.n[1],a.n[2]*s],m=frameAt(p,n,a.d);
    const put0=(w,hh,y,z,mat,t=.05)=>fixed(slab(w,hh,.05,t),m.clone().multiply(T(0,y,z)),a.w,mat);const put=(...q)=>harness.push(put0(...q));
    put(.5,h,0,.03,M.black,.07);for(let i=-1;i<=1;i+=2)put(.4,.045,i*h*.24,.09,M.black,.03);if(k==='b3')put(.26,.2,.02,.1,M.black,.03)}
  // chest ring
  harness.push(fixed(new THREE.TorusGeometry(.15,.032,10,28),T(at.ring.p[0]+.03,at.ring.p[1]-.1,0,0,Math.PI/2,0),at.ring.w,M.metal));
  // collar rings and tag
  const t=at.tag.p,w=at.tag.w;
  fixed(new THREE.TorusGeometry(.12,.026,10,28),T(t[0]+.06,t[1]-.12,0,0,.3,0),w,M.metal);
  fixed(new THREE.TorusGeometry(.2,.026,10,32),T(t[0]+.12,t[1]-.5,0,0,1.4,0),w,M.metal);
  fixed(new THREE.TorusGeometry(.13,.028,10,28),T(t[0]+.02,t[1]+.0,.42,0,1.1,0),w,M.metal);
  const tm=T(t[0]+.17,t[1]-1.02,0,0,Math.PI/2,0);
  fixed(slab(.92,.56,.1,.05),tm,w,M.tag);
  // his name, on both sides
  M.name=std({color:0xffffff,roughness:.45,map:picture(512,312,(x,w,h)=>{x.fillStyle='#f4f4f0';x.fillRect(0,0,w,h);x.fillStyle='#14203c';x.textAlign='center';x.textBaseline='alphabetic';x.font='900 100px "Arial Black",Arial,Helvetica,sans-serif';
    const m=x.measureText('TUG'),k=Math.min(w*.94/m.width,h*.8/m.actualBoundingBoxAscent);x.translate(w/2,h/2);x.scale(w*.94/m.width,k*1.0);x.fillText('TUG',0,m.actualBoundingBoxAscent/2)})},{key:'name'});
  for(const[z,a]of[[.048,0],[-.048,Math.PI]])fixed(new THREE.PlaneGeometry(.86,.5),tm.clone().multiply(T(0,0,z,0,a,0)),w,M.name);

  dress(G,hx,hy,at);

  // sunglasses from the video
  const tube=(p,r,closed)=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p,closed),64,r,10,closed);
  // narrow lens, flat on top, lifted a little at the outer corner; o=1 is the outline of the frame
  const rimLine=(s,o)=>Array.from({length:56},(_,i)=>{const a=i/56*6.28318,c=Math.cos(a),n=Math.sin(a),X=Math.sign(c)*Math.abs(c)**.68*.45,Y=Math.sign(n)*Math.abs(n)**.7*(n>0?.2:.235),out=-s*X/.45,up=Math.max(0,n);
    const w=o*(.018+.032*up+.075*Math.max(0,out)**3*(n>-.2?1:.3));return new THREE.Vector2(X+c*w,Y+.045*out+n*w+o*.03*Math.max(0,out)**3*up)});
  const gx=hx+1.5,gy=hy+.03;
  for(const s of[1,-1]){const m=T(gx,gy,s*.55,0,Math.PI/2+s*.22,0),f=new THREE.Shape(rimLine(s,1));f.holes.push(new THREE.Path(rimLine(s,0)));
    shades.push(fixed(new THREE.ExtrudeGeometry(f,{depth:.05,bevelEnabled:true,bevelSize:.012,bevelThickness:.014,bevelSegments:2,curveSegments:4}).translate(0,0,-.025),m,RIGID,M.frame));
    shades.push(fixed(new THREE.ShapeGeometry(new THREE.Shape(rimLine(s,.25))),m,RIGID,M.lens));
    const e=new THREE.Vector3(-s*.53,.1,-.02).applyMatrix4(m);
    shades.push(fixed(tube([e,new THREE.Vector3(e.x-.28,e.y+.02,s*1.1),new THREE.Vector3(gx-.95,gy+.16,s*1.14),new THREE.Vector3(gx-1.45,gy+.12,s*1.12)],.034,false),T(0,0,0),RIGID,M.frame))}
  shades.push(fixed(tube([new THREE.Vector3(gx+.02,gy+.05,.13),new THREE.Vector3(gx+.07,gy+.1,0),new THREE.Vector3(gx+.02,gy+.05,-.13)],.04,false),T(0,0,0),RIGID,M.frame));
  M.lens.side=2;shades.forEach(o=>o.visible=false);
}

// ---------- the Closet's hats and coat ----------
function picture(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t}
function dress(G,hx,hy,at){
  const add=(h,g,m,mat)=>{(hats[h]||=[]).push(fixed(g,m,RIGID,mat))},H=(x,y,z=0,rx=0,ry=0,rz=0)=>T(hx+x,hy+y,z,rx,ry,rz);
  const dome=(a,b,c)=>new THREE.SphereGeometry(1,48,20,0,Math.PI*2,0,Math.PI/2).scale(a,b,c);
  // ball cap: dome, curved peak, button
  hats.cap=[part(G.cap,M.cap)];
  {const N=28,K=8,p=[],ix=[];for(const top of[0,1])for(let i=0;i<=N;i++)for(let k=0;k<=K;k++){const t=(i/N*2-1)*1.15,v=k/K,y=.55-.13*v-Math.sin(t)**2*(.03+.17*v)+top*.04*(1-v*.6);p.push(1.12*Math.cos(t)-.07+v*.85*Math.max(0,Math.cos(t*1.25))**.6,y+.09,1.0*Math.sin(t)*(1+.03*v))}
   const a=(N+1)*(K+1);for(const o of[0,a])for(let i=0;i<N;i++)for(let k=0;k<K;k++){const q=o+i*(K+1)+k;ix.push(q,q+1,q+K+1,q+1,q+K+2,q+K+1)}
   for(let i=0;i<N;i++){const q=i*(K+1)+K;ix.push(q,q+a,q+K+1,q+a,q+a+K+1,q+K+1)}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();add('cap',g,H(0,0),M.cap)}
  add('cap',new THREE.SphereGeometry(.08,16,10).scale(1,.6,1),T(...at.button.p),M.white);
  {const g=new THREE.SphereGeometry(1,28,8,0,6.2832,0,.32).rotateX(Math.PI/2).translate(0,0,-1).scale(.75,.75,.9);add('cap',g,frameAt(at.badge.p,at.badge.n,[0,1]).multiply(T(0,0,.035)),M.white)}
  // bandana: spotted cloth, knotted at the back
  // Thomas: whole marijuana leaves on the plant bandana, none cut off. Seven thin saw-toothed fingers from one point, the lowest pair hanging back, and a stem.
  // The cloth is painted as seen from straight above, unrolled from the crown: 1 step out from the middle = the same step down the cloth.
  const leaf=(x,r)=>{x.save();x.lineJoin='round';x.lineCap='round';
    const F=[[136,.4],[-136,.4],[84,.74],[-84,.74],[41,.95],[-41,.95],[0,1.08]],finger=(a,l)=>{const L=r*l,w=L*.125,n=7,q=[];
      for(let i=1;i<=n;i++){const t=i/(n+1),b=w*Math.sin(Math.PI*Math.min(1,t*.86+.1))**.8;q.push([b*1.22,-L*(t+.035)],[b*.84,-L*(t+.045)])}
      x.save();x.rotate(a*Math.PI/180);x.beginPath();x.moveTo(0,0);for(const[X,Y]of q)x.lineTo(X,Y);x.lineTo(0,-L);for(const[X,Y]of q.reverse())x.lineTo(-X,Y);x.closePath();
      return()=>{x.beginPath();x.moveTo(0,0);x.lineTo(0,-L*.86);x.stroke();x.restore()}};
    const stem=()=>{x.beginPath();x.moveTo(0,0);x.quadraticCurveTo(r*.02,r*.2,r*.05,r*.36);x.stroke()};
    x.strokeStyle='#0c3312';x.lineWidth=r*.15;stem();x.lineWidth=r*.09;for(const[a,l]of F){finger(a,l);x.stroke();x.restore()}
    x.strokeStyle='#2f9a26';x.lineWidth=r*.075;stem();for(const[a,l]of F){const vein=finger(a,l);x.fillStyle='#3fb52e';x.fill();x.strokeStyle='#17601a';x.lineWidth=r*.018;vein()}
    x.restore()};
  const REACH=2.3;                                                             // radians from the crown to the edge of the picture
  M.spots=std({color:0xffffff,roughness:.9,side:2,map:picture(2048,2048,(x,w,h)=>{x.fillStyle='#c8221c';x.fillRect(0,0,w,h);const k=w/2/REACH;
    // which way round his head (0 = front), how far down the cloth the middle sits, size
    for(const[a,d,r]of[[0,.77,.62],[108,.72,.55],[-108,.72,.55],[180,1.02,.56]]){x.save();x.translate(w/2,h/2);x.rotate(a*Math.PI/180);x.translate(0,d*k);leaf(x,r*k);x.restore()}})},{key:'spots'});
  {const g=G.bandana,p=g.attributes.position,u=new Float32Array(p.count*2);for(let i=0;i<p.count;i++){const X=p.getX(i)-hx+.1,Y=p.getY(i)-hy-.05,Z=p.getZ(i),t=Math.acos(Math.min(1,Y/Math.hypot(X,Y,Z)))/REACH/2,l=Math.hypot(X,Z)||1;u[i*2]=.5+t*Z/l;u[i*2+1]=.5-t*X/l}g.setAttribute('uv',new THREE.BufferAttribute(u,2))}
  hats.bandana=[part(G.bandana,M.spots),part(G.band,M.red)];
  {const[kx,ky]=at.knot.p;   // the knot, and two loose tails
   for(const[y,z,a]of[[.05,.09,.5],[-.05,-.09,-.5]])add('bandana',new THREE.SphereGeometry(1,20,14).scale(.12,.1,.17),T(kx-.03,ky+y,z,a,0,0),M.red);
   for(const s of[1,-1]){const N=14,K=4,p=[],ix=[];for(let i=0;i<=N;i++){const t=i/N,L=t*(s>0?1.5:1.3),w=(.06+.27*t)*(t>.72?(1-t)/.28*.9+.1:1);for(let k=0;k<=K;k++){const q=k/K*2-1;
      const up=s>0?1:-1;p.push(kx-.06-L*.42+.05*Math.sin(t*6+s)+q*w*.15,ky+up*(L*.42-.25*t*t)-.02+q*w*.8,s*(.06+L*1.0)+.05*Math.sin(t*7+q*2)-q*w*.25*s)}}
    for(let i=0;i<N;i++)for(let k=0;k<K;k++){const q=i*(K+1)+k;ix.push(q,q+1,q+K+1,q+1,q+K+2,q+K+1)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();add('bandana',g,T(0,0,0),M.red)}}
  // party hat
  M.party=std({color:0xffffff,roughness:.5,side:2,map:picture(512,512,(x,w,h)=>{x.fillStyle='#9a78ff';x.fillRect(0,0,w,h);x.strokeStyle='#ffd23f';x.lineWidth=44;for(let y=70;y<h;y+=150){x.beginPath();x.moveTo(0,y);x.lineTo(w,y);x.stroke()}})},{key:'party'});
  add('party',new THREE.ConeGeometry(.6,1.5,48,1,true),H(0,1.52,0,0,0,-.08),M.party);add('party',new THREE.IcosahedronGeometry(.19,3),H(.06,2.28),M.pink);
  // crown: a gold band rising to seven points, a ball on each, jewels round the front
  {const n=7,S=140,p=[],ix=[];for(let i=0;i<=S;i++){const a=i/S*Math.PI*2,u=i/S*n%1,z=Math.abs(u-.5)*2;for(const[r,y]of[[.8,0],[.83,.22],[.83+.1*z,.28+.46*z]])p.push(Math.cos(a)*r,y,Math.sin(a)*r)}
   for(let i=0;i<S;i++)for(let k=0;k<2;k++){const q=i*3+k;ix.push(q,q+1,q+3,q+1,q+4,q+3)}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();const m=H(-.13,.86,0,0,0,-.02).multiply(new THREE.Matrix4().makeScale(1.05,1,1.02));add('crown',g,m,M.gold);
   add('crown',new THREE.TorusGeometry(.82,.05,10,60).rotateX(Math.PI/2),m,M.gold);
   for(let i=0;i<n;i++){const a=i/n*Math.PI*2;add('crown',new THREE.SphereGeometry(.075,14,10),m.clone().multiply(T(Math.cos(a)*.93,.76,Math.sin(a)*.93)),M.gold);
    const b=(i+.5)/n*Math.PI*2;add('crown',new THREE.SphereGeometry(.095,16,12),m.clone().multiply(T(Math.cos(b)*.83,.15,Math.sin(b)*.83)),[M.ruby,M.cap,M.green][i%3])}}
  // Santa hat, only when the game is wearing it
  {const c=new THREE.CatmullRomCurve3([[-.05,.62,0],[-.1,1.2,-.05],[-.3,1.62,-.45],[-.45,1.55,-1.05],[-.5,1.0,-1.45]].map(q=>new THREE.Vector3(...q))),N=40,K=28,p=[],ix=[];
   for(let i=0;i<=N;i++){const t=i/N,o=c.getPoint(t),d=c.getTangent(t),r=1.02*(1-t)**.95+.09;for(let k=0;k<=K;k++){const a=k/K*Math.PI*2,q=new THREE.Vector3(1,0,0).addScaledVector(d,-d.x).normalize(),b=new THREE.Vector3().crossVectors(q,d);q.multiplyScalar(Math.cos(a)*r).addScaledVector(b,Math.sin(a)*r).add(o);p.push(q.x,q.y,q.z)}}
   for(let i=0;i<N;i++)for(let k=0;k<K;k++){const q=i*(K+1)+k;ix.push(q,q+K+1,q+1,q+1,q+K+1,q+K+2)}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();add('santa',g.scale(.96,1,.9),H(-.04,.08),M.santa);
   hats.santa.push(part(G.santaTrim,M.white));add('santa',new THREE.IcosahedronGeometry(.21,3),H(-.52,.97,-1.35),M.white)}
  // raincoat: coat, hood, toggles, pockets
  hats.raincoat=[part(G.coat,M.rain),part(G.hood,M.rain),part(G.hoodTrim,M.rainD),part(G.coatTrim,M.rainD),part(G.pocket,M.rainD)];
  for(const s of[1,-1])for(const a of at.toggles)hats.raincoat.push(fixed(new THREE.CapsuleGeometry(.05,.2,6,14).rotateZ(Math.PI/2),frameAt([a.p[0],a.p[1],a.p[2]*s],[a.n[0],a.n[1],a.n[2]*s],[0,-1]).multiply(T(0,0,.04)),a.w,M.wood));
  for(const a of at.studs)studs.push(fixed(new THREE.ConeGeometry(.115,.34,18).rotateX(Math.PI/2),frameAt(a.p,a.n,[nd0,nd1]).multiply(T(0,0,.15)),a.w,M.metal));
}
const nd0=.731,nd1=.682;
const COLLAR={red:'#d42222',blue:'#1f5fe0',green:'#2f9e38',spiked:'#34343e',gold:'#ffbe1c',rainbow:'#ffffff'}; // Thomas: with nothing bought he wears blue in 3D
function wear({collar='blue',hat='none',eyes}={}){
  if(eyes!==undefined)shades.forEach(o=>o.visible=eyes==='shades');        // Cool Shades go with any collar and hat
  CU.uCol.value.set(COLLAR[collar]||COLLAR.blue);CU.uRain.value=collar==='rainbow'?1:0;M.collar.metalness=collar==='gold'?.3:0;M.collar.roughness=collar==='gold'?.3:.5;
  M.collar.emissive.set(collar==='rainbow'?'#000000':COLLAR[collar]||COLLAR.blue);M.collar.emissiveIntensity=.3;     // stays bright in the shade under his chin
  HIDE.value={cap:1,santa:1,bandana:1.3,raincoat:2}[hat]||0;
  studs.forEach(o=>o.visible=collar==='spiked');for(const h in hats)hats[h].forEach(o=>o.visible=h===hat);
  harness.forEach(o=>o.visible=hat!=='raincoat');                        // the coat goes over the harness
}

// ---------- view ----------
const ctl=new OrbitControls(cam,canvas);ctl.enableDamping=true;ctl.enablePan=false;ctl.minDistance=11;ctl.maxDistance=60;ctl.maxPolarAngle=1.62;ctl.minPolarAngle=.25;
const mid=new THREE.Vector3(-.2,4.55,0);ctl.target.copy(mid);
const VIEWS={photo:[-62,12],front:[-8,7],side:[-90,5],back:[-205,12]};   // degrees round from the nose, degrees up
let hold=0,fly=null,fit=30;
const spot=(az,el,d)=>new THREE.Vector3().setFromSphericalCoords(d,Math.PI/2-el*Math.PI/180,Math.PI/2-az*Math.PI/180);
let seenW=0,seenH=0;
function size(){const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;seenW=w;seenH=h;R.setSize(w,h,false);cam.aspect=w/h;const old=fit;fit=Math.max(11.8/cam.aspect,h<480?13.2:11.6)/(2*Math.tan(13*Math.PI/180))+1;
  cam.setViewOffset(w,h,0,Math.round(h<480?h*.055:h*.03),w,h);cam.updateProjectionMatrix();return fit/old}
function go(v,now){if(v==='photo')hold=2;const[a,e]=VIEWS[v],narrow=v==='front'||v==='back',d=narrow?Math.max(fit*.72,11.6/(2*Math.tan(13*Math.PI/180))+1):fit;const to=spot(a,e,Math.min(d,58));
  if(now||still){cam.position.copy(mid).add(to);fly=null}else{const s=new THREE.Spherical().setFromVector3(cam.position.clone().sub(mid)),t=new THREE.Spherical().setFromVector3(to);let q=t.theta-s.theta;q-=Math.round(q/6.28318)*6.28318;fly={s,t,q,k:0}}}
canvas.addEventListener('pointerdown',()=>fly=null);
// Looked at on every frame, not on the resize event: an iPhone sends that before the turned screen has its new size, which left him stretched.
function refit(){const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h||(w===seenW&&h===seenH))return;const k=size();cam.position.sub(mid).multiplyScalar(k).add(mid);if(fly){fly.s.radius*=k;fly.t.radius*=k}}

// ---------- life ----------
let open=1,out=1,sway=0,swayV=0,az0=null,spin=0,idle=9,cyc=0,calm=9;
let yaw=0,nod=0,blink=3,wagT=0;
function live(t,dt){
  // turn the head toward the viewer, as far as a neck can go
  const d=cam.position,a=Math.atan2(-d.z,d.x-3.05),far=Math.abs(a)>2.3;
  const wantY=far?Math.sign(a)*.5:THREE.MathUtils.clamp(a+Math.sign(a)*.15*THREE.MathUtils.smoothstep(Math.abs(a),.5,1.2),-1.5,1.5),e=Math.atan2(d.y-7.5,Math.hypot(d.x-3,d.z)),wantN=far?0:THREE.MathUtils.clamp(e*.7,-.3,.35)-.17;
  const k=dt>5?1:1-Math.exp(-dt*3.2);yaw+=(wantY-yaw)*k;nod+=(wantN-nod)*k;
  U.uYaw.value=yaw;U.uNod.value=nod+(still?0:Math.sin(t*9)*.008*open);U.uTilt.value=still?0:Math.sin(t*.6)*.05;
  wagT+=dt>5?0:dt*(far?5:8);U.uWag.value=still?0:Math.sin(wagT)*.32;U.uBreath.value=still?0:open>.4?Math.sin(t*9)*.6:Math.sin(t*2.2)*.8;
  mouth(t,dt,d);
  // eyes meet the camera
  const v=d.clone().sub(new THREE.Vector3(3.05+1.9*Math.cos(yaw),7.8,-1.9*Math.sin(yaw))).normalize().applyAxisAngle(new THREE.Vector3(0,1,0),-yaw).applyAxisAngle(new THREE.Vector3(0,0,1),-nod);
  if(v.x<.75){const s=Math.sqrt(1-.5625)/Math.hypot(v.y,v.z);v.set(.75,v.y*s,v.z*s)}look.value.copy(v);
  if(t>blink+.16)blink=t+2.5+Math.random()*4;lid.value=!still&&t>blink?1:0;
}
// if a phone struggles, draw fewer pixels first, then fewer fur layers
let slow=0,count=0;
function pace(dt){if(dt>.09)return;slow+=dt;if(++count<50)return;const a=slow/count;slow=count=0;if(a<.03)return;
  const r=R.getPixelRatio();if(r>1.3){R.setPixelRatio(Math.max(1.25,r-.4));size()}else coats.forEach(g=>g.instanceCount=Math.max(3,g.instanceCount-1))}
// Mouth shut while you just look. Spin him and the tongue comes out, swings against the turn and goes back in.
function mouth(t,dt,d){
  const az=Math.atan2(d.z-mid.z,d.x-mid.x),jump=dt>5||az0===null;let v=0;
  if(!jump){v=az-az0;v-=Math.round(v/6.28318)*6.28318;v/=Math.max(dt,.004)}az0=az;
  const h=Math.min(dt,.05);spin+=(THREE.MathUtils.clamp(v,-5,5)-spin)*(1-Math.exp(-h*12));
  // while he is being spun: 1.7 s out, 1.6 s in, over and over, so one slow turn shows both
  if(Math.abs(spin)>.12){if(calm>.8)cyc=0;calm=0;cyc+=h;hold=cyc%3.3<1.7?.35:0;idle=Math.max(idle,4)}else calm+=h;
  hold-=h;idle-=h;if(idle<0){idle=11+Math.random()*8;if(!still)hold=Math.max(hold,2.4)}   // now and then, a short pant
  const want=hold>0?1:0,k=jump?1:1-Math.exp(-h*(want?9:5));
  // jaw leads on the way out, tongue leads on the way in
  if(want){open+=(1-open)*k;if(open>.45)out+=(1-out)*k}else{out+=(0-out)*k;if(out<.35)open+=(0-open)*k}
  CU.uT.value=t;
  if(jump){open=out=want;sway=swayV=0}
  else for(let i=0;i<3;i++){const q=h/3;swayV+=((THREE.MathUtils.clamp(-spin*.32,-.8,.8)-sway)*90-swayV*7)*q;sway+=swayV*q}
  const pant=still?0:Math.sin(t*9);
  U.uShut.value=.29*(1-open)+.025*pant*open;U.uTongue.value=out;U.uSway.value=sway+(still?0:Math.sin(t*1.7)*.05);U.uLoll.value=pant*.16+Math.min(Math.abs(spin)*.1,.35);
  tongue.visible=out>.03;
}
let last=0;
function frame(ms){const t=ms/1000,dt=last?Math.min(t-last,.1):9;last=t;refit();
  if(fly){fly.k=Math.min(1,fly.k+Math.min(dt,.05)/.9);const e=1-(1-fly.k)**3,{s,t:g,q}=fly;cam.position.setFromSpherical(new THREE.Spherical(s.radius+(g.radius-s.radius)*e,s.phi+(g.phi-s.phi)*e,s.theta+q*e)).add(mid);if(fly.k===1)fly=null}
  pace(dt);ctl.update();live(t,dt);R.render(scene,cam)}
size();go('photo',true);
const at=f=>new URL(f,import.meta.url),json=f=>fetch(at(f)).then(r=>{if(!r.ok)throw Error(f);return r.json()});
const[J,mesh]=await Promise.all([json('tug.json'),json('mesh.json')]);
const rest=opt.wait||(()=>{});await rest();const buf=Uint8Array.from(atob(mesh.mesh),c=>c.charCodeAt(0)).buffer;await rest();build(J,buf);wear(opt);
const tug={wear,go,shades(){const on=!shades[0].visible;shades.forEach(o=>o.visible=on);return on},
  play(){last=0;size();R.setAnimationLoop(frame)},stop(){R.setAnimationLoop(null)}};
if(self.HOLD)self.T3={THREE,scene,cam,ctl,R,U,live,go,frame,dog,mid,look,wear,tongue:()=>tongue,shades:tug.shades};
else if(opt.wait){await rest();if(R.compileAsync)await R.compileAsync(scene,cam);await rest();live(1,9);R.render(scene,cam)}   // made ready out of sight
else tug.play();
return tug;
}
