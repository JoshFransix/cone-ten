import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  DepthTexture,
  HalfFloatType,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { NOISE, PANES } from '../clay/glsl';
import { SUN, WINDOW } from '../layout';
import { live } from '../live';

/** The only full screen pass: sunlit dust in the air, heat haze, vignette, tone mapping and grain together. */
export function Finish({ samples, steps }: { samples: number; steps: number }) {
  const { gl, scene, camera, size, viewport } = useThree();
  const pass = useMemo(() => {
    const material = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      defines: { STEPS: steps },
      uniforms: {
        uImage: { value: null },
        uTime: { value: 0 },
        uShimmer: { value: 0 },
        uSize: { value: new Vector2(1, 1) },
        uDepth: { value: null },
        uUnproject: { value: new Matrix4() },
        uEye: { value: new Vector3() },
        uAir: { value: 1 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uImage;
        uniform float uTime, uShimmer;
        uniform vec2 uSize;
        varying vec2 vUv;
        uniform sampler2D uDepth;
        uniform mat4 uUnproject;
        uniform vec3 uEye;
        uniform float uAir;
        ${NOISE}
        ${PANES}
        const vec3 sun = vec3(${SUN.join(', ')});

        // light standing in the dusty air between the eye and whatever it is looking at
        float shaft(vec2 uv) {
          float depth = texture2D(uDepth, uv).r;
          vec4 far4 = uUnproject * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          vec3 line = far4.xyz / far4.w - uEye;
          float far = length(line);
          vec3 ray = line / far;
          vec3 inverse = 1.0 / (ray + vec3(equal(ray, vec3(0.0))) * 1e-5);
          vec3 a = (vec3(-1.2, 0.0, -2.0) - uEye) * inverse;
          vec3 b = (vec3(1.5, 2.25, 2.2) - uEye) * inverse;
          vec3 lo = min(a, b);
          vec3 hi = max(a, b);
          float from = max(max(lo.x, lo.y), max(lo.z, 0.0));
          float to = min(min(hi.x, hi.y), min(hi.z, far));
          // slid back along the sun, the beam is just the window, so only the part of the line inside it needs looking at
          vec2 lean = sun.xy / sun.z;
          vec2 start = uEye.xy - lean * (uEye.z + 2.21);
          vec2 slide = ray.xy - lean * ray.z;
          slide += vec2(equal(slide, vec2(0.0))) * 1e-5;
          vec2 c = (vec2(${WINDOW.x0}, ${WINDOW.y0}) - start) / slide;
          vec2 d = (vec2(${WINDOW.x1}, ${WINDOW.y1}) - start) / slide;
          vec2 near2 = min(c, d);
          vec2 far2 = max(c, d);
          from = max(from, max(near2.x, near2.y));
          to = min(to, min(far2.x, far2.y));
          if (to <= from) return 0.0;
          // an even pattern of offsets hides the steps better than noise does, and moving it each frame hides the pattern
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + floor(uTime * 60.0) * 0.618034);
          float sum = 0.0;
          for (int i = 0; i < STEPS; i++) {
            vec3 p = uEye + ray * mix(from, to, (float(i) + dither) / float(STEPS));
            float reach = p.z + 2.21;
            vec3 source = p - sun * (reach / sun.z);
            float light = panes(source.xy, 0.03 + reach * 0.018);
            float air = 0.55 + 0.9 * noise3(p * vec3(3.0, 4.0, 3.0) + vec3(uTime * 0.03, -uTime * 0.02, uTime * 0.05));
            sum += light * air * exp(-reach * 0.62);
          }
          float toward = pow(max(dot(ray, -sun), 0.0), 3.0);
          return sum * (to - from) / float(STEPS) * (0.055 + 0.12 * toward);
        }
        float hash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        float wave(vec2 p) {
          return sin(p.y * 31.0 - uTime * 6.1 + sin(p.x * 13.0 + uTime * 1.3) * 1.6) * 0.6
               + sin(p.y * 67.0 - uTime * 9.7 + p.x * 21.0) * 0.4;
        }
        void main() {
          vec2 uv = vUv;
          vec2 q = (vUv - 0.5) * vec2(uSize.x / uSize.y, 1.0);
          if (uShimmer > 0.001) {
            float middle = smoothstep(0.75, 0.0, length(q));
            uv += vec2(wave(q), wave(q.yx + 3.0) * 0.4) * uShimmer * middle * 0.0030;
          }
          vec3 colour = texture2D(uImage, uv).rgb;
          colour += vec3(1.0, 0.50, 0.22) * shaft(uv) * uAir;
          float edge = dot(vUv - 0.5, vUv - 0.5);
          colour *= 1.0 - edge * 0.85;
          gl_FragColor = vec4(colour, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          float grain = hash(gl_FragCoord.xy + fract(uTime * 7.0) * 311.0) - 0.5;
          float light = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
          gl_FragColor.rgb += grain * mix(0.045, 0.018, light);
        }`,
    });
    const stage = new Scene();
    const sheet = new Mesh(new PlaneGeometry(2, 2), material);
    sheet.frustumCulled = false;
    stage.add(sheet);
    return { material, stage, sheet, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }, [steps]);
  const target = useMemo(() => {
    const t = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples });
    t.depthTexture = new DepthTexture(4, 4, UnsignedIntType);
    return t;
  }, [samples]);

  useEffect(() => {
    target.setSize(Math.round(size.width * viewport.dpr), Math.round(size.height * viewport.dpr));
    pass.material.uniforms.uSize.value.set(size.width, size.height);
  }, [target, pass, size, viewport.dpr]);
  useEffect(
    () => () => {
      target.depthTexture?.dispose();
      target.dispose();
    },
    [target],
  );
  useEffect(
    () => () => {
      pass.material.dispose();
      pass.sheet.geometry.dispose();
    },
    [pass],
  );

  useFrame((state) => {
    const u = pass.material.uniforms;
    u.uImage.value = target.texture;
    u.uTime.value = state.clock.elapsedTime % 1000;
    u.uShimmer.value = live.shimmer;
    u.uDepth.value = target.depthTexture;
    u.uAir.value = live.backdrop;
    u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    u.uUnproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(pass.stage, pass.camera);
  }, 1);

  return null;
}
