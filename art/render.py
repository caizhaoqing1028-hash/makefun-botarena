"""Models and renders the pictures in game/art: the two trucks, the bots who drive them, the crates, blocks, rule and
post of the ruler, and the depot's yard they all stand in.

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
FLOOR_TO_ROOF = 2.44  # tall enough for a bid to be read from across the yard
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


def cut(thing, *tools, sharp=False):
    """Take the tools' shapes out of a thing. The new edges are rounded like the rest, unless they are to stay `sharp`."""
    for tool in tools:
        hole = thing.modifiers.new('hole', 'BOOLEAN')
        hole.operation = 'DIFFERENCE'
        hole.solver = 'EXACT'
        hole.object = tool
        tool.hide_render = True
        if not sharp:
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


def ring(model, x, z, radius, thick, look, y=0.0):
    bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=thick, major_segments=64, minor_segments=20, location=(model.x(x), y, z), rotation=(math.pi / 2, 0, 0))
    for face in bpy.context.object.data.polygons:
        face.use_smooth = True
    return finish(bpy.context.object, look)


def lean(thing, degrees):
    """Tip a thing sideways, as seen from the front, about its own middle."""
    thing.rotation_euler = (thing.rotation_euler[0], math.radians(degrees), thing.rotation_euler[2])
    return thing


# The bots. Each is seen from the front in a picture 1 wide and 0.95 high: shoulders at the bottom edge, head in the middle.
FACE = (0.0, 1.0, 0.0, 0.95)


def shoulders(model, coat, neck='#33433e'):
    model.box(0.17, 0.83, -0.2, 0.17, material(f'coat {coat}', coat, rough=0.6), 0.12, 0.56, bevel=0.1)
    model.box(0.4, 0.6, 0.1, 0.28, material(f'neck {neck}', neck, rough=0.6), 0.2, 0.44, bevel=0.03)


def robot_head(model, shell):
    look = material(f'shell {shell}', shell, rough=0.35, coat=0.4)
    dark = material('visor', '#16211e', rough=0.25, coat=0.6)
    thing = model.box(0.19, 0.81, 0.21, 0.72, look, 0.0, 0.5, bevel=0.15)
    thing.modifiers['edge'].segments = 8
    glass = model.box(0.25, 0.75, 0.30, 0.61, dark, -0.03, 0.2, bevel=0.1)
    glass.modifiers['edge'].segments = 8
    return look, dark


def taktik_1(_colour=None, _mirror=False):
    """The first model: grey steel, small pale eyes, one bent aerial."""
    model = Model(1.0, False)
    look, dark = robot_head(model, '#94a59f')
    shoulders(model, '#5d6d67')
    eye = material('pale eye', '#e8efec', rough=0.4, glow=0.7)
    for x in (0.39, 0.61):
        model.box(x - 0.055, x + 0.055, 0.425, 0.485, eye, -0.05, 0.0, bevel=0.012)
    for x0, x1 in ((0.145, 0.2), (0.8, 0.855)):
        model.box(x0, x1, 0.37, 0.55, dark, 0.15, 0.35, bevel=0.02)
    lean(model.box(0.49, 0.51, 0.70, 0.84, dark, 0.24, 0.26, bevel=0), 14)
    model.ball(0.52, 0.25, 0.845, 0.032, dark)
    return FACE


def taktik_2(_colour=None, _mirror=False):
    """The same bot improved: white shell, bright eyes, a yellow headset."""
    model = Model(1.0, False)
    look, dark = robot_head(model, '#f4f7f6')
    shoulders(model, '#16211e', '#ffc400')
    eye = material('eye', '#ffc400', rough=0.4, glow=1.5)
    yellow = material('headset', '#ffc400', rough=0.4, coat=0.3)
    for x in (0.39, 0.61):
        model.disc(x, 0.455, 0.072, eye, -0.05, 0.0, bevel=0.015)
    ring(model, 0.5, 0.45, 0.345, 0.028, yellow, 0.24)
    for x0, x1 in ((0.1, 0.21), (0.79, 0.9)):
        model.box(x0, x1, 0.33, 0.58, yellow, 0.1, 0.38, bevel=0.045)
    lean(model.box(0.70, 0.86, 0.262, 0.288, dark, -0.1, -0.075, bevel=0.01), -24)
    model.ball(0.70, -0.09, 0.24, 0.035, dark)
    return FACE


