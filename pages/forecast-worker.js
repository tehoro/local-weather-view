import { atmosphere } from "./weather.js";
self.onmessage = async ({ data: { request, manifest, time } }) => {
  const { step } = request;
  try {
    const result = await atmosphere(request, manifest, time);
    self.postMessage({ step, result }, [result.raw.buffer]);
  } catch (error) {
    self.postMessage({ step, error: error.message });
  }
};
