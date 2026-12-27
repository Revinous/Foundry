const {sin,cos,exp,tanh,hypot,max,min,sqrt,PI}=Math;
// Each wavelength travels at its finite-depth gravity-wave speed.
const waves=[[.81,5.52,.009],[-2.02,8.3,.005],[1.7,12.5,.003],
             [5.7,-3,.002],[.57,1.1,.034],[.09,2.4,.019],
             [.13,.62,.05],[-.17,.82,.043],[.14,1.62,.027]];
export function heightAt(x,d,time,wind,depth,ripple=1) {
  if(!wind||depth<=0)return 0;
  let h=0;
  const envelope=tanh(max(depth,0)*4);
  const warp=.48*sin(x*.49+d*.83)+.29*cos(x*2-d*.91);
  for(const [a,b,s] of waves) {
    const k=hypot(a,b);
    const omega=sqrt(9.81*k*tanh(k*max(.2,depth)));
    const filter=(k>2?ripple:1)/(1+(k*.003*d)**2);
    const phase=x*a+d*b+warp-omega*time;
    h+=s*wind*sin(phase)*filter*(1+.6*tanh(d/21));
  }
  return h*envelope;
}

// Geometric normals from the exact displaced triangulation for the rest
// mesh. The renderer computes them afresh for each interpolated surface.
export function normals(mesh){
  const p=mesh.positions, n=Array(p.length).fill(0);
  for(let i=0;i<mesh.indices.length;i+=3){
    const a=mesh.indices[i]*3,b=mesh.indices[i+1]*3,c=mesh.indices[i+2]*3;
    const u=p[b]-p[a],v=p[b+1]-p[a+1],w=p[b+2]-p[a+2];
    const x=p[c]-p[a],y=p[c+1]-p[a+1],z=p[c+2]-p[a+2];
    for(const j of [a,b,c]){
      n[j]+=v*z-w*y;n[j+1]+=w*x-u*z;n[j+2]+=u*y-v*x;
    }
  }
  for(let i=0;i<n.length;i+=3){
    const len=hypot(n[i],n[i+1],n[i+2]);
    if(len===0)throw Error("Invalid wave normal");
    for(let j=i;j<i+3;j++)n[j]/=len;
  }
  return n;
}

export function gust(x,d,t) {
  const lag=.08*x+.03*d;
  const envelope=sin(PI*max(0,min(1,t/2)))**2;
  return envelope*(.53+.32*sin(5*t-lag)+.16*sin(9*t-lag*2.7));
}

// Seed each time sample from rest. The roots, deep water boundary and bed
// never travel. Temporal sampling is denser on water than on the sheltered bank.
export function animate(mesh,field,count) {
  const timesMs=Array.from({length:count},(_,i)=>Math.round(i*2000/(count-1)));
  const positions=timesMs.map(ms=>{
    const p=mesh.positions.slice();
    for(let i=0;i<p.length;i+=3)field(p,i,ms*.001);
    return p;
  });
  mesh.positions=positions[0].slice();
  return {meshId:mesh.id,timesMs,positions};
}
