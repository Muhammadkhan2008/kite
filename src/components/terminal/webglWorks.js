const CELLS = 2;
const CELL = 8;
const VERTEX = `#version 300 es
layout (location = 0) in vec2 corner;
layout (location = 1) in vec2 cell;
void main() {
	gl_Position = vec4((cell + corner) / ${CELLS}.0 * 2.0 - 1.0, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision lowp float;
out vec4 color;
void main() { color = vec4(1.0); }`;

let works = null;

/**
 * Whether this phone's graphics driver draws letters whole. xterm draws every
 * letter as two triangles in one instanced call, and some drivers lose the
 * second one: half of each letter is missing then. This draws a few squares
 * the same way and looks at both of their halves.
 * @param {() => HTMLCanvasElement} [createCanvas]
 * @returns {boolean}
 */
export default function webglWorks(createCanvas = newCanvas) {
	works ??= test(createCanvas);
	return works;
}

function newCanvas() {
	return document.createElement("canvas");
}

function test(createCanvas) {
	const canvas = createCanvas();
	canvas.width = CELLS * CELL;
	canvas.height = CELLS * CELL;
	const gl = canvas.getContext("webgl2", { antialias: false });
	if (!gl) return false;
	try {
		draw(gl);
		const cells = [0, 1, 2, 3].map((cell) => [
			(cell % CELLS) * CELL,
			Math.floor(cell / CELLS) * CELL,
		]);
		return cells.every(
			([x, y]) => isWhite(gl, x + 1, y + 1) && isWhite(gl, x + 6, y + 6),
		);
	} catch (error) {
		console.warn("WebGL is not used for the terminal:", error);
		return false;
	} finally {
		gl.getExtension("WEBGL_lose_context")?.loseContext();
	}
}

/** The same kind of call as in @xterm/addon-webgl's GlyphRenderer. */
function draw(gl) {
	const program = gl.createProgram();
	attach(gl, program, gl.VERTEX_SHADER, VERTEX);
	attach(gl, program, gl.FRAGMENT_SHADER, FRAGMENT);
	gl.linkProgram(program);
	gl.useProgram(program);
	attribute(gl, 0, [0, 0, 1, 0, 0, 1, 1, 1], 0);
	attribute(gl, 1, [0, 0, 1, 0, 0, 1, 1, 1], 1);
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(
		gl.ELEMENT_ARRAY_BUFFER,
		new Uint8Array([0, 1, 2, 3]),
		gl.STATIC_DRAW,
	);
	gl.viewport(0, 0, CELLS * CELL, CELLS * CELL);
	gl.drawElementsInstanced(
		gl.TRIANGLE_STRIP,
		4,
		gl.UNSIGNED_BYTE,
		0,
		CELLS * CELLS,
	);
}

function attach(gl, program, type, source) {
	const shader = gl.createShader(type);
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	gl.attachShader(program, shader);
}

function attribute(gl, location, values, divisor) {
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(location);
	gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
	gl.vertexAttribDivisor(location, divisor);
}

function isWhite(gl, x, y) {
	const pixel = new Uint8Array(4);
	gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
	return pixel[0] > 200;
}