def sprint(_colour=None, _mirror=False):
    """Fast: a teal racing helmet with wings, and narrow eyes."""
    model = Model(1.0, False)
    look, dark = robot_head(model, '#08a08f')
    shoulders(model, '#0b6f66')
    white = material('white', '#ffffff', rough=0.4)
    eye = material('eye', '#ffc400', rough=0.4, glow=1.5)
    stripe = model.box(0.445, 0.555, 0.56, 0.73, white, -0.006, 0.505, bevel=0.03)
    stripe.scale = (1, 1, 1)
    for x, turn in ((0.38, 16), (0.62, -16)):
        lean(model.box(x - 0.075, x + 0.075, 0.425, 0.49, eye, -0.05, 0.0, bevel=0.015), turn)
    for side in (1, -1):
        for up, long in ((0.0, 0.15), (0.085, 0.19), (0.17, 0.23)):
            inner = 0.5 + side * 0.285
            model.sheet([(inner, 0.40 + up), (inner + side * long, 0.505 + up * 1.25), (inner + side * long * 0.9, 0.555 + up * 1.25), (inner, 0.485 + up)], white, 0.12, 0.17, bevel=0.012)
    return FACE


def marge(_colour=None, _mirror=False):
    """Keeps an eye on the margin: round glasses, a bun and a gold brooch."""
    model = Model(1.0, False)
    skin = material('lilac', '#eadff2', rough=0.4, coat=0.3)
    hair = material('hair', '#7a2f8f', rough=0.5, coat=0.2)
    dark = material('visor', '#16211e', rough=0.25, coat=0.6)
    white = material('white', '#ffffff', rough=0.3)
    shoulders(model, '#5b2370', '#eadff2')
    head = model.box(0.23, 0.77, 0.21, 0.66, skin, 0.0, 0.46, bevel=0.17)
    head.modifiers['edge'].segments = 8
    model.ball(0.5, 0.27, 0.53, 0.33, hair, (1.0, 0.82, 0.78))
    model.ball(0.5, 0.25, 0.80, 0.115, hair)
    model.ball(0.36, 0.02, 0.655, 0.12, hair, (1.35, 0.7, 0.5))
    model.ball(0.64, 0.02, 0.655, 0.12, hair, (1.35, 0.7, 0.5))
    for x in (0.375, 0.625):
        model.disc(x, 0.44, 0.115, white, -0.06, -0.02, bevel=0.01)
        ring(model, x, 0.44, 0.115, 0.022, dark, -0.06)
        model.disc(x, 0.43, 0.045, dark, -0.08, -0.05, bevel=0.01)
    model.box(0.47, 0.53, 0.445, 0.47, dark, -0.075, -0.05, bevel=0.005)
    model.ball(0.5, -0.0, 0.283, 0.05, material('lips', '#c2185b', rough=0.4), (1.25, 0.7, 0.42))
    model.ball(0.5, 0.1, 0.085, 0.055, material('gold', '#ffc400', rough=0.35, coat=0.4))
    return FACE


