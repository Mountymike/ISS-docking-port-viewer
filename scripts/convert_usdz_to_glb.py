#!/usr/bin/env python3
"""
Converts the uploaded NASA ISS USDZ archive into a 1:1 real-world meter scale
glTF 2.0 binary (`public/models/iss.glb`) using macOS `/usr/bin/usdcat` and Python 3.
"""

from __future__ import annotations

import json
import os
import re
import struct
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any

FLOAT3_RE = re.compile(r"\(([^()]+)\)")
NUM_RE = re.compile(r"-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?")
INT_RE = re.compile(r"-?\d+")


def parse_tuples(rhs: str) -> list[tuple[float, ...]]:
    start = rhs.find("[")
    end = rhs.rfind("]")
    if start == -1 or end == -1:
        return []
    inner = rhs[start + 1 : end]
    out: list[tuple[float, ...]] = []
    for m in FLOAT3_RE.finditer(inner):
        parts = m.group(1).split(",")
        out.append(tuple(float(p) for p in parts))
    return out


def parse_ints(rhs: str) -> list[int]:
    start = rhs.find("[")
    end = rhs.rfind("]")
    if start == -1 or end == -1:
        return []
    return [int(x) for x in INT_RE.findall(rhs[start + 1 : end])]


def parse_nums(rhs: str) -> list[float]:
    return [float(x) for x in NUM_RE.findall(rhs)]


def mat_mul_row(a: list[list[float]], b: list[list[float]]) -> list[list[float]]:
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def transform_pt(p: tuple[float, float, float], m: list[list[float]]) -> tuple[float, float, float]:
    return (
        p[0] * m[0][0] + p[1] * m[1][0] + p[2] * m[2][0] + m[3][0],
        p[0] * m[0][1] + p[1] * m[1][1] + p[2] * m[2][1] + m[3][1],
        p[0] * m[0][2] + p[1] * m[1][2] + p[2] * m[2][2] + m[3][2],
    )


def pad4(buf: bytearray) -> None:
    rem = len(buf) % 4
    if rem:
        buf.extend(b"\x00" * (4 - rem))


