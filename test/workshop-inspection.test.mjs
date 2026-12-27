import assert from "node:assert/strict";
import test from "node:test";
import { Session, hash } from "../tools/workshop/session.mjs";
import { workshop } from "../tools/workshop/actions.mjs";
import { createRenderer } from "../tools/workshop/render.mjs";

async function create(t, renderer, staged) {
  const s = new Session(":memory:", {allowModeling:true});
  t.after(() => s.close());
  const api = workshop(s,renderer,["film","preview"]);
  const recipe = {
    version:1, materials:{gold:["#CE9322",0.5,0.4]},
    parts:[["base","gold",["box",[0,18,0],[10,36,10],1]],
      ["arm","gold",["box",[20,35,0],[40,6,12],1],"hinge"]],
    joints:[["hinge",[0,35,0],[0,0,1],2,65]],
  };
  await api.call("create",{base:0,request:"source",recipe});
  const edit = {op:"create",brief:"A moving arm"};
  if (staged) edit.instances = [{id:"a"},{id:"b",transform:{translation:[.2,0,0]},clock:{speed:0}}];
  await api.call("direct",{base:1,request:"cut",edit});
  return api;
}

test("inspection rejects malformed requests and a renderer returning a different view", async t => {
  const png = Buffer.from("stub");
  const api = await create(t,{dailies: async (draft,frames) => ({
    png, receipt:{frames,scene:draft.digest,production:hash(JSON.stringify(draft.film)),image:hash(png)},
  })},false);
  for (const view of [{parts:[]},{parts:["arm","arm"]},{pitch:94},{zoom:0},{wireframe:1},{path:"x"}])
    await assert.rejects(api.call("dailies",{frames:[0],view}),/Invalid|Unknown/);
  await assert.rejects(api.call("dailies",{frames:[0],view:{wireframe:true}}),/receipt mismatch/);
});

test("headless actor inspection is frame-specific and cannot change production or standard dailies",
  {skip:!process.env.FOUNDRY_PREVIEW_PYTHON},async t => {
    const renderer = await createRenderer({python:process.env.FOUNDRY_PREVIEW_PYTHON});
    t.after(()=>renderer.close());
    const api = await create(t,renderer,true);
    const frames = [15,1,7];
    const before = await api.call("dailies",{frames});
    const view = {actor:"a",parts:["arm"],wireframe:true,yaw:32,pitch:18,zoom:1.05};
    const inspect = (params, f=frames) => api.call("dailies",{frames:f,view:params});
    const wire = await inspect(view);
    assert.deepEqual(wire.receipt.view,view);
    assert.deepEqual(wire.receipt.frames,frames);
    assert.deepEqual(wire.receipt.samples,before.receipt.samples);
    assert.equal(wire.receipt.production,before.receipt.production);
    for (const patch of [{actor:"b"},{wireframe:false},{yaw:115},{zoom:.5},{parts:["base","arm"]}])
      assert.notEqual((await inspect({...view,...patch})).receipt.image,wire.receipt.image);
    assert.notEqual((await inspect(view,frames.toReversed())).receipt.image,wire.receipt.image);
    await assert.rejects(inspect({actor:"missing"}),/Unknown inspection actor/);
    await assert.rejects(inspect({parts:["hinge"]}),/Unknown inspection mesh part/);
    const after = await api.call("dailies",{frames});
    assert.equal(after.receipt.view,undefined);
    assert.equal(before.receipt.image,after.receipt.image);
    assert.equal((await api.call("storyboard")).revision,2);
    const single = await create(t,renderer,false);
    assert.ok((await single.call("dailies",{frames:[7],view:{parts:["arm"]}})).png.length);
    await assert.rejects(single.call("dailies",{frames:[7],view}),/Unknown inspection actor/);
  });