def falke(_colour=None, _mirror=False):
    """Waits and watches: a hawk with a hooked beak and a hard stare."""
    model = Model(1.0, False)
    brown = material('feather', '#7b4a20', rough=0.7)
    night = material('dark feather', '#46280f', rough=0.7)
    cream = material('cream', '#f4e4c4', rough=0.6)
    dark = material('visor', '#16211e', rough=0.25, coat=0.6)
    eye = material('eye', '#ffc400', rough=0.4, glow=1.2)
    beak = material('beak', '#f09a00', rough=0.35, coat=0.4)
    shoulders(model, '#5c3413', '#f4e4c4')
    head = model.box(0.2, 0.8, 0.2, 0.72, brown, 0.0, 0.48, bevel=0.2)
    head.modifiers['edge'].segments = 8
    model.ball(0.5, 0.08, 0.35, 0.21, cream, (1.15, 0.7, 0.8))
    for x, turn in ((0.355, 20), (0.645, -20)):
        model.disc(x, 0.475, 0.125, cream, -0.05, 0.1, bevel=0.03)
        model.disc(x, 0.47, 0.088, eye, -0.075, 0.0, bevel=0.012)
        model.disc(x + (0.012 if x < 0.5 else -0.012), 0.465, 0.045, dark, -0.095, 0.0, bevel=0.01)
        lean(model.box(x - 0.15, x + 0.15, 0.545, 0.605, night, -0.13, 0.05, bevel=0.02), turn)
    bpy.ops.mesh.primitive_cone_add(vertices=40, radius1=0.095, radius2=0.012, depth=0.25, location=(0.5, -0.1, 0.33), rotation=(math.radians(168), 0, 0))
    for side in bpy.context.object.data.polygons:
        side.use_smooth = len(side.vertices) == 4
    finish(bpy.context.object, beak)
    for x, turn, long in ((0.40, -24, 0.13), (0.5, 0, 0.17), (0.60, 24, 0.13)):
        lean(model.box(x - 0.035, x + 0.035, 0.68, 0.70 + long, night, 0.18, 0.26, bevel=0.03), turn)
    return FACE


def zufall(_colour=None, _mirror=False):
    """Luck with a memory: a die for a head."""
    model = Model(1.0, False)
    dark = material('pip', '#16211e', rough=0.3, coat=0.5)
    shoulders(model, '#33433e', '#16211e')
    cube = model.box(0.215, 0.785, 0.2, 0.77, material('die', '#fbfcfc', rough=0.3, coat=0.5), 0.0, 0.5, bevel=0.075)
    cube.modifiers['edge'].segments = 6
    for x in (0.355, 0.645):
        for z in (0.34, 0.63):
            model.disc(x, z, 0.062, dark, -0.004, 0.05)
    model.disc(0.5, 0.485, 0.062, dark, -0.004, 0.05)
    bow = material('bow', '#ffc400', rough=0.5)
    model.sheet([(0.5, 0.13), (0.36, 0.2), (0.36, 0.05)], bow, 0.02, 0.1, bevel=0.012)
    model.sheet([(0.5, 0.13), (0.64, 0.2), (0.64, 0.05)], bow, 0.02, 0.1, bevel=0.012)
    model.ball(0.5, 0.05, 0.127, 0.038, bow)
    return FACE


def pegel(_colour=None, _mirror=False):
    """Watches its level: a gauge for a face, half full, its eyes afloat."""
    model = Model(1.0, False)
    look, dark = robot_head(model, '#e9eef0')
    shoulders(model, '#1f5673', '#e9eef0')
    water = material('water', '#27b4e6', rough=0.2, coat=0.5, glow=0.35)
    white = material('white', '#ffffff', rough=0.3, glow=0.5)
    red = material('float', '#f0522b', rough=0.35, coat=0.4)
    tank = model.box(0.27, 0.73, 0.315, 0.455, water, -0.045, 0.0, bevel=0.045)
    tank.modifiers['edge'].segments = 6
    for x in (0.39, 0.61):
        model.disc(x, 0.47, 0.066, white, -0.075, -0.03, bevel=0.012)
        model.disc(x, 0.462, 0.03, dark, -0.09, -0.06, bevel=0.006)
    for i, long in enumerate((0.075, 0.045, 0.075, 0.045, 0.075)):
        model.box(0.80, 0.80 + long, 0.325 + i * 0.065, 0.343 + i * 0.065, dark, 0.1, 0.2, bevel=0.004)
    model.box(0.485, 0.515, 0.70, 0.83, dark, 0.22, 0.27, bevel=0.008)
    model.ball(0.5, 0.245, 0.85, 0.06, red)
    return FACE


