const {sin,cos,PI,abs}=Math;
const blend=(p,q,f)=>p.map((v,i)=>v+(q[i]-v)*f);

// A rooted, irregular dome with three contour rings. The same surveyed
// surface drives every height, including the buried rim. Skip overhangs
// and large steps rather than bridging a gap to a neighbouring rock.
export function mossTuft(survey,[x,y,z],radius,strength,rand){
  const faces=[],buds=[],phase=2*PI*rand(),stretch=.67+.42*rand();
  const height=radius*(.116+.256*strength)*(.79+.5*rand());
  const lobes=Array.from({length:10},(_,i)=>{
    const a=phase-2*PI*(i+.18*rand())/10;
    const r=radius*(.79+.174*cos(3*a+phase)+.28*rand());
    return [r*cos(a),r*stretch*sin(a)];
  });
  let prev;
  const tip=[x,y+height,z];
  for(const [fraction,offset] of [[.41,.93],[.81,.58],[1,-.19]]){
    const row=[];
    for(const [u,v] of lobes){
      const a=x+u*fraction,b=z+v*fraction;
      const ground=survey(a,b);
      if(!Number.isFinite(ground)||abs(ground-y)>radius*.94)return;
      const h=height*(offset+.21*(rand()-.5));
      row.push([a,ground+h,b]);
    }
    for(let i=0;i<row.length;i++){
      const n=(i+1)%row.length;
      if(!prev)faces.push([tip,row[i],row[n]]);
      else faces.push([prev[i],row[i],prev[n]],[prev[n],row[i],row[n]]);
      if(fraction===.81){
        const q=blend(row[i],prev[i],.08+.84*rand());
        const apex=[q[0]+.006*rand(),q[1]+.003+.009*rand(),q[2]+.004*rand()];
        buds.push([q,blend(q,row[n],.28),apex]);
      }
    }
    prev=row;
  }
  return {faces,buds,rim:prev};
}
