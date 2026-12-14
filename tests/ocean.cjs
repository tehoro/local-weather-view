// Run with Chrome and playwright-core against the local shader or pass "live".
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  try {
    const page = await browser.newPage();
    const base = "https://localweatherview.neilgordon.me/";
    await page.route(base, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<title>Horizon test</title>",
      }),
    );
    await page.goto(base);
    const shader =
      process.argv[2] === "live"
        ? await page.evaluate(async () => (await fetch("ray.wgsl")).text())
        : fs.readFileSync("web/ray.wgsl", "utf8");
    const inputs = [];
    for (const h of [0.002, 0.1, 1, 4.161, 9, 20]) {
      const dip = Math.acos(6371 / (6371 + h));
      for (const angle of [dip * 0.99, dip * 1.01, dip * 2, Math.PI / 2])
        inputs.push([h, -Math.sin(angle)]);
    }
    const results = await page.evaluate(
      async ({ shader, inputs }) => {
        const device = await (
          await navigator.gpu.requestAdapter()
        ).requestDevice();
        const mod = device.createShaderModule({
          code:
            shader +
            `
 @group(0) @binding(0) var<storage,read_write> samples:array<vec2f>;
 @compute @workgroup_size(1) fn testOcean(@builtin(global_invocation_id) id:vec3u){
 let p=samples[id.x];samples[id.x].x=seaDistance(p.x,p.y);
 }`,
        });
        const pipeline = await device.createComputePipelineAsync({
          layout: "auto",
          compute: { module: mod, entryPoint: "testOcean" },
        });
        const size = 8 * inputs.length;
        const buf = device.createBuffer({
          size,
          usage:
            GPUBufferUsage.STORAGE |
            GPUBufferUsage.COPY_SRC |
            GPUBufferUsage.COPY_DST,
        });
        const out = device.createBuffer({
          size,
          usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        });
        device.queue.writeBuffer(buf, 0, new Float32Array(inputs.flat()));
        const group = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: buf } }],
        });
        const cmd = device.createCommandEncoder(),
          pass = cmd.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, group);
        pass.dispatchWorkgroups(inputs.length);
        pass.end();
        cmd.copyBufferToBuffer(buf, 0, out, 0, size);
        device.queue.submit([cmd.finish()]);
        await out.mapAsync(GPUMapMode.READ);
        const values = [...new Float32Array(out.getMappedRange())].filter(
          (_, i) => i % 2 === 0,
        );
        device.destroy();
        return values;
      },
      { shader, inputs },
    );
    inputs.forEach(([h, dz], i) => {
      const projection = -(6371 + h) * dz;
      const discriminant = projection ** 2 - h * (12742 + h);
      if (discriminant < 0) assert.equal(results[i], -1);
      else
        assert(
          Math.abs(results[i] - (projection - Math.sqrt(discriminant))) < 0.001,
        );
    });
    console.log(results.length, "GPU sea intersections verified");
  } finally {
    await browser.close();
  }
})();
