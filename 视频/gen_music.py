import math, struct, wave

SR = 44100
DUR = 30.0
N = int(SR * DUR)

def note(name):
    mapping = {"C":0,"C#":1,"D":2,"D#":3,"E":4,"F":5,"F#":6,"G":7,"G#":8,"A":9,"A#":10,"B":11}
    octave = int(name[-1])
    base = mapping[name[:-1]]
    midi = 12 * (octave + 1) + base
    return 440.0 * (2.0 ** ((midi - 69) / 12.0))

def env(t, a, d, s, r, dur):
    if t < a: return t / a if a else 1.0
    if t < a + d: return 1.0 - (1.0 - s) * ((t - a) / d)
    if t < dur - r: return s
    if t < dur: return s * (1.0 - (t - (dur - r)) / r)
    return 0.0

def add_tone(buf, start, dur, freq, amp, kind="pad", a=0.02, d=0.1, s=0.8, r=0.2):
    i0 = int(start * SR)
    n = int(dur * SR)
    two_pi_f = 2.0 * math.pi * freq
    for k in range(n):
        idx = i0 + k
        if idx >= N: break
        local_t = k / SR
        e = env(local_t, a, d, s, r, dur)
        if kind == "pad":
            v = math.sin(two_pi_f * local_t) + 0.5 * math.sin(2*two_pi_f*local_t) + 0.25*math.sin(3*two_pi_f*local_t)
            v /= 1.75
        elif kind == "bell":
            v = math.sin(two_pi_f*local_t) + 0.5*math.sin(2.01*two_pi_f*local_t)*math.exp(-3*local_t) + 0.25*math.sin(4.02*two_pi_f*local_t)*math.exp(-5*local_t)
        elif kind == "bass":
            v = math.sin(two_pi_f*local_t) + 0.3*math.sin(2*two_pi_f*local_t)
        else:
            v = math.sin(two_pi_f * local_t)
        buf[idx] += amp * e * v

buf = [0.0] * N

# Chord progression: Am - F - C - G, 4 bars, each ~7.5s, pads
progression = [
    (["A3","C4","E4"], 0.0, 7.5),
    (["F3","A3","C4"], 7.5, 7.5),
    (["C4","E4","G4"], 15.0, 7.5),
    (["G3","B3","D4"], 22.5, 7.5),
]
for notes, st, du in progression:
    for nn in notes:
        add_tone(buf, st, du, note(nn), 0.09, "pad", a=0.9, d=1.2, s=0.82, r=1.4)

# Bass roots
bassline = [("A2",0.0),("F2",7.5),("C3",15.0),("G2",22.5)]
for nn, st in bassline:
    for rep in range(3):
        add_tone(buf, st+rep*2.5, 2.3, note(nn), 0.16, "bass", a=0.05, d=0.2, s=0.7, r=0.4)

# Melody bells - a gentle motif in 6 sections (aligns with 6 beats of video)
melody = [
    (1.2,"E5"),(2.0,"A5"),(3.0,"C6"),(4.2,"B5"),
    (6.2,"C5"),(7.0,"F5"),(8.0,"A5"),(9.2,"G5"),
    (11.0,"G5"),(12.0,"C6"),(13.2,"E6"),(14.2,"D6"),
    (16.2,"G5"),(17.0,"C6"),(18.0,"E6"),(19.2,"G6"),
    (21.2,"D6"),(22.0,"B5"),(23.0,"G5"),(24.2,"D5"),
    (26.0,"E5"),(26.9,"G5"),(27.8,"C6"),(29.0,"E6"),
]
for st, nn in melody:
    add_tone(buf, st, 1.6, note(nn), 0.10, "bell", a=0.01, d=0.3, s=0.35, r=0.9)

# Light rhythmic pulse every 1.25s (matches 6 beats x ~5s subdivided)
pulse_times = [i*1.25 for i in range(int(DUR/1.25))]
for pt in pulse_times:
    st = pt
    for k in range(int(0.12*SR)):
        idx = int(st*SR)+k
        if idx >= N: break
        lt = k/SR
        e = math.exp(-30*lt)
        buf[idx] += 0.05 * e * math.sin(2*math.pi*90*lt)

# Global fade in/out
fade_in = int(1.2*SR)
fade_out = int(1.8*SR)
for i in range(N):
    g = 1.0
    if i < fade_in: g = i/fade_in
    if i > N-fade_out: g = (N-i)/fade_out
    buf[i] *= g

# Normalize
peak = max(abs(x) for x in buf) or 1.0
scale = 0.82/peak

with wave.open("assets/music.wav", "w") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    frames = bytearray()
    for x in buf:
        v = int(max(-1.0,min(1.0,x*scale))*32767)
        frames += struct.pack("<h", v)
    w.writeframes(bytes(frames))

print("music.wav written:", N, "samples,", DUR, "seconds")
