// The face is one closed scattering volume. Cut two windows in the original
// latitude grid, zip the surrounding grid to concentric lid loops and return
// behind each globe. Only the narrow mucosal edges use separate materials.
import {Surface,mix,smooth,gauss as g} from "./surface.mjs";
import {facialUV} from "./paint.mjs";
import {radius} from "./eyes.mjs";

const count=88, layers=16;
const tilt=(c,side)=>(side?1:-1)*c.cant*.5/(c.fittedRim??(12.92-.52*c.portraitAnatomy));
const mm=v=>Math.round(v*1e4)*1e-7;
const point=(p,i)=>[p[3*i]*1000,p[3*i+1]*1000,p[3*i+2]*1000];

// Preserve the 45 x 18 upper and lower charts. Share the two corner
// vertices between upper and lower arcs. Walk counterclockwise from +x.
function rim(upper,lower,side,i){
  const start=side*45*18;
  return i<=44?point(upper,start+44-i):point(lower,start+17*45+i-44);
}

function loop(c,model,side,i,j,edge,deform){
  const [cx,cy,cz]=model.center(side?1:-1);
  const [ex,ey,ez]=edge;
  const theta=2*Math.PI*i/count,a=Math.cos(theta),b=Math.sin(theta);
  // Continue the canthal tilt out into the orbital loop. Projecting both
  // corners to the horizontal instead folds the last facets on closure.
  const X=cx+17.2*a,Y=cy+12.6*b+tilt(c,side)*17.2*a;
  if(j<0){
    // Turn away from the margin into the socket, keeping the opening clear
    // even when the eyelids meet. The closure cap lies behind the eyeball.
    const w=-j;
    if(w===1)return [ex,ey,ez-.54];
    if(w===2)return [cx+14.1*a,cy+10*b,cz-2];
    return [cx+10*a,cy+7*b,cz-16];
  }
  const t=j/layers;
  const x=mix(ex,X,t),y=mix(ey,Y,t);
  const skin=model.z(x,y),offset=deform(x,y,skin);
  const s=smooth((t-.3)/.7);
  const dx=offset[0]-x,dy=offset[1]-y;
  const px=x+dx*s,py=y+dy*s;
  // A smooth maximum keeps the orbital pad above the globe without a
  // hard change of tangent where the orbital skin takes over.
  const radial=(px-cx)**2+(py-cy)**2;
  const cover=cz+Math.sqrt(Math.max(0,(radius+.94)**2-radial));
  const arch=Math.abs(b)**.85;
  const nasal=side?-a:a;
  const crease=i<44 ?
    .63*g((t-.28)/.18)-.49*g((t-.49-.07*nasal)/.094)+.47*g((t-.72)/.22)
    : .26*g((t-.21)/.14)-.14*g((t-.48+.08*nasal)/.16);
  const plane=skin+(offset[2]-skin)*s;
  const pad=plane+.5*(cover-plane+Math.hypot(cover-plane,2.42));
  const depth=(c.ocularDetail||0)*(c.eyeResponse||0);
  // A rolled tarsal edge merging into the thinner outer corner. Keep the
  // margin and socket loops fixed during every sample of a blink.
  const roll=i<44 ? .38*g((t-.15)/.13)-.31*g((t-.48+.04*nasal)/.09) :
    -.11*g((t-.44-.15*nasal)/.22)+.19*g((t-.18)/.115);
  const detail=c.lidContour||0;
  // Keep the entire wet margin welded. The shallow lower fold dissipates
  // into the cheek earlier medially. The upper pad has a distinct return.
  const fold=i<44 ? .48*g((t-.21)/.18)-.38*g((t-.56-.07*nasal)/.105)
    +.68*g((t-.73)/.24) : .19*g((t-.13)/.155)+.29*g((t-.52+.17*nasal)/.27);
  const weight=detail*(.84+.15*nasal);
  const z=mix(ez,pad,smooth(t/(.48-.1*weight)))+
    arch*mix(crease+depth*roll,fold,weight)*smooth(t/.12)*(1-smooth((t-.8)/.2));
  return [px,py,mix(z,plane,smooth((t-.75)/.25))];
}

// Angle zipper between two strictly ordered loops with different densities.
function zip(tri,outer,inner){
  const m=outer.length,n=inner.length;
  for(let i=0,j=0;i<m||j<n;){
    const u=outer[i%m].id,v=inner[j%n];
    const next=i+1<m?outer[i+1].angle:Math.PI*2+outer[0].angle;
    if(i<m&&(j===n||next<=(j+1)*2*Math.PI/n)){
      tri.push(u,outer[(i+1)%m].id,v);i++;
    }else{
      tri.push(u,inner[(j+1)%n],v);j++;
    }
  }
}

