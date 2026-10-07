"""宣传静帧渲染管线 —— 与产品 3D 资产同源（photo-case / 自制投影仪）。

用法（无头，可复现）：
    blender -b --python art/promo_stills.py -- --scene cinema --sizes 16x9,3x4,9x16 [--preview]

场景：
- cinema  放映厅：自制投影仪 + 暖金体积光束 + 尘埃 + photo-case 幕布（贴真实水印帧）
- archive 档案墙：photo-case 4×3 阵列贴真实水印帧，夜色冷光 + 雾 + DOF
- closeup 玻璃相框特写：单框侧逆光 + 强景深 + 远处散景光斑（studio 封面/CTA 底图）

许可：投影仪用 build_projector.py 自制模型（art/cinema-projector.blend），零外部许可约束。
产物：art/promo_render/<scene>-<size>.png（--preview 减半分辨率，供构图迭代）。
"""
import argparse
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "lib"))
from pipeline import ROOT  # noqa: E402

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

TEX_DIR = ROOT / "art/promo_render/textures"
EXPOSURE_KEY = 'cinema'
OUT_DIR = ROOT / "art/promo_render"

# 夜色终端风配色（DESIGN.md / cinema engine 同源）
NIGHT_BG = (0.0035, 0.0075, 0.014)
WARM = (1.0, 0.89, 0.72)          # #ffe3b8 投影光
COOL_KEY = (0.72, 0.82, 0.95)     # 冷主光
GOLD = (0.85, 0.68, 0.49)         # --accent 点睛
NIKON_RED = (0.88, 0.12, 0.15)    # #e01f26

SIZES = {
    "16x9": (2560, 1440),
    "3x4": (1728, 2304),
    "9x16": (1440, 2560),
}


def pick_engine():
    for key in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            bpy.context.scene.render.engine = key
            return key
        except TypeError:
            continue
    raise RuntimeError("no EEVEE engine available")


def setup_render(size_key: str, preview: bool):
    scene = bpy.context.scene
    scene.render.engine = pick_engine()
    w, h = SIZES[size_key]
    if preview:
        w, h = w // 2, h // 2
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.exposure = {"cinema": 0.15, "archive": 0.45, "closeup": 0.35}.get(EXPOSURE_KEY, 0.15)
    eevee = getattr(scene, "eevee", None)
    if eevee:
        eevee.taa_render_samples = 48 if preview else 96
        if hasattr(eevee, "volumetric_end"):
            eevee.volumetric_end = 120
        if hasattr(eevee, "volumetric_tile_size"):
            eevee.volumetric_tile_size = "2"
        if hasattr(eevee, "volumetric_samples"):
            eevee.volumetric_samples = 128
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (*NIGHT_BG, 1)
    bg.inputs[1].default_value = 1
    # 全局薄雾（Eevee 世界体积）：档案墙/放映厅的纵深.separator
    if scene.view_layers[0].use == True:  # noqa: E712 — 恒真，占位防误删
        pass
    return scene


def add_world_volume(density=0.0035, color=(0.55, 0.65, 0.8)):
    """世界体积散射：给整个空间一层极薄冷雾（Eevee 支持世界体积）。"""
    world = bpy.context.scene.world
    nt = world.node_tree
    out = next((n for n in nt.nodes if n.type == "OUTPUT_WORLD"), None) or nt.nodes.new("ShaderNodeOutputWorld")
    vol = nt.nodes.new("ShaderNodeVolumeScatter")
    vol.inputs["Color"].default_value = (*color, 1)
    vol.inputs["Density"].default_value = density
    nt.links.new(vol.outputs[0], out.inputs["Volume"])


