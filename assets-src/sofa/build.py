"""Build both ROOV sofas and their studio previews with Blender 5.x."""
from math import cos, sin, pi, copysign, radians
from pathlib import Path
import sys
import bpy
from mathutils import Vector

SOURCE = Path(__file__).resolve().parent
OUTPUT = SOURCE.parents[1] / "public/models/props"
VARIANTS = [(2.50, 3), (2.10, 2)]


def material(name, color, roughness):
    channels = [int(color[i:i+2], 16) / 255 for i in (0, 2, 4)]
    rgb = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in channels]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = roughness
    return mat


def power(v, exponent):
    return copysign(abs(v) ** exponent, v) if abs(v) > 1e-10 else 0


def mesh(name, vertices, faces, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for face in data.polygons:
        face.use_smooth = True
    return obj


def upholstery(name, size, center, mat, exponent=.32, rotation=(0, 0, 0), welt=False):
    # Rounded rectangular cross sections shrink towards the crowned faces.
    # Three closely spaced rings at the boxing seam form a raised welt.
    levels = [(-80, 0), (-60, 0), (-36, 0), (-14, 0), (0, 0), (14, 0)]
    if welt:
        levels += [(22, 0), (24, .003), (27, .003), (29, 0)]
    levels += [(42, 0), (62, 0), (80, 0)]
    sides = 32
    w, d, h = [v / 2 for v in size]
    vertices = [(0, 0, -h)]
    faces = []
    for j, (angle, extra) in enumerate(levels):
        a = radians(angle)
        scale = cos(a) ** exponent
        for i in range(sides):
            b = 2*pi*i/sides
            vertices.append(((w*scale+extra)*power(cos(b), exponent),
                             (d*scale+extra)*power(sin(b), exponent),
                             h*power(sin(a), exponent)))
            k = 1+j*sides+i
            n = 1+j*sides+(i+1)%sides
            faces.append((0, n, k) if j == 0 else (k-sides,n-sides,n,k))
    top = len(vertices)
    vertices.append((0, 0, h))
    for i in range(sides):
        faces.append((top-sides+i, top-sides+(i+1)%sides, top))
    obj = mesh(name, vertices, faces, mat)
    obj.location = center
    obj.rotation_euler = tuple(map(radians, rotation))


def throw(x, mat):
    # Folded runner follows the arm cap and drops over its inner face.
    path = [(-.212,.491),(-.209,.527),(-.201,.565),(-.203,.603),
            (-.192,.619),(-.126,.625),(-.081,.627),(-.044,.624),
            (-.024,.621),(-.021,.611),(-.028,.610)]
    verts, faces = [], []
    for j,(offset,z) in enumerate(path):
        for i in range(81):
            t = i/80
            wave = .0017*cos(40*pi*t) + .0032*cos(6*pi*t+j*.16)
            verts.append((x-offset-wave*(1 if j<4 else .2),
                          -.29+.305*t+.009*sin(j*.34),
                          z+.008+wave*(.3 if j<4 else 1)))
            k = len(verts)-1
            if i and j:
                faces.append((k-82,k-81,k,k-1))
    obj = mesh("Folded rib knit runner", verts, faces, mat)
    solid = obj.modifiers.new("Folded hem", "SOLIDIFY")
    solid.thickness = .005


def aim(obj, target):
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()


def build(width, count):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    name = f"sofa-{count}seat"
    frame = material("fabric","8f969c",.95)
    cushion = material("fabric-cushion","e0d6c7",.95)
    wood = material("wood","7a5538",.5)
    upholstery("Upholstered rail",(width-.10,.88,.205),(0,0,.2025),frame,.16)
    upholstery("Back rail",(width-.19,.125,.49),(0,.3875,.485),frame,.18)
    for side in (-1,1):
        upholstery("Arm",(.20,.90,.49),(side*(width/2-.10),0,.375),frame,.23)
        for end in (-1,1):
            bpy.ops.mesh.primitive_cone_add(vertices=16,radius1=.022,radius2=.033,
                depth=.10,location=(side*(width/2-.12),end*.33,.05))
            leg = bpy.context.object
            leg.name = "Tapered oak foot"
            leg.data.materials.append(wood)
            for face in leg.data.polygons:
                face.use_smooth = len(face.vertices)==4
    pitch = (width-.40)/count
    for i in range(count):
        x = (i-(count-1)/2)*pitch
        upholstery("Seat pad",(pitch-.009,.735,.153),(x,-.077,.3635),cushion,.28,welt=True)
        upholstery("Loose back cushion",(pitch-.012,.435,.157),(x,.263,.578),
                   cushion,.31,(82,0,0),True)
    for side,color,label in [(-1,"5f7488","blue"),(1,"8a8a5c","olive")]:
        upholstery("Scatter cushion "+label,(.345,.345,.142),
                   (side*(width/2-.37),.115,.576),material("pillow-"+label,color,1),
                   .51,(69,side*13,side*9),True)
    throw(-width/2,material("knit","c9b79c",1))
    parts = list(scene.objects)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    root = bpy.data.objects.new(name,None)
    scene.collection.objects.link(root)
    for obj in parts:
        obj.parent = root
    OUTPUT.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT/(name+".glb")),export_apply=True,
                              export_yup=True,export_animations=False)
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.001))
    bpy.context.object.data.materials.append(material("Studio","c5c0b8",1))
    scene.world = bpy.data.worlds.new("Softbox fill")
    scene.world.color = (.35,.35,.35)
    for pos,energy,size in [((-3,-4,5),410,4),((3,-1,3),180,3),((0,3,4),270,3)]:
        bpy.ops.object.light_add(type="AREA",location=pos)
        light = bpy.context.object
        light.data.energy = energy
        light.data.shape = "DISK"
        light.data.size = size
        aim(light,(0,0,.4))
    bpy.ops.object.camera_add(location=(2.35,-4.8,2.05))
    scene.camera = bpy.context.object
    aim(scene.camera,(0,0,.39))
    scene.camera.data.type = "ORTHO"
    scene.camera.data.ortho_scale = width*1.22
    scene.render.engine = "BLENDER_EEVEE"
    if "--cpu-preview" in sys.argv:
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 12
        scene.cycles.use_denoising = True
    scene.render.resolution_x,scene.render.resolution_y = 960,640
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(SOURCE/f"preview-{count}seat.png")
    bpy.ops.render.render(write_still=True)


for variant in VARIANTS:
    build(*variant)