export function orbitalShell(c,model,part){
  const face=part("face"),p=face.xyz;
  const stride=168+Math.round(c.facialDetail*48)+(c.facialPlanes?(c.detail==="portrait"?48:16):0);
  const column=(j,i)=>1+(j-1)*stride+(i+stride)%stride;
  const holes=[];
  for(const side of [0,1]){
    const [cx,cy]=model.center(side?1:-1);
    let bottom=1,top=1;
    while(point(p,column(bottom+1,0))[1]<cy-15.5)bottom++;
    while(point(p,column(top,0))[1]<cy+15.5)top++;
    let left=0,right=0;
    for(let row=bottom;row<=top;row++){
      let l=0,r=0;
      while(point(p,column(row,l))[0]>cx-19.5)l--;
      while(point(p,column(row,l+1))[0]<=cx-19.5)l++;
      while(point(p,column(row,r))[0]<cx+19.5)r++;
      while(point(p,column(row,r-1))[0]>=cx+19.5)r--;
      left=row===bottom?l:Math.min(l,left);
      right=row===bottom?r:Math.max(r,right);
    }
    const inside=new Set(),border=[];
    for(let row=bottom;row<=top;row++)for(let k=left;k<=right;k++){
      const id=column(row,k);
      inside.add(id);
      if(row===top||row===bottom||k===left||k===right){
        const [x,y]=point(p,id);
        const angle=Math.atan2((y-cy-tilt(c,side)*(x-cx))/12.6,(x-cx)/17.2);
        border.push({id,angle:angle<0?angle+2*Math.PI:angle});
      }
    }
    holes.push({side,inside,border:border.sort((a,b)=>a.angle-b.angle)});
  }
  const next=new Surface(),remap=new Map();
  function copy(i){
    if(!remap.has(i)){
      remap.set(i,next.xyz.length/3);
      next.xyz.push(...p.slice(3*i,3*i+3));
      next.st.push(...face.st.slice(2*i,2*i+2));
    }
    return remap.get(i);
  }
  for(let k=0;k<face.tri.length;k+=3){
    const ids=face.tri.slice(k,k+3);
    if(!holes.some(h=>ids.every(i=>h.inside.has(i))))next.tri.push(...ids.map(copy));
  }
  const neutral=(x,y,z)=>[x,y,z];
  for(const hole of holes){
    const {side,border}=hole;
    // Bridge long diagonals across the four corners of the cut with
    // intermediate samples of the actual malar and brow surface.
    let boundary=border.map(x=>({...x,id:copy(x.id)}));
    for(const t of [.25,.50,.75]){
      const ring=boundary.map(({angle},i)=>{
        const [bx,by]=point(p,border[i].id);
        const [cx,cy]=model.center(side?1:-1);
        const x=mix(bx,cx+17.2*Math.cos(angle),t);
        const y=mix(by,cy+12.6*Math.sin(angle)+tilt(c,side)*17.2*Math.cos(angle),t);
        const v=[x,y,model.z(x,y)];
        return {angle,id:next.vertex(v,facialUV(v))};
      });
      boundary.forEach((q,i)=>{
        const j=(i+1)%ring.length;
        next.tri.push(q.id,boundary[j].id,ring[i].id,ring[i].id,boundary[j].id,ring[j].id);
      });
      boundary=ring;
    }
    const indices=[];
    for(let j=layers;j>=-3;j--){
      const row=[];
      for(let i=0;i<count;i++){
        const edge=rim(part("lid").xyz,part("lower").xyz,side,i);
        const v=loop(c,model,side,i,j,edge,neutral);
        row.push(next.vertex(v,facialUV(v)));
      }
      if(!indices.length)zip(next.tri,boundary,row);
      else{
        const outer=indices.at(-1);
        for(let k=0;k<count;k++){
          const b=(k+1)%count;
          next.tri.push(outer[k],outer[b],row[k],row[k],outer[b],row[b]);
        }
      }
      indices.push(row);
    }
    const [x,y,z]=model.center(side?1:-1);
    const center=next.vertex([x,y,z-18],facialUV([x,y]));
    const end=indices.at(-1);
    for(let k=0;k<count;k++)next.tri.push(end[k],end[(k+1)%count],center);
    hole.indices=indices;
  }
  Object.assign(face,next);
  return (positions,map,deform)=>{
    for(const {side,indices} of holes){
      for(let i=0;i<count;i++){
        const edge=rim(map.get("lid").xyz,map.get("lower").xyz,side,i);
        for(let row=0;row<indices.length;row++){
          const v=loop(c,model,side,i,layers-row,edge,deform);
          const base=3*indices[row][i];
          for(let k=0;k<3;k++)positions[base+k]=mm(v[k]);
        }
      }
    }
    return positions;
  };
}
