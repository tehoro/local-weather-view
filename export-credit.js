// Identify the rendering software without asserting authorship of the scene.
const software = "Local Weather View by Neil Gordon | https://localweatherview.neilgordon.me/";
const bytes = (text) => new TextEncoder().encode(text);
const uint32 = (x) => new Uint8Array([x >>> 24, x >>> 16, x >>> 8, x]);

function png(blob) {
  const body = bytes("tEXtSoftware\0" + software);
  let crc = 0xffffffff;
  for (const b of body) {
    crc ^= b;
    for (let i = 0; i < 8; i++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  // Canvas always writes the 8-byte signature and 25-byte IHDR first.
  return new Blob([
    blob.slice(0, 33), uint32(body.length - 4), body, uint32(~crc), blob.slice(33),
  ], { type: blob.type });
}

async function jpeg(blob) {
  // One big-endian EXIF directory entry, tag Software (ASCII).
  const text = bytes(software + "\0");
  const tiff = new Uint8Array(26 + text.length);
  const view = new DataView(tiff.buffer);
  tiff.set([0x4d, 0x4d, 0, 42]);
  view.setUint32(4, 8);
  view.setUint16(8, 1);
  view.setUint16(10, 0x0131);
  view.setUint16(12, 2);
  view.setUint32(14, text.length);
  view.setUint32(18, 26);
  tiff.set(text, 26);
  const header = new DataView(await blob.slice(0, 6).arrayBuffer());
  const start = header.getUint16(2) === 0xffe0 ? 4 + header.getUint16(4) : 2;
  const size = tiff.length + 8;
  return new Blob([
    blob.slice(0, start), new Uint8Array([0xff, 0xe1, size >> 8, size]),
    "Exif\0\0", tiff, blob.slice(start),
  ], { type: blob.type });
}

export async function encodePhoto(canvas, format) {
  const blob = await new Promise(resolve =>
    canvas.toBlob(resolve, format === "jpeg" ? "image/jpeg" : "image/png", 0.95));
  if (blob?.type === "image/jpeg") return jpeg(blob);
  if (blob?.type === "image/png") return png(blob);
  throw Error("Could not encode photo");
}

// Adobe's top-level XMP UUID works for both fragmented MediaRecorder output
// and regular MP4. Append without shifting any existing media offsets.
export async function creditVideo(blob) {
  if (blob.type.split(";")[0] !== "video/mp4") return blob;
  const uuid = new Uint8Array([
    0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8,
    0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac,
  ]);
  const xmp = bytes(`<x:xmpmeta xmlns:x="adobe:ns:meta/">
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="${software}"/>
</rdf:RDF></x:xmpmeta>`);
  // A zero-sized box extends to EOF. Give it its actual size before appending.
  // Read only box headers, keeping even long videos in Blob storage.
  let insert = blob.size;
  for (let pos = 0; pos < blob.size;) {
    const header = new DataView(await blob.slice(pos, pos + 16).arrayBuffer());
    if (header.byteLength < 8) return blob;
    // Keep a terminal movie fragment random access index at EOF.
    if (header.getUint32(4) === 0x6d667261) {
      insert = pos;
      break;
    }
    let size = header.getUint32(0);
    if (size === 0) {
      if (blob.size - pos > 0xffffffff) return blob;
      blob = new Blob([blob.slice(0, pos), uint32(blob.size - pos), blob.slice(pos + 4)], {type: blob.type});
      break;
    }
    if (size === 1) {
      if (header.byteLength < 16) return blob;
      size = Number(header.getBigUint64(8));
      if (size < 16) return blob;
    }
    if (size < 8 || pos + size > blob.size) return blob;
    pos += size;
  }
  return new Blob([
    blob.slice(0, insert), uint32(24 + xmp.length), "uuid", uuid, xmp, blob.slice(insert),
  ], {type: blob.type});
}
