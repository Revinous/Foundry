import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";

// CC0 MPFB targets from the same revision as clay-bust.mjs. Only the host
// resolves these pinned files. A direction is numeric data, never a path.
const hashes={
  "asym-cheek-1-l.target.gz": "92eca35327fc0462f0c8c4a515a70907ce452678c0a3e450d3eac3892c5be238",
  "asym-cheek-1-r.target.gz": "db11857c59eaa9dec14d0d3e34a8f440a1367b79f3b2899da66f7dac24cafc00",
  "asym-mouth-1-l.target.gz": "1918f8fac659202600b0698aebd9c190fa9e5133f6766981b7972f077bdddfae",
  "asym-mouth-1-r.target.gz": "4e5a6d775a253e63a1883576ba751ad924ac612c452a516b8b30b4752da87c0c",
  "chin-prominent-decr.target.gz": "4ed14cb51e7ea7b3ecd469a537733924353c683f3cfe545be182d18a220dcb4e",
  "chin-prominent-incr.target.gz": "e0d5ec5e213b88719def0f43ddaa7107796fc02f7447e2b2f140d9fe513a6ac8",
  "chin-width-decr.target.gz": "6c3aaca074630e89951184130a4a158b6f62c9d0cf57cf8eb828c445ff40c21a",
  "chin-width-incr.target.gz": "68764b6ec7c923597beaaf643f71c41f00c93639d9bb522c169c279db2ad299e",
  "forehead-temple-decr.target.gz": "5d14ac1b6b557a019f047a36af2685e03891c1d8e79ffd00030285bb45ecbdab",
  "forehead-temple-incr.target.gz": "78d577f63b0e481a4ab6fd76316887c4ec71f39fdc97764c89b92891790fe2c7",
  "head-age-decr.target.gz": "9952127abdd162c8d5a3cee5d368fa0bbdc6aab21fec799e9e8be84aa2351472",
  "head-age-incr.target.gz": "ea5b7b9404daa1f6b8ea14a11a0e8ae6a082e98d0d65f63cc2150057a168e396",
  "head-back-scale-depth-decr.target.gz": "86a1c69526aae30b4c307366d9e13157f9f2d5541b18205fbef2072b2bbf5470",
  "head-back-scale-depth-incr.target.gz": "2d37e5cc84c8431a98e1ff4ce66d725207b303aaacb0c97f52f3721ec234d0dd",
  "l-cheek-bones-decr.target.gz": "109d88ec6394cb3455073ae9f2a6038b8b4d6b57feeaf4633611bc60f27ed212",
  "l-cheek-bones-incr.target.gz": "ea5aa60abcc2926e61cdabf5d40701c2b23b3f8027f949cea0b80bcbc55df301",
  "l-cheek-volume-decr.target.gz": "202ff036e39abea154e0896ad34641184c5e8b77610dca9e1e8e4ce4a5db1bc4",
  "l-cheek-volume-incr.target.gz": "75bf330b96d0036c46f779ed003782c7380c77dd06c14fd80f1fa20a5093fee1",
  "l-eye-bag-decr.target.gz": "fda7aefa804aa2b27f4aac3eee02f43e1d874d79d3fa0a37b901bc654e139abb",
  "l-eye-bag-incr.target.gz": "45bd5a9415b7da13e42fb1b8f33e8023d2948cdfa27e40cf393496e827d754b4",
  "l-eye-eyefold-concave.target.gz": "1892d819bbcdfdc24f1ffe0368b73a9a0de999e3c94314058f04c34f08ffeae2",
  "l-eye-eyefold-convex.target.gz": "bf3e444656cb86343f77c3fab2046a561e5dafd49312cb469e50bc882bfbf607",
  "l-eye-eyefold-down.target.gz": "b7b1589f224ed9f12bbb8ece904144023fde8ffe85355304299d24f5f6d292e5",
  "l-eye-eyefold-up.target.gz": "fe10ce78fe291be9790f9d44a1653f39bc8f329497fa79719dbd93a998c33989",
  "mouth-angles-down.target.gz": "5c760f5bd32c6f7a0c3298840dcad2bc4a20eaf5dd167a7a548553d5c0e1f5d5",
  "mouth-angles-up.target.gz": "81fb84776356e4f1f1f99bd6f7d16707f385568ed585df4d1826de8ff76e778f",
  "mouth-cupidsbow-decr.target.gz": "69de11f939c169eb8d779332779039c88f12eddf2b617eb7470fa84f9ad2fd7e",
  "mouth-cupidsbow-incr.target.gz": "b8d7bfcdb811d56ab47d5a0c87c5de083695670a59126bb3e792cb8a0d760813",
  "mouth-lowerlip-height-decr.target.gz": "34a975ddaee05a6ea08d508e1c41099db97df400b58ed970f9ff57b186231bb5",
  "mouth-lowerlip-height-incr.target.gz": "13f667854a83f0c3a4481ec266bbe4d5f1dba6a403c884c1b6b44606cb41f513",
  "mouth-lowerlip-middle-down.target.gz": "9e366f7cf297365a36ed3b465761de8b3d1380b40d79454800c871cb2dba191c",
  "mouth-lowerlip-middle-up.target.gz": "3af85468bdd098424b04b1fddb5444b8c5eb598a1f440ebe55f99449ee4e0dc9",
  "mouth-lowerlip-volume-decr.target.gz": "01d4f0c2889b43d3b97e4c7c6179d1217214a7caa0073db36d09b2b4b6edcf18",
  "mouth-lowerlip-volume-incr.target.gz": "6eefdf010318ac86aa59aeefffdf1f7e566f280a04e9843003b0543b4dc99179",
  "mouth-philtrum-volume-decr.target.gz": "0a5f8f760c824d1998c26f56607be61a19a8b5e2d72ecced7e175d8ac2a7249f",
  "mouth-philtrum-volume-incr.target.gz": "17c101012d90e60e1e58a942589d2c40bd9b6d92e19b08be9dc961353992c8ef",
  "mouth-upperlip-height-decr.target.gz": "4fc144cee0d3fe91d69fc4192903e17f108eab99950685815be1ebb52ab69bbc",
  "mouth-upperlip-height-incr.target.gz": "4c221c1f99e6f7c253cea0b2a3bc29d44751932928693006b352fc7ece95f6d6",
  "mouth-upperlip-middle-down.target.gz": "769782ce9aa46300980866f13641a479526549066ad82cb1d6595241f83afee3",
  "mouth-upperlip-middle-up.target.gz": "b68b79808d10934db641649251b15ce18553bbcfd8c3d9f2e2cd6b4bc50fcb9d",
  "mouth-upperlip-volume-decr.target.gz": "b2f940f8187112ee233ddfcdfb4a025fa01ee878b17dc44c64971c96583e7caf",
  "mouth-upperlip-volume-incr.target.gz": "e11c109910b3941d5b6c809f6a1c28c12bf08f67f5c126d109002c1aacd43ef6",
  "r-cheek-bones-decr.target.gz": "f128fdcf1d91769a907dc2c74056edac427196c1900f875c34c03b01dee5b7af",
  "r-cheek-bones-incr.target.gz": "c608528b9e5e1c670179cfb502dab3d9478a77bb942f7c8186cd072a7369e9b9",
  "r-cheek-volume-decr.target.gz": "ea12455c7a85e7b3b5e6e4882b4b68823a00bcaef4ea048cc49be452a139c1bc",
  "r-cheek-volume-incr.target.gz": "4df3e61e843c2d3381ef534e90d347b6b8ea763428d69eba8ef2ed5ab0affb8c",
  "r-eye-bag-decr.target.gz": "c2c8b58210122cbe5e0effbc4d4a1f5a23dbea800f0a34af48fb16d52aff4b05",
  "r-eye-bag-incr.target.gz": "552483d9b4cd846d5bc864e6866d8bc9db79fdf44233cb30be2d084e5d4373d0",
  "r-eye-eyefold-concave.target.gz": "1ea63b71458091dd1ad112cf1d67ac0d385bfbcda628d885390e872998d950e9",
  "r-eye-eyefold-convex.target.gz": "578f61ea332d891d10f4fa65d8c6e0296ac9bee282fe1b3cc38e20869211d3fb",
  "r-eye-eyefold-down.target.gz": "a9225e4841241ef7a2d1f4db3b65d9caf09e23287f169f2d657a4bf9a95ff690",
  "r-eye-eyefold-up.target.gz": "902d0936322f5f18aaea3d37ba996f453040a55223e55c56aebff654832a0f97"
};
const vertical=["down","up"], side=["r","l"];
const channels={
  occipitalDepth:["head-back-scale-depth"], temples:["forehead-temple"],
  chinWidth:["chin-width"], chinProjection:["chin-prominent"], ageDetail:["head-age"],
  cheekbones:["cheek-bones",null,true], cheekVolume:["cheek-volume",null,true],
  underEye:["eye-bag",null,true], lidCrease:["eye-eyefold",["concave","convex"],true],
  lidFoldHeight:["eye-eyefold",vertical,true],
  mouthCorners:["mouth-angles",vertical], cupidBow:["mouth-cupidsbow"],
  philtrum:["mouth-philtrum-volume"], upperLipVolume:["mouth-upperlip-volume"],
  lowerLipVolume:["mouth-lowerlip-volume"], upperLipHeight:["mouth-upperlip-height"],
  lowerLipHeight:["mouth-lowerlip-height"], upperCenter:["mouth-upperlip-middle",vertical],
  lowerCenter:["mouth-lowerlip-middle",vertical], mouthAsymmetry:["asym-mouth-1",side],
  cheekAsymmetry:["asym-cheek-1",side]
};