def krume(_colour=None, _mirror=False):
    """Lives on crumbs: a biscuit with a bite out of it."""
    model = Model(1.0, False)
    dough = material('biscuit', '#d9964a', rough=0.75)
    chip = material('chocolate', '#4a2612', rough=0.4, coat=0.3)
    dark = material('visor', '#16211e', rough=0.25, coat=0.6)
    white = material('white', '#ffffff', rough=0.3)
    shoulders(model, '#8a3b2a', '#d9964a')
    biscuit = model.disc(0.5, 0.485, 0.315, dough, 0.0, 0.3, bevel=0.09)
    cut(biscuit, model.disc(0.80, 0.745, 0.115, dough, -0.2, 0.6), model.disc(0.655, 0.815, 0.075, dough, -0.2, 0.6))
    for x, z, size in ((0.33, 0.67, 0.036), (0.5, 0.715, 0.03), (0.70, 0.58, 0.036), (0.265, 0.475, 0.03), (0.72, 0.36, 0.034), (0.37, 0.255, 0.03), (0.585, 0.235, 0.036)):
        model.ball(x, 0.01, z, size, chip, (1, 0.7, 1))
    for x in (0.395, 0.605):
        model.disc(x, 0.50, 0.078, white, -0.03, 0.02, bevel=0.012)
        model.disc(x + 0.012, 0.495, 0.042, dark, -0.045, 0.0, bevel=0.008)
    for i in range(60):
        turn = math.radians(215 + 110 * i / 59)
        model.disc(0.5 + 0.1 * math.cos(turn), 0.43 + 0.085 * math.sin(turn), 0.015, dark, -0.02, 0.01, sides=20)
    return FACE


def mitte(_colour=None, _mirror=False):
    """Always halfway: one half light, one half dark."""
    model = Model(1.0, False)
    pale, ink = material('light half', '#fbfcfc', rough=0.35, coat=0.4), material('dark half', '#2a3a45', rough=0.35, coat=0.4)
    for look, x0, x1, gone in ((pale, 0.19, 0.81, (0.5, 1.2)), (ink, 0.19, 0.81, (-0.2, 0.5))):
        half = model.box(x0, x1, 0.21, 0.74, look, 0.0, 0.5, bevel=0.17)
        half.modifiers['edge'].segments = 8
        cut(half, model.box(gone[0], gone[1], 0.0, 1.0, look, -0.5, 1.0, bevel=0), sharp=True)
        coat = model.box(0.17, 0.83, -0.2, 0.17, look, 0.12, 0.56, bevel=0.1)
        cut(coat, model.box(gone[0], gone[1], -0.5, 0.5, look, -0.5, 1.0, bevel=0), sharp=True)
    model.disc(0.365, 0.485, 0.074, ink, -0.02, 0.03, bevel=0.012)
    model.disc(0.635, 0.485, 0.074, pale, -0.02, 0.03, bevel=0.012)
    model.box(0.39, 0.5, 0.335, 0.362, ink, -0.02, 0.03, bevel=0.006)
    model.box(0.5, 0.61, 0.335, 0.362, pale, -0.02, 0.03, bevel=0.006)
    model.ball(0.5, 0.05, 0.12, 0.045, material('gold', '#ffc400', rough=0.35, coat=0.4))
    return FACE


def nachzug(_colour=None, _mirror=False):
    """The late train: a guard's cap, a lamp on it, and eyes that are not quite open yet."""
    model = Model(1.0, False)
    look, dark = robot_head(model, '#5b62b8')
    shoulders(model, '#2b2f6b', '#5b62b8')
    navy = material('cap', '#2b2f6b', rough=0.55)
    lamp = material('lamp', '#ffe07a', rough=0.3, glow=2.2)
    gold = material('gold', '#ffc400', rough=0.35, coat=0.4)
    eye = material('eye', '#ffc400', rough=0.4, glow=1.5)
    for x in (0.39, 0.61):
        model.disc(x, 0.44, 0.075, eye, -0.05, 0.0, bevel=0.012)
        model.box(x - 0.09, x + 0.09, 0.448, 0.54, look, -0.075, 0.0, bevel=0.02)
    model.box(0.17, 0.83, 0.71, 0.86, navy, -0.02, 0.5, bevel=0.06)
    model.box(0.19, 0.81, 0.66, 0.725, gold, -0.02, 0.48, bevel=0.015)
    model.box(0.15, 0.85, 0.615, 0.665, dark, -0.17, 0.3, bevel=0.02)
    model.disc(0.5, 0.78, 0.062, gold, -0.06, 0.02, bevel=0.012)
    model.disc(0.5, 0.78, 0.045, lamp, -0.08, 0.0, bevel=0.01)
    return FACE


