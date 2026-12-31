import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('surfNoise uses the wrapped corner hash without overflowing during WebGPU specialisation', () => {
  const shader = readFileSync(new URL('../web/surf-water.mjs', import.meta.url), 'utf8');
  const noise = shader.split('fn surfNoise(')[1].split('\n}')[0];
  const [, x, y] = noise.match(/let prime=vec2u\((\d+)u,(\d+)u\)/);
  const sum = (Number(x) + Number(y)) >>> 0;
  assert.ok(noise.includes(`vec4u(0u,prime.x,prime.y,${sum}u)`));
});
