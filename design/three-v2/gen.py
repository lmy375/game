#!/usr/bin/env python3
"""Submit / poll Hunyuan 3D jobs for the 3D v2 presentation layer.

Usage:
  python3 gen.py submit [ids...] --token <ck_t_...>
  python3 gen.py poll   [ids...] --token <ck_t_...>
  python3 gen.py list
"""
import argparse
import base64
import json
import os
import ssl
import subprocess
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = "/Applications/WorkBuddy.app/Contents/Resources/app.asar.unpacked/resources/plugins/workbuddy-builtin/skills/buddy-multimodal-generation/scripts/buddy-multimodal-generation.py"
GEN_CLIENT = os.path.join(HERE, "gen_client.py")
PY = os.path.join(HERE, ".venv", "bin", "python")
RAW = os.path.join(HERE, "raw")
JOBS_DIR = os.path.join(RAW, "jobs")
os.makedirs(JOBS_DIR, exist_ok=True)

T_POSE = "chibi anime game character, full body, T-pose"

JOBS = {
    # ---- protagonist bodies: T-pose, higher face count, PBR ----
    "swordsman": dict(kind="image", image="concept/swordsman.jpg", model="3.1", face=80000, pbr=True,
        prompt="Chibi boy swordsman in a strict T-pose, long black hair in a high ponytail with blue-gold hair crown, white and pale-blue hanfu robe with gold trim, wide sleeves, white boots, empty hands, game character model"),
    "ice_mage": dict(kind="image", image="concept/ice_mage.jpg", model="3.1", face=80000, pbr=True,
        prompt="Chibi girl ice mage in a strict T-pose, long silver-white hair with ice crystal ornament, pale-blue and white crystal gown with snowflake motifs, flowing translucent sleeves, white-blue boots, empty hands, game character model"),
    "fire_mage": dict(kind="image", image="concept/fire_mage.jpg", model="3.1", face=64000, pbr=True,
        prompt="Chibi boy fire mage in a strict T-pose, spiky crimson-red hair, ornate crimson and gold flame-patterned long coat with high collar, dark inner tunic, brown boots, empty hands, game character model"),
    "wind_mage": dict(kind="image", image="concept/wind_mage.jpg", model="3.1", face=64000, pbr=True,
        prompt="Chibi boy wind mage in a strict T-pose, dark teal spiky hair, teal-green robe with gold trim, teal scarf, white sash, baggy white trousers, teal boots, empty hands, game character model"),
    "lancer": dict(kind="image", image="concept/lancer.jpg", model="3.1", face=64000, pbr=True,
        prompt="Chibi boy lancer knight in a strict T-pose, spiky royal-blue hair, polished blue and silver plate armor with gold trim, layered pauldrons, blue scarf, armored boots, empty hands, game character model"),
    # ---- enemy bodies: T-pose, lower face count ----
    "enemy_soldier": dict(kind="image", image="concept/enemy_soldier.jpg", model="3.1", face=24000, pbr=True,
        prompt="Chibi enemy foot soldier in a strict T-pose, dark iron full-face helmet with narrow eye slit and red eyes, gunmetal plate armor, crimson scarf and tabard, armored boots, empty hands, game character model"),
    "enemy_heavy": dict(kind="image", image="concept/enemy_heavy.jpg", model="3.1", face=32000, pbr=True,
        prompt="Chibi bulky enemy heavy juggernaut in a strict T-pose, massive blackened-iron horned helmet with glowing red eye slits, huge spiked pauldrons, thick dark steel armor, dark-red tabard, heavy armored legs, empty hands, game character model"),
    "enemy_archer": dict(kind="image", image="concept/enemy_archer.jpg", model="3.1", face=20000, pbr=True,
        prompt="Chibi enemy archer ranger in a strict T-pose, short silver-grey hair, deep forest-green hooded cloak and green ranger tunic with gold trim, leather belts, brown gloves and boots, empty hands, game character model"),
    # ---- 最终 Boss（第 10 关「决战统帅」的统帅，64k 档，概念图 ImageGen 派生）----
    "enemy_general": dict(kind="image", image="concept/enemy_general.jpg", model="3.1", face=64000, pbr=True,
        prompt="Chibi enemy warlord commander in a strict T-pose, blackened steel plate armor with ornate burnished gold trim and coiled dragon motifs, tall horned crown helmet with golden crest and glowing amber-red eye slits, large layered gold-edged spiked pauldrons, crimson waist sash and long tattered black tabard with gold embroidery, heavy armored gauntlets and boots, empty hands, game character model"),
    # ---- weapons: separate models, moderate face count ----
    "sword_hero": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single elegant xianxia hero longsword, slender straight silver blade with a pale cyan glowing edge, ornate gold and white-jade crossguard shaped like cloud scrolls, blue gem pommel, sword displayed upright and isolated, game weapon asset, no hands, no person, plain background"),
    "staff_fire": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ornate fire mage staff, dark wooden shaft with gold fittings, spiral gold head cradling a faceted glowing red-orange flame crystal, small golden flame ornaments, staff displayed upright and isolated, game weapon asset, no hands, no person, plain background"),
    "staff_wind": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ornate wind mage staff, golden wood shaft, curved crescent gold head holding a glowing emerald-teal spiral gem with small jade leaves, staff displayed upright and isolated, game weapon asset, no hands, no person, plain background"),
    "staff_ice": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ornate ice mage staff, slender silver-white shaft, head shaped like a snowflake with a glowing pale-blue ice crystal cluster and silver filigree, staff displayed upright and isolated, game weapon asset, no hands, no person, plain background"),
    "spear_lancer": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single elegant knight spear lance, long dark-blue shaft with silver and gold fittings, large leaf-shaped gleaming silver spearhead with blue crystal inlay, small blue tassel below the head, displayed diagonally upright and isolated, game weapon asset, no hands, no person, plain background"),
    "sword_enemy": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single menacing dark iron broadsword, wide notched blackened steel blade with jagged edges, bronze crossguard, dark red leather wrapped grip, displayed upright and isolated, game weapon asset, no hands, no person, plain background"),
    "mace_heavy": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single brutal heavy spiked morning star mace, long dark iron shaft with leather grip, massive blackened steel spiked ball head with bronze bands, displayed upright and isolated, game weapon asset, no hands, no person, plain background"),
    "bow_archer": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single elegant ranger recurve longbow, carved golden-brown wood with green wrapped grip and brass tip ornaments, bowstring, bow displayed upright and isolated, game weapon asset, no hands, no person, plain background"),
    # ---- separated clothing / gear: rigged onto dedicated bones ----
    "cape_lancer": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single flowing royal-blue knight cape with golden clasp brooch and gold embroidered hem, hanging naturally from the shoulders down the back, front view, isolated garment asset, no person, no body, plain background"),
    "cape_fire": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single crimson-red shoulder cape with flame patterns in gold embroidery and a high gold-trimmed collar, hanging from the shoulders, front view, isolated garment asset, no person, no body, plain background"),
    "ice_wings": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A symmetrical back ornament of six floating translucent pale-blue ice crystal shards arranged like wings, silver filigree frame, magical ice relic, front view, isolated accessory asset, plain background"),
    "shield_heavy": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single large dark iron kite shield with spiked bronze rim and an embossed crimson demonic crest on the front, battered heavy metal, front view, isolated shield asset, plain background"),
    "quiver_archer": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single brown leather quiver filled with green-feathered arrows with steel tips, leather strap and gold buckle, ranger equipment, upright, isolated accessory asset, plain background"),
    # ---- low-poly props ----
    "crate": dict(kind="text", model="3.0", gen="LowPoly", face=10000,
        prompt="A single stylized wooden supply crate with dark iron bands and corner brackets, hand-painted fantasy game prop, centered, facing forward, clean plain background"),
    "wall_block": dict(kind="text", model="3.0", gen="LowPoly", face=10000,
        prompt="A single square weathered stone fortress wall block with grey brick masonry and crenellated battlements on top, hand-painted stylized fantasy game prop, centered, facing forward, clean plain background"),
    # ---- 3D backdrop landmarks (level_001 scorched frontier) ----
    "scenery_stele": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ancient rune-carved stone stele monolith standing upright, tall weathered dark-grey granite slab with a large circular carved rune emblem near its top and eroded rune bands down the face, deep cracks, chipped edges, scorched soot marks, half-buried in a small jagged pile of broken rocks and rubble at its base, dark fantasy battlefield landmark prop, centered, facing forward, plain background"),
    "scenery_banner": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single tattered crimson-red war banner hanging from a leaning iron spear pole planted in a pile of scorched rubble and jagged rocks, torn ragged cloth strips with a faded gold emblem, burnt frayed edges, crooked crossbar, dark fantasy battlefield standard, standing upright, isolated game environment prop, centered, plain background"),
    # ---- 3D backdrop landmarks for levels 002-006 ----
    "prayer_pole": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single tall weathered wooden prayer flag pole planted in a base of mossy rocks, colorful faded prayer flags in yellow red blue and white streaming from cords and a wooden crossbar, tattered cloth strips fluttering in the wind, ancient mountain shrine offering pole, standing upright, isolated dark fantasy environment prop, centered, plain background"),
    "brazier_pillar": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ancient stone fire brazier pillar, sturdy carved granite pedestal with a wide round iron fire bowl on top, stylized orange flames and glowing embers burning inside the bowl, weathered cracks and bronze bands, scorch marks, dark fantasy battlefield torch beacon, centered, upright, isolated environment prop, plain background"),
    "gate_tower": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ancient Chinese fortress gate tower, square weathered grey stone watchtower with crenellated battlements, an arched dark wooden gate at the base, upturned tiled pavilion roof on top, tattered crimson banners hanging on the masonry walls, moss and battle scars, dark fantasy fortress landmark, centered, facing forward, plain background"),
    "ice_obelisk": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ancient rune-carved stone pillar frozen in thick blue ice, tall broken dark stone obelisk wrapped in jagged translucent ice crystals and icicles, snow dusting, faint pale cyan frost runes carved on the stone, frozen wasteland ruin, standing upright, isolated dark fantasy environment prop, plain background"),
    "war_tent": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single weathered military war tent of tan canvas, peaked ridge roof stretched over dark wooden poles with rope guy lines, tattered dark red pennant on the center pole, open entrance flap with warm lantern glow inside, a couple of wooden supply crates beside it, dark fantasy battlefield encampment prop, centered, isolated, plain background"),
    # ---- 3D backdrop landmarks for levels 007-010 ----
    "spike_barricade": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single brutal wooden spike barricade of sharpened dark timber stakes lashed with heavy iron chains and coarse rope netting, jagged blackened iron-tipped spears angled outward, a torn crimson cloth strip caught on the spikes, stuck in a small pile of reddish canyon rocks, crude dark fantasy battlefield roadblock prop, centered, isolated, plain background"),
    "castle_gate": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single massive ancient Chinese fortress gatehouse, heavy dark wooden double doors studded with iron and reinforced by an iron portcullis grid, flanked by thick battered grey stone walls with crenellated battlements and carved arch stonework, tattered crimson banners and round bronze-studded shields hanging on the walls, scorch marks and battle scars, dark fantasy castle gate landmark, centered, facing forward, plain background"),
    "pavilion": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single elegant ancient Chinese two-tiered pavilion tower, dark aged timber columns and red lacquered beams, sweeping upturned blue-grey tiled roofs with ornate ridge ornaments and golden finials, carved wooden railings and warm glowing paper windows, weathered stone base platform with short steps, dark fantasy inner city landmark building, centered, facing forward, plain background"),
    "throne": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single menacing warlord throne of blackened jagged iron and dark crimson stone, tall spiked high back with horn-like blades and a glowing ember-red demonic emblem, heavy blocky armrests, dark red tattered cloth on the seat, sharp iron spikes rising around a stepped dark stone dais, dark fantasy command hall centerpiece, centered, facing forward, plain background"),
    "lantern_post": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ornate ancient Chinese palace lantern post, tall dark bronze and black lacquered wooden pillar on a carved stone pedestal base, elegant curved bracket holding a large hexagonal red-and-gold silk palace lantern glowing warm amber from within, small red tassel hanging below, decorative cloud carvings, dark fantasy inner city street lamp, standing upright, centered, isolated, plain background"),
    # ---- 3D board terrain props (12-25): trap tile / fire tile base / obstacle variant ----
    "prop_trap": dict(kind="text", model="3.0", gen="LowPoly", face=10000,
        prompt="A single circular ancient iron floor spike trap lying flat on the ground, heavy rusted iron ring rim with a circle of jagged upward iron spikes surrounding a glowing violet rune stone at the center, scratched dark metal plates, dark fantasy dungeon trap game prop, centered, plain background"),
    "prop_pyre": dict(kind="text", model="3.0", gen="LowPoly", face=10000,
        prompt="A single small burned-out campfire pyre on the ground, a low ring of soot-blackened stones holding criss-crossed charred black logs, glowing orange embers and red cracks between the coals, scattered ash, no flames, extinguished bonfire, dark fantasy battlefield game prop, centered, plain background"),
    "prop_boulder": dict(kind="text", model="3.0", gen="LowPoly", face=10000,
        prompt="A single large jagged weathered stone boulder, cracked grey granite rock with rough chipped faces, one broken carved corner and patches of dark moss, heavy battlefield obstacle game prop, centered, plain background"),
    # ---- 3D backdrop landmarks (12-26): 断桥重做（L3）+ 第 4/5 关主景 + 枯树 / 雪松 ----
    "scenery_frost_guardian": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single colossal ancient guardian statue frozen in solid ice, a kneeling armored warrior carved from dark stone encased in jagged translucent blue ice crystals and icicles, snow on its shoulders, cracked stone pedestal, glowing pale cyan runes on the armor, dark fantasy frozen pass landmark, centered, facing forward, plain background"),
    "scenery_war_drum": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single massive ancient Chinese war drum on a heavy dark wooden frame, huge crimson lacquered drum body with brass studs, weathered drumhead painted with a golden war emblem, bronze ring handles, two tattered red tassels hanging, on a low carved stone platform, dark fantasy battlefield command drum landmark, centered, facing forward, plain background"),
    "scenery_dead_tree": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single gnarled dead tree with twisted bare dark weathered branches and exposed roots, no leaves, dry cracked grey-brown bark with patches of dark moss, isolated dark fantasy battlefield environment prop, centered, plain background"),
    "scenery_pine_snow": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single tall snow-covered pine tree, layered dark green needle boughs heavily laden with thick white snow, frosted brown trunk, slight lean, isolated dark fantasy winter forest prop, centered, plain background"),
    # ---- 12-27: 第 2 关风松 / 第 6 关哨塔 / 4 关城市废墟石狮障碍 ----
    "scenery_mountain_pine": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single windswept ancient mountain pine tree, twisted weathered dark-brown trunk leaning to one side, layered flattened canopies of dark-green needles swept by the wind, exposed roots gripping a mossy rock, isolated dark fantasy mountain tree, centered, plain background"),
    "scenery_watchtower": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single tall wooden military watchtower, dark weathered timber posts and cross braces, a railed platform near the top under a small tattered thatched canopy, an iron fire brazier burning on the platform edge, a rough ladder leaning against the frame, tattered dark red pennant, dark fantasy war camp watchtower, standing upright, centered, plain background"),
    "wall_segment": dict(kind="text", model="3.0", gen="LowPoly", face=10000,
        prompt="A single straight modular section of ancient Chinese fortress wall, weathered grey stone brick masonry, crenellated battlements along the top, a narrow vertical arrow slit in the center of the wall face, slightly battered base with moss and cracks, one missing stone at the top edge, game tile piece designed to connect end to end, centered, facing forward, plain background"),
    "prop_statue": dict(kind="text", model="3.0", gen="LowPoly", face=10000,
        prompt="A single weathered ancient Chinese guardian lion statue sitting on a cracked rectangular stone pedestal, worn chipped carved details, one broken ear and chipped paw, patches of dark moss and soot, dark fantasy palace guardian statue prop, centered, plain background"),
    # ---- 12-28: 风术士飘带 / 近战兵圆盾 / 剑客披帛 / 第 1 关烽火台 / 第 9 关牌坊 ----
    "wind_ribbons": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single flowing pair of long teal-green silk wind ribbons with gold embroidered ends, slim wavy streamers drifting in the wind, front view, isolated floating garment accessory asset, no person, no body, plain background"),
    "shield_soldier": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single round wooden warrior shield with a riveted dark iron rim and iron boss, worn red painted surface with a black war emblem, scratched planks and battle marks, front view, isolated shield asset, plain background"),
    "sash_swordsman": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single flowing pale-blue and white silk shoulder sash garment with gold cloud embroidery, long wide ribbon tails hanging down the back from the shoulders, front view, isolated floating garment accessory asset, no person, no body, plain background"),
    "scenery_beacon": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ancient Chinese beacon fire tower, square weathered grey stone masonry tower with a stepped base and battlements, a wide round iron fire basket on top burning with bright orange flames and glowing embers, scorch marks and soot stains, tattered dark red pennant hanging down the wall, dark fantasy frontier watchtower landmark, standing upright, centered, facing forward, plain background"),
    "scenery_paifang": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ornate ancient Chinese ceremonial archway, two tall dark red lacquered wooden pillars on carved stone bases, three-tier upturned blue-grey tiled roofs with gold ridge ornaments, a golden plaque in the center, small warm glowing red lanterns hanging from the eaves, weathered paint and moss, dark fantasy inner city gateway landmark, centered, facing forward, plain background"),
    # ---- 12-30: 第 10 关盘龙柱 / 第 6·8 关攻城投石车 / 第 4·6·8 关兵器架 / 第 9·4 关青铜大鼎 / 第 5 关冰晶簇 ----
    "scenery_dragon_pillar": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single tall ancient Chinese dragon pillar, carved grey stone column with a coiling golden-bronze dragon wrapping around it, ornate cloud-carved stone capital and square pedestal base, weathered dark fantasy palace pillar, standing upright, centered, facing forward, plain background"),
    "scenery_catapult": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ancient Chinese trebuchet siege catapult, heavy dark timber frame with cross beams and diagonal braces, long throwing arm with a wooden bucket sling at one end and a counterweight box at the other, iron fittings, coiled ropes, weathered wood and battle damage, on a low wooden platform, dark fantasy war engine, centered, plain background"),
    "scenery_weapon_rack": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ancient Chinese wooden weapon rack, sturdy dark timber frame on two carved feet holding a row of upright polearms, halberds and spears and one sword, worn iron blades and tattered red tassels, scratches and dust, dark fantasy war camp armory stand, centered, facing forward, plain background"),
    "scenery_bronze_ding": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single massive ancient Chinese bronze tripod cauldron, round heavy bronze vessel with three thick curved legs and two upright loop handles, ornate relief patterns and green patina, glowing embers and ash inside, weathered dark fantasy palace incense burner, centered, plain background"),
    "scenery_ice_crystal": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single cluster of jagged translucent blue-white ice crystal shards, sharp hexagonal crystal spires of different heights rising from a snow-covered broken rock base, frost and deep cracks, icy cyan glow, dark fantasy frozen pass prop, centered, plain background"),
    # ---- 12-31: 统帅方天画戟 / 统帅披风 / 第 7 关赤岩孤峰 / 第 2 关石灯笼 ----
    "glaive_general": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single menacing ancient Chinese general's halberd glaive, long dark iron shaft with gold dragon fittings, heavy curved crescent blade with a spear tip at the top flanked by two crescent side blades, crimson tassel below the blade, weathered battle steel, displayed upright and isolated, game weapon asset, no hands, no person, plain background"),
    "cape_general": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single majestic warlord general's long flowing cape, blackened crimson cloth with golden dragon embroidery along the hem and heavy gold shoulder clasps, wide at the shoulders and tapering down, hanging naturally from the shoulders down the back, front view, isolated garment asset, no person, no body, plain background"),
    "scenery_crimson_spire": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single towering red sandstone rock spire from Danxia landform, layered wind-eroded crimson and orange cliffs with horizontal striations and deep vertical cracks, flat weathered top with a few dry shrubs clinging, warm sunlit red stone, dark fantasy canyon landmark, standing upright, centered, plain background"),
    "scenery_stone_lantern": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ancient Chinese stone lantern, carved grey granite pedestal with lotus base, square lamp chamber with warm glowing amber light inside carved lattice windows, curved stone roof with upturned eaves and a small finial, patches of moss and weathering cracks, dark fantasy shrine lantern, standing upright, centered, facing forward, plain background"),
    # ---- 3D backdrop landmarks (12-25): level_002 wind shrine ----
    "scenery_shrine": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single small ancient mountain wind shrine, weathered grey stone base with short mossy steps, aged dark timber columns, sweeping upturned blue-grey tiled roof with ornate ridge and gold finial, small bronze wind bells and faded paper wind ribbons hanging from the eaves, moss and weather stains, dark fantasy shrine landmark, centered, facing forward, plain background"),
    "scenery_bridge_arch": dict(kind="text", model="3.1", face=16000, pbr=True,
        prompt="A single ancient Chinese stone arch bridge asset, one intact high semicircular arch built from weathered grey granite blocks, carved stone balustrade with worn posts along the curved deck, ragged broken masonry at both ends, hanging moss and deep cracks, isolated dark fantasy bridge model, centered, plain background"),
}