def make_photo_material(name: str, tex_path: Path, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(tex_path))
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.32
    if emission > 0 and "Emission Strength" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def build_case(name: str, tex_path: Path, cy=1.85, emission=0.0):
    """photo-case 三件套 + 前置印刷面（贴真实水印帧）。返回根空物体。"""
    from pipeline import box, material  # 局部导入复用管线

    # 渲染用磨砂面：不透光高光象牙白（透射在 Eevee 下噪点重，玻璃感靠棱边高光表达）
    frost = material(f"{name}_Frost", (0.90, 0.88, 0.83), 0, 0.09)
    edge = material(f"{name}_Edge", (0.84, 0.80, 0.71), 0, 0.22)
    back = material(f"{name}_Back", (0.30, 0.33, 0.38), 0, 0.7)

    W, H, D = 4.45, 3.35, 0.14
    SPINE, RIM, FRONT_T, REAR_T = 0.26, 0.054, 0.045, 0.055
    x_l, x_r = -W / 2, W / 2
    y_b, y_t = cy - H / 2, cy + H / 2
    px0, px1 = x_l + SPINE, x_r - RIM
    py0, py1 = y_b + RIM, y_t - RIM
    pcx, pcy = (px0 + px1) / 2, (py0 + py1) / 2

    box(f"{name} front", (pcx, pcy, D / 2 - FRONT_T / 2), (px1 - px0, py1 - py0, FRONT_T), frost, 0.02, 3)
    box(f"{name} rear", (pcx, pcy, -D / 2 + REAR_T / 2), (px1 - px0, py1 - py0, REAR_T), back, 0.02, 3)
    box(f"{name} spine", (x_l + SPINE / 2, cy, 0), (SPINE, H, D), edge, 0.03, 3)
    box(f"{name} rimT", (pcx, y_t - RIM / 2, 0), (px1 - px0, RIM, D - 0.02), edge, 0.02, 3)
    box(f"{name} rimB", (pcx, y_b + RIM / 2, 0), (px1 - px0, RIM, D - 0.02), edge, 0.02, 3)
    box(f"{name} rimR", (x_r - RIM / 2, pcy, 0), (RIM, py1 - py0, D - 0.02), edge, 0.02, 3)

    # 印刷面：浮在磨砂盖板前 0.012，贴真实水印渲染图
    print_mat = make_photo_material(f"{name}_Print", tex_path, emission)
    photo_w, photo_h = 3.72, 2.88
    plane = bpy.ops.mesh.primitive_plane_add(size=1, location=(pcx, -D / 2 - 0.012, pcy))
    obj = bpy.context.object
    obj.name = f"{name} print"
    obj.dimensions = (photo_w, photo_h, 1)
    obj.rotation_euler = (math.radians(90), 0, 0)
    obj.data.materials.append(print_mat)

    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    for o in bpy.context.scene.objects:
        if o.name.startswith(f"{name} "):
            o.parent = root
    return root


def area_light(name, loc, rot_deg, size, energy, color, side="X"):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.color = color
    data.size = size
    obj = bpy.data.objects.new(name, data)
    obj.location = loc
    rot = rot_deg
    obj.rotation_euler = (math.radians(rot[0]), math.radians(rot[1]), math.radians(rot[2]))
    bpy.context.collection.objects.link(obj)
    return obj


def look_at(cam_obj, target: Vector):
    direction = target - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def add_camera(name, loc, target: Vector, lens=50, fstop=None, focus=None):
    data = bpy.data.cameras.new(name)
    data.lens = lens
    if fstop:
        data.dof.use_dof = True
        data.dof.aperture_fstop = fstop
        if focus:
            data.dof.focus_object = focus
    obj = bpy.data.objects.new(name, data)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    look_at(obj, target)
    bpy.context.scene.camera = obj
    return obj


def tex(name: str) -> Path:
    jpg = TEX_DIR / f"{name}.jpg"
    return jpg if jpg.exists() else TEX_DIR / f"{name}.png"


# ───────────────────────── 场景 A：放映厅 ─────────────────────────

