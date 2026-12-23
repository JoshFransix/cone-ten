import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import { live } from '../live';

/** The only full screen pass: heat haze, vignette, tone mapping and grain together. */
export function Finish({ samples }: { samples: number }) {
  const { gl, scene, camera, size, viewport } = useThree();
  const pass = useMemo(() => {
    const material = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uImage: { value: null },
        uTime: { value: 0 },
        uShimmer: { value: 0 },
        uSize: { value: new Vector2(1, 1) },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uImage;
        uniform float uTime, uShimmer;
        uniform vec2 uSize;
        varying vec2 vUv;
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
  }, []);
  const target = useMemo(() => new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples }), [samples]);

  useEffect(() => {
    target.setSize(Math.round(size.width * viewport.dpr), Math.round(size.height * viewport.dpr));
    pass.material.uniforms.uSize.value.set(size.width, size.height);
  }, [target, pass, size, viewport.dpr]);
  useEffect(() => () => target.dispose(), [target]);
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
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(pass.stage, pass.camera);
  }, 1);

  return null;
}
