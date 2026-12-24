import { fieldSizes, mountFields } from "./fields.js?v=bab1397c13da";
import { pack, mapSurface, wrfSurface, prioritizeChunks } from "./wrf.js?v=bab1397c13da";
import { atmosphere, halves } from "./weather.js?v=bab1397c13da";
const running=new Map();
self.onmessage = async ({
  data: { request, manifest, time, warm, surface, id, files, prioritize, interval },
}) => {
  if(prioritize){
    const keep=new Set(prioritize);
    if(interval) prioritizeChunks(new Set([...keep].map(k=>Math.floor(k/interval))));
    else for(const [step,ctrl] of running)if(!keep.has(step))ctrl.abort();
    return;
  }
  if (files) return mountFields(files);
  if (surface) {
    try {
      self.postMessage({
        step: id,
        result: surface.mapStep != null ? mapSurface(surface.mapStep, manifest, surface.includeGrid) : wrfSurface(surface, manifest, halves),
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
  const ctrl=new AbortController();
  running.set(step,ctrl);
  try {
    const result = await atmosphere({...request,skipSwath:true}, manifest, time,ctrl.signal);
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
  } finally {running.delete(step)}
};