# The crate test was submitted manually before this registry existed.
PRESET = {"crate": {"jobId": "1525429387142422528", "status": "RUN", "submittedAt": "2026-12-18T17:13:00+08:00"}}


def record_path(job_id):
    return os.path.join(JOBS_DIR, job_id + ".json")


def load_record(job_id):
    if os.path.exists(record_path(job_id)):
        with open(record_path(job_id)) as f:
            return json.load(f)
    return None


def save_record(job_id, rec):
    with open(record_path(job_id), "w") as f:
        json.dump(rec, f, ensure_ascii=False, indent=2)


def run_script(args):
    # 经 gen_client.py 启动官方脚本：在部分网络下为 requests 固定 TLS 1.2，避免握手被重置。
    proc = subprocess.run([PY, GEN_CLIENT, SCRIPT] + args, capture_output=True, text=True)
    out = proc.stdout.strip()
    try:
        data = json.loads(out) if out else {}
    except json.JSONDecodeError:
        data = {"raw_stdout": out}
    return proc.returncode, data, proc.stderr


def cmd_list(_args):
    for name, spec in JOBS.items():
        rec = load_record(name) or {}
        print(f"{name:15s} model={spec['model']} face={spec['face']:>6} {spec.get('gen','Normal'):9s} status={rec.get('status','-'):10s} job={rec.get('jobId','-')}")


