import { useEffect, useRef, useState } from 'react';

const vertexSource = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = position;
  gl_Position = vec4(position, 0., 1.);
}
`;

const fragmentSource = `
precision mediump float;
varying vec2 uv;
float hash(vec3 p) {
  p = fract(p * .3183099 + vec3(.16,.29,.08)) * 17.;
  return fract(p.x * p.y * p.z * (p.x+p.y+p.z));
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(
    mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),
    f.z);
}
float puff(vec3 p, vec3 center, vec3 scale) { return 1. - length((p-center)/scale); }
float density(vec3 p) {
  float body = puff(p, vec3(.05,-.49,.06), vec3(1.52,.37,.57));
  body = max(body,puff(p,vec3(-.71,-.32,-.04),vec3(.54,.32,.52)));
  body = max(body,puff(p,vec3(.02,-.25,-.12),vec3(.52,.53,.53)));
  body = max(body,puff(p,vec3(.62,-.25,.03),vec3(.56,.43,.52)));
  body = max(body,puff(p,vec3(1.12,-.34,-.12),vec3(.56,.32,.57)));
  return clamp((body + noise(p*4.7)*.32 + noise(p*10.)*.18 + noise(p*25.)*.08 - .29)*1.58,0.,1.);
}
void main() {
  vec3 p = vec3(uv.x*1.95,uv.y,-1.1);
  vec4 col = vec4(0.);
  for (int i=0;i<30;i++) {
    p.z += .075;
    float d = density(p);
    if (d > .003) {
      vec3 sun = vec3(.13,.18,-.12);
      float shadow = d*.14 + density(p+sun)*.44 + density(p+sun*2.)*.32;
      vec3 color = mix(vec3(.50,.65,.79),vec3(.995,.985,.96),clamp(1.-shadow,0.,1.));
      float a = 1.-exp(-d*.48);
      col += (1.-col.a)*vec4(color*a,a);
      if (col.a>.995) break;
    }
  }
  gl_FragColor = vec4(col.rgb / max(col.a,.001),col.a);
}
`;

function createShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export default function CloudVolume({ still = false }: { still?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return;

    let frame = 0;
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let vertex: WebGLShader | null = null;
    let fragment: WebGLShader | null = null;
    const render = () => {
      vertex = createShader(gl, gl.VERTEX_SHADER, vertexSource);
      fragment = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
      program = gl.createProgram();
      buffer = gl.createBuffer();
      if (!vertex || !fragment || !program || !buffer) return;

      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      setReady(true);
    };

    frame = window.requestAnimationFrame(render);
    const handleContextLost = () => setReady(false);
    canvas.addEventListener('webglcontextlost', handleContextLost);
    return () => {
      window.cancelAnimationFrame(frame);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      if (vertex) gl.deleteShader(vertex);
      if (fragment) gl.deleteShader(fragment);
    };
  }, []);

  return (
    <div className={`sky-cloud-volume ${still ? 'sky-cloud-volume--still' : 'sky-cloud-volume--drifting'}`}>
      {!ready && <div className="sky-cloud-fallback" />}
      <canvas ref={canvasRef} width={480} height={228} aria-hidden="true" />
    </div>
  );
}
