import { useState, useRef, useEffect, useCallback } from 'react';

// ==================== FILM RECIPES ====================
// Each recipe encodes tone, saturation, cast, and grain baked into the shader.
// Grain character varies by stock — some have none (Ektar), some are heavy & coarse (Delta, Tri-X).

const FILTERS = [
  { id: 0, key: 'PORTRA',     label: 'PORTRA 400',     meta: 'KODAK · C41',       tone: 'warm portrait' },
  { id: 1, key: 'GOLD',       label: 'GOLD 200',       meta: 'KODAK · C41',       tone: 'nostalgic yellow' },
  { id: 2, key: 'EKTAR',      label: 'EKTAR 100',      meta: 'KODAK · C41',       tone: 'vivid punchy' },
  { id: 3, key: 'CINESTILL',  label: 'CINESTILL 800T', meta: 'KODAK · TUNGSTEN',  tone: 'teal halation' },
  { id: 4, key: 'VELVIA',     label: 'VELVIA 50',      meta: 'FUJI · E6',         tone: 'saturated landscape' },
  { id: 5, key: 'TRIX',       label: 'TRI-X 400',      meta: 'KODAK · B&W',       tone: 'gritty contrast' },
  { id: 6, key: 'ACROS',      label: 'ACROS 100',      meta: 'FUJI · B&W',        tone: 'clean silver' },
  { id: 7, key: 'DELTA',      label: 'DELTA 3200',     meta: 'ILFORD · B&W',      tone: 'moody coarse' },
];

// ==================== SHADERS ====================

const VERT_SRC = `
attribute vec2 a_pos;
attribute vec2 a_uv;
varying vec2 v_uv;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_uv = a_uv;
}
`;

const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_img;
uniform float u_exposure;
uniform float u_zoom;
uniform int u_filter;
uniform float u_time;
uniform float u_mirror;
uniform vec2 u_cropScale;

float hash(vec2 p){
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// Two-octave grain for more organic film-like texture
float filmGrain(vec2 uv, float scale){
  float n1 = hash(uv * scale + u_time * 0.7);
  float n2 = hash(uv * scale * 0.5 + u_time * 0.9);
  return (n1 * 0.65 + n2 * 0.35) * 2.0 - 1.0;
}

vec3 sCurve(vec3 c, float s){
  return clamp(c + s * sin(c * 3.14159) * (0.5 - c) * 2.0, 0.0, 1.0);
}

vec3 saturation(vec3 c, float s){
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(l), c, s);
}

vec3 toBW(vec3 c){
  return vec3(dot(c, vec3(0.2126, 0.7152, 0.0722)));
}

// CineStill halation: sample ring, glow highlights with red/magenta
vec3 halation(vec2 uv, vec3 base){
  vec3 glow = vec3(0.0);
  for(int i = 0; i < 8; i++){
    float a = float(i) * 0.7854;
    vec2 off = vec2(cos(a), sin(a)) * 0.014;
    vec3 s = texture2D(u_img, clamp(uv + off, 0.001, 0.999)).rgb;
    float hl = smoothstep(0.65, 1.0, max(max(s.r, s.g), s.b));
    glow += hl * vec3(1.0, 0.18, 0.28);
  }
  glow /= 8.0;
  return base + glow * 0.9;
}

