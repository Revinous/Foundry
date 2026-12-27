import { test } from "node:test";
import assert from "node:assert/strict";
import { integrationStatus, mandatory, releaseScope } from "../tools/qualification.mjs";

test("autonomy is independent of distribution and requires every check",async()=>{
  assert.equal(mandatory.length,5);
  const full=Object.fromEntries(mandatory.map(k=>[k,true]));
  assert.equal(integrationStatus(full).fully_integrated,true);
  for(const k of mandatory){
    for(const bad of [false,undefined,1,"passed"]){
      assert.deepEqual(integrationStatus({...full,[k]:bad}),{fully_integrated:false,outstanding:[k]});
    }
  }
  assert.deepEqual(integrationStatus(Object.create(full)).outstanding,mandatory);
  const inventory=(await releaseScope()).unqualifiedByDefault;
  assert.ok(inventory.includes("capture.lidContact"));
  assert.ok(inventory.includes("humanoid.eyeResponse"));
  assert.ok(inventory.includes("workshop.render_film"));
  assert.ok(inventory.some(k=>k.startsWith("model.")));
});
