import { fieldSizes, mountFields } from "./fields.js?v=5e04abed2851";
import { pack, wrfSurface } from "./wrf.js?v=5e04abed2851";
import { atmosphere, halves } from "./weather.js?v=5e04abed2851";
self.onmessage = async ({
  data: { request, manifest, time, warm, surface, id, files },
}) => {
  if (files) return mountFields(files);
  if (surface) {
    try {
      self.postMessage({
        step: id,
        result: wrfSurface(surface, manifest, halves),
      });
    } catch (error) {
      self.postMessage({ step: id, error: error.message });
    }
    return;
  }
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
    if (request.indexSurface) result.fieldSizes = fieldSizes();
    const { heights, codes, surface } = result.thermal;
    self.postMessage({ step, result }, [
      result.raw.buffer,...(result.ice?[result.ice.bytes.buffer]:[]),
      heights.buffer,
      codes.buffer,
      surface.buffer,
    ]);
  } catch (error) {
    self.postMessage({ step, error: error.message });
  }
};