def cmd_submit(args):
    names = args.ids or list(JOBS)
    for name in names:
        spec = JOBS[name]
        if name in PRESET:
            if not load_record(name):
                save_record(name, {"name": name, "spec": spec, **PRESET[name]})
            print(f"{name}: already submitted ({load_record(name)['jobId']})")
            continue
        cmd = ["3d"]
        cmd += ["--model", spec["model"], "--no-poll", "--token", args.token]
        if spec.get("image"):
            # 混元接口不允许 prompt 与参考图同时提交：参考图本身就是生成依据。
            with open(os.path.join(HERE, spec["image"]), "rb") as f:
                raw = f.read()
            cmd += ["--image-base64", base64.b64encode(raw).decode()]
        elif spec.get("prompt"):
            cmd.append(spec["prompt"])
        if spec.get("face"):
            cmd += ["--face-count", str(spec["face"])]
        if spec.get("gen"):
            cmd += ["--generate-type", spec["gen"]]
        if spec.get("pbr"):
            cmd += ["--enable-pbr"]
        code, data, err = run_script(cmd)
        if code != 0 or not data.get("job_id"):
            print(f"{name}: SUBMIT FAILED code={code} {json.dumps(data, ensure_ascii=False)[:400]} {err[-200:] if err else ''}")
            continue
        rec = {"name": name, "spec": spec, "jobId": data["job_id"], "status": "SUBMITTED"}
        save_record(name, rec)
        print(f"{name}: submitted job {data['job_id']}")