def mine(_colour=None, _mirror=False):
    """A bot somebody typed in: a carton with a face drawn on, and the pencil that did it."""
    model = Model(1.0, False)
    card = material('card', '#dca052', rough=0.85)
    flap = material('flap', '#c98a3e', rough=0.85)
    dark = material('visor', '#16211e', rough=0.6)
    shoulders(model, '#1b2623', '#8a5a1e')
    model.box(0.2, 0.8, 0.2, 0.7, card, 0.0, 0.5, bevel=0.012)
    model.sheet([(0.2, 0.69), (0.08, 0.80), (0.095, 0.815), (0.22, 0.70)], flap, 0.0, 0.5, bevel=0.004)
    model.sheet([(0.8, 0.69), (0.92, 0.80), (0.905, 0.815), (0.78, 0.70)], flap, 0.0, 0.5, bevel=0.004)
    for x in (0.37, 0.63):
        model.disc(x, 0.52, 0.052, dark, -0.006, 0.02)
    for i in range(80):
        turn = math.radians(205 + 130 * i / 79)
        model.disc(0.5 + 0.17 * math.cos(turn), 0.455 + 0.14 * math.sin(turn), 0.02, dark, -0.006, 0.02, sides=24)
    lean(model.box(0.6, 0.645, 0.60, 0.86, material('pencil', '#ffc400', rough=0.5), 0.2, 0.245, bevel=0.004), 12)
    return FACE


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
    body = model.sheet([(0.05, 0.27), (0.03, 0.44), (0.05, 0.70), (0.11, 0.79), (0.30, 1.70), (0.43, 1.83), (1.16, 1.83), (1.16, 0.27)], paint, 0.0, DEEP, bevel=0.05)
    window = model.sheet([(0.265, 0.79), (0.455, 1.68), (1.03, 1.68), (1.03, 0.79)], dark, -0.1, 0.62, bevel=0.03)
    arch = model.disc(0.64, 0.2, 0.275, dark, -0.1, 0.5)
    cut(body, window, arch)
    model.sheet([(0.22, 0.74), (0.43, 1.73), (1.07, 1.73), (1.07, 0.74)], cabin, 0.6, 0.64, bevel=0)
    frame = model.sheet([(0.232, 0.755), (0.43, 1.71), (1.065, 1.71), (1.065, 0.755)], dark, -0.012, 0.03, bevel=0.01)
    pane = model.sheet([(0.28, 0.795), (0.462, 1.67), (1.025, 1.67), (1.025, 0.795)], dark, -0.1, 0.1, bevel=0.02)
    cut(frame, pane)
    model.box(0.45, 1.16, 1.825, 1.96, paint, 0.1, DEEP - 0.1, bevel=0.06)                         # wind deflector
    for x0, x1, z0, z1 in ((1.095, 1.105, 0.46, 1.70),):
        model.box(x0, x1, z0, z1, dark, -0.012, 0.02, bevel=0.004)  # door edge
    model.box(0.15, 0.205, 1.02, 1.42, dark, -0.16, -0.09, bevel=0.02)                          # mirror
    model.box(0.17, 0.30, 1.33, 1.35, dark, -0.13, 0.03, bevel=0.005)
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
    return (-0.2, TRUCK + 0.2, -0.2, FLOOR_TO_ROOF + 0.22)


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