void main(){
  // Aspect crop first (center-crop to target aspect), then zoom + mirror
  vec2 uv = (v_uv - 0.5) * u_cropScale + 0.5;
  uv = (uv - 0.5) / u_zoom + 0.5;
  if(u_mirror > 0.5) uv.x = 1.0 - uv.x;

  if(uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0){
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec3 c = texture2D(u_img, uv).rgb;
  c *= pow(2.0, u_exposure);
  float g = 0.0;

  if(u_filter == 0){ // PORTRA 400 — warm skin, soft contrast, light grain
    c.r *= 1.06; c.g *= 1.02; c.b *= 0.93;
    c = saturation(c, 0.88);
    c = mix(c, vec3(0.06, 0.05, 0.04) + c * 0.92, 0.15);
    c = sCurve(c, 0.12);
    g = filmGrain(v_uv, 700.0) * 0.030;
  }
  else if(u_filter == 1){ // GOLD 200 — golden nostalgia, yellow-orange cast
    c.r *= 1.10; c.g *= 1.03; c.b *= 0.82;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c.r += (1.0 - l) * 0.09;
    c.g += (1.0 - l) * 0.05;
    c = saturation(c, 1.05);
    c = sCurve(c, 0.10);
    g = filmGrain(v_uv, 560.0) * 0.045;
  }
  else if(u_filter == 2){ // EKTAR 100 — saturated, punchy, no grain
    c = saturation(c, 1.48);
    c.r *= 1.05; c.b *= 1.07;
    c = sCurve(c, 0.26);
    g = 0.0;
  }
  else if(u_filter == 3){ // CINESTILL 800T — teal shadows, magenta halation, heavy grain
    c.b *= 1.16; c.r *= 0.94;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c.g += (1.0 - l) * 0.05;
    c.b += (1.0 - l) * 0.10;
    c = halation(uv, c);
    c = sCurve(c, 0.16);
    g = filmGrain(v_uv, 380.0) * 0.075;
  }
  else if(u_filter == 4){ // VELVIA 50 — hyper-sat greens/blues, fine grain
    c = saturation(c, 1.58);
    c.g *= 1.06; c.b *= 1.04;
    c = sCurve(c, 0.22);
    g = filmGrain(v_uv, 1200.0) * 0.016;
  }
  else if(u_filter == 5){ // TRI-X 400 — gritty B&W, high contrast, heavy grain
    c = toBW(c);
    c = sCurve(c, 0.36);
    g = filmGrain(v_uv, 360.0) * 0.105;
  }
  else if(u_filter == 6){ // ACROS 100 — clean B&W, smooth gradation, fine grain
    c = toBW(c);
    c = sCurve(c, 0.13);
    c = pow(c, vec3(1.04));
    g = filmGrain(v_uv, 1400.0) * 0.020;
  }
  else if(u_filter == 7){ // DELTA 3200 — moody B&W, very coarse grain
    c = toBW(c);
    c = sCurve(c, 0.28);
    c = pow(c, vec3(1.08));
    g = filmGrain(v_uv, 230.0) * 0.155;
  }

  c += vec3(g);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

// ==================== MAIN COMPONENT ====================

export default function FilmCam() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const glRef = useRef(null);
  const programRef = useRef(null);
  const uniformsRef = useRef({});
  const textureRef = useRef(null);
  const rafRef = useRef(0);
  const streamRef = useRef(null);
  const startTimeRef = useRef(Date.now());

  const [started, setStarted] = useState(false);
  const [error, setError] = useState('');
  const [filterId, setFilterId] = useState(0);
  const [exposure, setExposure] = useState(0);
  const [shutter, setShutter] = useState(6);   // log index — see mapShutter
  const [zoom, setZoom] = useState(1);
  const [aspectRatio, setAspectRatio] = useState('4:3');
  const [previewSize, setPreviewSize] = useState({ w: 0, h: 0 });
  const previewAreaRef = useRef(null);
  const [gridOn, setGridOn] = useState(true);
  const [facing, setFacing] = useState('environment');
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);
  const [captures, setCaptures] = useState([]);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [frameCount, setFrameCount] = useState(0);
  const [hudTime, setHudTime] = useState('');

  // ==== Locked landscape stage (16:9) ====
  // UI is authored at fixed 1600x900. We scale + rotate the whole stage to fit any viewport.
  const STAGE_W = 1600;
  const STAGE_H = 900;
  const [stageTransform, setStageTransform] = useState('');
  useEffect(() => {
    const compute = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const portrait = vh > vw;
      // Fit the 1600x900 stage into the viewport, rotating 90deg if portrait
      const fitW = portrait ? vh : vw;
      const fitH = portrait ? vw : vh;
      const scale = Math.min(fitW / STAGE_W, fitH / STAGE_H);
      setStageTransform(
        `translate(-50%, -50%) rotate(${portrait ? 90 : 0}deg) scale(${scale})`
      );
    };
    compute();
    window.addEventListener('resize', compute);
    window.addEventListener('orientationchange', compute);
    return () => {
      window.removeEventListener('resize', compute);
      window.removeEventListener('orientationchange', compute);
    };
  }, []);

  // ==== Shutter mapping (log scale): index 0..11 -> 1/2000s..2s ====
  const SHUTTER_VALUES = [
    { label: '1/2000', seconds: 1/2000 },
    { label: '1/1000', seconds: 1/1000 },
    { label: '1/500',  seconds: 1/500  },
    { label: '1/250',  seconds: 1/250  },
    { label: '1/125',  seconds: 1/125  },
    { label: '1/60',   seconds: 1/60   },
    { label: '1/30',   seconds: 1/30   },
    { label: '1/15',   seconds: 1/15   },
    { label: '1/8',    seconds: 1/8    },
    { label: '1/4',    seconds: 1/4    },
    { label: '1/2',    seconds: 1/2    },
    { label: '1s',     seconds: 1      },
    { label: '2s',     seconds: 2      },
  ];
  const shutterInfo = SHUTTER_VALUES[shutter];

  // ==== HUD clock ====
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      setHudTime(`${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  // ==== Start camera ====
  const startCamera = useCallback(async (facingMode) => {
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width:  { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setError('');
    } catch (err) {
      setError(err.message || 'CAMERA ACCESS DENIED');
      console.error(err);
    }
  }, []);

  // ==== Init ====
  const handleStart = async () => {
    setStarted(true);
    await startCamera('environment');
  };

  // ==== Flip camera ====
  const flipCamera = async () => {
    const next = facing === 'environment' ? 'user' : 'environment';
    setFacing(next);
    await startCamera(next);
  };

  // ==== WebGL init ====
  useEffect(() => {
    if (!started) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
    if (!gl) { setError('WEBGL NOT SUPPORTED'); return; }
    glRef.current = gl;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(prog));
      return;
    }
    gl.useProgram(prog);
    programRef.current = prog;

    // Quad
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1,-1,  1,-1,  -1, 1,
      -1, 1,  1,-1,   1, 1
    ]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      0,1,  1,1,  0,0,
      0,0,  1,1,  1,0
    ]), gl.STATIC_DRAW);
    const aUv = gl.getAttribLocation(prog, 'a_uv');
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

    // Texture
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    textureRef.current = tex;

    uniformsRef.current = {
      u_img:       gl.getUniformLocation(prog, 'u_img'),
      u_exposure:  gl.getUniformLocation(prog, 'u_exposure'),
      u_zoom:      gl.getUniformLocation(prog, 'u_zoom'),
      u_filter:    gl.getUniformLocation(prog, 'u_filter'),
      u_time:      gl.getUniformLocation(prog, 'u_time'),
      u_mirror:    gl.getUniformLocation(prog, 'u_mirror'),
      u_cropScale: gl.getUniformLocation(prog, 'u_cropScale'),
    };

    return () => {
      cancelAnimationFrame(rafRef.current);
    };
  }, [started]);

  // ==== Render loop ====
  useEffect(() => {
    if (!started) return;
    const gl = glRef.current;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!gl || !video || !canvas) return;

    const render = () => {
      if (video.readyState >= 2 && video.videoWidth > 0) {
        const vW = video.videoWidth;
        const vH = video.videoHeight;
        const vAsp = vW / vH;
        const targetAsp = aspectRatio === '1:1' ? 1 : 4 / 3;

        // Derive buffer size by cropping source to target aspect
        let bufW, bufH, cropX = 1, cropY = 1;
        if (vAsp > targetAsp) {
          // Source is wider than target — crop horizontally
          bufH = vH;
          bufW = Math.round(vH * targetAsp);
          cropX = targetAsp / vAsp;
        } else if (vAsp < targetAsp) {
          // Source is narrower — crop vertically
          bufW = vW;
          bufH = Math.round(vW / targetAsp);
          cropY = vAsp / targetAsp;
        } else {
          bufW = vW;
          bufH = vH;
        }

        // Cap size for performance
        const MAX = 1280;
        if (bufW > MAX || bufH > MAX) {
          const s = Math.min(MAX / bufW, MAX / bufH);
          bufW = Math.round(bufW * s);
          bufH = Math.round(bufH * s);
        }

        if (canvas.width !== bufW || canvas.height !== bufH) {
          canvas.width = bufW;
          canvas.height = bufH;
        }
        gl.viewport(0, 0, bufW, bufH);

        gl.bindTexture(gl.TEXTURE_2D, textureRef.current);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

        const u = uniformsRef.current;
        gl.uniform1i(u.u_img, 0);
        gl.uniform1f(u.u_exposure, exposure);
        gl.uniform1f(u.u_zoom, zoom);
        gl.uniform1i(u.u_filter, filterId);
        gl.uniform1f(u.u_time, (Date.now() - startTimeRef.current) / 1000);
        gl.uniform1f(u.u_mirror, facing === 'user' ? 1.0 : 0.0);
        gl.uniform2f(u.u_cropScale, cropX, cropY);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      rafRef.current = requestAnimationFrame(render);
    };
    rafRef.current = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafRef.current);
  }, [started, exposure, zoom, filterId, facing, aspectRatio]);

  // ==== Preview frame sizing (aspect-constrained, fit-inside) ====
  useEffect(() => {
    if (!started) return;
    const el = previewAreaRef.current;
    if (!el) return;
    const target = aspectRatio === '1:1' ? 1 : 4 / 3;

    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      let fw = w;
      let fh = w / target;
      if (fh > h) {
        fh = h;
        fw = h * target;
      }
      setPreviewSize({ w: Math.floor(fw), h: Math.floor(fh) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [started, aspectRatio]);

  // ==== Capture ====
  const capture = async () => {
    if (capturing) return;
    const gl = glRef.current;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!gl || !canvas || !video) return;

    setCapturing(true);
    const shutterSec = shutterInfo.seconds;

    try {
      // Use the canvas buffer dimensions — already aspect-cropped by the shader
      const outW = canvas.width;
      const outH = canvas.height;
      const offCanvas = document.createElement('canvas');
      offCanvas.width = outW;
      offCanvas.height = outH;
      const offCtx = offCanvas.getContext('2d');

      if (shutterSec <= 1/30) {
        // Fast shutter: single frame snap
        offCtx.drawImage(canvas, 0, 0, outW, outH);
      } else {
        // Slow shutter: frame accumulation for motion blur
        const frames = Math.min(24, Math.round(shutterSec * 30));
        const frameGap = (shutterSec * 1000) / frames;
        offCtx.globalAlpha = 1 / frames;
        for (let i = 0; i < frames; i++) {
          offCtx.drawImage(canvas, 0, 0, outW, outH);
          await new Promise(r => setTimeout(r, frameGap));
        }
        offCtx.globalAlpha = 1;
      }

      const blob = await new Promise(resolve =>
        offCanvas.toBlob(resolve, 'image/jpeg', 0.92)
      );
      if (blob) {
        const url = URL.createObjectURL(blob);
        const ts = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${ts.getFullYear()}${pad(ts.getMonth()+1)}${pad(ts.getDate())}_${pad(ts.getHours())}${pad(ts.getMinutes())}${pad(ts.getSeconds())}`;
        const filename = `FILMCAM_${FILTERS[filterId].key}_${stamp}.jpg`;
        setCaptures(prev => [
          { url, filename, filter: FILTERS[filterId].label, time: hudTime, id: Date.now() },
          ...prev,
        ]);
        setFrameCount(c => c + 1);

        // Shutter flash
        const flash = document.getElementById('shutter-flash');
        if (flash) {
          flash.style.opacity = '1';
          setTimeout(() => { if (flash) flash.style.opacity = '0'; }, 80);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setCapturing(false);
    }
  };

  // ==== Download ====
  const download = (cap) => {
    const a = document.createElement('a');
    a.href = cap.url;
    a.download = cap.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const deleteCapture = (id) => {
    setCaptures(prev => {
      const c = prev.find(x => x.id === id);
      if (c) URL.revokeObjectURL(c.url);
      return prev.filter(x => x.id !== id);
    });
  };

  // ==== Cleanup ====
  useEffect(() => {
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
      captures.forEach(c => URL.revokeObjectURL(c.url));
    };
    // eslint-disable-next-line
  }, []);

  // ==== Keyboard shortcuts ====
  const captureRef = useRef(null);
  captureRef.current = capture;
  useEffect(() => {
    if (!started) return;
    const onKey = (e) => {
      if (e.code === 'Space' && !capturing && !filterDropdownOpen) {
        e.preventDefault();
        captureRef.current?.();
      } else if (e.key === 'Escape') {
        setFilterDropdownOpen(false);
        setGalleryOpen(false);
      } else if (e.key === 'g' || e.key === 'G') {
        setGridOn(v => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [started, capturing, filterDropdownOpen]);

  // ==================== RENDER ====================

  const noiseBg = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.35 0'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>")`;

  return (
    <div className="viewport-root">
      {/* Brutalist slider + base styles */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700;800&display=swap');
        .jbm { font-family: 'JetBrains Mono', ui-monospace, monospace; }

        /* Viewport root: fills whatever the browser gives us, pure black. */
        .viewport-root {
          position: fixed;
          inset: 0;
          background: #000;
          overflow: hidden;
        }
        /* Stage: fixed-size landscape canvas. Scaled + rotated to fit. */
        .stage {
          position: absolute;
          top: 50%;
          left: 50%;
          width: ${STAGE_W}px;
          height: ${STAGE_H}px;
          transform-origin: center center;
          will-change: transform;
        }

        input[type=range].brut {
          -webkit-appearance: none;
          appearance: none;
          width: 100%;
          height: 2px;
          background: rgba(255,255,255,0.2);
          outline: none;
          margin: 0;
        }
        input[type=range].brut::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 14px;
          height: 14px;
          background: #fff;
          cursor: pointer;
          border: 0;
          border-radius: 0;
        }
        input[type=range].brut::-moz-range-thumb {
          width: 14px;
          height: 14px;
          background: #fff;
          border: 0;
          border-radius: 0;
          cursor: pointer;
        }
        .noise-overlay::after {
          content: '';
          position: absolute;
          inset: 0;
          background-image: ${noiseBg};
          pointer-events: none;
          mix-blend-mode: overlay;
          opacity: 0.5;
          z-index: 1;
        }
        .scan::after {
          content: '';
          position: absolute;
          inset: 0;
          background: repeating-linear-gradient(0deg, rgba(255,255,255,0.02) 0, rgba(255,255,255,0.02) 1px, transparent 1px, transparent 3px);
          pointer-events: none;
          z-index: 1;
        }
        .bracket { position: absolute; width: 14px; height: 14px; border-color: #fff; }
        @keyframes blink { 50% { opacity: 0.2; } }
        .blink { animation: blink 1.2s infinite; }
      `}</style>

      {/* Hidden video source — stays outside the stage (display:none anyway) */}
      <video ref={videoRef} autoPlay playsInline muted className="hidden" />

      {/* =============== LOCKED 16:9 STAGE =============== */}
      <div
        className="stage text-white select-none"
        style={{
          transform: stageTransform,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        }}
      >

      {/* =============== START SCREEN =============== */}
      {!started && (
        <div className="absolute inset-0 bg-black z-[150] flex items-center justify-center jbm noise-overlay">
          <div className="relative z-10 flex flex-col items-center px-6">
            <div className="text-[10px] tracking-[0.4em] text-white/50 mb-3">FILMSTOCK SIMULATION · WEB</div>
            <div className="text-8xl font-black tracking-tighter mb-1">FILM.CAM</div>
            <div className="text-[11px] tracking-[0.3em] text-white/60 mb-12">8 RECIPES · 0 FILTERS · 0 LIES</div>

            <div className="grid grid-cols-2 gap-x-8 gap-y-1 text-[10px] tracking-[0.2em] text-white/60 mb-12">
              {FILTERS.map(f => (
                <div key={f.id} className="flex justify-between gap-6">
                  <span className="text-white">{f.label}</span>
                  <span>{f.meta}</span>
                </div>
              ))}
            </div>

            <button
              onClick={handleStart}
              className="jbm px-10 py-4 border-2 border-white text-sm tracking-[0.4em] font-bold hover:bg-white hover:text-black transition-colors"
            >
              [ ENABLE CAMERA ]
            </button>
            <div className="text-[10px] tracking-[0.25em] text-white/40 mt-6 text-center max-w-md">
              REQUIRES CAMERA PERMISSION<br/>
              WORKS ON iOS SAFARI · ANDROID CHROME · DESKTOP
            </div>
          </div>
        </div>
      )}

      {/* =============== ERROR =============== */}
      {started && error && (
        <div className="absolute inset-0 bg-black z-[180] flex items-center justify-center jbm">
          <div className="text-center px-6">
            <div className="text-[10px] tracking-[0.3em] text-white/50 mb-4">SYSTEM ERROR</div>
            <div className="text-2xl font-bold tracking-widest mb-2">CAMERA UNAVAILABLE</div>
            <div className="text-[11px] tracking-[0.2em] text-white/60 mb-8">{error}</div>
            <button
              onClick={() => { setError(''); handleStart(); }}
              className="jbm px-6 py-3 border border-white text-xs tracking-[0.3em] hover:bg-white hover:text-black"
            >
              RETRY
            </button>
          </div>
        </div>
      )}

      {/* =============== MAIN LAYOUT =============== */}
      {started && (
        <div className="flex w-full h-full relative jbm noise-overlay">
          {/* ===== LEFT: PREVIEW + TOOLBAR ===== */}
          <div className="relative flex-1 h-full flex flex-col bg-black">
            {/* Preview area (flex-grow, centers the aspect-constrained frame) */}
            <div
              ref={previewAreaRef}
              className="flex-1 relative flex items-center justify-center overflow-hidden scan"
            >
              {/* Aspect-constrained preview frame */}
              <div
                className="relative bg-black"
                style={{ width: previewSize.w || '100%', height: previewSize.h || '100%' }}
              >
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 w-full h-full block"
                  style={{ imageRendering: 'auto' }}
                />

                {/* Shutter flash */}
                <div
                  id="shutter-flash"
                  className="absolute inset-0 bg-white transition-opacity duration-75 pointer-events-none z-20"
                  style={{ opacity: 0 }}
                />

                {/* Grid overlay */}
                {gridOn && (
                  <svg
                    className="absolute inset-0 w-full h-full pointer-events-none z-10"
                    preserveAspectRatio="none"
                    viewBox="0 0 300 200"
                  >
                    <line x1="100" y1="0" x2="100" y2="200" stroke="white" strokeOpacity="0.35" strokeWidth="0.3" />
                    <line x1="200" y1="0" x2="200" y2="200" stroke="white" strokeOpacity="0.35" strokeWidth="0.3" />
                    <line x1="0" y1="66.6" x2="300" y2="66.6" stroke="white" strokeOpacity="0.35" strokeWidth="0.3" />
                    <line x1="0" y1="133.3" x2="300" y2="133.3" stroke="white" strokeOpacity="0.35" strokeWidth="0.3" />
                    <line x1="148" y1="100" x2="152" y2="100" stroke="white" strokeOpacity="0.8" strokeWidth="0.4" />
                    <line x1="150" y1="98"  x2="150" y2="102" stroke="white" strokeOpacity="0.8" strokeWidth="0.4" />
                  </svg>
                )}

                {/* Corner brackets */}
                <div className="absolute inset-3 pointer-events-none z-10">
                  <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-white" />
                  <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-white" />
                  <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-white" />
                  <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-white" />
                </div>

                {/* Top HUD: LIVE + filter name */}
                <div className="absolute top-0 left-0 z-10 p-3 pointer-events-none">
                  <div className="flex gap-3 items-center text-[10px] tracking-[0.25em]">
                    <span className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 bg-white blink inline-block" />
                      LIVE
                    </span>
                    <span className="text-white/60">│</span>
                    <span className="font-bold">{FILTERS[filterId].label}</span>
                  </div>
                </div>

                {/* Top-right: flip camera button */}
                <button
                  onClick={flipCamera}
                  className="absolute top-2 right-2 z-20 px-2.5 py-1.5 border border-white bg-black/60 backdrop-blur-sm text-[10px] tracking-[0.25em] font-bold hover:bg-white hover:text-black transition-colors pointer-events-auto"
                  aria-label="Flip camera"
                >
                  ↺ {facing === 'environment' ? 'FRONT' : 'REAR'}
                </button>

                {/* Bottom HUD: EV/SS/Z + FRAME */}
                <div className="absolute bottom-0 left-0 right-0 z-10 flex justify-between items-end p-3 pointer-events-none">
                  <div className="text-[10px] tracking-[0.25em] leading-relaxed">
                    <div>EV {exposure >= 0 ? '+' : ''}{exposure.toFixed(1)}</div>
                    <div>SS {shutterInfo.label}</div>
                    <div>Z  {zoom.toFixed(1)}x</div>
                  </div>
                  <div className="text-[10px] tracking-[0.25em] text-right leading-relaxed">
                    <div>FRAME {String(frameCount).padStart(4, '0')}</div>
                    <div className="text-white/50">{aspectRatio}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom toolbar: aspect ratio + zoom presets */}
            <div className="border-t border-white/25 px-4 py-3 flex justify-between items-center gap-4">
              {/* Aspect ratio */}
              <div className="flex items-center gap-2">
                <div className="text-[9px] tracking-[0.3em] text-white/50 mr-1">RATIO</div>
                {['1:1', '4:3'].map(r => {
                  const active = aspectRatio === r;
                  return (
                    <button
                      key={r}
                      onClick={() => setAspectRatio(r)}
                      className={`px-2.5 py-1.5 text-[10px] tracking-[0.15em] font-bold border transition-colors ${
                        active
                          ? 'bg-white text-black border-white'
                          : 'border-white/40 text-white/80 hover:border-white hover:text-white'
                      }`}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>

              {/* Zoom presets */}
              <div className="flex items-center gap-2">
                <div className="text-[9px] tracking-[0.3em] text-white/50 mr-1">ZOOM</div>
                {[1, 2, 3, 5].map(z => {
                  const active = Math.abs(zoom - z) < 0.05;
                  return (
                    <button
                      key={z}
                      onClick={() => setZoom(z)}
                      className={`px-2.5 py-1.5 text-[10px] tracking-[0.15em] font-bold border transition-colors ${
                        active
                          ? 'bg-white text-black border-white'
                          : 'border-white/40 text-white/80 hover:border-white hover:text-white'
                      }`}
                    >
                      {z}x
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ===== RIGHT: CONTROL PANEL ===== */}
          <aside className="w-[340px] h-full border-l border-white/25 flex flex-col bg-black relative z-10">
            {/* FILM STOCK DROPDOWN */}
            <div className="px-4 py-3 border-b border-white/25 relative">
              <div className="flex justify-between items-center mb-2">
                <div className="text-[9px] tracking-[0.3em] text-white/50">FILM STOCK</div>
                <div className="text-[9px] tracking-[0.2em] text-white/40">{filterId + 1}/8</div>
              </div>
              <button
                onClick={() => setFilterDropdownOpen(v => !v)}
                className="w-full flex items-center justify-between px-3 py-2.5 border border-white text-left hover:bg-white hover:text-black transition-colors"
              >
                <div>
                  <div className="text-sm font-black tracking-wider">{FILTERS[filterId].label}</div>
                  <div className="text-[9px] tracking-[0.2em] opacity-60 mt-0.5">{FILTERS[filterId].meta}</div>
                </div>
                <div className="text-[10px] tracking-wider font-bold">
                  {filterDropdownOpen ? '[ ▲ ]' : '[ ▼ ]'}
                </div>
              </button>

              {filterDropdownOpen && (
                <>
                  {/* Backdrop */}
                  <div
                    onClick={() => setFilterDropdownOpen(false)}
                    className="fixed inset-0 z-30"
                  />
                  {/* Dropdown list */}
                  <div
                    className="absolute left-4 right-4 bg-black border-2 border-white z-40 overflow-y-auto"
                    style={{ top: 'calc(100% - 1px)', maxHeight: '60vh' }}
                  >
                    {FILTERS.map(f => {
                      const active = filterId === f.id;
                      return (
                        <button
                          key={f.id}
                          onClick={() => { setFilterId(f.id); setFilterDropdownOpen(false); }}
                          className={`w-full flex items-center justify-between px-3 py-2.5 text-left border-b border-white/20 last:border-b-0 transition-colors ${
                            active ? 'bg-white text-black' : 'text-white hover:bg-white/10'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-black tracking-wider">{f.label}</div>
                            <div className={`text-[9px] tracking-[0.2em] mt-0.5 ${active ? 'text-black/60' : 'text-white/50'}`}>
                              {f.meta}
                            </div>
                          </div>
                          {active && <div className="text-[10px] font-bold">●</div>}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* EXPOSURE */}
            <SliderRow
              label="EXPOSURE"
              unit="EV"
              value={exposure}
              display={`${exposure >= 0 ? '+' : ''}${exposure.toFixed(1)}`}
              min={-2}
              max={2}
              step={0.1}
              onChange={setExposure}
              markers={['-2.0', '0', '+2.0']}
              onReset={() => setExposure(0)}
            />

            {/* SHUTTER SPEED */}
            <SliderRow
              label="SHUTTER SPEED"
              unit="SEC"
              value={shutter}
              display={shutterInfo.label}
              min={0}
              max={SHUTTER_VALUES.length - 1}
              step={1}
              onChange={(v) => setShutter(Math.round(v))}
              markers={['1/2000', '1/60', '2s']}
              onReset={() => setShutter(6)}
              hint={shutter > 6 ? 'MOTION BLUR' : null}
            />

            {/* TOGGLES + SHUTTER */}
            <div className="mt-auto">
              <div className="border-t border-white/25 px-4 py-3 grid grid-cols-2 gap-1">
                <ToggleBtn active={gridOn} onClick={() => setGridOn(v => !v)} label="GRID" />
                <ToggleBtn
                  active={galleryOpen}
                  onClick={() => setGalleryOpen(v => !v)}
                  label="ROLL"
                  badge={captures.length > 0 ? String(captures.length) : null}
                />
              </div>
              <button
                onClick={capture}
                disabled={capturing}
                className="w-full py-5 bg-white text-black hover:bg-black hover:text-white border-t-2 border-white active:opacity-80 transition-colors disabled:opacity-60 flex items-center justify-center gap-3"
              >
                <div
                  className={`w-4 h-4 ${capturing ? 'animate-pulse' : ''}`}
                  style={{ background: 'currentColor' }}
                />
                <span className="text-sm tracking-[0.4em] font-black">
                  {capturing ? 'EXPOSING…' : 'CAPTURE'}
                </span>
                <span className="text-[9px] tracking-[0.2em] opacity-50">
                  [SPACE]
                </span>
              </button>
            </div>
          </aside>

          {/* ===== GALLERY DRAWER ===== */}
          <div
            className={`absolute top-0 right-0 h-full w-[480px] bg-black border-l-2 border-white z-30 transform transition-transform duration-200 flex flex-col ${
              galleryOpen ? 'translate-x-0' : 'translate-x-full'
            }`}
          >
            <div className="px-4 py-3 border-b border-white/25 flex items-center justify-between">
              <div>
                <div className="text-[9px] tracking-[0.35em] text-white/50">FILM.CAM</div>
                <div className="text-lg font-black tracking-tighter -mt-0.5">ROLL ({captures.length})</div>
              </div>
              <button
                onClick={() => setGalleryOpen(false)}
                className="px-3 py-2 border border-white/40 text-[10px] tracking-[0.25em] hover:bg-white hover:text-black"
              >
                CLOSE ×
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {captures.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 py-16">
                  <div className="w-16 h-20 border-2 border-white/30 mb-6 relative">
                    <div className="absolute inset-2 border border-white/20" />
                  </div>
                  <div className="text-[11px] tracking-[0.3em] text-white/60">NO FRAMES EXPOSED</div>
                  <div className="text-[9px] tracking-[0.2em] text-white/35 mt-2">TAP SHUTTER TO CAPTURE</div>
                </div>
              ) : (
                <div className="p-3 space-y-3">
                  {captures.map((c, idx) => (
                    <div key={c.id} className="border border-white/25 bg-black">
                      <div className="flex items-center justify-between px-3 py-2 border-b border-white/25">
                        <div className="text-[9px] tracking-[0.2em]">
                          FRAME {String(captures.length - idx).padStart(4, '0')} · {c.filter}
                        </div>
                        <div className="text-[9px] tracking-[0.2em] text-white/50">
                          {c.time}
                        </div>
                      </div>
                      <img src={c.url} alt={c.filename} className="w-full block" />
                      <div className="flex border-t border-white/25">
                        <button
                          onClick={() => download(c)}
                          className="flex-1 py-2 text-[10px] tracking-[0.25em] hover:bg-white hover:text-black border-r border-white/25"
                        >
                          ↓ DOWNLOAD
                        </button>
                        <button
                          onClick={() => deleteCapture(c.id)}
                          className="flex-1 py-2 text-[10px] tracking-[0.25em] text-white/70 hover:bg-white hover:text-black"
                        >
                          × DELETE
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </div>{/* /stage */}
    </div>
  );
}

// ==================== SUB-COMPONENTS ====================

function SliderRow({ label, unit, value, display, min, max, step, onChange, markers, onReset, hint }) {
  return (
    <div className="px-4 py-3 border-b border-white/25">
      <div className="flex justify-between items-baseline mb-2">
        <div className="flex items-center gap-2">
          <div className="text-[9px] tracking-[0.3em] text-white/50">{label}</div>
          {hint && (
            <div className="text-[8px] tracking-[0.2em] text-white bg-white/15 px-1.5 py-0.5">
              {hint}
            </div>
          )}
        </div>
        <button
          onClick={onReset}
          className="text-[8px] tracking-[0.2em] text-white/40 hover:text-white"
        >
          RESET
        </button>
      </div>
      <div className="flex items-center gap-3">
        <input
          type="range"
          className="brut flex-1"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
        />
        <div className="text-base font-bold tracking-wider min-w-[56px] text-right">
          {display}
        </div>
      </div>
      <div className="flex justify-between mt-1.5 text-[8px] tracking-[0.2em] text-white/35">
        {markers.map((m, i) => <span key={i}>{m}</span>)}
      </div>
    </div>
  );
}

function ToggleBtn({ active, onClick, label, icon, badge }) {
  return (
    <button
      onClick={onClick}
      className={`relative px-2 py-3 border text-[10px] tracking-[0.2em] font-bold transition-colors ${
        active
          ? 'bg-white text-black border-white'
          : 'border-white/25 text-white/80 hover:border-white hover:text-white'
      }`}
    >
      {icon && <span className="mr-1">{icon}</span>}
      {label}
      {badge && (
        <span className={`absolute -top-1 -right-1 text-[8px] px-1 min-w-[16px] h-[16px] flex items-center justify-center ${
          active ? 'bg-black text-white' : 'bg-white text-black'
        }`}>
          {badge}
        </span>
      )}
    </button>
  );
}
