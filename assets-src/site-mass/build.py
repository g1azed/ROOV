import argparse
from collections import Counter, defaultdict
import json
from math import dist
from pathlib import Path
import sys

import bpy
from mathutils import Vector

args = argparse.ArgumentParser()
args.add_argument('--site', type=Path, required=True)
args.add_argument('--out', type=Path, required=True)
opts = args.parse_args(sys.argv[sys.argv.index('--') + 1:])
data = json.loads(opts.site.read_text())
out = opts.out.resolve()
out.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
root = bpy.data.objects.new(out.name, None)
scene.collection.objects.link(root)
FLOOR = 2.9


def material(name, rgb, roughness, striped=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = roughness
    channels = [int(rgb[i:i+2], 16)/255 for i in (0, 2, 4)]
    shader.inputs['Base Color'].default_value = [
        ((v + .055)/1.055)**2.4 for v in channels] + [1]
    if striped:
        img = bpy.data.images.new(name + '_floors', width=4, height=64)
        pixels = []
        for row in range(64):
            color = [201/255, 203/255, 199/255] if row in (0, 63) else channels
            pixels.extend((color + [1]) * 4)
        img.pixels[:] = pixels
        img.pack()
        tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = img
        mat.node_tree.links.new(tex.outputs['Color'], shader.inputs['Base Color'])
    return mat


mass = material('mass', 'f2f2ef', .9, True)
commercial = material('commercial', 'e4e2dc', .9, True)
ground = material('ground', 'd6d9d2', 1)
groups = defaultdict(list)
counts = Counter()
for b in data['buildings']:
    kind = b['kind']
    if b['dong'] is None:
        counts[kind] += 1
        name = f'bldg_{kind}_{counts[kind]:02d}'
    else:
        name = 'dong_' + b['dong']
    groups[name].append((b['polygon'], b['floors'] * FLOOR, kind))
groups['site_ground'].append((data['site'], .02, 'ground'))
points = []
total = 0
for name, parts in groups.items():
    vertices, faces, uvs = [], [], []
    for polygon, height, kind in parts:
        xy = [(x, -z) for x, z in polygon]
        edges = list(zip(xy, xy[1:] + xy[:1]))
        if sum(x*b-y*a for (x,y),(a,b) in edges) < 0:
            xy.reverse()
        n = len(xy)
        base = len(vertices)
        vertices.extend((x,y,0) for x,y in xy)
        vertices.extend((x,y,height) for x,y in xy)
        faces.append(tuple(range(base+n, base+2*n)))
        uvs.append([(0,.5)] * n)
        u = 0
        for i in range(n):
            j = (i+1) % n
            end = u + dist(xy[i], xy[j])
            faces.append((base+i, base+j, base+j+n, base+i+n))
            uvs.append([(u,0),(end,0),(end,height/FLOOR),(u,height/FLOOR)])
            u = end
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    layer = mesh.uv_layers.new()
    for face, coords in zip(mesh.polygons, uvs):
        for idx, uv in zip(face.loop_indices, coords):
            layer.data[idx].uv = uv
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.parent = root
    mesh.materials.append(ground if name == 'site_ground' else commercial if kind == 'commercial' else mass)
    mesh.calc_loop_triangles()
    total += len(mesh.loop_triangles)
    points.extend(Vector(v) for v in vertices)

bpy.ops.export_scene.gltf(filepath=str(out / (out.name + '.glb')), export_format='GLB', export_yup=True)
scene.world = bpy.data.worlds.new('Sky')
scene.world.color = (.55,.55,.55)
bpy.ops.object.light_add(type='SUN')
sun = bpy.context.object
sun.rotation_euler = (.55,-.6,-.3)
sun.data.energy = 2
bpy.ops.object.camera_add()
cam = bpy.context.object
direction = Vector((1,-1,1.45)).normalized()
rotation = (-direction).to_track_quat('-Z','Y')
cam.rotation_euler = rotation.to_euler()
local = [rotation.inverted() @ p for p in points]
mid = Vector([(min(p[i] for p in local)+max(p[i] for p in local))/2 for i in range(3)])
span = max(max(p[i] for p in local)-min(p[i] for p in local) for i in (0,1,2))
cam.location = rotation @ mid + direction * (span*2)
cam.data.type = 'ORTHO'
cam.data.ortho_scale = span*1.1
cam.data.clip_end = span*4
scene.camera = cam
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.render.resolution_x = scene.render.resolution_y = 960
scene.render.resolution_percentage = 100
scene.render.filepath = str(out / 'preview.png')
bpy.ops.render.render(write_still=True)
(out/'README.md').write_text('\n'.join([
    '# 근사 배치 · 외관 아님', '', '루트 ' + out.name, '',
    *(f'- {name}' for name in groups), '',
    '단위 m. JSON 원점 기준 +X 동쪽, +Z 남쪽. n층 범위는 (n−1)×2.9 ~ n×2.9 m.',
    'mass #f2f2ef, commercial #e4e2dc. 거칠기 0.9, 층 경계 #c9cbc7.',
    'ground #d6d9d2, 거칠기 1. 미리보기는 남동쪽 상공 시점.',
    f'삼각형 {total}개.', str(data.get('attribution','')), str(data.get('license','')), ''
]))
