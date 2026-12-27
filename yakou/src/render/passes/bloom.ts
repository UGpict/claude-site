import { compile, uniforms, type Target, type Uniforms } from '../gl';
import { FULLSCREEN_VS } from '../shaders/common';
import { BLUR_FS, DOWNSAMPLE_FS } from '../shaders/post';

/** Pass 3 (7.2): downsample the points to quarter resolution, then blur twice each way. */
export class BloomPass {
  private down: WebGLProgram;
  private blur: WebGLProgram;
  private uDown: Uniforms;
  private uBlur: Uniforms;
  private vao: WebGLVertexArrayObject;
  iterations = 2;

  constructor(private gl: WebGL2RenderingContext) {
    this.down = compile(gl, FULLSCREEN_VS, DOWNSAMPLE_FS);
    this.blur = compile(gl, FULLSCREEN_VS, BLUR_FS);
    this.uDown = uniforms(gl, this.down, ['uSrc', 'uTexel']);
    this.uBlur = uniforms(gl, this.blur, ['uSrc', 'uDir']);
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('bloom alloc failed');
    this.vao = vao;
  }

  /** Leaves the result in `a`. */
  draw(src: Target, a: Target, b: Target): void {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);

    gl.useProgram(this.down);
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb);
    gl.viewport(0, 0, a.w, a.h);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(this.uDown.uSrc!, 0);
    gl.uniform2f(this.uDown.uTexel!, 1 / src.w, 1 / src.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(this.blur);
    gl.uniform1i(this.uBlur.uSrc!, 0);
    for (let i = 0; i < this.iterations; i++) {
      const spread = 1 + i;
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb);
      gl.bindTexture(gl.TEXTURE_2D, a.tex);
      gl.uniform2f(this.uBlur.uDir!, spread / a.w, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb);
      gl.bindTexture(gl.TEXTURE_2D, b.tex);
      gl.uniform2f(this.uBlur.uDir!, 0, spread / a.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindVertexArray(null);
  }

  dispose(): void {
    this.gl.deleteProgram(this.down);
    this.gl.deleteProgram(this.blur);
    this.gl.deleteVertexArray(this.vao);
  }
}
