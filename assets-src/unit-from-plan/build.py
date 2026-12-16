"""Build an empty apartment from an approved orthogonal floor plan."""
import argparse
from collections import defaultdict, Counter
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument('--plan', type=Path, required=True)
parser.add_argument('--out', type=Path, required=True)
parser.add_argument('--concept', choices=['empty'], required=True)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
plan = json.loads(args.plan.read_text())
out = args.out.resolve()
private = Path(__file__).resolve().parents[2] / 'asset-pipeline/private'
if plan['reviewStatus'] != 'approved' or not out.is_relative_to(private):
    raise ValueError('Approved plan and private output required')
out.mkdir(parents=True, exist_ok=True)
name = plan['id'] + '-' + args.concept
H = plan['ceilingHeight']
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.world = bpy.data.worlds.new('Daylight')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.76,.86,1,1)
materials = {}
for key, color, rough in [('wall','f3f1ec',.92),('base','fbfbfa',.5),('ceiling','fbfbf9',1),('floor_wood','c9a77f',.55),('floor_tile','b8bbbb',.6),('door','f5f5f3',.5),('metal','d0d3d6',.28),('entry_metal','45494c',.28),('glass','cce3ed',.08)]:
    mat = materials[key] = bpy.data.materials.new(key)
    mat.use_nodes = True
    shader = mat.node_tree.nodes['Principled BSDF']
    rgb = np.array(list(bytes.fromhex(color)))/255
    shader.inputs['Base Color'].default_value = (*(((rgb+.055)/1.055)**2.4),1)
    shader.inputs['Roughness'].default_value = rough
    if 'metal' in key:
        shader.inputs['Metallic'].default_value = .85
    if key == 'glass':
        mat.surface_render_method = 'BLENDED'
        shader.inputs['Alpha'].default_value = .16
    if key.startswith('floor'):
        y,x = np.indices((512,512))
        if key.endswith('wood'):
            grain = np.sin(y*1.2 + 2*np.sin(x*2*np.pi/512) + np.sin(y*.19))
            shade = 1 + .026*grain + .043*np.sin((y//64)*3)
            shade[(y%64==0)|((x+137*(y//64))%256==0)] *= .84
        else:
            shade = np.where((x%128<2)|(y%128<2),.78,1)
        pixels = np.ones((512,512,4),np.float32)
        pixels[:,:,:3] = shade[:,:,None]*rgb
        img = bpy.data.images.new(key,512,512)
        img.pixels.foreach_set(pixels.ravel())
        img.pack()
        tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = img
        mat.node_tree.links.new(tex.outputs['Color'],shader.inputs['Base Color'])

def empty(label):
    obj = bpy.data.objects.new(label,None)
    scene.collection.objects.link(obj)
    return obj

root = empty(name)
groups = defaultdict(list)

def face(label,verts,mat):
    groups[label].append((verts,mat))

def box(label,axis,center,a,b,z,h,t,mat):
    if b-a < .00001 or h-z < .00001:
        return
    bounds = [(a,b),(center-t/2,center+t/2)]
    if axis:
        bounds.reverse()
    (x,X),(y,Y) = bounds
    pts = [(x,-Y,z),(X,-Y,z),(X,-y,z),(x,-y,z),(x,-Y,h),(X,-Y,h),(X,-y,h),(x,-y,h)]
    for ids in [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:
        face(label,[pts[i] for i in ids],mat)

def line(p,q):
    axis = int(p[0]==q[0])
    if p[1-axis]!=q[1-axis]:
        raise ValueError('Only orthogonal walls supported')
    return (axis,p[1-axis]),p[axis],q[axis]

edges = defaultdict(list)
holes = defaultdict(list)
counts = Counter()
for room in plan['rooms']:
    r,poly = room['id'],room['polygon']
    for i,(p,q) in enumerate(zip(poly,poly[1:]+poly[:1])):
        key,a,b = line(p,q)
        edges[key].append((min(a,b),max(a,b),r,i+1))
    pts = [(x,-y,0) for x,y in poly]
    if sum(p[0]*q[1]-p[1]*q[0] for p,q in zip(pts,pts[1:]+pts[:1]))<0:
        pts.reverse()
    if r.startswith('ps'):
        face('wall_'+r+'_cap',[(x,y,H) for x,y,_ in pts],'wall')
        continue
    tile = r.startswith('bath') or r in ('balcony','ac','shelter','laundry')
    face('room_'+r+'_floor',pts,'floor_tile' if tile else 'floor_wood')
    face('ceiling_'+r,[(x,y,H) for x,y,_ in reversed(pts)],'ceiling')
    if r=='entrance':
        spawn = empty('spawn_entrance')
        spawn.parent=root
        spawn.location = ((min(p[0] for p in pts)+max(p[0] for p in pts))/2,(min(p[1] for p in pts)+max(p[1] for p in pts))/2,1.6)
for o in plan['openings']:
    key,a,b = line(*o['wall'])
    sign = 1 if b>a else -1
    start = a+sign*o['offset']
    l,u = sorted((start,start+sign*o['width']))
    kind = o['type']
    z = o.get('sill',0)
    top = H if kind=='open' else min(H,z+o['height'])
    holes[key].append((l,u,z,top))
    if kind=='open':
        continue
    r = o['room']
    counts[kind,r]+=1
    label = f'{kind}_{r}_{counts[kind,r]:02}'
    axis,c = key
    f=.045
    frame = 'metal' if kind=='window' else 'base'
    for left,right,low,high in [(l,l+f,z,top),(u-f,u,z,top),(l+f,u-f,top-f,top)]:
        box(label,axis,c,left,right,low,high,.10,frame)
    if kind=='window':
        box(label,axis,c,l+f,u-f,z,z+f,.10,frame)
        box(label,axis,c,(l+u-f)/2,(l+u+f)/2,z+f,top-f,.06,frame)
    box(label,axis,c,l+f,u-f,z+(f if kind=='window' else 0),top-f,.015 if kind=='window' else .042,'glass' if kind=='window' else 'entry_metal' if r=='entrance' else 'door')
for (axis,c),items in edges.items():
    gaps = holes[axis,c]
    cuts = sorted({round(v,6) for entry in items+gaps for v in entry[:2]})
    for l,u in zip(cuts,cuts[1:]):
        mid=(l+u)/2
        owners=[i for i in items if i[0]<mid<i[1]]
        if not owners:
            continue
        _,_,r,i = owners[0]
        t=plan['wallThickness' if len(owners)>1 else 'exteriorWallThickness']
        gap=next((g for g in gaps if g[0]<mid<g[1]),None)
        for z,h in ([(0,gap[2]),(gap[3],H)] if gap else [(0,H)]):
            box(f'wall_{r}_{i:02}',axis,c,l,u,z,h,t,'wall')

# Allocate one padded atlas cell per planar face across the whole unit.
grid = math.ceil(math.sqrt(sum(map(len,groups.values()))))
cell=0
for label,faces in groups.items():
    mesh=bpy.data.meshes.new(label)
    verts,indices=[],[]
    for pts,_ in faces:
        indices.append(list(range(len(verts),len(verts)+len(pts))))
        verts.extend(pts)
    mesh.from_pydata(verts,[],indices)
    obj=bpy.data.objects.new(label,mesh)
    scene.collection.objects.link(obj)
    obj.parent=root
    slots=list(dict.fromkeys(m for _,m in faces))
    for m in slots:
        mesh.materials.append(materials[m])
    mesh.uv_layers.new(name='UVMap')
    lm=mesh.uv_layers.new(name='lightmap')
    for poly,(pts,m) in zip(mesh.polygons,faces):
        poly.material_index=slots.index(m)
        coords=np.array(pts)
        uv=np.delete(coords,np.argmax(np.abs(poly.normal)),axis=1)
        local=(uv-uv.min(axis=0))/np.maximum(np.ptp(uv,axis=0),1e-8)
        for i,j in enumerate(poly.loop_indices):
            mesh.uv_layers[0].data[j].uv=uv[i]/2
            lm.data[j].uv=((cell%grid+.08+.84*local[i,0])/grid,(cell//grid+.08+.84*local[i,1])/grid)
        cell+=1
    mesh.uv_layers.active_index=0
    if label.startswith('window_'):
        obj.visible_shadow=False

bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')),export_yup=True)
sun=bpy.data.lights.new('Day sun','SUN')
sun.energy=1.2
sun.angle=.12
lamp=bpy.data.objects.new('Sun',sun)
scene.collection.objects.link(lamp)
lamp.rotation_euler=Vector((.2,1,-.65)).to_track_quat('-Z','Y').to_euler()
atlas=bpy.data.images.new('Day irradiance',2048,2048,alpha=False)
atlas.colorspace_settings.name='Non-Color'
for mat in materials.values():
    target=mat.node_tree.nodes.new('ShaderNodeTexImage')
    target.image=atlas
    mat.node_tree.nodes.active=target
meshes=[o for o in scene.objects if o.type=='MESH']
bpy.ops.object.select_all(action='DESELECT')
for obj in meshes:
    obj.select_set(True)
bpy.context.view_layer.objects.active=meshes[0]
scene.cycles.samples=16
bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},uv_layer='lightmap',margin=2)
atlas.filepath_raw=str(out/(name+'.lightmap.png'))
atlas.file_format='PNG'
atlas.save()
for obj in meshes:
    obj.hide_render=obj.name.startswith('ceiling_')
w,d=plan['extent']
target=Vector((w/2,-d/2,H*.36))
cam=bpy.data.cameras.new('Preview')
camera=bpy.data.objects.new('Preview',cam)
scene.collection.objects.link(camera)
direction=Vector((.38,-.8,1.65)).normalized()
camera.location=target+direction*max(w,d)*2
camera.rotation_euler=(-direction).to_track_quat('-Z','Y').to_euler()
cam.type='ORTHO'
cam.ortho_scale=max(w,d)*1.55
scene.camera=camera
scene.cycles.samples=32
scene.cycles.use_denoising=True
scene.render.resolution_x=scene.render.resolution_y=960
scene.render.resolution_percentage=100
scene.render.filepath=str(out/'preview.png')
bpy.ops.render.render(write_still=True)
tri=sum(len(p.vertices)-2 for o in meshes for p in o.data.polygons)
(out/'README.md').write_text(f'# {name}\n\n평면 중심선 범위 {w} × {H} × {d} m. 북서 바닥 원점, 주 창 +Z. 삼각형 {tri}.\n\nCycles CPU diffuse direct + indirect, 16 samples, 2048² Non-Color, TEXCOORD_1. Preview 960², 32 samples.\n\n재질: '+', '.join(materials)+'\n\n## 노드\n\n'+'\n'.join('- '+o.name for o in [root,spawn,*meshes])+'\n')
