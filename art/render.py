"""Models and renders the pictures in game/art: the two bots' trucks, and the crates, blocks, rule and post of the ruler.

    blender -b -P art/render.py -- [names to render, default all]

Everything is seen from the front by an orthographic camera tilted 10 degrees down, at 100 page pixels per unit, so a
point on the front plane (y = 0) lands on a whole pixel that styles.css can put a number on.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'game', 'art')
SCALE = 2            # rendered pixels per page pixel; the small carton gets twice that
UNIT = 100           # page pixels per unit
TILT = math.radians(10)

TRUCK = 5.88         # length of a truck
CAB = 1.2            # length of its cab
FLOOR_TO_ROOF = 2.08
DEEP = 1.0           # how far everything reaches back


def rgb(text):
    """'#1d4ed8' as the linear colour Blender wants."""
    parts = [int(text[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts) + (1.0,)


def material(name, colour, rough=0.5, metal=0.0, coat=0.0, glow=0.0):
    made = bpy.data.materials.get(name)
    if made:
        return made
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    shader = made.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = rgb(colour)
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Coat Weight'].default_value = coat
    shader.inputs['Specular IOR Level'].default_value = 0.22 if not metal else 0.5
    if glow:
        shader.inputs['Emission Color'].default_value = rgb(colour)
        shader.inputs['Emission Strength'].default_value = glow
    return made


def finish(thing, look, bevel=0.0, steps=3):
    thing.data.materials.clear()
    thing.data.materials.append(look)
    if bevel:
        edge = thing.modifiers.new('edge', 'BEVEL')
        edge.width = bevel
        edge.segments = steps
        edge.limit_method = 'ANGLE'
        for face in thing.data.polygons:
            face.use_smooth = True
        thing.modifiers.new('normals', 'WEIGHTED_NORMAL')
    return thing


class Model:
    """Shapes placed by their front view. `mirror` turns the whole model to face the other way under the same light."""

    def __init__(self, length, mirror):
        self.length = length
        self.mirror = mirror

    def x(self, x):
        return self.length - x if self.mirror else x

    def box(self, x0, x1, z0, z1, look, y0=0.0, y1=1.2, bevel=0.02):
        a, b = sorted((self.x(x0), self.x(x1)))
        bpy.ops.mesh.primitive_cube_add(size=1)
        thing = bpy.context.object
        thing.location = ((a + b) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
        thing.scale = (b - a, y1 - y0, z1 - z0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        return finish(thing, look, bevel)

    def sheet(self, points, look, y0=0.0, y1=1.2, bevel=0.02):
        """A side view cut out of a sheet y1 - y0 thick."""
        flat = [(self.x(x), z) for x, z in points]
        count = len(flat)
        corners = [(x, y0, z) for x, z in flat] + [(x, y1, z) for x, z in flat]
        faces = [tuple(range(count)), tuple(range(2 * count - 1, count - 1, -1))]
        faces += [(i, i + count, (i + 1) % count + count, (i + 1) % count) for i in range(count)]
        mesh = bpy.data.meshes.new('sheet')
        mesh.from_pydata(corners, [], faces)
        mesh.update()
        thing = bpy.data.objects.new('sheet', mesh)
        bpy.context.collection.objects.link(thing)
        bpy.context.view_layer.objects.active = thing
        thing.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.object.mode_set(mode='OBJECT')
        thing.select_set(False)
        return finish(thing, look, bevel)

    def disc(self, x, z, radius, look, y0, y1, bevel=0.0, sides=64):
        bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=y1 - y0, vertices=sides, location=(self.x(x), (y0 + y1) / 2, z), rotation=(math.pi / 2, 0, 0))
        return finish(bpy.context.object, look, bevel)

    def ball(self, x, y, z, radius, look, squash=(1, 1, 1)):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=(self.x(x), y, z), segments=48, ring_count=24)
        thing = bpy.context.object
        thing.scale = squash
        for face in thing.data.polygons:
            face.use_smooth = True
        return finish(thing, look)


def cut(thing, *tools):
    """Take the tools' shapes out of a thing."""
    for tool in tools:
        hole = thing.modifiers.new('hole', 'BOOLEAN')
        hole.operation = 'DIFFERENCE'
        hole.solver = 'EXACT'
        hole.object = tool
        tool.hide_render = True
        thing.modifiers.move(thing.modifiers.find(hole.name), 0)


