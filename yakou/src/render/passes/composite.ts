import { COLORS, RENDER } from '../../config';
import { compile, hexToRgb, uniforms, type Target, type Uniforms } from '../gl';
import { FULLSCREEN_VS } from '../shaders/common';
import { COMPOSITE_FS } from '../shaders/post';

/** Pass 4 (7.2): sea, motes, caustics, points and bloom; tone curve and dither. */
export class CompositePass {
  private prog: WebGLProgram;
  private u: Uniforms;
  private vao: WebGLVertexArrayObject;
  particleScale = 1;

  constructor(private gl: WebGL2RenderingContext) {
    this.prog = compile(gl, FULLSCREEN_VS, COMPOSITE_FS);
    this.u = uniforms(gl, this.prog, [
      'uPoints', 'uBloom', 'uRes', 'uTime', 'uAspect', 'uDeep', 'uSurface',
      'uBloomGain', 'uWaterLight', 'uCaustics', 'uDither', 'uExposure', 'uParticles',
    ]);
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('composite alloc failed');
    this.vao = vao;
  }

  draw(points: Target, bloom: Target, w: number, h: number, time: number): void {
    const gl = this.gl, u = this.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, points.tex);
    gl.uniform1i(u.uPoints!, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloom.tex);
    gl.uniform1i(u.uBloom!, 1);
    gl.uniform2f(u.uRes!, w, h);
    gl.uniform1f(u.uTime!, time);
    gl.uniform1f(u.uAspect!, w / h);
    gl.uniform3fv(u.uDeep!, hexToRgb(COLORS.seaDeep));
    gl.uniform3fv(u.uSurface!, hexToRgb(COLORS.seaSurface));
    gl.uniform1f(u.uBloomGain!, RENDER.bloomGain);
    gl.uniform1f(u.uWaterLight!, RENDER.waterLight);
    gl.uniform1f(u.uCaustics!, RENDER.caustics);
    gl.uniform1f(u.uDither!, RENDER.dither);
    gl.uniform1f(u.uExposure!, RENDER.exposure);
    gl.uniform2f(u.uParticles!, RENDER.particles[0] * this.particleScale, RENDER.particles[1] * this.particleScale);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose(): void {
    this.gl.deleteProgram(this.prog);
    this.gl.deleteVertexArray(this.vao);
  }
}
