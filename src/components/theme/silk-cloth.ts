/** The drawing behind `Silk`. It runs in a worker where the browser allows it, so it cannot use the page. */
const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

/* Folded sheets of colour. Each sheet is sharp on one side and fades on the other, like cloth. */
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time, scroll;
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
void main(){
  vec2 uv=gl_FragCoord.xy/size-.5;
  float wide=size.x/size.y;
  vec2 p=vec2(uv.x*wide,uv.y);
  if(wide<1.)p*=1.25;
  float t=time*.13+scroll*.55;
  vec3 base=vec3(.024,.035,.027),col=base;
  for(int i=0;i<6;i++){
    float n=float(i);
    vec2 q=turn(n*1.13+.5+.22*sin(t*.5+n)+scroll*.12)*(p-.24*vec2(sin(n*2.4+t*.31),cos(n*1.7-t*.27)));
    float f=q.y+.06-.2*sin(q.x*3.1+t+n*1.7)-.08*sin(q.x*5.4-t*.8+n*2.3);
    float soft=mix(.004,.2,pow(.5+.5*sin(q.x*1.9+n*2.1+t*.4),2.));
    float edge=smoothstep(0.,soft,f);
    float body=edge*exp(-max(f,0.)*2.7);
    vec3 tint=i==0?vec3(.03,.24,.16):i==1?vec3(.02,.33,.27):i==2?vec3(.17,.36,.05):i==3?vec3(.02,.19,.13):i==4?vec3(.32,.48,.05):vec3(.03,.28,.18);
    col=mix(col,tint,body*.8);
    col+=vec3(.50,.72,.26)*edge*exp(-max(f,0.)*42.)*(1.-smoothstep(.0,.12,soft))*.2;
  }
  vec2 m=vec2(uv.x/.56,uv.y/.60);
  m+=.13*vec2(sin(uv.y*5.+t),cos(uv.x*5.-t*.8));
  col=mix(base,col,smoothstep(1.02,.28,length(m)));
  col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/170.;
  gl_FragColor=vec4(col,1.);
}`;

export type Cloth = { size: (width: number, height: number) => void; scroll: (top: number) => void; play: (on: boolean) => void; still: () => void; stop: () => void };

/** "ready" after the first picture; "slow" when this device should not draw a moving one; the picture itself after `still`. */
export type ClothNews = "ready" | "slow" | Blob;

/** Names used when the processor draws because there is no usable graphics chip. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software/i;

/** Draws the cloth on `canvas`. */
export function createCloth(canvas: HTMLCanvasElement | OffscreenCanvas, tell: (news: ClothNews) => void): Cloth {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" }) as WebGLRenderingContext | null;
  let width = 1, height = 1, target = 0, playing = false, stopped = false;
  let frame = 0, check = 0, last = 0, scroll = 0, slow = 0, tooSlow = false, still = false, detail = 1, started = false, shown = false;
  let draw = (_now: number) => {};

  function measure() {
    if (!started) return;
    // The picture is soft, so half the pixels look the same as all of them.
    const scale = Math.min(0.6, 720 / Math.max(width, height)) * detail;
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    if (!playing || tooSlow) draw(last);
  }
  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    const gap = now - last;
    if (gap < 32) return;
    last = now;
    scroll += (target - scroll) * 0.12;
    draw(now);
    // A device that cannot keep up gets fewer pixels, then keeps the last picture.
    slow = gap > 70 && gap < 1000 ? slow + 1 : Math.max(0, slow - 0.25);
    if (slow <= 5) return;
    slow = 0;
    if (detail === 1) { detail = 0.5; measure(); }
    else { tooSlow = true; cancelAnimationFrame(frame); tell("slow"); }
  }
  function sync() {
    if (!started || stopped) return;
    cancelAnimationFrame(frame);
    if (still) { picture(); return; }
    if (playing && !tooSlow) frame = requestAnimationFrame(loop);
    else if (!shown) draw(0);
  }

  /** Hands over one plain picture. The page can show that without redrawing it on every scroll. */
  function picture() {
    draw(last);
    if ("convertToBlob" in canvas) canvas.convertToBlob().then(tell, () => {});
    else canvas.toBlob((blob) => { if (blob) tell(blob); });
  }

  function begin(context: WebGLRenderingContext, program: WebGLProgram) {
    context.useProgram(program);
    context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer());
    context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), context.STATIC_DRAW);
    const corner = context.getAttribLocation(program, "p");
    context.enableVertexAttribArray(corner);
    context.vertexAttribPointer(corner, 2, context.FLOAT, false, 0, 0);
    const [uSize, uTime, uScroll] = ["size", "time", "scroll"].map((name) => context.getUniformLocation(program, name));
    draw = (now) => {
      context.viewport(0, 0, canvas.width, canvas.height);
      context.uniform2f(uSize, canvas.width, canvas.height);
      context.uniform1f(uTime, 40 + now / 1000);
      context.uniform1f(uScroll, scroll / 900);
      context.drawArrays(context.TRIANGLES, 0, 3);
      if (!shown) { shown = true; tell("ready"); }
    };
    started = true;
    scroll = target;
    measure();
    sync();
  }

  if (gl) {
    const names = gl.getExtension("WEBGL_debug_renderer_info");
    if (SOFTWARE.test(String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) { tooSlow = true; tell("slow"); }
    // Lets the device build the picture on its own time. Asking for the result early would wait for it.
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    const wait = () => {
      if (stopped) return;
      if (parallel && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) { check = setTimeout(wait, 60) as unknown as number; return; }
      if (gl.getProgramParameter(program, gl.LINK_STATUS)) begin(gl, program);
    };
    wait();
  }

  return {
    size(nextWidth, nextHeight) { width = nextWidth; height = nextHeight; measure(); },
    scroll(top) { target = top; },
    play(on) { if (on !== playing) { playing = on; sync(); } },
    still() { if (!still) { still = true; sync(); } },
    stop() { stopped = true; clearTimeout(check); cancelAnimationFrame(frame); gl?.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
}
