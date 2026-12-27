// Trace a crease or raised rim through 3D landmarks in head-local mm.
// Both geometric displacement and the finer UV relief can sample this
// same curve. Distance includes depth so the back of the head stays clear.
export function foldProfile(points,{widthMm=1}={}){
  if(!Array.isArray(points)||points.length<2||points.length>128||
     !points.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))||
     !Number.isFinite(widthMm)||widthMm<=0)throw Error("Invalid fold profile");
  const bounds=[0,1,2].map(i=>{
    const a=points.map(p=>p[i]);
    return [Math.min(...a)-4*widthMm,Math.max(...a)+4*widthMm];
  });
  const segments=points.slice(1).map(([x,y,z],i)=>{
    const [a,b,c]=points[i],u=x-a,v=y-b,w=z-c;
    const length2=u*u+v*v+w*w;
    if(!Number.isFinite(length2)||length2<=0)throw Error("Invalid fold segment");
    return {a,b,c,u,v,w,length2};
  });
  return (x,y,z)=>{
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))throw Error("Invalid fold sample");
    if(x<bounds[0][0]||x>bounds[0][1]||y<bounds[1][0]||y>bounds[1][1]||z<bounds[2][0]||z>bounds[2][1])return 0;
    let nearest=Infinity;
    for(const {a,b,c,u,v,w,length2} of segments){
      const i=x-a,j=y-b,k=z-c,t=Math.max(0,Math.min(1,(i*u+j*v+k*w)/length2));
      nearest=Math.min(nearest,(i-u*t)**2+(j-v*t)**2+(k-w*t)**2);
    }
    return Math.exp(-nearest/(widthMm*widthMm));
  };
}
