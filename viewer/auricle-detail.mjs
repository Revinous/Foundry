// Local subdivision of registered ears. Keep control-mesh indexing intact
// and re-evaluate the same interpolation stencils for each pose.
export function refineAuricles(T,geometry,relief=0,cartilage=0){
  if(!Number.isFinite(cartilage)||cartilage<0||cartilage>1)throw Error("Invalid cartilage detail");
  if(!Number.isFinite(relief)||relief<0||relief>1)throw Error("Invalid ear relief");
  const {position}=geometry.attributes,ids=geometry.index.array,count=position.count;
  const edges=new Map(),ring=new Map(),faces=[];
  const ramp=x=>Math.max(0,Math.min(1,x));
  const weight=Array.from({length:count},(_,i)=>{
    const x=Math.abs(position.getX(i))*1000,y=position.getY(i)*1000,z=position.getZ(i)*1000;
    return ramp((x-63)/8)*ramp((y+67)/12)*ramp((14-y)/14)*ramp((16-z)/13)*ramp((z+49)/14);
  });
  function edge(a,b,c){
    if(!(weight[a]||weight[b]))return;
    const key=Math.min(a,b)*count+Math.max(a,b);
    if(!edges.has(key))edges.set(key,{a,b,id:count+edges.size,opposite:[]});
    const e=edges.get(key);e.opposite.push(c);
    for(const i of [a,b]){
      if(!ring.has(i))ring.set(i,new Set());
      ring.get(i).add(e);
    }
    return e.id;
  }
  for(let i=0;i<ids.length;i+=3){
    const a=ids[i],b=ids[i+1],c=ids[i+2],u=edge(a,b,c),v=edge(b,c,a),w=edge(c,a,b);
    if(!u&&!v&&!w)faces.push(a,b,c);
    else if(u&&v&&w)faces.push(a,u,w,u,b,v,w,v,c,u,v,w);
    else {
      const [p,q,r,m,n]=!u?[b,c,a,v,w]:!v?[c,a,b,w,u]:[a,b,c,u,v];
      faces.push(p,m,r,m,n,r,m,q,n);
    }
  }
  const stencils=[];
  for(const [i,around] of ring){
    if(!weight[i]||around.size<3||[...around].some(e=>e.opposite.length!==2))continue;
    const alpha=.82*weight[i]*(around.size===3?.5625:.375);
    stencils.push([i,1-alpha,alpha/around.size,[...around].map(e=>e.a===i?e.b:e.a)]);
  }
  for(const [name,attr] of Object.entries(geometry.attributes)){
    const n=attr.itemSize,values=new Float32Array((count+edges.size)*n);
    values.set(attr.array);
    for(const {a,b,id} of edges.values())for(let j=0;j<n;j++)
      values[id*n+j]=.5*(values[a*n+j]+values[b*n+j]);
    geometry.setAttribute(name,new T.BufferAttribute(values,n));
  }
  geometry.setIndex(faces);
  function update(source,dest=geometry.attributes.position.array){
    dest.set(source);
    for(const [i,u,v,indices] of stencils)for(let j=0;j<3;j++){
      let x=source[3*i+j]*u;
      for(const k of indices)x+=source[k*3+j]*v;
      dest[i*3+j]=x;
    }
    for(const {a,b,id,opposite:o} of edges.values()){
      const v=o.length===2?.125*Math.min(weight[a],weight[b]):0;
      for(let j=0;j<3;j++)dest[id*3+j]=(.5-v)*(source[a*3+j]+source[b*3+j])+
        (v?v*(source[o[0]*3+j]+source[o[1]*3+j]):0);
    }
    if(dest!==geometry.attributes.position.array)return;
    geometry.attributes.position.needsUpdate=true;
    geometry.computeVertexNormals();
  }
  update(position.array);
  if(!relief&&!cartilage)return update;
  // A second pass smooths the outline. Use signed deviation from a
  // neighbourhood mean to recover the existing ridge and bowl. Never
  // assign ear landmarks by vertex number. Offsets are in metres.
  const first=geometry.attributes.position.array;
  const smooth=refineAuricles(T,geometry);
  const adjacency=new Map();
  for(const [a,b] of Array.from(edges.values(),e=>[e.a,e.b])){
    for(const [i,j] of [[a,b],[b,a]]){
      if(!adjacency.has(i))adjacency.set(i,[]);
      adjacency.get(i).push(j);
    }
  }
  const offsets=new Map();
  for(const [i,near] of adjacency){
    const x=position.getX(i);
    if(!weight[i]||Math.abs(x)<.071||near.length<3)continue;
    let sum=0,n=0;
    for(const j of near)for(const v of adjacency.get(j)){
      sum+=position.getX(v);n++;
    }
    const diff=x-sum/n;
    offsets.set(i,relief*weight[i]*.00125*Math.tanh(diff/.0024));
  }
  // In registered head space (mm), model small folds after subdivision.
  // Displace paired surfaces together. The same rest offsets follow the pose.
  // The exposure attribute is intrinsic and must only be attenuated once.
  const folds=[];
  if(cartilage){
    const {position:p,exposureLocal:exposure}=geometry.attributes;
    // Protect the helix in orthographic sections through the actual head.
    // A single global width would let the top and lobule ripple.
    const rims=new Map();
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)*1000,y=p.getY(i)*1000;
      if(Math.abs(x)<66||y< -49||y>7)continue;
      const row=Math.round(y);
      for(let j=row-2;j<=row+2;j++){
        const id=Math.sign(x)*100+j;
        rims.set(id,Math.max(rims.get(id)??0,Math.abs(x)-.45*Math.abs(y-j)));
      }
    }
    const bell=t=>Math.exp(-t*t);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)*1000,y=p.getY(i)*1000,z=p.getZ(i)*1000;
      const clear=(rims.get(Math.sign(x)*100+Math.round(y))??0)-Math.abs(x);
      const t=ramp((clear-1.35)/4);
      const w=cartilage*t*t*(3-2*t)*ramp((Math.abs(x)-67)/10)*ramp((y+44)/8)*
        ramp((2-y)/6)*ramp((z+24)/6)*ramp((3-z)/5);
      if(!w)continue;
      const ridge=-18+.014*(y+21)**2;
      const stem=bell((z-ridge)/2.15)*bell((y+23)/13);
      const fork=bell((z+13+.54*(y+14))/1.8)*bell((y+13)/5.3);
      const root=bell((y+16-.4*(z+8))/1.6)*bell((z+8)/5.8);
      const tip=bell((z+3.1)/2.45)*bell((y+25)/4.6);
      const lower=bell((z+11.7)/3.3)*bell((y+34)/2.7);
      const notch=bell((z+6.9)/2.2)*bell((y+33)/3.8);
      const groove=bell((z-ridge+4.1)/1.85)*bell((y+19)/14);
      const canal=bell((z+7.5)/3.4)*bell((y+25)/4.4);
      const fossa=bell((z+15)/2.4)*bell((y+8.5)/3.2);
      const depth=1.3*stem+1.42*fork+1.8*root+2.1*tip+1.4*lower-
        1.6*notch-1.25*groove-2.4*canal-1.05*fossa;
      folds.push([3*i,.001*w*Math.sign(x)*depth]);
      if(exposure)exposure.array[i]*=Math.exp(-w*(.67*canal+.19*notch+.22*groove+.21*fossa));
    }
    if(exposure)exposure.needsUpdate=true;
  }
  function animate(source){
    update(source,first);
    for(const [i,d] of offsets)first[3*i]+=d;
    for(const {a,b,id} of edges.values())first[3*id]+=.5*((offsets.get(a)??0)+(offsets.get(b)??0));
    smooth(first);
    if(folds.length){
      const out=geometry.attributes.position;
      for(const [j,d] of folds)out.array[j]+=d;
      out.needsUpdate=true;
      geometry.computeVertexNormals();
    }
  }
  animate(position.array);
  return animate;
}
