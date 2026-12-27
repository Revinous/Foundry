// Pull local fields into the registered atlas. Shared triangle boundaries
// are sampled once. Uncovered texels retain their captured response.
export function registeredField(mesh,chart,sample){
  const {width:w,height:h,values}=chart,{uv,indices,positions}=mesh;
  if(![w,h].every(k=>Number.isInteger(k)&&k>1&&k<=1024)||values.length!==w*h||
    !mesh.uv||uv.length*3!==positions.length*2||!uv.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
    throw Error("Invalid atlas");
  const seen=new Uint8Array(w*h),out=values.slice();
  let work=0;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const x0=uv[2*a]*w-.5,x1=uv[2*b]*w-.5,x2=uv[2*c]*w-.5;
    const y0=uv[2*a+1]*h-.5,y1=uv[2*b+1]*h-.5,y2=uv[2*c+1]*h-.5;
    const dx=x1-x0,dy=y1-y0,ex=x2-x0,ey=y2-y0,det=dx*ey-ex*dy;
    if(Math.abs(det)<1e-10)continue;
    const xMin=Math.ceil(Math.min(x0,x1,x2)),xMax=Math.floor(Math.max(x0,x1,x2));
    const yMin=Math.ceil(Math.min(y0,y1,y2)),yMax=Math.floor(Math.max(y0,y1,y2));
    work+=(xMax-xMin+1)*(yMax-yMin+1);
    if(work>64000000)throw Error("Excessive UV overlap");
    for(let y=yMin;y<=yMax;y++)for(let x=xMin;x<=xMax;x++){
      const k=y*w+x;
      if(seen[k])continue;
      const t=((x-x0)*ey-(y-y0)*ex)/det,u=(dx*(y-y0)-dy*(x-x0))/det;
      if(t<0||u<0||t+u>1)continue;
      seen[k]=1;
      const point=d=>1000*((1-t-u)*positions[3*a+d]+t*positions[3*b+d]+u*positions[3*c+d]);
      const v=sample(point(0),point(1),point(2),values[k]);
      if(!Number.isFinite(v))throw Error("Invalid skin response");
      out[k]=Math.max(0,Math.min(255,Math.round(v)));
    }
  }
  return {...chart,values:out};
}
