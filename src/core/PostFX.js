import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

// 末端调色：暗角 + 轻微暖色分级 + 对比 + 受击/低血脉冲 + 颗粒。
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 1.15 },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.08 },
    uDamage: { value: 0 },      // 0..1 受击红色脉冲
    uTime: { value: 0 },
    uGrain: { value: 0.05 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uVignette, uContrast, uSaturation, uDamage, uTime, uGrain;
    float rand(vec2 c){ return fract(sin(dot(c, vec2(12.9898,78.233))) * 43758.5453); }
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      // 对比
      col = (col - 0.5) * uContrast + 0.5;
      // 饱和度
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, uSaturation);
      // 暖色分级
      col *= vec3(1.04, 1.0, 0.94);
      // 暗角
      vec2 d = vUv - 0.5;
      float vig = smoothstep(0.86, 0.18, dot(d, d) * uVignette * 2.0);
      col *= mix(0.62, 1.0, vig);
      // 受击红色脉冲（屏幕边缘）
      float edge = smoothstep(0.15, 0.6, dot(d, d) * 2.2);
      col = mix(col, vec3(0.62, 0.04, 0.03), clamp(uDamage, 0.0, 1.0) * edge);
      // 胶片颗粒
      float g = (rand(vUv * vec2(uTime * 60.0 + 1.0, uTime * 37.0 + 2.0)) - 0.5) * uGrain;
      col += g;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class PostFX {
  constructor(renderer, scene, camera, preset) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.preset = preset;
    this.enabled = !!preset.post;
    this.composer = null;
    this.grade = null;
    this.bloom = null;
    this.ssao = null;
    this.fxaa = null;
    if (this.enabled) this._build();
  }

  _build() {
    const size = new THREE.Vector2();
    this.renderer.getSize(size);
    const composer = new EffectComposer(this.renderer);
    composer.setPixelRatio(this.renderer.getPixelRatio());

    if (this.preset.ssao) {
      const ssao = new SSAOPass(this.scene, this.camera, size.x, size.y);
      ssao.kernelRadius = 0.9;
      ssao.minDistance = 0.0008;
      ssao.maxDistance = 0.12;
      ssao.output = SSAOPass.OUTPUT.Default;
      composer.addPass(ssao);
      this.ssao = ssao;
    } else {
      composer.addPass(new RenderPass(this.scene, this.camera));
    }

    if (this.preset.bloom) {
      const bloom = new UnrealBloomPass(size.clone(), 0.62, 0.5, 0.82);
      composer.addPass(bloom);
      this.bloom = bloom;
    }

    composer.addPass(new OutputPass());

    if (this.preset.antialias) {
      const fxaa = new ShaderPass(FXAAShader);
      const pr = this.renderer.getPixelRatio();
      fxaa.material.uniforms.resolution.value.set(1 / (size.x * pr), 1 / (size.y * pr));
      composer.addPass(fxaa);
      this.fxaa = fxaa;
    }

    const grade = new ShaderPass(GradeShader);
    grade.renderToScreen = true;
    composer.addPass(grade);
    this.grade = grade;

    this.composer = composer;
  }

  setScene(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    if (!this.enabled) return;
    if (this.ssao) { this.ssao.scene = scene; this.ssao.camera = camera; }
    // RenderPass 在首位时需要替换 scene/camera
    if (this.composer) {
      for (const p of this.composer.passes) {
        if (p.isRenderPass || p instanceof RenderPass) { p.scene = scene; p.camera = camera; }
      }
    }
  }

  setSize(w, h, pixelRatio) {
    if (!this.enabled || !this.composer) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    if (this.fxaa) {
      this.fxaa.material.uniforms.resolution.value.set(1 / (w * pixelRatio), 1 / (h * pixelRatio));
    }
    if (this.bloom) this.bloom.setSize(w, h);
    if (this.ssao) this.ssao.setSize(w, h);
  }

  setDamage(v) { if (this.grade) this.grade.uniforms.uDamage.value = v; }

  render(dt, time) {
    if (this.enabled && this.composer) {
      if (this.grade) this.grade.uniforms.uTime.value = time;
      this.composer.render(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
