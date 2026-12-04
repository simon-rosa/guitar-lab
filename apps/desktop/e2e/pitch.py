import sys, wave, numpy as np
def pitch(seg, sr):
    seg = seg - seg.mean()
    if np.abs(seg).max() < 1e-3: return 0
    c = np.correlate(seg, seg, 'full')[len(seg)-1:]
    lo, hi = int(sr/400), int(sr/80)
    k = lo + np.argmax(c[lo:hi])
    return sr / k
for name in sys.argv[1:]:
    w = wave.open(f'/tmp/bend-{name}.wav'); sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2).mean(1) / 32768
    out = []
    for t in np.arange(0.1, 1.9, 0.2):
        i = int(t * sr); out.append(f"{pitch(x[i:i+2048], sr):6.1f}")
    print(f"{name:11s}", ' '.join(out))
