import gzip,json,struct
HEADER=2048
def make(frames,series,wind):
 data=bytearray(HEADER)
 offsets=[HEADER]
 for frame in [*frames,series,wind]:
  data.extend(frame)
  offsets.append(len(data))
 assert len(offsets)==39 and offsets[-1]<20000000 and all(b>a for a,b in zip(offsets,offsets[1:]))
 data[:HEADER]=json.dumps(dict(v=1,offsets=offsets)).encode().ljust(HEADER)
 return data
def extract(frame):
 raw=gzip.decompress(frame)
 n,r=divmod(len(raw),327)
 assert n and not r
 return raw[:111*n],raw[111*n:277*n],raw[277*n:]
if __name__=='__main__':
 from pathlib import Path
 p=Path('../2026121712/site/hrrr/2026121712')
 total=0
 for tile in json.loads((p/'manifest.json').read_text())['tiles']:
  f=tile+'.bin'
  def parts(h):
   d=p/str(h)
   return [(d/'grid'/f).read_bytes(),(d/f).read_bytes(),(d/('rain-'+f)).read_bytes()]
  data=make([b''.join(parts(h)) for h in range(1,37)],(p/'series'/f).read_bytes(),(p/'wind'/f).read_bytes())
  idx=json.loads(data[:HEADER])['offsets']
  for h in range(1,37):
   assert extract(data[idx[h-1]:idx[h]])==tuple(map(gzip.decompress,parts(h)))
  assert data[idx[36]:idx[37]]==(p/'series'/f).read_bytes()
  assert data[idx[37]:]==(p/'wind'/f).read_bytes()
  total+=len(data)
 print('Colorado all hours roundtrip bytes',total)
