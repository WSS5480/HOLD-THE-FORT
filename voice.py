import subprocess, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro('/home/claude/vid/kokoro-v1.0.onnx', '/home/claude/vid/voices-v1.0.bin')
lines = {'pick': "Pick your fort.", 'cannons': "Place your cannons.", 'battle': "Here they come. Fire!", 'repair': "Cease fire. Rebuild the walls!", 'safe': "The fort holds!", 'over': "The fort has fallen.", 'sunk': "Boat down!", 'hurry': "Hurry!"}
for n, t in lines.items():
    a, sr = k.create(t, voice='af_bella', speed=1.0, lang='en-us'); sf.write(f'snd/{n}.wav', a, sr)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'snd/{n}.wav', '-ac', '1', '-b:a', '40k', f'snd/{n}.mp3'], check=True)