def wheel(model, x, front=-0.02):
    tyre = material('tyre', '#171c1c', rough=0.75)
    rim = material('rim', '#dfe5e2', rough=0.3, metal=0.55)
    dark = material('steel', '#1b2623', rough=0.5)
    model.disc(x, 0.2, 0.2, tyre, front, front + 0.3, bevel=0.035)
    model.disc(x, 0.2, 0.118, rim, front - 0.012, front + 0.1, bevel=0.012)
    model.disc(x, 0.2, 0.082, dark, front - 0.016, front + 0.1)
    model.disc(x, 0.2, 0.05, rim, front - 0.045, front + 0.1, bevel=0.012)
    for i in range(6):
        turn = math.pi / 3 * i
        model.disc(x + 0.1 * math.cos(turn), 0.2 + 0.1 * math.sin(turn), 0.009, dark, front - 0.018, front, sides=12)


def driver(model):
    """The bot at the wheel."""
    shell = material('shell', '#f2f5f4', rough=0.35, coat=0.4)
    face = material('visor', '#16211e', rough=0.25, coat=0.6)
    eye = material('eye', '#ffc400', rough=0.4, glow=1.6)
    model.box(0.52, 0.88, 0.86, 1.03, shell, 0.18, 0.5, bevel=0.06)
    model.box(0.47, 0.87, 1.05, 1.36, shell, 0.12, 0.46, bevel=0.085)
    model.box(0.495, 0.80, 1.10, 1.29, face, 0.1, 0.2, bevel=0.05)
    for x in (0.575, 0.705):
        model.disc(x, 1.2, 0.036, eye, 0.085, 0.12, bevel=0.01)
    model.disc(0.67, 1.42, 0.012, face, 0.26, 0.29)
    model.box(0.66, 0.68, 1.34, 1.44, face, 0.27, 0.29, bevel=0)
    model.ball(0.67, 0.28, 1.455, 0.032, eye)


