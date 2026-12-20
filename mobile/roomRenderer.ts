import type { ExpoWebGLRenderingContext } from "expo-gl";
import { OrthographicCamera, Matrix4, Vector3 } from "three";
import { anchors, bedroom, Part } from "./bedroom";
export type Scene = {
  angle: number;
  tilt: number;
  zoom: number;
  sun: number;
  light: boolean;
  open: number;
  fan: boolean;
  heat: number;
  mode: string;
  quiet: boolean;
  living: boolean;
};
const vertex = `attribute vec3 p,n,c;
uniform mat4 vp,world;
varying vec3 P,N,C;
void main(){P=(world*vec4(p,1.)).xyz; N=mat3(world)*n; C=c;gl_Position=vp*vec4(P,1.);}`;
const fragment = `precision highp float;
varying vec3 P,N,C;
uniform float sun,heat,lamp,pulse,particle,fan,living;
float blob(vec2 v){return exp(-dot(v,v));}
void main(){
vec3 n=normalize(N);
float sky=.57+.18*sun+.14*n.y;
float key=max(0.,dot(n,normalize(vec3(-.8,.65,.35))));
vec3 col=C*(vec3(.77,.78,1.)*sky+vec3(.21,.17,.08)*sun+key*sun*.23);
float corner=min(P.x+2.92,P.z+2.63);
float ao=1.-.22*exp(-max(.0,corner)*5.)*step(.1,corner)-.21*exp(-max(P.y-.04,0.)*5.);
if(P.y<.13){
ao-=.30*blob((P.xz-vec2(-2.35,2.13))/.32);ao-=.29*blob((P.xz-vec2(2.13,-1.91))/.57);ao-=.3*fan*blob((P.xz-vec2(2.1,1.6))/.43);
ao-=.47*exp(-length(max(abs(P.xz-vec2(.19,-.42))-vec2(1.23,1.78),vec2(0.)))*6.);
ao-=.36*blob((P.xz-vec2(.19,-.46))/vec2(1.55,2.1));
ao-=.32*blob((P.xz-vec2(2.1,-1.95))/.62);
ao-=.3*blob((P.xz-vec2(-2.,-2.))/.73);
ao-=.29*fan*blob((P.xz-vec2(2.08,1.58))/.53);}
if(P.y<.13&&living>.5){ao-=.34*blob((P.xz-vec2(.05,.32))/vec2(1.78,.66));ao-=.24*blob((P.xz-vec2(.05,-.62))/vec2(1.1,.72));}
if(P.z< -2.46){ao-=.23*blob((P.xy-vec2(-1.68,2.28))/vec2(.83,.22));ao-=.23*blob((P.xy-vec2(1.77,2.56))/vec2(.63,.64));}
if(P.z< -2.46)ao-=.22*blob((P.xy-vec2(.24,1.))/vec2(1.6,1.13));
col*=clamp(ao,.38,1.);
vec3 l=vec3(2.1,1.44,-1.95)-P;
col+=lamp*vec3(.57,.32,.09)*(.32+.68*max(0.,dot(n,normalize(l))))/(.65+dot(l,l));
col+=heat*vec3(.56,.22,.04)*blob((P.xz-vec2(-2.55,.45))/vec2(.98,1.1))*exp(-abs(P.y-.6))*(.86+.14*pulse);
if(P.x< -2.68&&P.x> -2.81)col+=vec3(.14,.17,.2)*sun*blob((P.yz-vec2(2.2,.48))/1.6);
if(particle>.5)col=particle>2.5?vec3(.76,.66,1.):particle>1.5?vec3(1.,.61,.28):vec3(.35,.91,1.);
gl_FragColor=vec4(col,1.);}`;
export function renderer(
  gl: ExpoWebGLRenderingContext,
  s: Scene,
  heater: boolean,
  purifier: boolean,
) {
  const program = gl.createProgram()!;
  for (const [kind, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader) ?? "Shader");
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error("GL program unavailable");
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const uniforms = Object.fromEntries(
    ["vp", "world", "sun", "heat", "lamp", "pulse", "particle", "fan", "living"].map(
      (k) => [k, gl.getUniformLocation(program, k)!],
    ),
  );
  const attrs = ["p", "n", "c"].map((k) => gl.getAttribLocation(program, k));
  const mesh = bedroom(heater, purifier, s.living).map((data) => {
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { buffer, count: data.length / 9 };
  });
  const w = gl.drawingBufferWidth,
    h = gl.drawingBufferHeight;
  gl.viewport(0, 0, w, h);
  const camera = new OrthographicCamera(),
    vp = new Matrix4(),
    world = new Matrix4(),
    tmp = new Matrix4(),
    arr = new Float32Array(16);
  const matrix = (k: string, m: Matrix4) => {
    m.toArray(arr);
    gl.uniformMatrix4fv(uniforms[k], false, arr);
  };
  const set = (k: string, v: number) => gl.uniform1f(uniforms[k], v);
  function draw(id: number) {
    const { buffer, count } = mesh[id];
    if (!count) return;
    matrix("world", world);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    attrs.forEach((a, i) => {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 36, i * 12);
    });
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }
  function pivot(x: number, z: number, a: number) {
    world
      .makeTranslation(x, 0, z)
      .multiply(tmp.makeRotationY(a))
      .multiply(tmp.makeTranslation(-x, 0, -z));
  }
  let opening = s.open,
    frame = 0,
    last = 0,
    dirty = true,
    old = "",
    running = true;
  function render(t: number) {
    if (!running) return;
    frame = requestAnimationFrame(render);
    const key = JSON.stringify(s);
    if (key !== old) {
      dirty = true;
      old = key;
    }
    const moving =
      !s.quiet &&
      (s.fan ||
        s.mode !== "Room" ||
        s.heat > 0 ||
        Math.abs(s.open - opening) > 0.003);
    if (!dirty && (!moving || t - last < 45)) return;
    last = t;
    dirty = false;
    opening = s.quiet ? s.open : opening + (s.open - opening) * 0.28;
    const seconds = s.quiet ? 0 : t / 1000;
    const x = Math.max(4.62, (4.08 * w) / h) / s.zoom,
      y = (x * h) / w;
    Object.assign(camera, {
      left: -x,
      right: x,
      top: y,
      bottom: -y,
      near: 0.1,
      far: 60,
    });
    camera.position.set(
      12 * Math.sin(s.angle),
      1.64 + 12 * Math.tan(s.tilt),
      12 * Math.cos(s.angle),
    );
    camera.lookAt(0, 1.64, 0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    matrix("vp", vp);
    gl.clearColor(
      0.38 + 0.43 * s.sun,
      0.39 + 0.42 * s.sun,
      0.76 + 0.22 * s.sun,
      1,
    );
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    set("sun", s.sun);
    set("lamp", +s.light);
    set("pulse", Math.sin(seconds * 3));
    set("fan", +purifier);
    set("living", +s.living);
    set("heat", s.heat * (s.mode === "Warmth" ? 1.85 : 0.75));
    set("particle", 0);
    world.identity();
    draw(0);
    pivot(-2.66, -0.71, opening * 1.1);
    draw(1);
    pivot(2.08, 1.58, s.fan ? seconds * 5 : 0);
    draw(2);
    function mote(x: number, y: number, z: number) {
      world.makeTranslation(x, y, z);
      draw(3);
    }
    function arrow(x: number, y: number, z: number, angle: number, color: number) {
      set("particle", color);
      world.makeTranslation(x, y, z).multiply(tmp.makeRotationY(angle));
      world.scale(new Vector3(1.12, 1.12, 1.12));
      draw(4);
    }
    for (let j = 0; j < 14; j++) {
      const a = (seconds * 0.35 + j * 0.17) % 1,
        b = j * 2.4;
      set("particle", 1);
      if (s.fan && s.mode !== "Air")
        mote(
          2.08 + 0.31 * Math.sin(b + a),
          1.24 + a * 1.4,
          1.58 + 0.32 * Math.cos(b),
        );
      if (s.mode === "Warmth" && s.heat > 0) {
        set("particle", 2);
        mote(
          -2.28 + 0.14 * Math.sin(b + 7 * a),
          1 + a * 1.8,
          0.5 + 0.8 * Math.sin(b),
        );
      }
    }
    if (s.mode === "Air" && opening > 0.03) {
      const speed = 0.12 + 0.16 * opening;
      for (let j = 0; j < 6; j++) {
        const a = (seconds * speed + j / 6) % 1,
          q = a * Math.PI * 2,
          x = -2.72 + 3.75 * a,
          z = 0.4 + 0.34 * Math.sin(q),
          dz = 0.34 * Math.PI * 2 * Math.cos(q);
        arrow(x, 1.98 + 0.18 * Math.sin(q), z, -Math.atan2(dz, 3.75), 1);
        for (const lag of [0.055, 0.105]) {
          const trail = (a - lag + 1) % 1,
            tq = trail * Math.PI * 2;
          set("particle", 1);
          mote(-2.72 + 3.75 * trail, 1.98 + 0.18 * Math.sin(tq), 0.4 + 0.34 * Math.sin(tq));
        }
        const out = (a + 0.08) % 1,
          oq = out * Math.PI * 2,
          ox = 1.12 - 3.78 * out,
          oz = -0.42 + 0.3 * Math.sin(oq),
          odz = 0.3 * Math.PI * 2 * Math.cos(oq);
        arrow(ox, 2.28 + 0.14 * Math.sin(oq), oz, -Math.atan2(odz, -3.78), 2);
        set("particle", 2);
        mote(ox + 0.3, 2.28 + 0.14 * Math.sin(oq), oz);
      }
    }
    if (s.mode === "Air" && purifier && s.fan) {
      for (let j = 0; j < 8; j++) {
        const q = seconds * (0.42 + 0.12 * opening) + j * Math.PI / 4,
          x = 2.08 + 0.58 * Math.cos(q),
          z = 1.58 + 0.58 * Math.sin(q),
          dx = -0.58 * Math.sin(q),
          dz = 0.58 * Math.cos(q);
        arrow(x, 1.68 + 0.13 * Math.sin(2 * q), z, -Math.atan2(dz, dx), 3);
      }
    }
    gl.endFrameEXP();
  }
  frame = requestAnimationFrame(render);
  return {
    pick(x: number, y: number) {
      let best = 0.18,
        part: Part | undefined;
      for (const k of Object.keys(anchors) as Part[]) {
        if ((k === "Purifier" && !purifier) || (k === "Heater" && !heater))
          continue;
        const v = new Vector3().fromArray(anchors[k]).applyMatrix4(vp);
        const dist = Math.hypot(x - (v.x + 1) / 2, y - (1 - v.y) / 2);
        if (dist < best) {
          part = k;
          best = dist;
        }
      }
      return part;
    },
    stop() {
      running = false;
      cancelAnimationFrame(frame);
      mesh.forEach((m) => gl.deleteBuffer(m.buffer));
      gl.deleteProgram(program);
    },
  };
}
