"""Cuts the recordings into the clips the game plays: python3 art/sounds/make.py (needs ffmpeg). Then run check.py."""
import pathlib, subprocess
here = pathlib.Path(__file__).parent
out = here.parents[1] / 'public/sounds'
# clip: (recording, from second, to second, speed: below 1 is slower and deeper)
CLIPS = {
    # African penguins bray so like a donkey that "jackass penguin" is their other name. So does a goose, slowed down.
    'penguin_1': ('goose', 0.43, 1.2, 0.36), 'penguin_2': ('goose', 0, 0.83, 0.4), 'penguin_3': ('goose', 0.6, 1.38, 0.4),
    'otter_1': ('otter', 2.55, 3.8, 1.15), 'otter_2': ('otter', 1.6, 3.8, 1), 'otter_3': ('otter', 2.55, 3.8, 0.9),
    'hey_man_1': ('id_good_hey2', 0, 0.9, 1.2), 'hey_man_2': ('id_good_hey', 0, 0.9, 0.9),
    # Women are never sped-up or slowed-down men or children: that sounds weird.
    'hey_woman_1': ('woman_hey', 0, 0.43, 1),
    'hm_man_1': ('id_good_huh', 0, 0.9, 1.2), 'hm_woman_1': ('woman_mm', 0, 0.51, 1),
    'whoa_man_1': ('id_ego_whoa', 0, 1.1, 1.2), 'whoa_woman_1': ('woman_oh', 0, 0.27, 1),
}
OOO = [('id_good_ooh', 0.08, 0.46, 2.0, 0.2), ('id_good_ooh', 0.08, 0.46, 2.15, 0.2)]
# The monkey is a person going "ooo ooo aaa aaa", raised to a small monkey's pitch. A real chimp sounds like a scream.
# Each syllable: (recording, from, to, times higher, seconds long). The game plays the first; the others are to compare.
SONGS = {
    'monkey_1': OOO + [('laugh_woman', 0.235, 0.37, 1.15, 0.17), ('laugh_woman', 0.235, 0.37, 1.28, 0.19)],
    'monkey_2': OOO + [('sto_man_haha', 0.04, 0.14, 2.3, 0.17), ('sto_man_haha', 0.265, 0.355, 2.5, 0.19)],
    'monkey_3': OOO + [('id_good_wow', 0.2, 0.42, 2.5, 0.18), ('id_good_wow', 0.2, 0.42, 2.75, 0.2)],
}
STARTS = (0, 0.27, 0.56, 0.79)


def syllable(rec, a, b, high, long):
    # Pitch and length are set apart, then every syllable is made equally loud.
    src = next(here.glob(f'recordings/{rec}.*'))
    change = (f'aresample=48000,atrim={a}:{b},asetpts=PTS-STARTPTS,highpass=f=100,apad=pad_dur=0.15,rubberband=pitch={high}:tempo={(b - a) / long}:transients=smooth:window=short,'
              f'atrim=0:{long + 0.03},afade=t=in:d=0.018,afade=t=out:st={long - 0.03}:d=0.06')
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', src, '-ac', '1', '-af', change + ',volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    return src, f"{change},volume={-3.5 - float(log.split('max_volume:')[1].split('dB')[0]):.1f}dB"


def sing(name, parts):
    files, chain = [], []
    for i, (part, at) in enumerate(zip(parts, STARTS)):
        src, change = syllable(*part)
        files += ['-i', src]
        chain.append(f'[{i}]aformat=channel_layouts=mono,{change},adelay={int(at * 1000)}[s{i}]')
    mix = ';'.join(chain) + ';' + ''.join(f'[s{i}]' for i in range(len(parts))) + f'amix={len(parts)}:duration=longest:normalize=0,aresample=32000'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *files, '-filter_complex', mix, '-map_metadata', '-1', '-b:a', '64k', out / f'{name}.mp3'], check=True)


if __name__ == '__main__':
    out.mkdir(exist_ok=True)
    for old in out.glob('*.mp3'):
        old.unlink()
    for name, (rec, a, b, speed) in CLIPS.items():
        long = (b - a) / speed
        change = f'atrim={a}:{b},asetpts=PTS-STARTPTS,aresample=44100,asetrate={round(44100 * speed)},aresample=32000,highpass=f=90'
        edges = f'afade=t=in:d=0.012,afade=t=out:st={long - 0.07:.3f}:d=0.07'
        src = here / f'recordings/{rec}.ogg'
        # Every clip equally loud: measure its peak, then lift it to -3 dB.
        log = subprocess.run(['ffmpeg', '-hide_banner', '-i', src, '-ac', '1', '-af', f'{change},{edges},volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
        peak = float(log.split('max_volume:')[1].split('dB')[0])
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-ac', '1', '-af', f'{change},{edges},volume={-3 - peak:.1f}dB', '-map_metadata', '-1', '-b:a', '64k', out / f'{name}.mp3'], check=True)
    for name, parts in SONGS.items():
        sing(name, parts)
    print(len(CLIPS) + len(SONGS), 'clips,', sum(f.stat().st_size for f in out.glob('*.mp3')) // 1000, 'kB')
