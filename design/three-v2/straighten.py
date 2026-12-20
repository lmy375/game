#!/usr/bin/env python3
"""把混元生成的「斜躺」武器 GLB 摆正：沿 3D 主轴（PCA）旋转到场景 +Y 竖直，可选翻转 180°。

用法: python3 straighten.py <raw job dir> [--flip]
输入 raw/<job>/file.glb（首次运行先备份为 file.orig.glb），原地写回摆正后的 file.glb。
混元 GLB 的节点带 +90° 绕 X 旋转，场景坐标 (x, y, z) = 网格 (x, -z, y)；
在场景坐标系里做 Rodriques 旋转（位置 + 法线），再写回网格坐标。
"""
import json
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import optimize  # noqa: E402


def read_accessor(js, binary, index):
    acc = js["accessors"][index]
    view = js["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", 12) or 12
    count = acc["count"]
    comps = {"VEC3": 3, "VEC2": 2, "SCALAR": 1}[acc["type"]]
    out = np.zeros((count, comps), dtype=np.float32)
    for i in range(count):
        out[i] = struct.unpack_from(f"<{comps}f", binary, start + i * stride)
    return acc, view, out


def scene_coords(p):
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1)


def mesh_coords(p):
    return np.stack([p[:, 0], p[:, 2], -p[:, 1]], axis=1)


def rotation_to_y(axis):
    """把单位向量 axis 转到 (0,1,0) 的最小旋转矩阵（Rodrigues）。"""
    a = axis / (np.linalg.norm(axis) or 1.0)
    t = np.array([0.0, 1.0, 0.0])
    c = float(np.dot(a, t))
    if c > 1 - 1e-6:
        return np.eye(3)
    if c < -1 + 1e-6:
        return np.diag([1.0, -1.0, -1.0])  # 绕 X 转 180°
    v = np.cross(a, t)
    s = np.linalg.norm(v)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]) / s
    angle = np.arctan2(s, c)
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * (k @ k)


def straighten(raw_dir, flip=False):
    src = os.path.join(raw_dir, "file.glb")
    bak = os.path.join(raw_dir, "file.orig.glb")
    if not os.path.exists(bak):
        with open(src, "rb") as f:
            data = f.read()
        with open(bak, "wb") as f:
            f.write(data)
    js, binary = optimize.read_glb(bak)
    prim = js["meshes"][0]["primitives"][0]
    pos_acc, pos_view, pos_mesh = read_accessor(js, binary, prim["attributes"]["POSITION"])
    nrm_acc, nrm_view, nrm_mesh = read_accessor(js, binary, prim["attributes"]["NORMAL"])
    scene = scene_coords(pos_mesh)
    mean = scene.mean(axis=0)
    _, _, vt = np.linalg.svd(scene - mean, full_matrices=False)
    axis = vt[0]
    if axis[1] < 0:
        axis = -axis  # 主轴指向上方
    R = rotation_to_y(axis)
    if flip:
        R = np.diag([1.0, -1.0, -1.0]) @ R
    pos_new = mesh_coords((scene @ R.T))
    nrm_new = mesh_coords((scene_coords(nrm_mesh) @ R.T))

    # 关键：两次写回共用同一个可变缓冲区，否则第二次会把第一次的位置改动丢掉。
    buf = bytearray(binary)

    def write_accessor(acc, view, arr):
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = view.get("byteStride", 12) or 12
        for i in range(arr.shape[0]):
            struct.pack_into("<3f", buf, start + i * stride, *(float(v) for v in arr[i]))

    write_accessor(pos_acc, pos_view, pos_new)
    write_accessor(nrm_acc, nrm_view, nrm_new)
    new_binary = bytes(buf)
    # 自检：写回后的实际顶点必须与旋转结果一致（避免 accessor 元数据与真实数据脱节）
    check_acc, check_view, check = read_accessor(js, new_binary, prim["attributes"]["POSITION"])
    assert np.allclose(check, pos_new, atol=1e-4), "position write-back mismatch" 
    for acc, arr in ((pos_acc, pos_new), (nrm_acc, nrm_new)):
        acc["min"] = [float(v) for v in arr.min(axis=0)]
        acc["max"] = [float(v) for v in arr.max(axis=0)]
    optimize.write_glb(src, js, new_binary)

    sc = scene_coords(pos_new)
    lo, hi = float(sc[:, 1].min()), float(sc[:, 1].max())
    span = hi - lo

    def spread(a, b):
        sel = sc[(sc[:, 1] >= a) & (sc[:, 1] <= b)]
        if len(sel) == 0:
            return 0.0
        return float(np.sqrt(((sel[:, 0] - sel[:, 0].mean()) ** 2 + (sel[:, 2] - sel[:, 2].mean()) ** 2).mean()))

    print(json.dumps({
        "axisTiltDeg": round(float(np.degrees(np.arccos(np.clip(abs(axis[1]), 0, 1)))), 1), "flip": flip,
        "height": round(span, 3), "widthX": round(float(np.ptp(sc[:, 0])), 3), "depthZ": round(float(np.ptp(sc[:, 2])), 3),
        "rmsRadiusBottom": round(spread(lo, lo + span * 0.14), 3),
        "rmsRadiusTop": round(spread(hi - span * 0.14, hi), 3),
        "center": [round(float(v), 3) for v in sc.mean(axis=0)],
    }))


if __name__ == "__main__":
    straighten(sys.argv[1], "--flip" in sys.argv[2:])
