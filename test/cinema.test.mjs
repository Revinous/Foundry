import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { PNG } from "pngjs";
import { lensSample } from "../viewer/cinema.mjs";
import { createProduction } from "../dist/index.js";
import { compileStudio } from "../dist/studio.js";
import { createRenderer } from "../tools/workshop/render.mjs";

test("thin lens converges at the authored focus plane independently of antialiasing", () => {
  const camera = new PerspectiveCamera(35, 16 / 9, 0.01, 100);
  function projected(i, aperture, depth, focus=.25) {
    camera.position.set(0, 0, 0);
    camera.updateProjectionMatrix();
    lensSample(camera, 2, 3, {aperture,focus}, i, 1280, 720);
    camera.updateMatrixWorld();
    return new Vector3(.04, .15, -depth).project(camera);
  }
  for (let i=0;i<8;i++) {
    const delta=z=>projected(i,.07,z).sub(projected(i,0,z));
    assert.ok(delta(6.5).length()<1e-12);
    assert.ok(delta(4).length()>.001);
    assert.ok(delta(4).dot(delta(9))<0);
  }
  assert.throws(()=>projected(0,.05,3,-4),/Focus/);
});

const rig = {
  version:1, materials:{
    metal:["#CA8B46",.9,.18], tint:["#4A9ECF",.2,.38,[],{opacity:.48}],
  },
  parts:[
    ["pendulum","metal",["box",[0,-18,0],[9,43,7],1],"swing"],
    ["screen","tint",["box",[0,-18,8],[25,12,2],.5]],
    ["hub","metal",["ellipsoid",[0,0,0],[7,7,7]]],
  ],
  joints:[["swing",[0,0,0],[0,0,1],1,65]],
};

test("cinematic frames integrate motion and translucent surfaces without temporal history",
  {skip:!process.env.FOUNDRY_PREVIEW_PYTHON},async t=>{
    const renderer=await createRenderer({python:process.env.FOUNDRY_PREVIEW_PYTHON});
    t.after(()=>renderer.close());
    const scene=compileStudio(rig);
    const studio=await createProduction(scene);
    const cut=studio.start();
    const shot=cut.shots[0];
    shot.keys.length=1;
    const pixels=async (look,frames=[4])=>{
      if(look) shot.look=Array.isArray(look) ? look : [{frame:0,exposure:1,...look}];
      else delete shot.look;
      const {png}=await renderer.dailies({scene,film:{cut},digest:studio.revision},frames);
      return PNG.sync.read(png).data;
    };
    const diff=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0);
    const legacy=await pixels();
    const pinhole=await pixels({});
    assert.ok(diff(legacy,pinhole)>100000);
    for(const param of [{aperture:.1,focus:.6},{shutter:320},{reflections:0},{bloom:1},{keyYaw:40}])
      assert.ok(diff(pinhole,await pixels(param))>1000,JSON.stringify(param));
    const all={shutter:180,aperture:.05,bloom:.35};
    const pixelsAtFour=await pixels(all);
    const pair=await pixels(all,[13,4]);
    for(let y=0;y<270;y++)
      assert.ok(pixelsAtFour.subarray(y*1920,(y+1)*1920).equals(pair.subarray(y*3840+1920,(y+1)*3840)));
    // Interleave a legacy shot in the same viewport after cinematic frames.
    const other={...shot,id:"legacy"};
    delete other.look;
    cut.shots.push(other);
    const mixed=await pixels(all,[4,shot.frames+4]);
    for(let y=0;y<270;y++)
      assert.ok(legacy.subarray(y*1920,(y+1)*1920).equals(mixed.subarray(y*3840+1920,(y+1)*3840)));
    assert.equal(diff(legacy,await pixels()),0);
    // Stop geometry, hold the camera. The integration kernel must be stable.
    // Only the studio light track can move the reflections in the second run.
    shot.outMs=shot.inMs;
    const steady=await pixels(all,[0]);
    assert.equal(diff(steady,await pixels(all,[18])),0);
    const light=[{frame:0,keyYaw:-65},{frame:20,keyYaw:78}];
    assert.ok(diff(await pixels(light,[0]),await pixels(light,[18]))>10000);
  });
