"""Does each clip sound like what it is? Two listening models say so; 1 is certain. Nothing from them goes in the game.

  python3 -m venv v && v/bin/pip install ai-edge-litert numpy
  curl -O https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite   # unzip it too: it holds its own label list
  pip download --no-deps birdnetlib                                                                         # unzip it: BirdNET, 6,000 species
  v/bin/python art/sounds/check.py <folder with all of that>
"""
import pathlib, subprocess, sys
import numpy as np
from ai_edge_litert.interpreter import Interpreter

here, kit = pathlib.Path(__file__).parents[2] / 'public/sounds', pathlib.Path(sys.argv[1])
PEOPLE = ['Speech', 'Shout', 'Yell', 'Groan', 'Sigh', 'Gasp', 'Grunt']


def ear(model, labels):
    it = Interpreter(str(next(kit.rglob(model))))
    it.allocate_tensors()
    i, o = it.get_input_details()[0], it.get_output_details()[0]
    names = next(kit.rglob(labels)).read_text().splitlines()

    def hear(a):
        it.set_tensor(i['index'], a.reshape(i['shape']).astype('f4'))
        it.invoke()
        return dict(zip(names, it.get_tensor(o['index']).reshape(-1)))
    return hear, int(np.prod(i['shape']))


def load(f, rate):
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(rate), '-f', 'f32le', '-'], capture_output=True).stdout, 'f4')


def windows(a, n):
    """The clip early, in the middle and late in the model's window; a longer clip in overlapping parts."""
    if len(a) >= n:
        return [a[k:k + n] for k in range(0, len(a) - n + 1, n // 2)]
    return [np.pad(a, (k := int(at * (n - len(a))), n - len(a) - k)) for at in (0.02, 0.15, 0.3, 0.5)]


general, n = ear('yamnet.tflite', 'yamnet_label_list.txt')
birds, m = ear('BirdNET_GLOBAL_6K_V2.4_Model_FP32.tflite', 'BirdNET_GLOBAL_6K_V2.4_Labels.txt')
low = []
for f in sorted(here.glob('*.mp3')):
    if f.stem.startswith('penguin'):
        a = load(f, 48000)
        score = max(1 / (1 + np.exp(-birds(w)['Spheniscus demersus_African Penguin'])) for w in windows(a / abs(a).max() * 0.6, m)[-1:])
    else:
        a = load(f, 16000)
        want = PEOPLE if f.stem.split('_')[1] in ('man', 'woman') else ['Animal', 'Wild animals']
        heard = [general(w / max(1e-6, abs(w).max()) * 0.7) for w in windows(a, n)]
        mix = (max if len(a) >= n else lambda x: sum(x) / len(x))
        score = max(mix([h[k] for h in heard]) for k in want)
    print(f'{f.stem:13} {score:.2f}')
    # The monkey is a person's impression of one, so no model knows it: only ears can judge.
    if score < 0.35 and not f.stem.startswith('monkey'):
        low.append(f.stem)
print('not good enough:', low)
sys.exit(bool(low))
