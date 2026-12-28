// Stable artist-defined seeds for skin marks and material variation.
export function portraitTraits({seed=1,freckles=0,birthmark=0,weathering=0,oil=0,strength=1}={}){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||
    [freckles,birthmark,weathering,oil,strength].some(x=>!Number.isFinite(x)||x<0||x>1))
    throw Error("Invalid portrait traits");
  function sample(i){
    let n=(seed^Math.imul(i,0x9e3779b9))>>>0;
    n=Math.imul(n^(n>>>16),0x7feb352d);
    n=Math.imul(n^(n>>>15),0x846ca68b);
    return ((n^(n>>>16))>>>0)/4294967296;
  }
  return {seed,freckles,birthmark,weathering,oil,strength,
    offset:[sample(1)*220,sample(2)*220],
    spot:[(sample(3)<.5?-1:1)*(22+sample(4)*26),-22-sample(5)*39,1.6+sample(6)*5]};
}
