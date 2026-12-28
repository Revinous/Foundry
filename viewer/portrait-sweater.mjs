import * as T from "three";
export function knitSurface(cols=680,rows=80,{loft=1,fold=1}={}){
  if(!Number.isInteger(cols)||cols<3||!Number.isInteger(rows)||rows<2||![loft,fold].every(x=>Number.isFinite(x)&&x>=0&&x<=1.4))throw Error("Invalid knit");
  // Closed roll at the throat. The shoulder flare is a separate span of
  // the same revolved profile. Metre coordinates, seam at the back.
  const profile=new T.CatmullRomCurve3([
    [.053,-.16],[.054,-.127],[.061,-.118],[.068,-.119],[.073,-.133],
    [.074,-.15],[.07,-.157],[.078,-.159],[.102,-.169],[.17,-.192],[.235,-.25]
  ].map(([x,y])=>new T.Vector3(x,y,0)));
  const p=[],idx=[],uv=[];
  for(let j=0;j<=rows;j++){
    const t=j/rows,q=profile.getPoint(t);
    for(let i=0;i<=cols;i++){
      const a=i/cols*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
      const shear=fold*(.012*Math.sin(6*a-5*t)+.003*Math.sin(23*a+7*t)+.011*Math.cos(a*2+11*t));
      const f=a+shear+.012*Math.sin(4*a+8*t)+.008*Math.sin(8*a+t*2);
      const waist=Math.exp(-(((t-.59)/.075)**2));
      // Diagonal compression folds taper into the shoulders. Keep the angular seam periodic.
      const roll=t-.454-.065*Math.sin(2*a+.7)-.021*Math.sin(5*a-.32);
      const crease=fold*(.4+.26*Math.cos(3*a-.5)+.22*Math.sin(7*a))*
        (.006*Math.exp(-((roll/.062)**2))-.0032*Math.exp(-(((roll-.067)/.046)**2)));
      const sag=-.006+fold*(.0046*Math.cos(3*a-1.1)+.002*Math.sin(5*a-4*t)+.0026*Math.sin(a+.53));
      const buckle=fold*Math.sin(3*a+1.7)*Math.exp(-Math.pow((t-.49-.056*Math.sin(3*a))/.11,2));
      const wrinkle=.005*buckle+fold*(.002*Math.sin(8*a+4*t)+.0018*Math.cos(3*a-4*t));
      const seam=Math.exp(-(((t-.67-.012*Math.sin(5*a))/.014)**2));
      const r=q.x+.74*crease+.002*Math.cos(6*a+8*t)+loft*(.71+.22*Math.sin(a*7+t*11)+.15*Math.sin(a*28+t*6))*(.0012*Math.sin(f*112)+.0004*Math.cos(224*f))+
        wrinkle*(.4+waist)+.0017*seam+.0035*Math.sin(14*t+2*a)*waist;
      p.push(r*s,q.y+.0024*buckle+sag-.006*c+.0018*Math.cos(a*5+t),r*c*(t<.62?1.14:1.14-(t-.62)*1.1)-.018-.006*Math.max(0,-c));
      uv.push(f/(2*Math.PI),t+.015*buckle+.003*Math.sin(8*a+4*t)+crease*1.3);
      if(j&&i){
        const b=j*(cols+1)+i;
        idx.push(b,b-cols-2,b-1,b,b-cols-1,b-cols-2);
      }
    }
  }
  return {positions:p,indices:idx,uv};
}
export function sweater(head,settings={}){
  const {positions:p,indices:idx,uv}=knitSurface(680,80,settings);
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setIndex(idx);
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
  const normals=g.attributes.normal;
  for(let i=0;i<normals.count;i+=681){
    const avg=new T.Vector3().fromBufferAttribute(normals,i).add(new T.Vector3().fromBufferAttribute(normals,i+680)).normalize();
    for(const k of [i,i+680])normals.setXYZ(k,avg.x,avg.y,avg.z);
  }
  const m=new T.MeshPhysicalMaterial({color:0x882b1c,roughness:.97,sheen:.39,sheenColor:0x994834,sheenRoughness:.85,side:T.DoubleSide});
  m.onBeforeCompile=s=>{
    s.vertexShader="varying vec2 cloth;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\ncloth=uv;");
    s.fragmentShader="varying vec2 cloth;\n"+s.fragmentShader.replace("#include <color_fragment>",`
      float yarn=fract(sin(dot(floor(cloth*vec2(2800.,1030.)),vec2(12.9898,78.233)))*43758.5453);
      diffuseColor.rgb*=smoothstep(.0,.34,cloth.y)*.83+.17;
      float tension=sin(6.283185*(cloth.x*29.+cloth.y*2.1))+.5*sin(6.283185*(cloth.x*48.-cloth.y*4.));
      float loop=abs(fract(cloth.x*224.+.072*tension)-.5);
      float stitch=cos(6.283185*(cloth.y*76.-1.43*loop+.13*tension));
      float line=sin(cloth.x*6.283185*5.);
      float join=exp(-pow(abs(cloth.y-.618-.005*line)/.054,2.));
      diffuseColor.rgb*=(.54+.35*yarn+.14*stitch)*(1.-.55*join);
      diffuseColor.rgb*=.7+.3*smoothstep(.16,.39,cloth.y);
    `);
  };
  const mesh=new T.Mesh(g,m);mesh.castShadow=mesh.receiveShadow=true;head.add(mesh);
  // Short loose ends grow from actual knit triangles, with deterministic
  // roots and curled tips that follow the roll under rotation.
  let state=37;
  const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  const ends=[];
  for(let j=0;j<21600;j++){
    const i=Math.floor((.24+.71*random())*80)*681+Math.floor(random()*680);
    const at=k=>new T.Vector3().fromArray(p,3*k);
    const u=random(),v=random()*(1-u);
    const a=at(i).multiplyScalar(1-u-v).addScaledVector(at(i+1),u).addScaledVector(at(i+682),v);
    const n=new T.Vector3().fromBufferAttribute(normals,i);
    const d=at(i+1).sub(at(i)).normalize().multiplyScalar(random()-.5)
      .addScaledVector(at(i+681).sub(at(i)).normalize(),random()-.5).normalize();
    const length=.00045+.00165*random()**2;
    const b=a.clone().addScaledVector(n,length*.55).addScaledVector(d,length*.45);
    const c=b.clone().addScaledVector(d,length*.62).addScaledVector(n,length*(random()-.58));
    ends.push(...a,...b,...b,...c);
  }
  const fuzz=new T.BufferGeometry();
  fuzz.setAttribute("position",new T.Float32BufferAttribute(ends,3));
  head.add(new T.LineSegments(fuzz,new T.LineBasicMaterial({color:0xc57452,transparent:true,opacity:.11,depthWrite:false})));
  return mesh;
}
