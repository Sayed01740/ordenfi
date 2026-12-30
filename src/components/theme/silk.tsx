"use client";

import { useEffect, useRef } from "react";
import { motionIsOn, onMotionChange } from "./motion";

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

/** The moving cloth behind every page. One small canvas, drawn soft and stretched to the window. */
export function Silk() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!canvas || !gl) return;

    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const [uSize, uTime, uScroll] = ["size", "time", "scroll"].map((name) => gl.getUniformLocation(program, name));

    let frame = 0, last = 0, scroll = window.scrollY, slow = 0, tooSlow = false;

    function draw(now: number) {
      gl!.uniform1f(uTime, 40 + now / 1000);
      gl!.uniform1f(uScroll, scroll / 900);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      canvas!.dataset.ready = "true";
    }
    function loop(now: number) {
      frame = requestAnimationFrame(loop);
      const gap = now - last;
      if (gap < 32) return;
      last = now;
      scroll += (window.scrollY - scroll) * 0.12;
      draw(now);
      // A device that cannot keep up keeps the last picture, so the page itself stays smooth.
      slow = gap > 70 && gap < 1000 ? slow + 1 : Math.max(0, slow - 0.25);
      if (slow > 8) { tooSlow = true; cancelAnimationFrame(frame); }
    }
    function sync() {
      cancelAnimationFrame(frame);
      if (!motionIsOn()) draw(0);
      else if (!document.hidden && !tooSlow) frame = requestAnimationFrame(loop);
    }
    function resize() {
      // The picture is soft, so half the pixels look the same as all of them.
      const scale = Math.min(0.6, 720 / Math.max(window.innerWidth, window.innerHeight));
      canvas!.width = Math.max(1, Math.round(window.innerWidth * scale));
      canvas!.height = Math.max(1, Math.round(window.innerHeight * scale));
      gl!.viewport(0, 0, canvas!.width, canvas!.height);
      gl!.uniform2f(uSize, canvas!.width, canvas!.height);
      if (!motionIsOn() || tooSlow) draw(0);
    }

    resize();
    sync();
    const stop = onMotionChange(sync);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return <canvas ref={ref} className="silk" aria-hidden="true" />;
}