def truck(colour, mirror):
    model = Model(TRUCK, mirror)
    paint = material(f'paint {colour}', colour, rough=0.42, coat=0.12)
    dark = material('steel', '#1b2623', rough=0.5)
    board = material('board', '#ffffff', rough=0.7)
    inside = material('inside', '#33433e', rough=0.8)
    pale = material('pale', '#dfe5e2', rough=0.35, metal=0.4)
    amber = material('amber', '#ffb000', rough=0.4, glow=0.9)
    lamp = material('lamp', '#fff2c0', rough=0.3, glow=1.4)
    cabin = material('cabin', '#8fb2bd', rough=0.7)

    # The cab: a side view with a sloped screen, its window and its wheel arch cut out.
    body = model.sheet([(0.05, 0.27), (0.03, 0.44), (0.05, 0.80), (0.12, 0.90), (0.31, 1.53), (0.44, 1.66), (1.16, 1.66), (1.16, 0.27)], paint, 0.0, DEEP, bevel=0.05)
    window = model.sheet([(0.33, 0.96), (0.485, 1.50), (0.98, 1.50), (0.98, 0.96)], dark, -0.1, 0.62, bevel=0.03)
    arch = model.disc(0.64, 0.2, 0.275, dark, -0.1, 0.5)
    cut(body, window, arch)
    model.sheet([(0.29, 0.92), (0.46, 1.54), (1.02, 1.54), (1.02, 0.92)], cabin, 0.6, 0.64, bevel=0)
    frame = model.sheet([(0.30, 0.925), (0.462, 1.53), (1.015, 1.53), (1.015, 0.925)], dark, -0.012, 0.03, bevel=0.01)
    pane = model.sheet([(0.345, 0.965), (0.49, 1.49), (0.975, 1.49), (0.975, 0.965)], dark, -0.1, 0.1, bevel=0.02)
    cut(frame, pane)
    driver(model)
    model.box(0.44, 1.16, 1.655, 1.80, paint, 0.1, DEEP - 0.1, bevel=0.06)                         # wind deflector
    for x0, x1, z0, z1 in ((1.035, 1.045, 0.46, 1.56), (0.93, 1.03, 0.80, 0.825)):
        model.box(x0, x1, z0, z1, dark if x1 - x0 < 0.02 else pale, -0.012, 0.02, bevel=0.004)  # door edge, handle
    model.box(0.235, 0.285, 1.0, 1.36, dark, -0.16, -0.09, bevel=0.02)                          # mirror
    model.box(0.25, 0.34, 1.28, 1.3, dark, -0.13, 0.03, bevel=0.005)
    model.box(-0.02, 0.36, 0.2, 0.34, dark, -0.03, DEEP + 0.03, bevel=0.035)                           # bumper
    model.box(0.02, 0.12, 0.5, 0.63, lamp, -0.02, 0.16, bevel=0.025)
    model.box(0.94, 1.18, 0.2, 0.32, pale, -0.02, 0.3, bevel=0.02)                              # step
    model.box(1.1, 1.36, 0.3, 0.42, dark, 0.2, 0.8, bevel=0.02)                                 # coupling

    # The box: a painted frame around a white board to write on, over an open bay for the crates.
    left, right = 1.28, TRUCK
    shell = model.box(left, right, 0.36, FLOOR_TO_ROOF, paint, 0.0, DEEP, bevel=0.03)
    bay = model.box(left + 0.06, right - 0.06, 0.45, 0.985, dark, -0.1, 0.62, bevel=0.02)
    panel = model.box(left + 0.05, right - 0.05, 1.04, FLOOR_TO_ROOF - 0.045, dark, -0.1, 0.018, bevel=0.02)
    cut(shell, bay, panel)
    model.box(left + 0.05, right - 0.05, 1.04, FLOOR_TO_ROOF - 0.045, board, 0.012, 0.05, bevel=0)
    model.box(left + 0.05, right - 0.05, 0.44, 0.995, inside, 0.6, 0.64, bevel=0)
    model.box(left + 0.05, right - 0.05, 0.43, 0.46, inside, 0.01, 0.62, bevel=0)
    model.box(left + 0.1, right - 0.02, 0.27, 0.37, dark, 0.1, 0.9, bevel=0.015)                # chassis
    for x in (1.7, 2.6, 3.5):
        model.box(x, x + 0.09, 0.375, 0.42, amber, -0.012, 0.03, bevel=0.01)
    model.box(2.05, 3.75, 0.13, 0.3, pale, 0.02, 0.06, bevel=0.015)                             # side guard
    model.box(2.05, 3.75, 0.2, 0.225, dark, 0.01, 0.05, bevel=0)
    model.box(5.70, 5.76, 0.08, 0.34, dark, 0.0, 0.32, bevel=0.01)                              # mud flap
    model.box(TRUCK - 0.03, TRUCK + 0.02, 0.48, 0.62, material('tail', '#d3201a', rough=0.4, glow=0.6), -0.01, 0.1, bevel=0.015)
    for x in (0.64, 4.62, 5.12, 5.5):
        wheel(model, x)
    return (-0.2, TRUCK + 0.2, -0.2, 2.3)