def concrete(name, pale, dark, size):
    look = material(name, pale, rough=0.9)
    nodes, links = look.node_tree.nodes, look.node_tree.links
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.32, rgb(dark)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.68, rgb(pale)
    stains = nodes.new('ShaderNodeTexNoise')
    stains.inputs['Scale'].default_value = size
    stains.inputs['Detail'].default_value = 7.0
    place = nodes.new('ShaderNodeNewGeometry')
    links.new(place.outputs['Position'], stains.inputs['Vector'])
    links.new(stains.outputs['Fac'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    return look


def yard(_colour=None, _mirror=False):
    """
    Where it all happens: the ground from the rule (y = 0) back to the trucks (y = 10.8) and the depot's wall (y = 12.5).
    The page shows the 12 units in the middle; the doors to the left and right are for wider windows.
    """
    model = Model(12.0, False)
    ground = concrete('ground', '#dee4e2', '#d1d9d6', 0.35)
    joint = material('joint', '#b4bfba', rough=0.95)
    paint = material('marking', '#f8faf9', rough=0.8)
    wall = material('wall', '#e6ebea', rough=0.8)
    rib = material('rib', '#d3dbd8', rough=0.8)
    sign = material('sign', '#eef2f1', rough=0.8)
    foot = material('plinth', '#8d9a95', rough=0.9)
    door = material('door', '#c3cecb', rough=0.6)
    dark = material('steel', '#33433e', rough=0.6)
    yellow = material('rule', '#ffc000', rough=0.5)
    far = 12.5
    model.box(-15, 27, -0.4, 0.0, ground, -4, far, bevel=0)
    for y in (3.1, 6.6):
        model.box(-15, 27, -0.01, 0.0012, joint, y, y + 0.05, bevel=0)
    for i in range(-9, 17):
        model.box(i * 1.6 + 0.2, i * 1.6 + 1.0, -0.01, 0.0015, paint, 8.55, 8.85, bevel=0)
    model.box(-15, 27, 0.0, 4.5, wall, far, far + 0.5, bevel=0)
    for i in range(-50, 91):
        model.box(i * 0.3, i * 0.3 + 0.03, 0.28, 4.5, rib, far - 0.03, far + 0.1, bevel=0)
    model.box(-15, 27, 0.0, 0.28, foot, far - 0.12, far + 0.1, bevel=0.02)
    model.box(-15, 27, 1.93, 4.5, sign, far - 0.35, far + 0.1, bevel=0.02)   # a smooth band behind the line of text
    for x in (-8.6, -4.4, 13.4, 17.6):
        model.box(x - 0.12, x + 3.12, 0.0, 1.72, dark, far - 0.1, far + 0.1, bevel=0.03)
        for i in range(7):
            model.box(x, x + 3.0, 0.28 + i * 0.19, 0.455 + i * 0.19, door, far - 0.14, far, bevel=0.02)
        for post_x in (x - 0.42, x + 3.42):
            for i in range(4):
                bpy.ops.mesh.primitive_cylinder_add(radius=0.11, depth=0.2, vertices=32, location=(post_x, far - 0.5, 0.1 + i * 0.2))
                finish(bpy.context.object, yellow if i % 2 else dark)
    return (-7.0, 19.0, -0.3, 4.7)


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
    scale = SCALE * (2 if name == 'carton' else 1.5 if name.startswith('bot-') else 1)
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
    'bot-taktik-1': (taktik_1, None, False),
    'bot-taktik-2': (taktik_2, None, False),
    'bot-sprint': (sprint, None, False),
    'bot-marge': (marge, None, False),
    'bot-falke': (falke, None, False),
    'bot-pegel': (pegel, None, False),
    'bot-krume': (krume, None, False),
    'bot-mitte': (mitte, None, False),
    'bot-nachzug': (nachzug, None, False),
    'bot-zufall': (zufall, None, False),
    'bot-mine': (mine, None, False),
    'yard': (yard, None, False),
}

wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
os.makedirs(OUT, exist_ok=True)
for title, (make, tint, turned) in PICTURES.items():
    if not wanted or title in wanted:
        render(title, make, tint, turned, shadow=not title.startswith('bot-') and title != 'yard')