def _download_context():
    context = ssl.create_default_context()
    context.maximum_version = ssl.TLSVersion.TLSv1_2
    return context


def download(url, dest):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=180, context=_download_context()) as resp, open(dest, "wb") as out:
        while True:
            chunk = resp.read(1 << 16)
            if not chunk:
                break
            out.write(chunk)
    return os.path.getsize(dest)


def collect_files(data):
    """Find downloadable model/preview URLs in a status response."""
    files = []
    def visit(value, key=""):
        if isinstance(value, dict):
            for k, v in value.items():
                visit(v, k)
        elif isinstance(value, list):
            for item in value:
                visit(item, key)
        elif isinstance(value, str) and value.startswith("http"):
            files.append((key, value))
    visit(data)
    return files


def cmd_poll(args):
    names = args.ids or list(JOBS)
    if args.ids == ["all"]:
        names = list(JOBS)
    for name in names:
        rec = load_record(name)
        if not rec:
            if name in PRESET:
                rec = {"name": name, "spec": JOBS[name], **PRESET[name]}
                save_record(name, rec)
            else:
                print(f"{name}: not submitted")
                continue
        if rec.get("status") == "DONE":
            print(f"{name}: already DONE ({rec.get('files', [])})")
            continue
        code, data, err = run_script(["status", rec["jobId"], "--type", "3d", "--token", args.token])
        status = data.get("status") or "UNKNOWN"
        raw = data.get("raw_result") or data
        if isinstance(raw, dict):
            # Nested status codes sometimes arrive as numbers.
            job_status = raw.get("Status") or raw.get("JobStatusCode")
        else:
            job_status = None
        if code != 0:
            print(f"{name}: poll error {json.dumps(data, ensure_ascii=False)[:300]}")
            continue
        if status in ("DONE", "FAIL") or job_status in ("DONE", "FAIL", 5, 4, "5", "4"):
            if status == "FAIL" or job_status in ("FAIL", 4, "4"):
                rec["status"] = "FAIL"
                rec["error"] = data
                save_record(name, rec)
                print(f"{name}: FAILED {json.dumps(data, ensure_ascii=False)[:300]}")
                continue
            out_dir = os.path.join(RAW, name)
            os.makedirs(out_dir, exist_ok=True)
            saved = []
            for key, url in collect_files(data):
                ext = os.path.splitext(url.split("?")[0])[1].lower()
                if ext not in (".glb", ".gltf", ".obj", ".mtl", ".png", ".jpg", ".jpeg", ".webp", ".fbx", ".stl", ".usdz", ".zip"):
                    ext = ".bin"
                base = key.lower().replace("url", "").replace("_", "") or "file"
                dest = os.path.join(out_dir, f"{base}{ext}")
                n = 1
                while os.path.exists(dest) and os.path.getsize(dest) != 0:
                    if "_" in base:
                        root, num = base.rsplit("_", 1)
                        if num.isdigit():
                            base = f"{root}_{int(num)+1}"
                            dest = os.path.join(out_dir, f"{base}{ext}")
                            continue
                    dest = os.path.join(out_dir, f"{base}_{n}{ext}")
                    n += 1
                size = download(url, dest)
                saved.append({"key": key, "file": os.path.relpath(dest, HERE), "bytes": size})
            rec["status"] = "DONE"
            rec["files"] = saved
            rec["result"] = data
            save_record(name, rec)
            print(f"{name}: DONE -> {saved}")
        else:
            rec["status"] = str(status)
            rec["lastRaw"] = data
            save_record(name, rec)
            print(f"{name}: {status}")


