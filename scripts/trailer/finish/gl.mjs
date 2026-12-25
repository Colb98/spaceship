// Small WebGL2 helpers of the compositor page.

export function createContext(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('WebGL2 is not available');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('No float render targets');
  gl.getExtension('OES_texture_float_linear');
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.bindVertexArray(gl.createVertexArray());
  return gl;
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(
    shader,
    `#version 300 es\nprecision highp float;\nprecision highp int;\n${source}`,
  );
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(`${gl.getShaderInfoLog(shader)}\n${source.slice(0, 400)}`);
  return shader;
}

/** A program with uniforms set by name: numbers, arrays of 2-4 numbers, or textures. */
export class Program {
  constructor(gl, vertex, fragment) {
    this.gl = gl;
    this.handle = gl.createProgram();
    gl.attachShader(this.handle, compile(gl, gl.VERTEX_SHADER, vertex));
    gl.attachShader(this.handle, compile(gl, gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(this.handle);
    if (!gl.getProgramParameter(this.handle, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(this.handle));
    this.uniforms = new Map();
    const count = gl.getProgramParameter(this.handle, gl.ACTIVE_UNIFORMS);
    let unit = 0;
    for (let i = 0; i < count; i++) {
      const { name, type } = gl.getActiveUniform(this.handle, i);
      const sampler = type === gl.SAMPLER_2D;
      this.uniforms.set(name.replace('[0]', ''), {
        type,
        place: gl.getUniformLocation(this.handle, name),
        unit: sampler ? unit++ : -1,
      });
    }
  }

  use(values) {
    const { gl } = this;
    gl.useProgram(this.handle);
    for (const [name, value] of Object.entries(values)) this.set(name, value);
    return this;
  }

  set(name, value) {
    const { gl } = this;
    const uniform = this.uniforms.get(name);
    if (!uniform) return;
    const { type, place, unit } = uniform;
    if (type === gl.SAMPLER_2D) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, value.texture ?? value);
      gl.uniform1i(place, unit);
    } else if (type === gl.FLOAT) {
      if (typeof value === 'number') gl.uniform1f(place, value);
      else gl.uniform1fv(place, value);
    } else if (type === gl.INT) gl.uniform1i(place, value);
    else if (type === gl.FLOAT_VEC2) gl.uniform2fv(place, value);
    else if (type === gl.FLOAT_VEC3) gl.uniform3fv(place, value);
    else if (type === gl.FLOAT_VEC4) gl.uniform4fv(place, value);
    else throw new Error(`Uniform type of ${name} is not handled`);
  }
}

export function createTexture(gl, { wrap = gl.CLAMP_TO_EDGE, min = gl.LINEAR } = {}) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return texture;
}

/** A half-float picture that can be drawn into and read. */
export function createTarget(gl, width, height, wrap = gl.CLAMP_TO_EDGE) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const texture = createTexture(gl, { wrap });
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
  const buffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw new Error('Render target is not complete');
  return { texture, buffer, width: w, height: h };
}

export function drawTo(gl, target) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null);
  if (target) gl.viewport(0, 0, target.width, target.height);
  else gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
}
