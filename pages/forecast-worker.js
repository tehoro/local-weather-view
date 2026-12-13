import { pack } from "./wrf.js";
import { atmosphere } from "./weather.js";
self.onmessage = async ({ data: { request, manifest, time, warm } }) => {
  if (warm != null) {
    try {
      await pack(manifest, warm);
      self.postMessage({ step: "warm" + warm });
    } catch (error) {
      self.postMessage({ step: "warm" + warm, error: error.message });
    }
    return;
  }
  const { step } = request;
  try {
    const result = await atmosphere(request, manifest, time);
    self.postMessage({ step, result }, [result.raw.buffer]);
  } catch (error) {
    self.postMessage({ step, error: error.message });
  }
};