def scene_cinema(size_key: str, preview: bool):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = setup_render(size_key, preview)
    add_world_volume(0.0028)

    # 幕布：photo-case 贴尼康 Z 水印帧，微弱自发光（被投影"点亮"）
    screen = build_case("Screen", tex("nikon-z-jellyfish"), cy=2.1, emission=0.42)
    screen.location = (4.6, 0, 0)
    screen.rotation_euler = (0, 0, math.radians(-90))  # 印刷面朝 -X（朝向投影仪）

    # 投影仪：自制模型（license-safe），从 art/cinema-projector.blend 追加
    import bpy as _bpy
    with _bpy.data.libraries.load(str(ROOT / "art/cinema-projector.blend"), link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n.startswith("Projector__")]
    for ob in list(dst.objects):
        if ob is not None and ob.name not in {o.name for o in scene.objects}:
            bpy.context.collection.objects.link(ob)
    proj_objs = [o for o in scene.objects if o.name.startswith("Projector__")]
    p_root = bpy.data.objects.new("ProjectorRoot", None)
    bpy.context.collection.objects.link(p_root)
    for o in proj_objs:
        o.parent = p_root
    p_root.location = (-4.6, -2.8, 1.7)
    p_root.rotation_euler = (0, 0, math.radians(-68))  # 镜头朝 +X 偏上打到幕布
    p_root.scale = (0.62, 0.62, 0.62)

    # 光束：镜头→幕布的锥形体积散射 + SpotLight
    lens_world = p_root.matrix_world @ Vector((0, 0.82, 0.02))  # 镜头前镜片（three.js -Z 前向 → blender +Y）
    screen_center = Vector((4.55, 0, 2.1))
    mid = (lens_world + screen_center) / 2
    cone = bpy.ops.mesh.primitive_cone_add(
        vertices=48, radius1=1.6, radius2=0.14, depth=(lens_world - screen_center).length,
        location=mid
    )
    beam = bpy.context.object
    beam.name = "Beam"
    direction = screen_center - lens_world
    beam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bmat = bpy.data.materials.new("BeamGlow")
    bmat.use_nodes = True
    nt = bmat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1.0, 0.72, 0.40, 1)
    em.inputs["Strength"].default_value = 0.6
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    # 沿锥轴渐隐：物体空间 Z（尖端 -d/2 → 底端 +d/2），尖端亮、近幕布端渐隐
    texco = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(texco.outputs["Object"], sep.inputs[0])
    depth = (lens_world - screen_center).length
    grad = nt.nodes.new("ShaderNodeMapRange")
    grad.inputs["From Min"].default_value = -depth / 2
    grad.inputs["From Max"].default_value = depth / 2
    grad.inputs["To Min"].default_value = 0.02   # 幕布端渐隐
    grad.inputs["To Max"].default_value = 0.30   # 投影仪端最亮
    nt.links.new(sep.outputs["Z"], grad.inputs["Value"])
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(trans.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(grad.outputs[0], mix.inputs[0])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    bmat.surface_render_method = "BLENDED"
    beam.data.materials.append(bmat)
    # 锥面不参与遮蔽
    beam.visible_shadow = False

    spot = bpy.data.lights.new("ProjSpot", "SPOT")
    spot.energy = 5600
    spot.color = (1.0, 0.80, 0.52)
    spot.spot_size = math.radians(27)
    spot.spot_blend = 0.35
    spot.shadow_soft_size = 0.08
    so = bpy.data.objects.new("ProjSpot", spot)
    so.location = lens_world
    bpy.context.collection.objects.link(so)
    so.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    # 尘埃：仅光束锥内的小颗粒，暗淡不抢戏
    random.seed(7)
    dust_mat = bpy.data.materials.new("Dust")
    dust_mat.use_nodes = True
    dbsdf = dust_mat.node_tree.nodes.get("Principled BSDF")
    dbsdf.inputs["Emission Strength"].default_value = 0.85
    dbsdf.inputs["Emission Color"].default_value = (*WARM, 1)
    dbsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)
    for i in range(42):
        t = random.uniform(0.15, 0.92)
        p = lens_world.lerp(screen_center, t)
        spread = (0.16 + (2.5 - 0.16) * t) * 0.22
        off = Vector((random.gauss(0, spread * 0.28), random.gauss(0, spread * 0.28), random.gauss(0, spread * 0.5)))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=random.uniform(0.004, 0.010), location=p + off)
        d = bpy.context.object
        d.name = f"dust{i}"
        d.data.materials.append(dust_mat)
    # 合并尘埃为单 mesh
    bpy.ops.object.select_all(action="DESELECT")
    for o in scene.objects:
        if o.name.startswith("dust"):
            o.select_set(True)
    if bpy.context.selected_objects:
        bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
        bpy.ops.object.join()
        bpy.context.object.name = "Dust"

    # 投影仪补光：机身可读（镜头端暖点光 + 相机侧冷微光）+ 机身红色 REC 指示
    warm_practical = bpy.data.lights.new("ProjPractical", "POINT")
    warm_practical.energy = 18
    warm_practical.color = WARM
    warm_practical.shadow_soft_size = 0.05
    po = bpy.data.objects.new("ProjPractical", warm_practical)
    po.location = lens_world + Vector((0, -0.3, 0.1))
    bpy.context.collection.objects.link(po)
    area_light("ProjFill", (-6.2, -4.6, 3.4), (0, 0, 0), 2.4, 52, COOL_KEY)

    # 地面 + 冷色轮廓光
    from pipeline import material as pmat
    floor_mat = pmat("Floor", (0.012, 0.02, 0.032), 0, 0.85)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.02))
    floor = bpy.context.object
    floor.name = "Floor"
    floor.data.materials.append(floor_mat)
    area_light("CoolTop", (-1.5, 2.5, 5.2), (0, 0, 0), 3.0, 90, COOL_KEY)

    if size_key == "16x9":
        add_camera(
            "Cam", (-7.6, -5.2, 2.5), Vector((3.2, -0.1, 1.8)),
            lens=36, fstop=3.5, focus=bpy.data.objects.get("Screen print")
        )
    else:
        # 竖版：贴近幕布，光束从画左入画
        add_camera(
            "Cam", (-1.6, -4.6, 2.2), Vector((4.2, 0, 2.05)),
            lens=44, fstop=3.2, focus=bpy.data.objects.get("Screen print")
        )


