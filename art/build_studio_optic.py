"""Original PICSEAL objective, millimetres. No input assets, textures or fonts.

blender -b --factory-startup --python-exit-code 1 -P art/build_studio_optic.py
For look development pass -- --proof /tmp/optic.png after the script.
"""
import argparse
from math import cos, sin, radians, pi, tau, sqrt
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--proof", type=Path)
parser.add_argument("--blend", type=Path)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = .001


def alloy(name, rgb, metal=.87, rough=.22, brushed=0):
    m = bpy.data.materials.new(name)
    if bpy.app.version < (5, 0, 0):
        m.use_nodes = True
    nodes, link = m.node_tree.nodes, m.node_tree.links.new
    p = nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rough
    p.inputs["Anisotropic"].default_value = brushed
    if brushed:
        tex = nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = 360
        tex.inputs["Detail"].default_value = 2
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .16
        bump.inputs["Distance"].default_value = .013
        link(tex.outputs["Fac"], bump.inputs["Height"])
        link(bump.outputs["Normal"], p.inputs["Normal"])
    return m


def crystal(name, color, tint):
    m = alloy(name, color, .055, .018)
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["IOR"].default_value = 1.57
    p.inputs["Transmission Weight"].default_value = .985
    p.inputs["Coat Weight"].default_value = .5
    p.inputs["Coat Roughness"].default_value = .033
    p.inputs["Coat Tint"].default_value = (*tint, 1)
    p.inputs["Specular Tint"].default_value = (*tint, 1)
    return m


black = alloy("Hard anodised titanium", (.046, .055, .066), .81, .26, .32)
deep = alloy("Tungsten / satin", (.021, .026, .032), .7, .33, .4)
grip = alloy("Fluted aluminium", (.093, .105, .117), .9, .31, .28)
steel = alloy("Rhodium / cut face", (.53, .566, .596), .93, .19, .4)
grey = alloy("Titanium / bead blasted", (.231, .259, .294), .89, .29, .38)
gold = alloy("Pale brass", (.75, .473, .196), .9, .24, .22)
paint = alloy("Silk screen", (.957, .952, .898), .14, .37)
amber = alloy("Index enamel", (1., .361, .053), .14, .29)
red = alloy("Alignment pin", (.81, .041, .013), .33, .27)
mask = alloy("Baffle", (.005, .007, .009), .08, .57)
ar = crystal("AR / MgF2", (.87, .981, 1), (.12, .73, .83))
low = crystal("ED / doublet", (.97, .973, 1), (.5, .32, .83))
warm = crystal("Crown / front", (.988, .985, .954), (1, .58, .136))


def group(name):
    global assembly
    assembly = bpy.data.collections.new(name)
    scene.collection.children.link(assembly)


