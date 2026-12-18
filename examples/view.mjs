// Tiny diagnostic viewer. Positions are evaluated by the public scene library.
const vertex = `#version 300 es
layout(location=0) in vec3 point;
uniform mat4 world;
uniform mat3 view;
uniform vec2 fit;
out vec3 pos;
void main(){
  pos = view * ((world * vec4(point, 1.)).xyz - vec3(.01, .117, 0.));
  gl_Position = vec4(pos.xy * fit, -pos.z, 1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 pos;
out vec4 pixel;
uniform vec3 tint;
uniform float rough;
uniform float metal;
void main(){
  vec3 n = normalize(cross(dFdx(pos), dFdy(pos)));
  vec3 eye = vec3(0.,0.,1.);
  vec3 key = normalize(vec3(-.48,.68,.59));
  vec3 f = reflect(-eye,n);
  float diffuse = .32 + .78 * max(dot(n,key),0.);
  float rim = pow(1.-clamp(n.z,0.,1.), 3.);
  float shine = pow(max(dot(n,normalize(eye+key)),0.),mix(90.,6.,rough));
  float strip = exp(-pow(abs(f.x+.28-f.y*.34)*3.5,2.));
  vec3 lit = tint * diffuse + mix(vec3(.04),tint,metal) *
    (shine + strip * .85 + .65 * max(f.y,0.)) + rim * vec3(.12,.16,.18);
  pixel = vec4(pow(lit/(1.+lit*.5),vec3(1./2.2)),1.);
}`;

export function createView(canvas, scene) {
  const gl = canvas.getContext("webgl2", { antialias:true });
  if (!gl) throw new Error("This demo requires WebGL 2.");
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const uniform = name => gl.getUniformLocation(program,name);
  const loc = Object.fromEntries(["world","view","fit","tint","rough","metal"].map(k=>[k,uniform(k)]));
  const meshes = new Map();
  for (const mesh of scene.meshes) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.positions),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(mesh.indices),gl.STATIC_DRAW);
    meshes.set(mesh.id,{vao,count:mesh.indices.length});
  }
  return (current,pose,yaw,pitch) => {
    const ratio = window.devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth*ratio), h = Math.round(canvas.clientHeight*ratio);
    if (!w || !h) return;
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch);
    gl.uniformMatrix3fv(loc.view,false,[c,-s*b,s*a,0,a,b,-s,-c*b,c*a]);
    const scale = Math.min(w/.222,h/.194);
    gl.uniform2f(loc.fit,scale/w,scale/h);
    pose.nodes.forEach(({worldMatrix},i)=>{
      const node = current.nodes[i];
      if (!node.meshId) return;
      const mesh = meshes.get(node.meshId);
      const material = current.materials.find(m => m.id === node.materialId);
      gl.uniformMatrix4fv(loc.world,false,worldMatrix);
      gl.uniform3fv(loc.tint,material.baseColor);
      gl.uniform1f(loc.metal,material.metallic);
      gl.uniform1f(loc.rough,material.roughness);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_INT,0);
    });
  };
}
