# Image sequence (+ optional WAV) -> H.264 MP4 with AAC audio, using Blender's own FFmpeg (no separate ffmpeg install needed).
# Frames are taken in name order. The size comes from the first frame unless size= is given (the frames are scaled to fit).
# Quality: crf=18..23 (lower = better/bigger; default 'HIGH' ~ 20), or a target file size: mb=180 (computes the average bitrate from the
# duration), or kbps=22000 directly. preset=BEST (slower, smaller), gop=50 (a keyframe every 2 s at 25 fps), bframes=3.
# Run: blender -b --disable-autoexec -P encode.py -- frames=DIR out=film.mp4 [pattern=*.png] [fps=25] [size=1080x1920]
#        [audio=mix.wav] [crf=20 | mb=180 | kbps=22000] [preset=BEST] [gop=50] [bframes=3] [abr=192]
import bpy, os, sys, glob
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OPT = dict(a.split('=', 1) for a in argv if '=' in a)
FR = sorted(glob.glob(os.path.join(os.path.abspath(OPT['frames']), OPT.get('pattern', '*.png'))))
if not FR: sys.exit('no frames matched ' + os.path.join(OPT['frames'], OPT.get('pattern', '*.png')))
DST = os.path.abspath(OPT['out']); FPS = int(OPT.get('fps', 25)); ABR = int(OPT.get('abr', 192))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
im0 = bpy.data.images.load(FR[0]); W, H = im0.size; bpy.data.images.remove(im0)
if 'size' in OPT: W, H = map(int, OPT['size'].lower().split('x'))
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
sc.render.fps = FPS; sc.frame_start, sc.frame_end = 1, len(FR)
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'     # frames are already display-referred: pass them through
se = sc.sequence_editor_create(); S = se.strips if hasattr(se, 'strips') else se.sequences
st = S.new_image('frames', FR[0], channel=1, frame_start=1)
for p in FR[1:]: st.elements.append(os.path.basename(p))
if 'size' in OPT:
    try: st.transform.filter = 'BILINEAR'
    except Exception: pass
    try: st.fit_method = 'FIT'
    except Exception: pass
if OPT.get('audio'): S.new_sound('audio', os.path.abspath(OPT['audio']), channel=2, frame_start=1)
im = sc.render.image_settings
try: im.media_type = 'VIDEO'
except Exception: pass
im.file_format = 'FFMPEG'; ff = sc.render.ffmpeg; ff.format = 'MPEG4'; ff.codec = 'H264'
try: ff.constant_rate_factor = 'HIGH'; ff.ffmpeg_preset = 'GOOD'
except Exception: pass
dur = len(FR) / FPS
if 'mb' in OPT: OPT['kbps'] = str(max(500, int(float(OPT['mb']) * 8000 * 0.985 / dur) - (ABR if OPT.get('audio') else 0)))   # 1.5 % container margin
if 'crf' in OPT: ff.constant_rate_factor = 'CUSTOM'; ff.custom_constant_rate_factor = int(OPT['crf'])
if 'kbps' in OPT: k = int(OPT['kbps']); ff.constant_rate_factor = 'NONE'; ff.video_bitrate = k; ff.maxrate = 0; ff.minrate = 0; ff.buffersize = 0
if 'preset' in OPT: ff.ffmpeg_preset = OPT['preset']
if 'gop' in OPT: ff.gopsize = int(OPT['gop'])
if 'bframes' in OPT: ff.use_max_b_frames = True; ff.max_b_frames = int(OPT['bframes'])
if OPT.get('audio'): ff.audio_codec = 'AAC'; ff.audio_bitrate = ABR; ff.audio_channels = 'STEREO'; ff.audio_mixrate = 48000
print(f'ENCODE {len(FR)} frames {W}x{H} @ {FPS} fps ({dur:.2f} s) rate={ff.constant_rate_factor} kbps={ff.video_bitrate} preset={ff.ffmpeg_preset}', flush=True)
sc.render.filepath = DST; sc.render.use_file_extension = False
bpy.ops.render.render(animation=True)
print('WROTE', DST, f'{os.path.getsize(DST) / 1e6:.1f} MB' if os.path.exists(DST) else 'missing', flush=True)