def convert_usdz_to_glb(usdz_path: Path, out_glb_path: Path) -> None:
    out_glb_path.parent.mkdir(parents=True, exist_ok=True)

    # 1. Extract embedded JPEGs from USDZ zip archive
    bin_buf = bytearray()
    buffer_views: list[dict[str, Any]] = []
    images: list[dict[str, Any]] = []
    textures: list[dict[str, Any]] = []
    tex_path_to_idx: dict[str, int] = {}

    with zipfile.ZipFile(usdz_path, "r") as zf:
        for name in sorted(zf.namelist()):
            lower = name.lower()
            if lower.endswith(".jpg") or lower.endswith(".jpeg") or lower.endswith(".png"):
                data = zf.read(name)
                pad4(bin_buf)
                offset = len(bin_buf)
                bin_buf.extend(data)
                bv_idx = len(buffer_views)
                buffer_views.append(
                    {
                        "buffer": 0,
                        "byteOffset": offset,
                        "byteLength": len(data),
                    }
                )
                img_idx = len(images)
                mime = "image/png" if lower.endswith(".png") else "image/jpeg"
                images.append(
                    {
                        "name": name,
                        "bufferView": bv_idx,
                        "mimeType": mime,
                    }
                )
                tex_idx = len(textures)
                textures.append({"sampler": 0, "source": img_idx})
                tex_path_to_idx[name] = tex_idx

    # 2. Stream ASCII USDA from /usr/bin/usdcat
    proc = subprocess.Popen(
        ["/usr/bin/usdcat", str(usdz_path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    assert proc.stdout is not None

    materials_raw: dict[str, dict[str, Any]] = {}
    gltf_nodes: list[dict[str, Any]] = []
    gltf_meshes: list[dict[str, Any]] = []
    accessors: list[dict[str, Any]] = []

    I_MAT = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]

    scope_stack: list[tuple[str, str]] = []
    cur_mat: str | None = None
    cur_shader: str | None = None

    # Scene graph stack for Meshes -> _root -> ...
    # Each entry: (kind, name, node_idx_or_None, world_mat)
    node_stack: list[tuple[str, str, int | None, list[list[float]]]] = []
    cur_mesh_data: dict[str, Any] | None = None
    in_meshes = False
    in_root = False

    root_node_idx: int | None = None
    total_triangles = 0
    gmin = [1e9, 1e9, 1e9]
    gmax = [-1e9, -1e9, -1e9]
    zvezda_aft_pts: list[tuple[float, float, float]] = []

    def add_accessor(
        raw_bytes: bytes,
        target: int,
        component_type: int,
        count: int,
        acc_type: str,
        bounds: tuple[list[float], list[float]] | None = None,
    ) -> int:
        pad4(bin_buf)
        offset = len(bin_buf)
        bin_buf.extend(raw_bytes)
        bv_idx = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": offset,
                "byteLength": len(raw_bytes),
                "target": target,
            }
        )
        acc: dict[str, Any] = {
            "bufferView": bv_idx,
            "byteOffset": 0,
            "componentType": component_type,
            "count": count,
            "type": acc_type,
        }
        if bounds is not None:
            acc["min"] = bounds[0]
            acc["max"] = bounds[1]
        acc_idx = len(accessors)
        accessors.append(acc)
        return acc_idx

    mat_name_to_idx: dict[str, int] = {}

    def finalize_materials() -> list[dict[str, Any]]:
        out_mats: list[dict[str, Any]] = []
        for idx, (mname, info) in enumerate(materials_raw.items()):
            mat_name_to_idx[mname] = idx
            pbr: dict[str, Any] = {
                "metallicFactor": info.get("metallic", 0.0),
                "roughnessFactor": info.get("roughness", 0.5),
            }
            if "base_tex" in info and info["base_tex"] in tex_path_to_idx:
                pbr["baseColorTexture"] = {"index": tex_path_to_idx[info["base_tex"]]}
                pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
            elif "diffuse" in info:
                r, g, b = info["diffuse"]
                pbr["baseColorFactor"] = [r, g, b, 1.0]

            gmat: dict[str, Any] = {
                "name": mname,
                "pbrMetallicRoughness": pbr,
                "doubleSided": True,
            }
            if "emissive" in info and any(v > 0.0 for v in info["emissive"]):
                gmat["emissiveFactor"] = list(info["emissive"])
            if "norm_tex" in info and info["norm_tex"] in tex_path_to_idx:
                gmat["normalTexture"] = {"index": tex_path_to_idx[info["norm_tex"]]}
            out_mats.append(gmat)
        return out_mats

    gltf_materials: list[dict[str, Any]] = []
    materials_finalized = False

    # Multiline attribute continuation handling
    pending_line = ""
    in_parens = False

    for raw_line in proc.stdout:
        s = raw_line.strip()
        if not s or s.startswith("#"):
            continue

        # Join multi-line primvar blocks like texCoord2f[] primvars:st0 = [...] ( \n interpolation = "varying" \n )
        if in_parens:
            if s == ")":
                in_parens = False
            continue

        if s.endswith("(") and "=" in s and not s.startswith("def "):
            # e.g. texCoord2f[] primvars:st0 = [...] (
            s = s[:-1].strip()
            in_parens = True

        # Track top-level Scope/Material/Shader before Meshes
        if not in_meshes:
            if s.startswith("def Scope "):
                sname = s.split('"')[1]
                scope_stack.append(("Scope", sname))
                continue
            if s.startswith("def Material "):
                mname = s.split('"')[1]
                scope_stack.append(("Material", mname))
                cur_mat = mname
                materials_raw[mname] = {}
                continue
            if s.startswith("def Shader "):
                shname = s.split('"')[1]
                scope_stack.append(("Shader", shname))
                cur_shader = shname
                continue
            if s.startswith("def Xform ") and '"Meshes"' in s:
                in_meshes = True
                if not materials_finalized:
                    gltf_materials = finalize_materials()
                    materials_finalized = True
                node_stack.append(("Xform", "Meshes", None, I_MAT))
                continue
            if s == "{":
                continue
            if s == "}":
                if scope_stack:
                    kind, _ = scope_stack.pop()
                    if kind == "Shader":
                        cur_shader = None
                    elif kind == "Material":
                        cur_mat = None
                continue

            if cur_mat and cur_shader == "pbr_shader":
                if s.startswith("color3f inputs:diffuseColor ="):
                    materials_raw[cur_mat]["diffuse"] = parse_nums(s.split("=", 1)[1])[:3]
                elif s.startswith("color3f inputs:emissiveColor ="):
                    materials_raw[cur_mat]["emissive"] = parse_nums(s.split("=", 1)[1])[:3]
                elif s.startswith("float inputs:metallic ="):
                    materials_raw[cur_mat]["metallic"] = float(s.split("=", 1)[1])
                elif s.startswith("float inputs:roughness ="):
                    materials_raw[cur_mat]["roughness"] = float(s.split("=", 1)[1])
            elif cur_mat and cur_shader in ("tex_base", "tex_normal"):
                if s.startswith("asset inputs:file ="):
                    m = re.search(r"@([^@]+)@", s)
                    if m:
                        key = "base_tex" if cur_shader == "tex_base" else "norm_tex"
                        materials_raw[cur_mat][key] = m.group(1)
            continue

        # Inside Meshes
        if s == "{":
            continue

        if s.startswith("def Xform "):
            xname = s.split('"')[1]
            parent_idx = node_stack[-1][2]
            parent_mat = node_stack[-1][3]
            if xname == "_root":
                in_root = True
            if in_root:
                new_idx = len(gltf_nodes)
                gltf_nodes.append({"name": xname, "children": []})
                if parent_idx is not None:
                    gltf_nodes[parent_idx].setdefault("children", []).append(new_idx)
                else:
                    root_node_idx = new_idx
                node_stack.append(("Xform", xname, new_idx, parent_mat))
            else:
                node_stack.append(("Xform", xname, None, parent_mat))
            continue

        if s.startswith("def Mesh "):
            mname = s.split('"')[1]
            parent_idx = node_stack[-1][2]
            parent_mat = node_stack[-1][3]
            new_idx = len(gltf_nodes)
            gltf_nodes.append({"name": mname})
            if parent_idx is not None:
                gltf_nodes[parent_idx].setdefault("children", []).append(new_idx)
            node_stack.append(("Mesh", mname, new_idx, parent_mat))
            cur_mesh_data = {
                "node_idx": new_idx,
                "name": mname,
                "parent_xform": node_stack[-2][1],
                "world_mat": parent_mat,
                "indices": [],
                "points": [],
                "normals": [],
                "uvs": [],
                "material": None,
            }
            continue

        if s == "}":
            kind, xname, nidx, _ = node_stack.pop()
            if kind == "Mesh" and cur_mesh_data is not None:
                pts = cur_mesh_data["points"]
                norms = cur_mesh_data["normals"]
                uvs = cur_mesh_data["uvs"]
                idxs = cur_mesh_data["indices"]
                wmat = cur_mesh_data["world_mat"]

                if pts and idxs:
                    # Update global bbox and inspect Zvezda aft ring points
                    pmin = [1e9, 1e9, 1e9]
                    pmax = [-1e9, -1e9, -1e9]
                    is_zvezda = "Zvezda" in cur_mesh_data["parent_xform"]

                    pos_bytes = bytearray()
                    for p in pts:
                        x, y, z = p
                        if x < pmin[0]: pmin[0] = x
                        if y < pmin[1]: pmin[1] = y
                        if z < pmin[2]: pmin[2] = z
                        if x > pmax[0]: pmax[0] = x
                        if y > pmax[1]: pmax[1] = y
                        if z > pmax[2]: pmax[2] = z
                        pos_bytes.extend(struct.pack("<fff", x, y, z))

                        wx, wy, wz = transform_pt((x, y, z), wmat)
                        if wx < gmin[0]: gmin[0] = wx
                        if wy < gmin[1]: gmin[1] = wy
                        if wz < gmin[2]: gmin[2] = wz
                        if wx > gmax[0]: gmax[0] = wx
                        if wy > gmax[1]: gmax[1] = wy
                        if wz > gmax[2]: gmax[2] = wz
                        if is_zvezda and wz < -32.6:
                            zvezda_aft_pts.append((wx, wy, wz))

                    pos_acc = add_accessor(
                        bytes(pos_bytes), 34962, 5126, len(pts), "VEC3", (pmin, pmax)
                    )
                    attrs: dict[str, int] = {"POSITION": pos_acc}

                    if len(norms) == len(pts):
                        norm_bytes = bytearray()
                        for nx, ny, nz in norms:
                            norm_bytes.extend(struct.pack("<fff", nx, ny, nz))
                        attrs["NORMAL"] = add_accessor(
                            bytes(norm_bytes), 34962, 5126, len(norms), "VEC3"
                        )

                    if len(uvs) == len(pts):
                        uv_bytes = bytearray()
                        for u, v in uvs:
                            uv_bytes.extend(struct.pack("<ff", u, 1.0 - v))
                        attrs["TEXCOORD_0"] = add_accessor(
                            bytes(uv_bytes), 34962, 5126, len(uvs), "VEC2"
                        )

                    max_idx = max(idxs)
                    if max_idx < 65535:
                        idx_bytes = struct.pack(f"<{len(idxs)}H", *idxs)
                        idx_acc = add_accessor(bytes(idx_bytes), 34963, 5123, len(idxs), "SCALAR")
                    else:
                        idx_bytes = struct.pack(f"<{len(idxs)}I", *idxs)
                        idx_acc = add_accessor(bytes(idx_bytes), 34963, 5125, len(idxs), "SCALAR")

                    total_triangles += len(idxs) // 3
                    prim: dict[str, Any] = {
                        "attributes": attrs,
                        "indices": idx_acc,
                        "mode": 4,
                    }
                    mat_name = cur_mesh_data["material"]
                    if mat_name and mat_name in mat_name_to_idx:
                        prim["material"] = mat_name_to_idx[mat_name]

                    mesh_idx = len(gltf_meshes)
                    gltf_meshes.append({"name": cur_mesh_data["name"], "primitives": [prim]})
                    gltf_nodes[cur_mesh_data["node_idx"]]["mesh"] = mesh_idx

                cur_mesh_data = None
            elif xname == "_root":
                in_root = False
            elif xname == "Meshes":
                in_meshes = False
            continue

        # Node transform (ignore scale on Meshes so _root stays exact 1:1 meters)
        if in_root and s.startswith("matrix4d xformOp:transform ="):
            nums = parse_nums(s.split("=", 1)[1])
            if len(nums) == 16:
                cur_kind, cur_name, cur_nidx, _ = node_stack[-1]
                local_m = [nums[0:4], nums[4:8], nums[8:12], nums[12:16]]
                parent_m = node_stack[-2][3] if len(node_stack) >= 2 else I_MAT
                node_stack[-1] = (cur_kind, cur_name, cur_nidx, mat_mul_row(local_m, parent_m))
                if cur_nidx is not None and nums != [
                    1, 0, 0, 0,
                    0, 1, 0, 0,
                    0, 0, 1, 0,
                    0, 0, 0, 1,
                ]:
                    gltf_nodes[cur_nidx]["matrix"] = nums
            continue

        if cur_mesh_data is not None:
            if s.startswith("int[] faceVertexIndices ="):
                cur_mesh_data["indices"] = parse_ints(s.split("=", 1)[1])
            elif s.startswith("point3f[] points ="):
                cur_mesh_data["points"] = parse_tuples(s.split("=", 1)[1])
            elif s.startswith("normal3f[] normals ="):
                cur_mesh_data["normals"] = parse_tuples(s.split("=", 1)[1])
            elif s.startswith("texCoord2f[] primvars:st0 ="):
                cur_mesh_data["uvs"] = parse_tuples(s.split("=", 1)[1])
            elif s.startswith("rel material:binding ="):
                m = re.search(r"</Materials/([^>]+)>", s)
                if m:
                    cur_mesh_data["material"] = m.group(1)

    rc = proc.wait()
    if rc != 0:
        err = proc.stderr.read() if proc.stderr else ""
        raise RuntimeError(f"usdcat failed ({rc}): {err}")

    pad4(bin_buf)

    # Clean empty children arrays on nodes
    for node in gltf_nodes:
        if "children" in node and not node["children"]:
            del node["children"]

    gltf_doc: dict[str, Any] = {
        "asset": {
            "version": "2.0",
            "generator": "iss-docking-port-viewer convert_usdz_to_glb.py",
        },
        "scene": 0,
        "scenes": [{"name": "ISS", "nodes": [root_node_idx] if root_node_idx is not None else []}],
        "nodes": gltf_nodes,
        "meshes": gltf_meshes,
        "materials": gltf_materials,
        "textures": textures,
        "images": images,
        "samplers": [
            {
                "magFilter": 9729,
                "minFilter": 9987,
                "wrapS": 10497,
                "wrapT": 10497,
            }
        ],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }

    json_bytes = bytearray(json.dumps(gltf_doc, separators=(",", ":")).encode("utf-8"))
    while len(json_bytes) % 4 != 0:
        json_bytes.extend(b" ")

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    with open(out_glb_path, "wb") as f:
        # GLB Header: magic ('glTF'), version (2), total length
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        # JSON chunk
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        # BIN chunk
        f.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        f.write(bin_buf)

    size_mb = out_glb_path.stat().st_size / (1024 * 1024)
    print(f"Wrote {out_glb_path} ({size_mb:.2f} MB)")
    print(
        f"Nodes: {len(gltf_nodes)}, Meshes: {len(gltf_meshes)}, "
        f"Triangles: {total_triangles}, Materials: {len(gltf_materials)}, "
        f"Textures: {len(textures)}"
    )
    print(f"BBox min: {[round(v, 3) for v in gmin]} max: {[round(v, 3) for v in gmax]}")
    if zvezda_aft_pts:
        cx = sum(p[0] for p in zvezda_aft_pts) / len(zvezda_aft_pts)
        cy = sum(p[1] for p in zvezda_aft_pts) / len(zvezda_aft_pts)
        min_z = min(p[2] for p in zvezda_aft_pts)
        max_z = max(p[2] for p in zvezda_aft_pts)
        print(
            f"Zvezda aft ring (z < -32.6, {len(zvezda_aft_pts)} verts): "
            f"center=({cx:.4f}, {cy:.4f}), z=[{min_z:.4f}, {max_z:.4f}]"
        )


if __name__ == "__main__":
    src = Path(
        sys.argv[1]
        if len(sys.argv) > 1
        else "/Users/admin/.gemini/antigravity/brain/55529737-e72d-4ad7-bb5e-556ddf731225/.user_uploaded/media_1795820345528_4b7376e8.usdz"
    )
    dst = Path(
        sys.argv[2]
        if len(sys.argv) > 2
        else os.path.join(os.path.dirname(os.path.dirname(__file__)), "public/models/iss.glb")
    )
    convert_usdz_to_glb(src, dst)