def mesh(name, verts, faces, material, bevel=0, smooth=False):
    geo = bpy.data.meshes.new(name)
    geo.from_pydata(verts, [], faces)
    geo.update()
    ob = bpy.data.objects.new(name, geo)
    assembly.objects.link(ob)
    geo.materials.append(material)
    if smooth:
        for face in geo.polygons:
            face.use_smooth = True
        geo.set_sharp_from_angle(angle=radians(28))
    if bevel:
        mod = ob.modifiers.new("CNC", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        mod.harden_normals = True
        mod.limit_method = "ANGLE"
        mod.angle_limit = radians(29)
        normal = ob.modifiers.new("Area weighted", "WEIGHTED_NORMAL")
        normal.keep_sharp = True
    return ob


def lathe(name, profile, material, bevel=0, sides=192, sweep=tau, start=0):
    # Radius / axial distance pairs run counterclockwise in section.
    closed = sweep == tau
    verts, faces = [], []
    n = len(profile)
    for j in range(sides + (0 if closed else 1)):
        a = start + j*sweep/sides
        verts.extend([(r*cos(a), r*sin(a), z) for r,z in profile])
        if j < sides:
            k = (j+1) % sides if closed else j+1
            for i in range(n):
                t = (i+1) % n
                faces.append((j*n+i, k*n+i, k*n+t, j*n+t))
    if not closed:
        faces.extend([tuple(range(n)), tuple(reversed(range(n*sides, n*(sides+1))))])
    return mesh(name, verts, faces, material, bevel, True)


def ring(name, ri, ro, z0, z1, material, bevel=.08, **kw):
    return lathe(name, [(ri,z0),(ro,z0),(ro,z1),(ri,z1)], material, bevel, **kw)


def knurl(name, r, z, height, count, inset, material, duty=.62):
    section = [(r-inset,z), (r,z), (r,z+height), (r-inset,z+height)]
    verts, faces = [], []
    for j in range(count):
        for f in (0, duty):
            a = (j+f)*tau/count
            verts.extend([(x*cos(a), x*sin(a), y) for x,y in section])
        i = 8*j
        faces.extend([(i+k,i+4+k,i+4+(k+1)%4,i+(k+1)%4) for k in range(4)])
        faces.extend([(i,i+1,i+2,i+3),(i+7,i+6,i+5,i+4)])
    return mesh(name, verts, faces, material, min(.076, inset*.32))


def inscription(body, r, z, angle, height, material, on_side=False, spacing=.82, reverse=False):
    sign = -1 if reverse else 1
    for j, ch in enumerate(body):
        if ch == " ":
            continue
        a = radians(angle) - sign*(j-(len(body)-1)/2)*spacing*height/r
        text = bpy.data.curves.new(ch, "FONT")
        text.body = ch
        text.align_x = text.align_y = "CENTER"
        text.size = height
        text.extrude = .011
        text.resolution_u = 5
        text.materials.append(material)
        ob = bpy.data.objects.new("Ink / " + ch, text)
        assembly.objects.link(ob)
        ob.location = (r*cos(a),r*sin(a),z)
        if on_side:
            ob.rotation_euler = (pi/2, 0, a+pi/2)
        else:
            ob.rotation_euler.z = a - sign*pi/2


def element(name, r, z, thickness, crown, back, material):
    # Two spherical caps, with a diamond-ground rim between them.
    def sag(k, q):
        return k*(1-sqrt(1-(q/k)**2))
    p = [(max(.003, r*i/48),z+sag(back, r*i/48)) for i in range(49)]
    p += [(max(.003, r*i/48),z+thickness-sag(crown, r*i/48)) for i in range(48,-1,-1)]
    return lathe(name, p, material, 0, sides=256)


group("01 / Bayonet / rear cell")
ring("Mount", 14, 28, -51, -46, steel, .26)
for i in range(3):
    ring("Bayonet", 25, 30, -51.65, -49.95, grey, .14, start=i*tau/3, sweep=1.42, sides=52)
ring("Seal", 18, 29, -47, -45, deep)
ring("Rear collar", 18, 32, -45.4, -41.8, grey, .36)
ring("Crown", 18, 32.2, -42.2, -41.1, steel, .14)
ring("Index", 18, 32.1, -41.1, -40.4, gold)
ring("Adjustment collar", 18, 32, -40.4, -35.2, black, .24)
knurl("Click stops", 32.72, -39.98, 4.2, 120, .86, grip)
ring("Datum", 18, 32.35, -35.15, -34.7, steel)
ring("F number", 18, 32.29, -34.7,-29,black)
for i, v in enumerate(["1.4","2","2.8","4","5.6","8","11","16","22"]):
    inscription(v,32.3,-32,104+17*i,3.1,paint if i>0 else amber, True, .68)
for i in range(16):
    ring("Stop",32.29,32.31,-30.3,-29.22,paint,.003,sides=2,sweep=.009,start=radians(104+8.5*i))
ring("Gap", 18, 31, -29,-28.4,mask)
ring("Distance scale", 18, 32.6, -28.5,-20,grey,.26)
ring("Chrome line", 18, 32.8, -28.55,-28,steel)
for i in range(49):
    a = radians(104+3.1*i)
    ring("DOF",32.597,32.64,-23.13 if i%4==0 else -21.5,-20.38,
         amber if i==24 else mask, .005, sides=2,sweep=.007 if i%4 else .012,start=a)
    if i%4==0:
        inscription(["m","0.5","0.6","0.7","0.8","1","1.2","1.5","2","3","5","10","30"][i//4],
                    32.63,-25.31,104+3.1*i,2.64,mask,True,.65)
ring("Alignment",19,32.97,-20.45,-19.8,gold)
ring("Compression seal",20,32.35,-19.76,-19,deep)

group("02 / Helicoid / doublet")
lathe("Barrel", [(18,-19.3),(32,-19.3),(33.7,-18.2),(33.7,-3.3),(34.23,-2.93),
     (34.23,-.14),(33.5,.6),(28,.6),(26,-.4),(20,-6)],black,.19)
ring("Grind", 32.8,34.1,-18.65,-17.4,grey,.16)
knurl("Focus ribs",34.57,-17.29,13.64,176,1.,grip,.55)
for z in [-3.44,-2.98,-1.38,-.95]:
    ring("Machined relief",33,34.32,z,z+.13,grey,.033)
ring("Crown land",33.35,34.12,-.55,.23,steel)
ring("Orange datum", 27, 33.52, .51, .69,gold)
ring("Recess",25.6,33.32,.62,1.48,deep)
ring("Witness",32.43,32.68,1.46,1.51,steel,.018)
for i in range(6):
    a = i*tau/6+.26
    rivet = ring("Screw",.42,1.08,1.42,1.61,steel,.05,sides=32)
    rivet.location = (30.56*cos(a),30.56*sin(a),0)
ring("Rear group",.01,25.85,-12,-10,mask)
for j in range(8):
    ring("Baffle", 16+j*1.42,16.61+j*1.42,-10+j*.79,-8.6+j*.79,black)
element("ED",19,-12,10,36,67,low)
element("Crown",25,-7.4,11,54,120,ar)
for j in range(6):
    ring("Anti flare", 24.2+j*.2,26.5,-3.1+j*.78,-2.42+j*.78,deep,.05)
ring("Retainer",25.45,28.8,1.58,2.38,grey,.11)
ring("Bead",25.39,25.81,2.24,2.56,steel)


group("03 / Iris pack / eleven blades")
ring("Outer race",24.3,29.76,11.2,14.1,black,.23)
ring("Drive ring",27,30,11.6,12.7,gold,.09)
knurl("Aperture clutch",30.17,11.76,.77,144,.32,steel,.62)
ring("Face",24.69,29.62,14,14.55,grey,.19)
ring("Cam",27.33,27.74,14.54,14.63,steel,.02)
ring("Edge",24.39,24.94,14.34,14.68,gold)
for i in range(11):
    a = i*tau/11
    pin = ring("Pivot",.21,.79,14.24,14.66,deep,.055,sides=24)
    pin.location = (26.17*cos(a),26.17*sin(a),0)
    verts, faces = [],[]
    for j in range(17):
        u = j/16
        for side in [0,1]:
            r = 11.5+u*14.2
            angle = a+side*tau/11+u*.81-u*u*.2
            verts.append((r*cos(angle),r*sin(angle),13.84-side*.195))
        if j:
            k = j*2
            faces.append((k-2,k,k+1,k-1))
    blade = mesh("Leaf",verts,faces,grip if i%2==0 else black,0,True)
    blade.modifiers.new("Gauge", "SOLIDIFY").thickness=.12
    bevel = blade.modifiers.new("Honed", "BEVEL")
    bevel.width=.042
    bevel.segments=2

group("04 / Aspheric floating group")
element("AR element", 26, 21, 10, 52, 151, ar)
ring("Blackened rim",25.9,26.15,23.34,24.01,deep,.031)
ring("Edge polish",26.01,26.15,23.48,23.72,steel,.028)
element("Corrector", 27, 36, 9.2, 53.5, 315, low)
ring("Saddle",26.48,28.22,36.57,38.32,black,.15)
ring("Coating datum",27.8,28.34,37.27,37.78,gold)

group("05 / Floating name ring")
lathe("Filter thread",[(27.2,48),(32,48),(33.9,48.84),(33.9,53.91),
      (33.52,54.35),(27.4,54.35),(26.9,53.86),(26.9,48.44)],black,.195)
ring("Cut edge",32,33.76,48.32,48.86,steel)
knurl("Retainer flutes",34.27,49,2.56,180,.52,grip,.59)
ring("Brass control",33.5,34.17,51.6,52.43,gold,.085)
ring("Chrome lip",33.47,34.04,53.19,53.73,grey)
ring("Faceplate",27.4,33.41,54.28,54.48,deep)
ring("Honed rim",33.08,33.39,54.47,54.58,steel,.037)
ring("Inside bevel",27.02,27.67,54.12,54.56,grey,.046)
for j in range(5):
    ring("Filter steps", 26.76,27.18,48.56+j*1.06,49.25+j*1.06,grey,.068)
inscription("PICSEAL",30.33,54.49,116,4.76,paint,False,.86)
inscription("OPTICAL  SYSTEMS",30.22,54.49,45,2.81,gold,False,.83)
inscription("ASPH.   1:1.4  /  50 mm",30.28,54.49,287,3.67,paint,False,.665,True)
inscription("N°  0001",30.32,54.49,205,2.66,paint,False,.77,True)
for a in [2.82, 6.13]:
    pin = ring("Register pin",.002,1.03,54.42,54.59,amber,.04,sides=32)
    pin.location = (30.27*cos(a),30.27*sin(a),0)
for j in range(4):
    ring("Engagement notch",26.73,28.21,54.31,54.62,mask,.03,sweep=.049,start=j*pi/2+.19,sides=6)


# Separate the optical groups along the same axis for the exploded view.
for coll, offset in zip(list(scene.collection.children), (-19,-19,-9,4,19)):
    for part in coll.objects:
        part.location.z += offset
        if coll.name.startswith("04") and part.name in {"Corrector","Saddle","Coating datum"}:
            part.location.z += 6

group("06 / Optical bench")
camera = bpy.data.cameras.new("Telecentric product view")
cam = bpy.data.objects.new(camera.name,camera)
scene.camera=cam
assembly.objects.link(cam)
cam.data.type="ORTHO"
cam.data.ortho_scale=174
cam.data.clip_end=2000
a,roll = radians(51),radians(22)
d = Vector((-sin(a),0,cos(a)))
u = Vector((cos(a),0,sin(a)))
v = Vector((0,1,0))
cam.location=d*350
cam.rotation_euler=Matrix([u*cos(roll)+v*sin(roll),v*cos(roll)-u*sin(roll),d]).transposed().to_euler()


def light(name, pos, size, power, color, target=(0,0,2)):
    lamp = bpy.data.lights.new(name,"AREA")
    lamp.shape="RECTANGLE"
    lamp.size= size[0]
    lamp.size_y=size[1]
    lamp.energy=power*620
    lamp.color=color
    ob=bpy.data.objects.new(name,lamp)
    assembly.objects.link(ob)
    ob.location=pos
    ob.rotation_euler=(Vector(target)-ob.location).to_track_quat("-Z","Y").to_euler()


light("Silk / key",(-72,82,63),(120,23),265,(.89,.946,1))
light("Silk / back", (33,69,-65),(146,14),548,(.68,.847,1))
light("Reflector",(-73,-54,-63),(110,17),184,(.698,.781,1))
light("Amber strip",(80,-32,14),(14,136),218,(1,.582,.309))
light("Specular card", (118,12,89),(9,82),70,(.44,.834,1))
light("Book light", (-50,55,144),(84,64),95,(1,.925,.845))
light("Glass streak", (18,23,117),(47,4),27,(1,.79,.458))
light("Upper right edge",(4,87,23),(9,70),102,(.924,.956,1))
light("Foamcore",(-100,-5,21),(52,78),50,(.777,.891,1))
scene.world=bpy.data.worlds.new("Studio")
scene.world.color=(.09,.1,.13)
scene.render.engine="CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for device in ["METAL","OPTIX","HIP","CUDA"]:
    try:
        prefs.compute_device_type=device
        prefs.get_devices()
    except TypeError:
        continue
    if any(d.type==device for d in prefs.devices):
        for d in prefs.devices:
            d.use = d.type == device
        scene.cycles.device="GPU"
        break
scene.cycles.samples=12 if args.proof else 112
scene.cycles.max_bounces=18
scene.cycles.transmission_bounces=14
scene.cycles.glossy_bounces=6
scene.cycles.sample_clamp_indirect=6
scene.cycles.use_denoising=True
scene.view_settings.view_transform="AgX"
scene.view_settings.look="AgX - Medium High Contrast"
scene.render.film_transparent=True
scene.render.resolution_x=1920
scene.render.resolution_y=1440
scene.render.resolution_percentage=45 if args.proof else 100
scene.render.image_settings.file_format="PNG" if args.proof else "WEBP"
scene.render.image_settings.color_mode="RGBA"
scene.render.image_settings.quality=96
scene.render.filepath=str(args.proof or ROOT/"public"/"assets"/"objective-50-v2.webp")
if args.blend:
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend),compress=True)
bpy.ops.render.render(write_still=True)
