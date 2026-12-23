# Puts a re-modelled soldier mesh into an existing soldier .glb, keeping
# that .glb's rig and clips byte for byte. Used by
# bake-popup-marine-void-legion-model.py, which adds its kit to a checked-in
# soldier in Blender but must not re-export that soldier's clips: a Blender
# round trip of already-baked actions is where every silent clip bug in the
# other bakes came from (see bake-popup-marine-titan-model.py), and the clips
# here are already right.
#
#   base      the checked-in soldier: nodes, skin, inverse bind matrices and
#             animations are copied from it unchanged (only the clips named
#             in `keep_clips` are kept)
#   mesh_glb  a Blender export of the same armature, unmoved, with the new
#             mesh skinned to it; its vertex data replaces the base mesh's
#             one primitive, joints re-indexed from its skin to the base's by
#             bone name
#
# The output's binary chunk is rebuilt from only what the result references,
# so the base's dropped mesh data and unreferenced tracks are not carried.
# Needs only numpy.
import json
import struct

import numpy as np

COMPONENT_DTYPE = {5120: "<i1", 5121: "<u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
TYPE_WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def load_glb(path):
    data = open(path, "rb").read()
    json_len = struct.unpack("<I", data[12:16])[0]
    doc = json.loads(data[20:20 + json_len])
    bin_off = 20 + json_len + 8
    return doc, data[bin_off:]


def read_accessor(doc, binary, index):
    acc = doc["accessors"][index]
    view = doc["bufferViews"][acc["bufferView"]]
    dtype = np.dtype(COMPONENT_DTYPE[acc["componentType"]])
    width = TYPE_WIDTH[acc["type"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", dtype.itemsize * width)
    rows = [np.frombuffer(binary, dtype, width, start + i * stride) for i in range(acc["count"])] if stride != dtype.itemsize * width else None
    if rows is not None:
        return np.array(rows), acc
    return np.frombuffer(binary, dtype, acc["count"] * width, start).reshape(acc["count"], width).copy(), acc


class Writer:
    def __init__(self):
        self.blob = bytearray()
        self.views = []
        self.accessors = []

    def add(self, values, template, target=None):
        """Appends `values` as a new accessor shaped like `template` (an
        accessor dict whose componentType/type/normalized are kept)."""
        raw = np.ascontiguousarray(values, dtype=COMPONENT_DTYPE[template["componentType"]]).tobytes()
        self.blob += b"\0" * (-len(self.blob) % 4)
        view = {"buffer": 0, "byteOffset": len(self.blob), "byteLength": len(raw)}
        if target is not None:
            view["target"] = target
        self.blob += raw
        self.views.append(view)
        accessor = {k: template[k] for k in ("componentType", "type", "normalized") if k in template}
        accessor.update({"bufferView": len(self.views) - 1, "count": int(len(values))})
        if template["type"] == "VEC3" and template["componentType"] == 5126 or "min" in template:
            accessor["min"] = np.asarray(values).min(axis=0).astype(float).tolist()
            accessor["max"] = np.asarray(values).max(axis=0).astype(float).tolist()
        self.accessors.append(accessor)
        return len(self.accessors) - 1


def splice(base_path, mesh_path, out_path, keep_clips):
    base, base_bin = load_glb(base_path)
    new, new_bin = load_glb(mesh_path)
    joint_names = lambda doc: [doc["nodes"][j]["name"] for j in doc["skins"][0]["joints"]]
    base_joints = joint_names(base)
    remap = np.array([base_joints.index(name) for name in joint_names(new)])
    writer = Writer()
    copied = {}

    def copy(index):
        if index not in copied:
            values, acc = read_accessor(base, base_bin, index)
            copied[index] = writer.add(values, acc)
        return copied[index]

    new_prims = new["meshes"][0]["primitives"]
    if len(new_prims) != 1:
        raise SystemExit(f"expected one primitive in {mesh_path}, got {len(new_prims)}")
    prim = new_prims[0]
    attributes = {}
    for name, index in prim["attributes"].items():
        if name.startswith("TEXCOORD"):
            continue
        values, acc = read_accessor(new, new_bin, index)
        if name.startswith("JOINTS"):
            values = remap[values]
        attributes[name] = writer.add(values, acc, target=34962)
    indices, acc = read_accessor(new, new_bin, prim["indices"])
    out_prim = {"attributes": attributes, "indices": writer.add(indices.reshape(-1), acc, target=34963), "mode": prim.get("mode", 4)}

    doc = {k: v for k, v in base.items() if k not in ("accessors", "bufferViews", "buffers", "animations", "meshes", "materials")}
    doc["meshes"] = [{"name": base["meshes"][0].get("name", "char1"), "primitives": [out_prim]}]
    doc["skins"] = [dict(skin) for skin in base["skins"]]
    for skin in doc["skins"]:
        if "inverseBindMatrices" in skin:
            skin["inverseBindMatrices"] = copy(skin["inverseBindMatrices"])
    animations = []
    for anim in base.get("animations", []):
        if anim["name"] not in keep_clips:
            continue
        samplers = [dict(s, input=copy(s["input"]), output=copy(s["output"])) for s in anim["samplers"]]
        animations.append({"name": anim["name"], "channels": anim["channels"], "samplers": samplers})
    missing = set(keep_clips) - {a["name"] for a in animations}
    if missing:
        raise SystemExit(f"base {base_path} lacks clips {sorted(missing)}")
    doc["animations"] = animations
    doc["accessors"] = writer.accessors
    doc["bufferViews"] = writer.views
    writer.blob += b"\0" * (-len(writer.blob) % 4)
    doc["buffers"] = [{"byteLength": len(writer.blob)}]
    doc["asset"] = dict(base["asset"], generator="splice_marine_mesh.py")
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(writer.blob)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        f.write(struct.pack("<II", len(writer.blob), 0x004E4942) + bytes(writer.blob))
    base_pos = read_accessor(base, base_bin, base["meshes"][0]["primitives"][0]["attributes"]["POSITION"])[0]
    new_pos = read_accessor(new, new_bin, prim["attributes"]["POSITION"])[0]
    print(f"spliced {len(new_pos)} verts (base had {len(base_pos)}); base bbox {base_pos.min(0).round(2)} {base_pos.max(0).round(2)}, new {new_pos.min(0).round(2)} {new_pos.max(0).round(2)}")
    print(f"wrote {out_path}: {total} bytes, clips {[a['name'] for a in animations]}")
