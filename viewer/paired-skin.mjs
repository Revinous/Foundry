export function bindPairedSkin(T, geometry, samples) {
  const count=geometry.getAttribute("position").count;
  if(!Array.isArray(samples)||!samples.length||samples.length>Math.min(count,50000))
    throw Error("Invalid paired skin coverage");
  const rgb=new Float32Array(4*count), response=new Float32Array(4*count);
  for(const row of samples){
    if(!Array.isArray(row)||row.length!==8||!Number.isSafeInteger(row[0])||
       row[0]<0||row[0]>=count||rgb[4*row[0]+3]||
       !row.slice(1).every(x=>Number.isFinite(x)&&x>=0&&x<=1)||row[7]<=.01)
      throw Error("Invalid paired skin sample");
    rgb.set([...row.slice(1,4),1],row[0]*4);
    response.set(row.slice(4),row[0]*4);
  }
  // Fade uncertainty in mesh space. UV seams and unrelated nearby surfaces
  // must not transport a measurement across empty space.
  const ids=geometry.getIndex()?.array;
  if(ids){
    const coverage=Float32Array.from({length:count},(_,i)=>rgb[i*4+3]);
    let frontier=coverage.slice();
    for(let ring=0;ring<3;ring++){
      const next=frontier.slice();
      for(let t=0;t<ids.length;t+=3){
        const a=ids[t],b=ids[t+1],c=ids[t+2];
        if(!frontier[a]||!frontier[b]||!frontier[c])next[a]=next[b]=next[c]=0;
      }
      for(let j=0;j<count;j++){
        if(frontier[j]&&!next[j])coverage[j]=[.08,.35,.72][ring];
      }
      frontier=next;
    }
    for(let i=0;i<count;i++)for(let k=0;k<4;k++){
      rgb[i*4+k]*=coverage[i];
      response[i*4+k]*=coverage[i];
    }
  }
  geometry.setAttribute("pairedColor",new T.BufferAttribute(rgb,4));
  geometry.setAttribute("pairedResponse",new T.BufferAttribute(response,4));
}

export function installPairedSkin(material){
  const compile=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+"-paired-v2";
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    const vars="varying vec4 vPair; varying vec4 vResponse;\n";
    const anchor="#include <lights_physical_fragment>";
    const spec="material.specularColor=mix(material.specularColor,vec3(.035+.006*moisture),unmasked);";
    if(!shader.vertexShader.includes("#include <begin_vertex>")||
       !shader.fragmentShader.includes(anchor)||!shader.fragmentShader.includes(spec))
      throw Error("Incompatible skin shader");
    shader.vertexShader=vars+"attribute vec4 pairedColor; attribute vec4 pairedResponse;\n"+
      shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvPair=pairedColor; vResponse=pairedResponse;");
    shader.fragmentShader=vars+shader.fragmentShader.replace(anchor,`
      float pairWeight=clamp(vPair.a,0.,1.);
      // Keep texture frequencies above the spatial resolution of the
      // samples. Only replace the broad colour field where supported.
      vec3 localBase=textureLod(map,vMapUv,4.).rgb;
      vec3 fineRatio=clamp(tex/max(localBase,vec3(.015)),vec3(.55),vec3(1.55));
      diffuseColor.rgb=diffuseColor.rgb*(1.-pairWeight)+vPair.rgb*fineRatio;
      roughnessFactor=roughnessFactor*(1.-pairWeight)+vResponse.a;
      ${anchor}
    `).replace(spec,spec+`
      // Polarization contrast modulates the existing lobe. It is not F0.
      material.specularColor*=1.+vResponse.rgb;
    `);
  };
}
