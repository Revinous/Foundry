// The two surfaces use the same horizontal parameter and contact curve.
// Author in head-local millimetres, Surface.vertex performs the only conversion.
import {gauss as g,smooth} from "./surface.mjs";

export function lipGrid(detail) {
  if(detail==="preview")return [64,16];
  if(detail==="portrait")return [128,32];
  throw Error("Unknown lip detail");
}

export function sculptLips(part,c,z,seam){
  const [n,m]=lipGrid(c.detail);
  const half=c.mouthWidth/2;
  const envelope=u=>Math.max(0,4*u*(1-u))**.78;
  const contact=x=>1.45+.29*g(x/5)-.14*g((Math.abs(x)-11)/5);
  for(const upper of [true,false]){
    part(upper?"lip":"blush").patch(n,m,(u,v)=>{
      const x=(2*u-1)*half,h=envelope(u),t=upper?v:1-v;
      const a=Math.abs(x),side=x/half;
      // Cupid's bow and central tubercle above, twin soft pads below.
      // Keep a narrow buried return at the corners so no triangle collapses.
      const peaks=g((a-half*.25)/(half*.158));
      const bow=c.bowHeight*(peaks-.55*g(x/3.4));
      const contour=c.facialPlanes||0;
      const border=upper?5.12+bow+.36*peaks-.18*side:
        7.17+.83*g((x+.55)/9)-.22*g(x/3.2)+.21*side;
      const rounded=upper?5.37+c.bowHeight*(.77*g((a-half*.25)/(half*.208))-.34*g(x/4.6))
        -.31*side+.12*Math.sin(x*.39):7.21+.58*g((x-.4)/9.7)-.12*g(x/3)+.28*side;
      const span=.12+c.fullness*h*(border+contour*(rounded-border))*(1+.09*c.vermilion+.045*c.facialDetail);
      const padding=(c.lipRoll||0)*h*(upper?1.57+.36*peaks:1.16);
      // Let the reconstructed mouth fan out into the cheeks without
      // displacing the closed seam or flattening the double peak.
      const rest=(c.referenceFit||0)*h*(upper?1.04+.82*g((a-13)/6):.52);
      const y=seam(x)+(upper?1:-1)*(span+padding+rest)*t;
      const bulk=upper?.79*g(x/4.1)+.37*g((a-9.5)/5.3):
        c.lowerCushion*(.58+.42*g((a-5.6)/5.3));
      const roll=Math.sin(Math.PI*t);
      const crest=upper?.35*g((t-.84)/.1):.14*g((t-.8)/.13);
      const furrows=.04*Math.sin(2.9*x+.65*t+Math.sin(.6*x))*roll;
      const depth=contact(x)*(1-smooth((t-.22)/.78))+
        (1.05+.31*c.vermilion+bulk)*roll*(1-.46*t)+crest*t+furrows;
      const taper=1-contour*(.43*smooth((t-.68)/.32)+.11*roll);
      if(c.lipRoll){
        // Curved vermilion with a central tubercle and lateral pads.
        // Displace only inside the lip. Keep the closed seam and corners.
        const lobes=upper?1.15*g(x/4.6)+.68*g((a-10.2)/4.2):1.04*g((a-6.1)/5.8)+.18*side;
        const groove=.032*Math.sin(3.52*x+1.44*Math.sin(x*1.65)+t*side*2.8);
        const interior=(.45*lobes+groove-.94*t-(c.referenceFit||0)*.79*g((a-12)/9))*roll*h;
        const feather=smooth((t-.48)/.52);
        return [x,y,z(x,y)+h*depth*taper*(1-.94*feather*c.lipRoll)-.12+
          c.lipRoll*h*interior*(1-feather)];
      }
      return [x,y,z(x,y)+h*depth*taper-.12];
    });
  }
  part("seal").sweep(u=>{
    const x=half*(2*u-1),y=seam(x);
    return [x,y,z(x,y)+envelope(u)*contact(x)-.19];
  },u=>.055+.135*envelope(u),n,8);
  part("innerLip").patch(n,8,(u,v)=>{
    const x=half*(2*u-1),y=seam(x)+(v-.5)*(.18+4.1*envelope(u));
    return [x,y,z(x,y)+envelope(u)*1.04-.1];
  });
}

// Coordinates, named IDs and pose samples are portable. Vertex indices are
// local to one topology. Require the evaluated grid including winding and UVs.
export function faceBindings(scene,detail){
  const [n,m]=lipGrid(detail);
  const require=value=>{if(!value)throw Error("Invalid facial correspondence");};
  require(scene.units==="m"&&scene.up==="Y");
  const anchors={};
  const read=(id,cols,rows,copies=1)=>{
    const meshes=scene.meshes.filter(s=>s.id===id);
    const owners=scene.nodes.filter(node=>node.meshId===id);
    require(meshes.length===1&&owners.length===1&&owners[0].parentId==="head");
    const {positions,uv,indices}=meshes[0],count=(cols+1)*(rows+1)*copies;
    require(positions.length===count*3&&indices.length===6*cols*rows*copies&&uv.length===count*2);
    const samples=scene.clips[0].meshSamples.filter(s=>s.meshId===id);
    require(samples.length===1);
    const track=samples[0];
    require(track.timesMs.length>0&&track.timesMs.length===track.positions.length&&
      track.positions.every(p=>p.length===positions.length));
    for(let i=0,k=0;i<count;i++){
      const x=i%(cols+1),y=Math.floor(i/(cols+1))%(rows+1);
      require(uv[i*2]===Math.round(x/cols*1e5)/1e5&&uv[i*2+1]===Math.round(y/rows*1e5)/1e5);
      if(x===cols||y===rows)continue;
      const b=i+cols+1;
      for(const j of [i,i+1,b,b,i+1,b+1])require(indices[k++]===j);
    }
    return (name,u,v,copy=0)=>{
      const vertex=((rows+1)*copy+v*rows)*(cols+1)+u*cols;
      const at=p=>p.slice(3*vertex,3*vertex+3);
      const rest=at(positions),poses=track.positions.map(at);
      require(!Object.hasOwn(anchors,name)&&Number.isInteger(vertex)&&vertex>=0&&vertex<count&&
        [...rest,...poses.flat()].every(Number.isFinite));
      anchors[name]={mesh:id,uv:[u,v],vertex,rest,poses,timesMs:track.timesMs};
    };
  };
  const top=read("lip",n,m),bottom=read("blush",n,m),lid=read("lid",44,17,2);
  for(const [side,s,copy] of [["left",-1,0],["right",1,1]]){
    top(side+"Bow",.5+s/8,1);
    bottom(side+"Pad",.5+s/8,.5);
    lid(side+"InnerCanthus",s<0?1:0,0,copy);
    lid(side+"OuterCanthus",s<0?0:1,0,copy);
  }
  top("philtrumBase",.5,1);
  top("tubercle",.5,.375);
  bottom("lowerBorder",.5,0);
  for(const [name,u] of [["leftCorner",0],["leftMargin",.375],["center",.5],["rightMargin",.625],["rightCorner",1]]){
    top(name+"Upper",u,0);
    bottom(name+"Lower",u,1);
    const a=anchors[name+"Upper"],b=anchors[name+"Lower"];
    require(a.rest.every((x,i)=>x===b.rest[i])&&a.timesMs.length===b.timesMs.length&&
      a.timesMs.every((t,i)=>t===b.timesMs[i]&&a.poses[i][1]>=b.poses[i][1]));
  }
  return {version:1,space:"head",units:"m",detail,anchors};
}