PRIORITY = [
    # 12-31 已生成：决战统帅（Boss 身体）/ 方天画戟 / 统帅披风 / 第 7 关赤岩孤峰 / 第 2 关石灯笼（队列清空）
    "enemy_general", "glaive_general", "cape_general", "scenery_crimson_spire", "scenery_stone_lantern",
    # 12-30 已生成：第 10 关盘龙柱 / 攻城投石车 / 兵器架 / 青铜大鼎 / 冰晶簇（队列清空）
    "scenery_dragon_pillar", "scenery_catapult", "scenery_weapon_rack", "scenery_bronze_ding", "scenery_ice_crystal",
    # 12-28 已生成：风术士披衣 / 近战兵圆盾 / 剑客披帛 / 第 1 关烽火台 / 第 9 关内城牌坊（队列清空）
    "wind_ribbons", "shield_soldier", "sash_swordsman", "scenery_beacon", "scenery_paifang",
    # 12-27 已生成：雪松（12-26 顺延）+ 第 2 关风松 + 第 6 关哨塔 + 棋盘城墙段 + 城市废墟石狮障碍（队列清空）
    "scenery_pine_snow", "scenery_mountain_pine", "scenery_watchtower", "wall_segment", "prop_statue",
    # 12-26 已生成：断桥重做（L3）+ 第 5 关冰封守卫像 + 第 4 关战鼓 + 枯树（L1/L7）
    "scenery_bridge_arch", "scenery_frost_guardian", "scenery_war_drum", "scenery_dead_tree",
    # 12-25 已生成：棋盘地形 3D 道具（陷阱 / 火堆 / 巨石）+ 第 2 关神龛
    "prop_trap", "prop_pyre", "prop_boulder", "scenery_shrine",
    # 12-24 生成的第 7~10 关 3D 背景地标（已完成）
    "spike_barricade", "castle_gate", "pavilion", "throne", "lantern_post",
    # 12-23 生成的第 2~6 关 3D 背景地标（已完成）
    "prayer_pole", "brazier_pillar", "gate_tower", "ice_obelisk", "war_tent",
    # 12-22 生成的第一关 3D 背景地标（已完成）
    "scenery_stele", "scenery_banner",
    # 12-21 补充的武器与服饰（已完成）
    "bow_archer", "sword_enemy",
    "cape_lancer", "cape_fire", "shield_heavy", "ice_wings", "quiver_archer", "wall_block",
    # 已完成（tick 会自动跳过）
    "staff_fire", "staff_wind", "staff_ice", "spear_lancer", "mace_heavy",
    "swordsman", "ice_mage", "fire_mage", "wind_mage", "lancer",
    "enemy_soldier", "enemy_heavy", "enemy_archer", "sword_hero", "crate",
]


