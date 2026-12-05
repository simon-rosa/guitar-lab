"""Extrait des presets d'un SF2 et les écrit en SF3 (échantillons Ogg Vorbis).
usage : subset_sf3.py source.sf2 sortie.sf3 bank:preset[=nom] ..."""
import struct, subprocess, sys, tempfile, os

def chunks(d, off, end):
    out = []
    while off < end:
        cid = d[off:off+4]; ln = struct.unpack('<I', d[off+4:off+8])[0]
        out.append((cid, off+8, ln)); off += 8 + ln + (ln & 1)
    return out

src, dst, wanted = sys.argv[1], sys.argv[2], sys.argv[3:]
d = open(src, 'rb').read()
top = chunks(d, 12, len(d))
lists = {}
for cid, o, ln in top:
    if cid == b'LIST': lists[d[o:o+4]] = {c: (oo, l) for c, oo, l in chunks(d, o+4, o+ln)}
pd = lists[b'pdta']; smpl_o, smpl_l = lists[b'sdta'][b'smpl']
def recs(name, size):
    o, l = pd[name]; return [d[o+i*size:o+(i+1)*size] for i in range(l//size)]
phdr, pbag, pmod, pgen = recs(b'phdr',38), recs(b'pbag',4), recs(b'pmod',10), recs(b'pgen',4)
inst, ibag, imod, igen, shdr = recs(b'inst',22), recs(b'ibag',4), recs(b'imod',10), recs(b'igen',4), recs(b'shdr',46)

want = {}
for w in wanted:
    k, _, nm = w.partition('='); b, p = map(int, k.split(':')); want[(b, p)] = nm
sel = [i for i in range(len(phdr)-1) if struct.unpack('<HH', phdr[i][20:24])[::-1] in want]
assert len(sel) == len(want), (sel, want)

out = {k: [] for k in ['phdr','pbag','pmod','pgen','inst','ibag','imod','igen','shdr']}
inst_map, samp_map, samp_order = {}, {}, []
def use_sample(si):
    if si in samp_map: return samp_map[si]
    samp_map[si] = len(samp_order); samp_order.append(si)
    link = struct.unpack('<H', shdr[si][42:44])[0]; typ = struct.unpack('<H', shdr[si][44:46])[0]
    if typ & 0x6 and link < len(shdr)-1: use_sample(link)
    return samp_map[si]
def use_inst(ii):
    if ii in inst_map: return inst_map[ii]
    inst_map[ii] = None; order.append(ii); return None
order = []
# presets
for pi in sel:
    r = phdr[pi]; b0 = struct.unpack('<H', r[24:26])[0]; b1 = struct.unpack('<H', phdr[pi+1][24:26])[0]
    b, p = struct.unpack('<HH', r[20:24])[::-1]
    name = (want[(b, p)] or r[:20].split(b'\0')[0].decode('latin1')).encode('latin1')[:19].ljust(20, b'\0')
    out['phdr'].append(name + r[20:24] + struct.pack('<H', len(out['pbag'])) + r[26:])
    for bi in range(b0, b1):
        g0, m0 = struct.unpack('<HH', pbag[bi]); g1, m1 = struct.unpack('<HH', pbag[bi+1])
        out['pbag'].append(struct.pack('<HH', len(out['pgen']), len(out['pmod'])))
        out['pmod'] += pmod[m0:m1]
        for gi in range(g0, g1):
            op, amt = struct.unpack('<HH', pgen[gi])
            if op == 41: use_inst(amt); out['pgen'].append(('INST', amt))
            else: out['pgen'].append(pgen[gi])
out['phdr'].append(b'EOP'.ljust(20, b'\0') + struct.pack('<HHHIII', 0, 0, len(out['pbag']), 0, 0, 0))
out['pbag'].append(struct.pack('<HH', len(out['pgen']), len(out['pmod'])))
out['pmod'].append(b'\0'*10); out['pgen'].append(b'\0'*4)
# instruments
for ii in order:
    inst_map[ii] = len(out['inst'])
    r = inst[ii]; b0 = struct.unpack('<H', r[20:22])[0]; b1 = struct.unpack('<H', inst[ii+1][20:22])[0]
    out['inst'].append(r[:20] + struct.pack('<H', len(out['ibag'])))
    for bi in range(b0, b1):
        g0, m0 = struct.unpack('<HH', ibag[bi]); g1, m1 = struct.unpack('<HH', ibag[bi+1])
        out['ibag'].append(struct.pack('<HH', len(out['igen']), len(out['imod'])))
        out['imod'] += imod[m0:m1]
        for gi in range(g0, g1):
            op, amt = struct.unpack('<HH', igen[gi])
            out['igen'].append(struct.pack('<HH', 53, use_sample(amt)) if op == 53 else igen[gi])
out['inst'].append(b'EOI'.ljust(20, b'\0') + struct.pack('<H', len(out['ibag'])))
out['ibag'].append(struct.pack('<HH', len(out['igen']), len(out['imod'])))
out['imod'].append(b'\0'*10); out['igen'].append(b'\0'*4)
out['pgen'] = [struct.pack('<HH', 41, inst_map[x[1]]) if isinstance(x, tuple) else x for x in out['pgen']]
# échantillons → Ogg Vorbis
smpl = bytearray(); tmp = tempfile.mkdtemp()
for si in samp_order:
    r = shdr[si]; s, e, sl, el, rate = struct.unpack('<5I', r[20:40]); op, pc, link, typ = struct.unpack('<BbHH', r[40:46])
    pcm = d[smpl_o + s*2: smpl_o + e*2]
    raw = os.path.join(tmp, 's.raw'); ogg = os.path.join(tmp, 's.ogg')
    open(raw, 'wb').write(pcm)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(rate), '-ac', '1', '-i', raw, '-c:a', 'libvorbis', '-q:a', '6', ogg], check=True)
    data = open(ogg, 'rb').read()
    start = len(smpl); smpl += data
    nl = samp_map.get(link, 0) if typ & 0x6 else 0
    out['shdr'].append(r[:20] + struct.pack('<5I', start, len(smpl), sl - s, el - s, rate) + struct.pack('<BbHH', op, pc, nl, typ | 0x10))
out['shdr'].append(b'EOS'.ljust(20, b'\0') + b'\0'*26)

def ck(cid, body): return cid + struct.pack('<I', len(body)) + body + (b'\0' if len(body) & 1 else b'')
def lst(kind, body): return ck(b'LIST', kind + body)
info = lst(b'INFO', ck(b'ifil', struct.pack('<HH', 3, 1)) + ck(b'isng', b'EMU8000\0') + ck(b'INAM', b'GeneralUser GS kits\0\0')
           + ck(b'ICOP', b'S. Christian Collins, GeneralUser GS License v2.0\0'))
sdta = lst(b'sdta', ck(b'smpl', bytes(smpl)))
pdta = lst(b'pdta', b''.join(ck(k.encode(), b''.join(out[k])) for k in ['phdr','pbag','pmod','pgen','inst','ibag','imod','igen','shdr']))
body = b'sfbk' + info + sdta + pdta
open(dst, 'wb').write(b'RIFF' + struct.pack('<I', len(body)) + body)
print(f'{dst}: {len(sel)} presets, {len(order)} instruments, {len(samp_order)} samples, {len(smpl)//1024} KB ogg')
