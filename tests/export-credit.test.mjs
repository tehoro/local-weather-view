import assert from "node:assert/strict";
import test from "node:test";
import { crc32 } from "node:zlib";
import { encodePhoto, creditVideo } from "../web/export-credit.js";

const credit = "Local Weather View by Neil Gordon | https://localweatherview.neilgordon.me/";
const bytes = async blob => Buffer.from(await blob.arrayBuffer());

test("default PNG inserts a checksummed Software tag after IHDR", async () => {
  const image = Buffer.concat([Buffer.alloc(33), Buffer.from("IDAT")]);
  const result = await encodePhoto({toBlob(done, type) {
    assert.equal(type, "image/png");
    done(new Blob([image], {type}));
  }});
  const data = await bytes(result);
  const end = 41 + data.readUInt32BE(33);
  assert.equal(data.toString("ascii", 37, end), "tEXtSoftware\0" + credit);
  assert.equal(data.readUInt32BE(end), crc32(data.subarray(37, end)));
  assert.equal(data.toString("ascii", end + 4), "IDAT");
});

test("JPEG preserves APP0 and adds EXIF Software before the image", async () => {
  const image = Buffer.from("ffd8ffe000064a464946ffd9", "hex");
  const data = await bytes(await encodePhoto({toBlob(done, type, quality) {
    assert.equal(type, "image/jpeg");
    assert.equal(quality, 0.95);
    done(new Blob([image], {type}));
  }}, "jpeg"));
  assert.deepEqual(data.subarray(0, 10), image.subarray(0, 10));
  assert.equal(data.readUInt16BE(10), 0xffe1);
  const tiff = data.subarray(20);
  assert.equal(tiff.readUInt16BE(10), 0x0131);
  assert.equal(tiff.toString("ascii", tiff.readUInt32BE(18), -3 + tiff.length), credit);
  assert.equal(data.readUInt16BE(12 + data.readUInt16BE(12)), 0xffd9);
});

test("MP4 stores the software in XMP without moving media offsets", async () => {
  for (const head of ["mdatmoov", "moovmoofmdatmfra", "moovmdat"]) {
    const boxes = head.match(/.{4}/g).map(id => "\0\0\0\x08" + id);
    if (head === "moovmdat") boxes[1] = "\0\0\0\0mdat";
    const input = new Blob(boxes, {type: "video/mp4"});
    const data = await bytes(await creditVideo(input));
    const expected = head.endsWith("mfra") ? input.size - 8 : input.size;
    assert.equal(data.indexOf("uuid"), expected + 4);
    assert.equal(data.readUInt32BE(expected), data.length - input.size);
    assert.ok(data.includes('xmp:CreatorTool="' + credit + '"'));
    assert.equal(data.indexOf("mdat"), (await bytes(input)).indexOf("mdat"));
    assert.equal(data.readUInt32BE(data.indexOf("mdat") - 4), 8);
    if (head.endsWith("mfra")) assert.equal(data.indexOf("mfra"), data.length - 4);
  }
  const webm = new Blob(["untouched"], {type:"video/webm"});
  assert.equal(await creditVideo(webm), webm);
});
