/*!
 * Linear skin reflectance ported from src/cizici/renk.ts.
 * Rest-space pores inspired by src/hucre/kubbe.wgsl, using compact support
 * and independent seeding here. No subject-specific data or textures.
 * https://github.com/EddizEge/nobody/tree/6d7ed038166e333833c3849921e12c53178f13fa
 *
 * MIT License
 *
 * Copyright (c) 2026 Ediz Ege Mercan
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

// 400..700 nm, 10 nm samples. HBO2 and HB extinction in cm^-1/M
// (OMLC, Gratzer & Kollias, https://omlc.org/spectra/hemoglobin/).
// XYZ matching functions and D65 daylight: CIE 1931 2° observer, D65.
// Melanin and baseline absorption: https://omlc.org/news/jan98/skinoptics.html
const HBO2 = [266232, 466840, 480360, 246072, 102580, 62816, 44480, 33209.2, 26629.2, 23684.4, 20932.8, 20035.2, 24202.4, 39956.8, 53236, 43016, 32613.2, 44496, 50104, 14400.8, 3200, 1506, 942, 610, 442, 368, 319.6, 294, 277.6, 276, 290];
const HB = [223296, 303956, 407560, 528600, 413280, 103292, 23388.8, 16156.4, 14550, 16684, 20862, 25773.6, 31589.6, 39036.4, 46592, 53412, 53788, 45072, 37020, 28324.4, 14677.2, 9443.6, 6509.6, 5148.8, 4345.2, 3750.12, 3226.56, 2795.12, 2407.92, 2051.96, 1794.28];
const X = [0.01431, 0.04351, 0.13438, 0.2839, 0.34828, 0.3362, 0.2908, 0.19536, 0.09564, 0.03201, 0.0049, 0.0093, 0.06327, 0.1655, 0.2904, 0.43345, 0.5945, 0.7621, 0.9163, 1.0263, 1.0622, 1.0026, 0.85445, 0.6424, 0.4479, 0.2835, 0.1649, 0.0874, 0.04677, 0.0227, 0.01136];
const Y = [0.000396, 0.00121, 0.004, 0.0116, 0.023, 0.038, 0.06, 0.09098, 0.13902, 0.20802, 0.323, 0.503, 0.71, 0.862, 0.954, 0.99495, 0.995, 0.952, 0.87, 0.757, 0.631, 0.503, 0.381, 0.265, 0.175, 0.107, 0.061, 0.032, 0.017, 0.00821, 0.0041];
const Z = [0.06785, 0.2074, 0.6456, 1.3856, 1.74706, 1.77211, 1.6692, 1.28764, 0.81295, 0.46518, 0.272, 0.1582, 0.07825, 0.04216, 0.0203, 0.00875, 0.0039, 0.0021, 0.00165, 0.0011, 0.0008, 0.00034, 0.00019, 0.00005, 0.00002, 0, 0, 0, 0, 0, 0];
const D65 = [82.7549, 91.486, 93.4318, 86.6823, 104.865, 117.008, 117.812, 114.861, 115.923, 108.811, 109.354, 107.802, 104.79, 107.689, 104.405, 104.046, 100, 96.3342, 95.788, 88.6856, 90.0062, 89.5991, 87.6987, 83.2886, 83.6992, 80.0268, 80.2146, 82.2778, 78.2842, 69.7213, 71.6091];

function linear(x,y,z){
  return [
    3.2404542*x-1.5371385*y-.4985314*z,
    -.969266*x+1.8760108*y+.041556*z,
    .0556434*x-.2040259*y+1.0572252*z
  ];
}
const sum=a=>a.reduce((v,w,i)=>v+w*D65[i],0);
// Divide by the channel responses to a white reflector under this sampled
// illuminant. The XYZ normalization cancels in the ratio.
const white=linear(sum(X),sum(Y),sum(Z));
const bands=D65.map((_,i)=>{
  const nm=400+i*10;
  return {
    pigment:6.6e10*nm**-3.33,
    base:7.84e7*nm**-3.255,
    scatter:2.3*(nm/500)**-1.421
  };
});

function range(name,value,min,max){
  if(!Number.isFinite(value)||value<min||value>max)
    throw new RangeError(name+" out of range");
}

/** Two-layer Kubelka-Munk, returns linear RGB reflectance, not lit radiance.
 * Inputs are local volume fractions, oxygen saturation and normalized contact.
 * Pass the flushed regional blood fraction before compression. Blanching is a
 * reversible art control, not an estimate of pressure or vascular dynamics.
 */