def cmd_tick(args):
    """Poll active jobs; when a slot is free submit the next pending job (max 2 active)."""
    active = []
    for name in PRIORITY:
        rec = load_record(name)
        if rec and rec.get("status") == "DONE":
            continue
        if rec and rec.get("status") == "FAIL":
            continue
        if rec and rec.get("jobId"):
            active.append(name)
    if active:
        cmd_poll(active + ["--token", args.token] if False else active, args) if False else None
    # poll each active
    ns = argparse.Namespace(ids=active, token=args.token)
    if active:
        cmd_poll(ns)
    # recount active
    running = 0
    for name in PRIORITY:
        rec = load_record(name)
        if rec and rec.get("jobId") and rec.get("status") not in ("DONE", "FAIL"):
            running += 1
    for name in PRIORITY:
        if running >= 2:
            break
        rec = load_record(name)
        if rec and rec.get("status") in ("DONE", "FAIL"):
            continue
        if rec and rec.get("jobId"):
            continue
        ns = argparse.Namespace(ids=[name], token=args.token)
        cmd_submit(ns)
        rec = load_record(name)
        if rec and rec.get("jobId"):
            running += 1
        else:
            break


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("list", "submit", "poll", "tick"):
        p = sub.add_parser(name)
        p.add_argument("ids", nargs="*")
        p.add_argument("--token", default=os.environ.get("GEN_TOKEN", ""))
    args = ap.parse_args()
    if args.cmd == "list":
        cmd_list(args)
    elif args.cmd == "submit":
        cmd_submit(args)
    elif args.cmd == "tick":
        cmd_tick(args)
    else:
        cmd_poll(args)


if __name__ == "__main__":
    main()
