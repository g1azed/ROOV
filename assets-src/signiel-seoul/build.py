"""Build the tower in metres. All mesh coordinates are relative to grade."""
from pathlib import Path
from math import cos, sin, pi
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
NAME = 'signiel-seoul'
BAND = (345, 460)
CROWN = 470
HEIGHT = 555
PITCH = 4.5
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'


def material(name, color, metallic, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    rgb = [int(color[i:i+2], 16) / 255 for i in (0, 2, 4)]
    shader.inputs['Base Color'].default_value = [
        ((c + .055) / 1.055) ** 2.4 for c in rgb] + [1]
    shader.inputs['Metallic'].default_value = metallic
    shader.inputs['Roughness'].default_value = roughness
    return mat


glass = material('glass', 'c9d3dc', .6, .15)
hotel = material('glass-signiel', 'd8cbb4', .6, .15)
metal = material('metal', 'e6e8ea', .8, .35)
stone = material('concrete', 'b9b4ab', 0, .8)
shop = material('glass-podium', '7f95a8', .45, .1)
root = bpy.data.objects.new(NAME, None)
scene.collection.objects.link(root)


class Part:
    def __init__(self, name, materials):
        self.name = name
        self.materials = materials
        self.vertices = []
        self.faces = []
        self.indices = []

    def ring(self, points):
        start = len(self.vertices)
        self.vertices.extend(points)
        return list(range(start, len(self.vertices)))

    def face(self, ids, mat=0):
        self.faces.append(ids)
        self.indices.append(mat)

    def bridge(self, bottom, top, mat=0):
        for j in range(len(bottom)):
            k = (j + 1) % len(bottom)
            self.face([bottom[j], bottom[k], top[k], top[j]], mat)

    def beam(self, a, b, radius, mat):
        a, b = Vector(a), Vector(b)
        axis = (b-a).normalized()
        side = axis.cross(Vector((0, 1, 0)))
        if side.length < .01:
            side = axis.cross(Vector((1, 0, 0)))
        side.normalize()
        other = axis.cross(side)
        offsets = [radius*(cos(i*pi/3)*side + sin(i*pi/3)*other) for i in range(6)]
        self.bridge(self.ring([a+d for d in offsets]), self.ring([b+d for d in offsets]), mat)

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        for mat in self.materials:
            mesh.materials.append(mat)
        for face, index in zip(mesh.polygons, self.indices):
            face.material_index = index
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        scene.collection.objects.link(obj)
        obj.parent = root


def rotate(x, y, quarter):
    for _ in range(quarter):
        x, y = -y, x
    return x, y


# Chamfered shoulders and a recessed fold down each face.
profile = [rotate(x, y, q) for q in range(4) for x, y in
           [(-.77,-.98),(-.055,-1),(-.023,-.955),(.023,-.955),(.055,-1),(.77,-.98)]]


def radius(z):
    t = z / HEIGHT
    return 35 - 8*t - 15*t*t


def outline(z):
    return [(x*radius(z), y*radius(z), z) for x, y in profile]


tower = Part('tower', [glass, metal])
band = Part('signiel-band', [hotel, metal])
for low, high, part in [(25,BAND[0],tower), (*BAND,band), (BAND[1],CROWN,tower)]:
    levels = sorted({low, high} | {i*PITCH+d for i in range(110) for d in (0,.32)
                                    if low < i*PITCH+d < high})
    last = part.ring(outline(low))
    for a,b in zip(levels,levels[1:]):
        ring = part.ring(outline(b))
        part.bridge(last, ring, int(((a+b)/2) % PITCH < .32))
        last = ring
    if high == CROWN:
        part.face(last)
    for q in range(4):
        for x in (-.77,-.59,-.41,-.23,-.055,.055,.23,.41,.59,.77):
            y = -1 + .02*(abs(x)-.055)/.715
            u,v = rotate(x,y,q)
            cuts = [low] + list(range(int(low)+24,int(high),24)) + [high]
            for a,b in zip(cuts,cuts[1:]):
                part.beam((u*radius(a),v*radius(a),a),(u*radius(b),v*radius(b),b),.15,1)
tower.finish()
band.finish()

# Two rising lips with a saddle between them. Staggered rings form diamonds.
crown = Part('crown',[metal])
count = 24


def lattice(i, row):
    angle = 2*pi*(i + .5*(row%2))/count
    x,y = cos(angle),sin(angle)
    t = row/10
    z = CROWN + t*(HEIGHT-CROWN)*(1-.48*abs(y)**3)
    scale = radius(z)/(abs(x)**5+abs(y)**5)**.2
    return (x*scale,y*scale,z)


for row in range(10):
    for i in range(count):
        p = lattice(i,row)
        for j in (i,i+(1 if row%2 else -1)):
            crown.beam(p,lattice(j,row+1),.44,0)
        if row in (0,4,8):
            crown.beam(p,lattice(i+1,row),.38,0)
for i in range(count):
    crown.beam(lattice(i,10),lattice(i+1,10),.6,0)
crown.finish()

pod = Part('podium',[stone,shop,metal])
last = None
for z,w,d,mat in [(0,80,55,0),(1.4,80,55,0),(1.4,78,53,0),(8,78,53,1),
                   (8,80,55,2),(9.3,80,55,0),(9.3,78,53,0),(16,78,53,1),
                   (16,79,54,2),(17.3,79,54,0),(17.3,76,51,0),(23,76,51,1),
                   (23,77,52,2),(25,77,52,0)]:
    ring = pod.ring([(x,y,z) for x,y in [(-w+5,-d),(w-5,-d),(w,-d+5),(w,d-5),
                                         (w-5,d),(-w+5,d),(-w,d-5),(-w,-d+5)]])
    if last is not None:
        pod.bridge(last,ring,mat)
    last = ring
pod.face(last)
pod.finish()

out = HERE.parents[1] / 'public/models' / (NAME+'.glb')
bpy.ops.export_scene.gltf(filepath=str(out), export_yup=True, export_cameras=False, export_lights=False)

# Studio setup exists only during preview rendering.
world = bpy.data.worlds.new('Studio')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (.45,.54,.66,1)
bpy.ops.mesh.primitive_plane_add(size=10000,location=(0,0,-.025))
bpy.context.object.data.materials.append(material('studio-ground','444e60',0,.85))
target = Vector((0,0,264))
for pos,power,size in [((-320,-460,680),15000000,330),((290,190,590),19000000,280)]:
    bpy.ops.object.light_add(type='AREA', location=pos)
    light = bpy.context.object
    light.data.energy = power
    light.data.shape = 'DISK'
    light.data.size = size
    light.rotation_euler = (target-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(420,-820,455))
camera = bpy.context.object
camera.rotation_euler = (target-camera.location).to_track_quat('-Z','Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 638
camera.data.clip_end = 5000
scene.camera = camera
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.render.resolution_x = 480
scene.render.resolution_y = 960
scene.render.resolution_percentage = 100
scene.render.filepath = str(HERE/'preview.png')
bpy.ops.render.render(write_still=True)