# ───────────────────────── 场景 B：档案墙 ─────────────────────────

WALL_FRAMES = [
    "nikon-z-jellyfish", "leica-nyc-card", "fuji-mountain-blur", "nikon-marathon-corner",
    "leica-lake-caption", "fuji-redcar-banner", "nikon-concert-corner", "leica-storm-logo",
    "nikon-bike-z", "nikon-skyline-banner", "nikon-z-jellyfish", "fuji-mountain-blur",
]


def scene_archive(size_key: str, preview: bool):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = setup_render(size_key, preview)
    add_world_volume(0.0017, color=(0.5, 0.62, 0.82))

    cols, rows = 4, 3
    SX, SY = 4.85, 3.72
    random.seed(11)
    roots = []
    idx = 0
    for r in range(rows):
        for c in range(cols):
            name = f"Case{idx}"
            root = build_case(name, tex(WALL_FRAMES[idx % len(WALL_FRAMES)]), cy=2.05, emission=0.12)
            x = (c - (cols - 1) / 2) * SX + random.uniform(-0.05, 0.05)
            z = (r - (rows - 1) / 2) * SY + random.uniform(-0.04, 0.04)
            root.location = (x, z * 0.32, z)  # y 轻微前后错落
            root.rotation_euler = (0, 0, math.radians(random.uniform(-1.1, 1.1)))
            roots.append(root)
            idx += 1

    area_light("KeyCool", (-8.0, -20.0, 11.0), (0, 0, 0), 18.0, 6500, COOL_KEY)
    area_light("WarmAccent", (10.0, -16.0, 3.6), (0, 0, 0), 6.0, 1100, GOLD)
    # 顶部尼康红细带光（点睛，极弱）
    area_light("RedHint", (0, -16.0, 14.0), (0, 0, 0), 20.0, 420, NIKON_RED)

    focus_case = bpy.data.objects.get("Case5 print") or bpy.data.objects.get("Case5")
    if size_key == "16x9":
        add_camera(
            "Cam", (5.2, -31.5, 3.1), Vector((0, 0, 2.1)),
            lens=48, fstop=4.5, focus=focus_case
        )
    else:
        # 竖版：取中列 2×3
        add_camera(
            "Cam", (1.6, -22.5, 2.7), Vector((0.2, 0, 2.05)),
            lens=50, fstop=4.5, focus=focus_case
        )


