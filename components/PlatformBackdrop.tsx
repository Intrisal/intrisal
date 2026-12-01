"use client";

import { useEffect, useRef } from "react";

const FLOW_SPEED = 0.8;

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Domain-warped fluid silk & liquid-light caustic shader (midnight sapphire + cobalt + platinum-ice)
const FRAG_SRC = `
precision highp float;

varying vec2 v_uv;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_mouse_active;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

mat2 rot(float a) {
  float s = sin(a), c = cos(a);
  return mat2(c, -s, s, c);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.52;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += amp * noise(p);
    p = m * p * 2.03 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  // Smooth liquid pointer ripple / eddy
  vec2 m = (u_mouse - 0.5) * vec2(aspect, 1.0);
  vec2 toMouse = p - m;
  float mDist = length(toMouse);
  float mInfluence = exp(-mDist * 2.6) * u_mouse_active;
  p += normalize(toMouse + 0.0001) * sin(mDist * 9.0 - u_time * 3.2) * 0.032 * mInfluence;
  p = rot(mInfluence * 0.22) * p;

  float t = u_time * 0.24;

  // Flowing multi-stage domain warp so currents sweep smoothly across the whole screen
  vec2 q = vec2(
    fbm(p * 1.1 + vec2(t * 0.72, -t * 0.48)),
    fbm(p * 1.1 + vec2(-t * 0.54, t * 0.64) + vec2(5.2, 1.3))
  );

  vec2 r = vec2(
    fbm(p * 1.25 + 1.85 * q + vec2(1.7, 9.2) + vec2(t * 0.52, t * 0.36)),
    fbm(p * 1.25 + 1.85 * q + vec2(8.3, 2.8) + vec2(-t * 0.44, t * 0.58))
  );

  // Subtle organic water-surface jiggle / undulation
  vec2 jiggle = vec2(
    sin(p.y * 3.6 + u_time * 1.05 + r.x * 3.0),
    cos(p.x * 3.2 - u_time * 0.92 + r.y * 3.0)
  ) * 0.032;

  float f = fbm(p * 1.15 + 1.75 * r + jiggle);

  // Broad, whisper-quiet liquid currents over deep obsidian
  float swell = smoothstep(0.32, 0.84, f);
  float silk = smoothstep(0.46, 0.86, f * 0.68 + r.y * 0.36);
  float shimmer = pow(smoothstep(0.50, 0.90, f * 0.60 + q.x * 0.42), 2.3);

  // Deep obsidian-abyss negative space -> muted midnight sapphire -> soft cobalt -> subtle platinum-ice
  vec3 obsidian  = vec3(0.010, 0.013, 0.024);
  vec3 deepNavy  = vec3(0.018, 0.036, 0.084);
  vec3 sapphire  = vec3(0.038, 0.105, 0.265);
  vec3 cobalt    = vec3(0.105, 0.275, 0.620);
  vec3 iceSilk   = vec3(0.580, 0.760, 0.960);
  vec3 indigo    = vec3(0.058, 0.052, 0.175);

  vec3 col = mix(obsidian, deepNavy, smoothstep(0.24, 0.74, f));
  col = mix(col, indigo, smoothstep(0.42, 0.86, q.y) * 0.22);
  col = mix(col, sapphire, swell * 0.38);
  col = mix(col, cobalt, silk * 0.24);

  // Subtle silky sheen along the rolling wave crests
  col += iceSilk * shimmer * 0.13;

  // Gentle interactive cursor ripple & soft bloom
  col += mix(cobalt, iceSilk, 0.45) * exp(-mDist * 3.0) * 0.11 * u_mouse_active;

  // Frame the viewport with deep obsidian edges so cards and text pop cleanly
  float distCenter = length((uv - vec2(0.5, 0.45)) * vec2(1.02, 1.12));
  float vignette = smoothstep(1.16, 0.26, distCenter);
  col *= mix(0.42, 1.05, vignette);

  // Subtle dithering to prevent any 8-bit gradient banding
  float dither = (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) / 255.0;
  col += dither;

  gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function PlatformBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });
    if (!gl) return;

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vert || !frag) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }
    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const resLoc = gl.getUniformLocation(program, "u_res");
    const timeLoc = gl.getUniformLocation(program, "u_time");
    const mouseLoc = gl.getUniformLocation(program, "u_mouse");
    const mouseActiveLoc = gl.getUniformLocation(program, "u_mouse_active");

    const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = reduceMotionQuery.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      reduceMotion = e.matches;
    };
    reduceMotionQuery.addEventListener("change", onMotionChange);

    // Smooth damped pointer state
    const targetMouse = { x: 0.5, y: 0.5, active: 0 };
    const currMouse = { x: 0.5, y: 0.5, active: 0 };

    const onPointerMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetMouse.x = e.clientX / w;
      targetMouse.y = 1 - e.clientY / h;
      targetMouse.active = 1;
    };
    const onPointerLeave = () => {
      targetMouse.active = 0;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave, { passive: true });

    let width = 0;
    let height = 0;
    const resize = () => {
      // Smooth fluid shader looks crisp at ~0.5x resolution while keeping GPU usage tiny.
      // Size against the full visual viewport so the aura reaches the right edge.
      const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.5;
      const viewW = Math.max(window.innerWidth, document.documentElement.clientWidth);
      const viewH = Math.max(window.innerHeight, document.documentElement.clientHeight);
      const nextW = Math.max(1, Math.floor(viewW * scale));
      const nextH = Math.max(1, Math.floor(viewH * scale));
      if (nextW !== width || nextH !== height) {
        width = nextW;
        height = nextH;
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };
    resize();
    window.addEventListener("resize", resize, { passive: true });

    let raf = 0;
    let elapsed = 8.0; // Start mid-flow so frame 0 already looks sculpted
    let lastNow = performance.now();

    const render = (now: number) => {
      if (document.hidden) return;
      raf = window.requestAnimationFrame(render);
      // Skip GPU work in light theme
      if (document.documentElement.getAttribute("data-theme") === "light") {
        lastNow = now;
        return;
      }

      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      if (!reduceMotion) {
        elapsed += dt * FLOW_SPEED;
      }

      const lerp = 1 - Math.exp(-dt * 4.5);
      currMouse.x += (targetMouse.x - currMouse.x) * lerp;
      currMouse.y += (targetMouse.y - currMouse.y) * lerp;
      currMouse.active += (targetMouse.active - currMouse.active) * lerp;

      gl.uniform2f(resLoc, width, height);
      gl.uniform1f(timeLoc, elapsed);
      gl.uniform2f(mouseLoc, currMouse.x, currMouse.y);
      gl.uniform1f(mouseActiveLoc, currMouse.active);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    function syncVisibility() {
      window.cancelAnimationFrame(raf);
      if (!document.hidden) {
        lastNow = performance.now();
        raf = window.requestAnimationFrame(render);
      }
    }
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);

    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      reduceMotionQuery.removeEventListener("change", onMotionChange);
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
    };
  }, []);

  return (
    <div className="platform-backdrop">
      <canvas ref={canvasRef} className="platform-backdrop-canvas" />
      <div className="platform-backdrop-grain" />
    </div>
  );
}