def carton(_colour=None, _mirror=False):
    """A crate in a truck, as small as it is shown: 0.24 wide, no print."""
    model = Model(0.24, False)
    model.box(0.004, 0.236, 0.0, 0.226, material('card', '#dca052', rough=0.85), 0.0, 0.24, bevel=0.008)
    model.box(0.092, 0.148, 0.0, 0.2275, material('tape', '#f8e6c0', rough=0.5), -0.002, 0.242, bevel=0.008)
    return (-0.02, 0.26, -0.02, 0.28)


def crate(_colour=None, _mirror=False):
    """One unit of an order: a taped carton, 1.2 wide and 0.7 high."""
    model = Model(1.2, False)
    card = material('card', '#d79a4c', rough=0.85)
    nodes, links = card.node_tree.nodes, card.node_tree.links
    grain = nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 5.0
    grain.inputs['Detail'].default_value = 9.0
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.3, rgb('#cf9145')
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.7, rgb('#e2aa5e')
    links.new(grain.outputs['Fac'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    tape = material('tape', '#f6e3bb', rough=0.35, coat=0.3)
    model.box(0.015, 1.185, 0.0, 0.7, card, 0.0, 0.8, bevel=0.018)
    model.box(0.47, 0.73, 0.0, 0.7035, tape, -0.004, 0.804, bevel=0.018)
    fold = material('fold', '#8a5a1e', rough=0.9)
    model.box(0.03, 0.47, 0.588, 0.594, fold, -0.002, 0.01, bevel=0)
    model.box(0.73, 1.17, 0.588, 0.594, fold, -0.002, 0.01, bevel=0)
    return (-0.03, 1.23, -0.03, 0.87)


def block(_colour=None, _mirror=False):
    """One point of profit: a green block, 0.4 wide and as high as a crate."""
    model = Model(0.4, False)
    model.box(0.006, 0.394, 0.0, 0.7, material('profit', '#0c7c39', rough=0.5), 0.0, 0.8, bevel=0.02)
    return (-0.02, 0.42, -0.03, 0.87)


def rule(_colour=None, _mirror=False):
    """The rule everything is measured on: 28 points of 0.4, a tick at each, longer at every third."""
    model = Model(12.0, False)
    model.box(0.0, 12.0, 0.0, 0.5, material('rule', '#ffc000', rough=0.5), 0.0, 0.95, bevel=0.025)
    ink = material('ink', '#16211e', rough=0.6)
    for n in range(29):
        x = 0.4 + n * 0.4
        long = 0.15 if n % 3 == 0 else 0.09
        model.box(x - 0.014, x + 0.014, 0.5 - long, 0.5005, ink, -0.0015, 0.95, bevel=0)
    return (-0.1, 12.1, -0.12, 0.72)


def post(_colour=None, _mirror=False):
    """The ceiling: a striped pole."""
    model = Model(0.3, False)
    dark, bright = material('ink', '#16211e', rough=0.5), material('rule', '#ffc000', rough=0.5)
    for i in range(5):
        z = i * 0.14
        bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=0.14, vertices=40, location=(0.15, 0.3, z + 0.07))
        finish(bpy.context.object, bright if i % 2 else dark)
    model.ball(0.15, 0.3, 0.72, 0.092, dark)
    return (0.0, 0.3, -0.03, 0.87)


def light(name, way, power, spread):
    """A sun shining along `way`. It is equally bright everywhere, so parts drawn side by side match."""
    lamp = bpy.data.lights.new(name, 'SUN')
    lamp.energy = power
    lamp.angle = math.radians(spread)
    thing = bpy.data.objects.new(name, lamp)
    thing.rotation_euler = Vector(way).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(thing)


def soften_edges(path):
    """Let the floor shadow run out before the picture's edge instead of being cut off by it."""
    import numpy
    picture = bpy.data.images.load(path)
    width, height = picture.size
    dots = numpy.empty(width * height * 4, dtype=numpy.float32)
    picture.pixels.foreach_get(dots)
    dots = dots.reshape(height, width, 4)
    fade = numpy.ones((height, width), dtype=numpy.float32)
    reach = min(36, width // 8)
    ramp = numpy.linspace(0, 1, reach, dtype=numpy.float32)
    fade[:, :reach] *= ramp
    fade[:, -reach:] *= ramp[::-1]
    fade[:reach // 2, :] *= ramp[::2][:reach // 2, None]
    solid = dots[:, :, 3] > 0.98
    dots[:, :, 3] = numpy.where(solid, dots[:, :, 3], dots[:, :, 3] * fade)
    picture.pixels.foreach_set(dots.ravel())
    picture.file_format = 'WEBP'
    picture.save(filepath=path, quality=92)


def render(name, build, colour, mirror, shadow=True, bright=0.88):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    x0, x1, low, high = build(colour, mirror)
    middle = (x0 + x1) / 2
    if shadow:
        bpy.ops.mesh.primitive_plane_add(size=60, location=(middle, 0, 0))
        bpy.context.object.is_shadow_catcher = True
    light('key', (0.35, 0.8, -1.5), 2.3 * bright, 32)
    light('front', (0.1, 1.0, -0.12), 1.35 * bright, 60)
    world = bpy.data.worlds.new('sky')
    scene.world = world
    world.use_nodes = True
    sky, links = world.node_tree.nodes, world.node_tree.links
    sky['Background'].inputs['Color'].default_value = (1, 1, 1, 1)
    # A white sky lights everything evenly but would lie on the paint as a haze, so reflections see a dim one.
    path, dim = sky.new('ShaderNodeLightPath'), sky.new('ShaderNodeMapRange')
    dim.inputs['To Min'].default_value, dim.inputs['To Max'].default_value = 0.32 * bright, 0.05
    links.new(path.outputs['Is Glossy Ray'], dim.inputs['Value'])
    links.new(dim.outputs['Result'], sky['Background'].inputs['Strength'])

    lens = bpy.data.cameras.new('lens')
    lens.type = 'ORTHO'
    lens.ortho_scale = max(x1 - x0, high - low)
    camera = bpy.data.objects.new('camera', lens)
    # Heights on the front plane shrink by cos(tilt); aim so that `low` and `high` are the picture's edges.
    centre = (low + high) / 2 / math.cos(TILT)
    camera.location = (middle, -20 * math.cos(TILT), centre + 20 * math.sin(TILT))
    camera.rotation_euler = (math.pi / 2 - TILT, 0, 0)
    bpy.context.collection.objects.link(camera)
    scene.camera = camera

    scene.render.engine = 'CYCLES'
    scene.cycles.samples = int(os.environ.get('SAMPLES', '160'))
    scene.cycles.use_denoising = True
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                if any(device.type == kind for device in prefs.devices):
                    for device in prefs.devices:
                        device.use = True
                    scene.cycles.device = 'GPU'
                    print('rendering on', kind)
                    break
            except TypeError:
                continue
    except KeyError:
        pass
    scene.view_settings.view_transform = 'Standard'
    scene.render.film_transparent = True
    scale = SCALE * (2 if name == 'carton' else 1)
    scene.render.resolution_x = round((x1 - x0) * UNIT * scale)
    scene.render.resolution_y = round((high - low) * UNIT * scale)
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.quality = 90
    scene.render.filepath = os.path.join(OUT, f'{name}.webp')
    bpy.ops.render.render(write_still=True)
    soften_edges(scene.render.filepath)
    print('wrote', name, scene.render.resolution_x, scene.render.resolution_y)


PICTURES = {
    'truck-a': (truck, '#1d4ed8', False),
    'truck-b': (truck, '#cf3608', True),
    'crate': (crate, None, False),
    'carton': (carton, None, False),
    'block': (block, None, False),
    'rule': (rule, None, False),
    'post': (post, None, False),
}

wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
os.makedirs(OUT, exist_ok=True)
for title, (make, tint, turned) in PICTURES.items():
    if not wanted or title in wanted:
        render(title, make, tint, turned)