# ───────────────────────── 场景 C：玻璃相框特写 ─────────────────────────

def scene_closeup(size_key: str, preview: bool):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = setup_render(size_key, preview)
    add_world_volume(0.002)

    case = build_case("Hero", tex("leica-nyc-card"), cy=2.0, emission=0.06)
    case.rotation_euler = (0, 0, math.radians(-7))
    case.location = (0.2, 0, 0)

    # 远处散景光斑
    random.seed(3)
    for i in range(6):
        r = random.uniform(0.18, 0.5)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(random.uniform(-7, 7), random.uniform(6, 10), random.uniform(0.5, 4.5)))
        b = bpy.context.object
        b.name = f"bokeh{i}"
        m = bpy.data.materials.new(f"bokeh{i}")
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Emission Strength"].default_value = random.uniform(6, 14)
        bsdf.inputs["Emission Color"].default_value = (0.95, 0.78, 0.55, 1)
        b.data.materials.append(m)
    bpy.ops.object.select_all(action="DESELECT")
    for o in scene.objects:
        if o.name.startswith("bokeh"):
            o.select_set(True)
    if bpy.context.selected_objects:
        bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
        bpy.ops.object.join()
        bpy.context.object.name = "Bokeh"

    area_light("SweepKey", (4.6, -2.6, 4.4), (0, 0, 0), 2.6, 260, WARM)
    area_light("CoolRim", (-5.2, 1.6, 3.2), (0, 0, 0), 3.0, 120, COOL_KEY)

    if size_key == "16x9":
        add_camera("Cam", (4.4, -9.8, 2.9), Vector((0.1, 0, 2.0)), lens=50, fstop=2.8,
                   focus=bpy.data.objects.get("Hero print"))
    elif size_key == "3x4":
        add_camera("Cam", (2.6, -8.2, 2.7), Vector((0.1, 0, 2.0)), lens=52, fstop=2.8,
                   focus=bpy.data.objects.get("Hero print"))
    else:
        add_camera("Cam", (1.4, -7.4, 2.6), Vector((0.1, 0, 2.0)), lens=50, fstop=2.8,
                   focus=bpy.data.objects.get("Hero print"))


SCENES = {"cinema": scene_cinema, "archive": scene_archive, "closeup": scene_closeup}


def main():
    global EXPOSURE_KEY
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--scene", required=True, choices=list(SCENES))
    parser.add_argument("--sizes", default="16x9,3x4,9x16")
    parser.add_argument("--preview", action="store_true")
    global EXPOSURE_KEY
    a = parser.parse_args(args)
    EXPOSURE_KEY = a.scene

    for size_key in a.sizes.split(","):
        SCENES[a.scene](size_key, a.preview)
        scene = bpy.context.scene
        scene.render.filepath = str(OUT_DIR / f"{a.scene}-{size_key}{'-preview' if a.preview else ''}.png")
        bpy.ops.render.render(write_still=True)
        print(f"rendered {scene.render.filepath}")


main()
