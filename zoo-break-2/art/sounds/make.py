"""Cuts the recordings into the clips the game plays: python3 art/sounds/make.py (needs ffmpeg). Then run check.py."""
import pathlib, subprocess
here = pathlib.Path(__file__).parent
out = here.parents[1] / 'public/sounds'
# clip: (recording, from second, to second, speed: below 1 is slower and deeper)
CLIPS = {
    'monkey_1': ('chimp', 1.12, 2.8, 1), 'monkey_2': ('chimp', 0, 2.8, 1),
    # African penguins bray so like a donkey that "jackass penguin" is their other name. So does a goose, slowed down.
    'penguin_1': ('goose', 0.43, 1.2, 0.36), 'penguin_2': ('goose', 0, 0.83, 0.4), 'penguin_3': ('goose', 0.6, 1.38, 0.4),
    'otter_1': ('otter', 2.55, 3.8, 1.15), 'otter_2': ('otter', 1.6, 3.8, 1), 'otter_3': ('otter', 2.55, 3.8, 0.9),
    'hey_man_1': ('id_good_hey2', 0, 0.9, 1.2), 'hey_man_2': ('id_good_hey', 0, 0.9, 0.9),
    'hey_woman_1': ('hey_child', 0, 0.45, 0.9), 'hey_woman_2': ('hey_child', 0, 0.45, 0.8),
    'hm_man_1': ('id_good_huh', 0, 0.9, 1.2), 'hm_woman_1': ('id_good_huh', 0, 0.9, 1.35),
    'whoa_man_1': ('id_ego_whoa', 0, 1.1, 1.2), 'whoa_woman_1': ('id_bad_aww', 0, 1.1, 1.35),
}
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
    print(len(CLIPS), 'clips,', sum(f.stat().st_size for f in out.glob('*.mp3')) // 1000, 'kB')