export function skinRGB(melanin,blood,oxygen,pressure=0){
  range("melanin",melanin,.005,.15);
  range("blood",blood,.001,.15);
  range("oxygen",oxygen,.3,.95);
  range("pressure",pressure,0,1);
  const perfusion=.001+(blood-.001)*(1-pressure);
  let x=0,y=0,z=0;
  for(let i=0;i<31;i++){
    const {pigment,base,scatter}=bands[i];
    const epidermis=1.6*(melanin*pigment+(1-melanin)*base);
    const extinction=5.356e-4*(oxygen*HBO2[i]+(1-oxygen)*HB[i]);
    const dermis=1.6*(perfusion*extinction+(1-perfusion)*base);
    const f=1+dermis/scatter;
    const substrate=f-Math.sqrt(f*f-1);
    const a=1+epidermis/scatter,q=Math.sqrt(a*a-1),t=q*scatter*.06;
    const s=Math.sinh(t),den=a*s+q*Math.cosh(t);
    const reflection=s/den, transmission=q/den;
    const r=reflection+transmission*transmission*substrate/(1-reflection*substrate);
    const value=D65[i]*(.47*r)/(1-.53*r);
    x+=value*X[i]; y+=value*Y[i]; z+=value*Z[i];
  }
  return linear(x,y,z).map((v,i)=>Math.max(0,Math.min(1,v/white[i])));
}

function hash(x,y,z,seed){
  let n=seed^Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return n^(n>>>16);
}

function fade(footprint,limit){
  const t=Math.min(1,footprint/limit);
  return 1-t*t*(3-2*t);
}

// A jittered pore with a low raised rim. Compact support (radius < .5
// cells) means that the nearest eight lattice points suffice at any seam.
function pores(x,y,z,seed){
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
  let total=0;
  for(let a=0;a<2;a++)for(let b=0;b<2;b++)for(let c=0;c<2;c++){
    const h=hash(i+a,j+b,k+c,seed);
    const u=x-(i+a)-((h&255)-127.5)*.0026;
    const v=y-(j+b)-(((h>>>8)&255)-127.5)*.0026;
    const w=z-(k+c)-(((h>>>16)&255)-127.5)*.0026;
    const radius=.27+(h>>>24)*.0007;
    const d=(u*u+v*v+w*w)/(radius*radius);
    if(d<1)total+=.033*(4*d-1)*(1-d)**3;
  }
  return total;
}

// Smooth interpolated signed field. Its narrow zero contours give breakup
// along folds without drawing a regular grid across the face.
function crease(x,y,z,seed){
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
  const u=fade(x-i,1),v=fade(y-j,1),w=fade(z-k,1);
  let value=0;
  for(let a=0;a<2;a++)for(let b=0;b<2;b++)for(let c=0;c<2;c++)
    value+=hash(i+a,j+b,k+c,seed)/2147483648*(a?1-u:u)*(b?1-v:v)*(c?1-w:w);
  return .002-.012*Math.exp(-55*value*value);
}

/** Signed height in mm along the outward normal. Sample undeformed positions
 * and bind the result to that point through expressions. Footprint is the
 * larger of pixel and geometry sample spacing in mm. UVs are never used.
 */
export function relief(xMm,yMm,zMm,footprintMm,seed){
  if(!Number.isFinite(xMm)||!Number.isFinite(yMm)||!Number.isFinite(zMm)||
     !Number.isFinite(footprintMm)||footprintMm<0||!Number.isSafeInteger(seed))
    throw new RangeError("Invalid microrelief sample");
  if(footprintMm>=.42)return 0;
  const s=seed^Math.trunc(seed/4294967296);
  // Orthonormal basis so a flat forehead cannot slice a whole layer of
  // jitter cells at the same depth. The spacing stays .43 mm on each axis.
  const u=(2*xMm-yMm+2*zMm)/(3*.43);
  const v=(2*xMm+2*yMm-zMm)/(3*.43);
  const w=(-xMm+2*yMm+2*zMm)/(3*.43);
  const fine=footprintMm<.14?fade(footprintMm,.14)*pores(u,v,w,s):0;
  return fine+fade(footprintMm,.42)*crease(xMm/1.8,yMm/1.8,zMm/1.8,s^0x4bc46e89);
}

/** Unit rest normal with the tangential height gradient subtracted.
 * Callers can rotate this normal with the skin frame after deformation.
 * A central difference at half a sample limits undersampled slope spikes.
 */
export function reliefNormal(x,y,z,footprint,seed,normal){
  if(!normal||normal.length!==3||!Array.from(normal).every(Number.isFinite))
    throw new RangeError("Invalid rest normal");
  const length=Math.hypot(...normal);
  if(!Number.isFinite(length)||length===0)throw new RangeError("Invalid rest normal");
  const [nx,ny,nz]=Array.from(normal,v=>v/length);
  const h=Math.max(.005,footprint*.5);
  const sample=(i,j,k)=>relief(x+i,y+j,z+k,footprint,seed);
  const gx=(sample(h,0,0)-sample(-h,0,0))/(2*h);
  const gy=(sample(0,h,0)-sample(0,-h,0))/(2*h);
  const gz=(sample(0,0,h)-sample(0,0,-h))/(2*h);
  const scale=1+nx*gx+ny*gy+nz*gz;
  const a=nx*scale-gx,b=ny*scale-gy,c=nz*scale-gz;
  const magnitude=Math.hypot(a,b,c);
  return [a/magnitude,b/magnitude,c/magnitude];
}
