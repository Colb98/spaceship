# Encodes drawn frames and the sound to MP4 with the FFmpeg inside Blender.
#   blender --background --factory-startup --python encode.py -- '<job as JSON>'
# job: folder, frames, step, fps, width, height, audio, output, scale, and
#      crf (quality) or kilobits (kilobits per second)
# finish.mjs calls it. Colours pass through unchanged: view transform Standard, no look.
import json
import math
import os
import sys

import bpy

job = json.loads(sys.argv[sys.argv.index("--") + 1])
scene = bpy.context.scene
render = scene.render
render.resolution_x = round(job["width"] * job["scale"])
render.resolution_y = round(job["height"] * job["scale"])
render.resolution_percentage = 100
render.fps = round(job["fps"])
render.fps_base = 1.0
render.use_sequencer = True
render.use_compositing = False
render.dither_intensity = 0.0
scene.frame_start = 1
scene.frame_end = job["frames"]

scene.display_settings.display_device = "sRGB"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0.0
scene.view_settings.gamma = 1.0
scene.sequencer_colorspace_settings.name = "sRGB"

editor = scene.sequence_editor_create()
names = ["%05d.jpg" % (index * job["step"]) for index in range(job["frames"])]
picture = editor.strips.new_image(
    name="film",
    filepath=os.path.join(job["folder"], names[0]),
    channel=1,
    frame_start=1,
    fit_method="ORIGINAL",
)
for name in names[1:]:
    picture.elements.append(name)
picture.frame_final_duration = job["frames"]
picture.colorspace_settings.name = "sRGB"
picture.transform.scale_x = job["scale"]
picture.transform.scale_y = job["scale"]
picture.transform.filter = "BOX" if job["scale"] < 1 else "NEAREST"
if job["audio"]:
    sound = editor.strips.new_sound(name="mix", filepath=job["audio"], channel=2, frame_start=1)
    if sound.frame_final_end > job["frames"] + 1:
        sound.frame_final_end = job["frames"] + 1

settings = render.image_settings
settings.media_type = "VIDEO"
settings.file_format = "FFMPEG"
settings.color_mode = "RGB"
settings.color_depth = "8"
codec = render.ffmpeg
codec.format = "MPEG4"
codec.codec = job.get("codec", "H264")
if job.get("kilobits"):
    codec.constant_rate_factor = "NONE"
    codec.video_bitrate = job["kilobits"]
    codec.minrate = 0
    codec.maxrate = job["kilobits"] * 5
    codec.buffersize = 2240 * 8
else:
    codec.constant_rate_factor = "CUSTOM"
    codec.custom_constant_rate_factor = job["crf"]
codec.ffmpeg_preset = job.get("preset", "GOOD")
codec.gopsize = max(1, math.floor(job["fps"] / 2))
codec.use_max_b_frames = True
codec.max_b_frames = 2
if job["audio"]:
    codec.audio_codec = "AAC"
    codec.audio_bitrate = 320
    codec.audio_mixrate = 48000
    codec.audio_channels = "STEREO"
else:
    codec.audio_codec = "NONE"

render.use_file_extension = False
render.filepath = job["output"]
bpy.ops.render.render(animation=True)
print("encoded", job["output"], os.path.getsize(job["output"]))