export const clayDirectionSchema=Object.freeze({
  type:"object",additionalProperties:false,
  properties:Object.freeze(Object.fromEntries(Object.keys(channels).map(key=>[key,
    Object.freeze({type:"number",minimum:-1,maximum:1,default:0})])))
});

export function resolveClayDirection(direction){
  if(!direction||Array.isArray(direction)||typeof direction!=="object"||
     Object.keys(direction).some(k=>!Object.hasOwn(channels,k)))throw Error("Unknown clay direction");
  const resolved=[];
  for(const [key,[stem,ends,bilateral]] of Object.entries(channels)){
    if(!Object.hasOwn(direction,key))continue;
    const v=direction[key];
    if(!Number.isFinite(v)||Math.abs(v)>1)throw Error("Invalid clay control "+key);
    if(!v)continue;
    const end=(ends??["decr","incr"])[Number(v>0)];
    for(const prefix of bilateral?["l-","r-"]:[""]){
      const name=prefix+stem+"-"+end+".target.gz";
      if(!hashes[name])throw Error("Unregistered clay target");
      resolved.push({name,sha256:hashes[name],weight:Math.abs(v)});
    }
  }
  return resolved;
}

export function applyClayDirection(read,vertices,targets){
  for(const {name,sha256,weight} of targets){
    const bytes=read("morph/"+name);
    if(createHash("sha256").update(bytes).digest("hex")!==sha256)throw Error("Unexpected asset "+name);
    for(const line of gunzipSync(bytes).toString("utf8").split(/\r?\n/)){
      if(!/^\d/.test(line))continue;
      const [i,...delta]=line.trim().split(/\s+/).map(Number);
      delta.forEach((v,k)=>vertices[i][k]+=weight*v);
    }
  }
}
