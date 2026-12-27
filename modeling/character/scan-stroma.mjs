// Both disks use the same non-axisymmetric bed so the dark pupil stays
// immediately above the iris. Values are local millimetres, not measured anatomy.
export function stromaRelief(mesh,apex,phase=0){
  const positions=mesh.positions.slice();
  const [x,y,z]=apex;
  if(![x,y,z,phase].every(Number.isFinite))throw Error("Invalid iris origin");
  const normals=[];
  for(let i=0;i<positions.length;i+=3){
    const dx=positions[i]*1000-x,dy=positions[i+1]*1000-y;
    const a=Math.atan2(dy,dx)+phase,r=Math.hypot(dx,dy);
    if(r>5.5||Math.abs(positions[i+2]*1000-z+2.3)>.3)throw Error("Unexpected stroma bounds");
    const w=Math.min(1,r/2);
    const factor=1+w*(.009*Math.sin(3*a)+.006*Math.sin(7*a+.6)+.003*Math.sin(15*a));
    positions[i]=(x+dx*factor)*.001;
    positions[i+1]=(y+dy*factor)*.001;
    positions[i+2]+=w*(.015*Math.sin(11*a+2*r)+.011*Math.sin(5*a-3*r))*.001;
    normals.push(0,0,0);
  }
  const t=mesh.indices;
  for(let i=0;i<t.length;i+=3){
    const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
    for(let k=0;k<3;k++){
      const j=(k+1)%3,h=(k+2)%3;
      const v=(positions[b+j]-positions[a+j])*(positions[c+h]-positions[a+h])-
        (positions[c+j]-positions[a+j])*(positions[b+h]-positions[a+h]);
      for(const p of [a,b,c])normals[p+k]+=v;
    }
  }
  for(let i=0;i<normals.length;i+=3){
    const len=Math.hypot(...normals.slice(i,i+3));
    if(!(len>0))throw Error("Collapsed iris");
    for(let j=0;j<3;j++)normals[i+j]/=len;
  }
  return {...mesh,positions,normals};
}
