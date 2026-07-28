#!/usr/bin/env python3
"""Đậu Ánh AI Master Branded Photo - app web.
Chay local: python app.py  (hoac double-click start.bat)
  - Tren may tinh nay:            http://127.0.0.1:5000
  - Tren dien thoai (cung WiFi):  dia chi LAN app tu in ra khi khoi dong.

Chay tren hosting (vd Render): dat cac bien moi truong ANTHROPIC_API_KEY,
ACCESS_CODE (tuy chon), SECRET_KEY (tuy chon) trong dashboard cua host - xem
render.yaml.
"""
import datetime
import io
import json
import os
import secrets
import socket
import sys
import threading
import urllib.error
import urllib.request
import webbrowser
from collections import defaultdict
from pathlib import Path

# Dam bao thu muc chua app.py luon co trong sys.path, phong khi chay bang mot
# ban Python "embeddable"/portable khong tu dong them thu muc script vao path.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from flask import Flask, jsonify, render_template, request, send_file, session

import branded_overlay as bo

BASE_DIR = Path(__file__).resolve().parent
app = Flask(__name__)
# Luon doc lai template moi nhat tu dia - tranh giao dien "cu" bi ket lai trong
# bo nho khi server chay lien tuc qua nhieu lan sua code.
app.config["TEMPLATES_AUTO_RELOAD"] = True
CONFIG_PATH = BASE_DIR / "config.json"
DEFAULT_PORT = 5000
DAILY_AI_LIMIT = int(os.environ.get("DAILY_AI_LIMIT", "30"))
IS_HOSTED = bool(os.environ.get("RENDER") or os.environ.get("IS_HOSTED"))

DEFAULT_MODEL = "claude-haiku-4-5-20251001"

SYSTEM_PROMPT = """Ban la bien tap vien headline cho thuong hieu content "AI 5 phut / Phong Menly".
Tu 1 doan noi dung (caption, bai viet, script) nguoi dung dua vao, hay rut ra:
1. "headline": 1 cau NGAN GON toi da 9 tu, giu dung y va so lieu quan trong nhat cua bai, viet
   tu nhien bang tieng Viet co dau, KHONG dat trong ngoac kep, khong markdown.
2. "keyword": DUNG 1 cum tu (1-4 tu) LAY NGUYEN VAN tu chinh trong chuoi "headline" ban vua viet o
   tren (phai la substring chinh xac, khong doi chu, khong doi dau cau) de highlight mau neon.
   Uu tien chon so lieu cu the (tien, %, thoi gian, so luong) neu co; neu khong co so lieu thi chon
   cum dong tu + tinh tu manh nhat.
Thu tu uu tien khi chon y cho headline: (1) cau co SO LIEU cu the trong bai, (2) cau mo dau/hook,
(3) cau dung ket bai hoc, (4) neu khong co gi noi bat thi rut gon y chinh cua bai.
CHI tra loi bang 1 doi tuong JSON hop le, khong giai thich gi them, dung dinh dang:
{"headline": "...", "keyword": "..."}"""


# ---------- Config (file cho may local, bien moi truong cho hosting) ----------
def load_config() -> dict:
    if CONFIG_PATH.exists():
        try:
            return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_config(cfg: dict) -> None:
    CONFIG_PATH.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")


def _load_or_create_secret_key() -> str:
    env_key = os.environ.get("SECRET_KEY")
    if env_key:
        return env_key
    cfg = load_config()
    if cfg.get("secret_key"):
        return cfg["secret_key"]
    new_key = secrets.token_hex(32)
    cfg["secret_key"] = new_key
    save_config(cfg)
    return new_key


app.secret_key = _load_or_create_secret_key()


def key_managed_by_host() -> bool:
    """True neu API key da duoc chu app cau hinh san qua bien moi truong khi
    hosting - nguoi dung thu khong duoc/khong can nhap key cua rieng ho."""
    return bool(os.environ.get("ANTHROPIC_API_KEY"))


def get_api_key() -> str:
    return os.environ.get("ANTHROPIC_API_KEY") or load_config().get("api_key") or ""


def get_access_code() -> str:
    return (os.environ.get("ACCESS_CODE") or load_config().get("access_code") or "").strip()


def get_badge_default() -> str:
    return load_config().get("badge_text") or bo.DEFAULT_BADGE_TEXT


def is_unlocked() -> bool:
    required = get_access_code()
    if not required:
        return True
    return bool(session.get("unlocked"))


# ---------- Rate limit nhe cho endpoint goi AI (chi ap dung khi co ACCESS_CODE,
# tuc la dang mo cho nhieu nguoi dung thu qua Internet) ----------
_rate_state = defaultdict(lambda: {"date": None, "count": 0})


def _client_ip() -> str:
    forwarded = request.headers.get("X-Forwarded-For", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.remote_addr or "unknown"


def check_rate_limit() -> bool:
    if not get_access_code():
        return True  # dang chay rieng tu (khong co ma truy cap) -> khong gioi han
    ip = _client_ip()
    today = datetime.date.today().isoformat()
    entry = _rate_state[ip]
    if entry["date"] != today:
        entry["date"] = today
        entry["count"] = 0
    if entry["count"] >= DAILY_AI_LIMIT:
        return False
    entry["count"] += 1
    return True


# ---------- Routes ----------
@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/unlock", methods=["POST"])
def unlock():
    required = get_access_code()
    if not required:
        session["unlocked"] = True
        return jsonify({"ok": True})
    data = request.get_json(force=True, silent=True) or {}
    code = (data.get("code") or "").strip()
    if code and code == required:
        session["unlocked"] = True
        return jsonify({"ok": True})
    return jsonify({"ok": False, "message": "Mã truy cập không đúng."}), 401


@app.route("/api/settings", methods=["GET"])
def get_settings():
    return jsonify(
        {
            "access_required": bool(get_access_code()),
            "unlocked": is_unlocked(),
            "has_api_key": bool(get_api_key()),
            "key_managed_by_host": key_managed_by_host(),
            "badge_text": get_badge_default(),
        }
    )


@app.route("/api/settings", methods=["POST"])
def set_settings():
    if not is_unlocked():
        return jsonify({"error": "locked", "message": "Cần nhập mã truy cập trước."}), 401
    data = request.get_json(force=True, silent=True) or {}
    cfg = load_config()
    if "api_key" in data and not key_managed_by_host():
        key = (data.get("api_key") or "").strip()
        if key:
            cfg["api_key"] = key
        elif data.get("clear_api_key"):
            cfg.pop("api_key", None)
    if "badge_text" in data:
        cfg["badge_text"] = (data.get("badge_text") or "").strip()
    save_config(cfg)
    return jsonify({"ok": True, "has_api_key": bool(get_api_key())})


def call_claude(api_key: str, content: str, model: str = DEFAULT_MODEL) -> str:
    payload = {
        "model": model,
        "max_tokens": 300,
        "system": SYSTEM_PROMPT,
        "messages": [{"role": "user", "content": content[:6000]}],
    }
    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "content-type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    return "".join(block.get("text", "") for block in body.get("content", []) if block.get("type") == "text")


def _strip_code_fence(raw: str) -> str:
    raw = raw.strip()
    if raw.startswith("```"):
        raw = raw.strip("`")
        if "\n" in raw:
            raw = raw.split("\n", 1)[1]
    return raw.strip()


@app.route("/api/extract", methods=["POST"])
def extract():
    if not is_unlocked():
        return jsonify({"error": "locked", "message": "Cần nhập mã truy cập trước."}), 401

    data = request.get_json(force=True, silent=True) or {}
    content = (data.get("content") or "").strip()
    if not content:
        return jsonify({"error": "empty_content", "message": "Chua co noi dung de trich."}), 400

    api_key = get_api_key()
    if not api_key:
        return jsonify({"error": "missing_api_key", "message": "Chua cai API key trong phan Cai dat."}), 400

    if not check_rate_limit():
        return jsonify(
            {
                "error": "rate_limited",
                "message": f"Đã dùng hết {DAILY_AI_LIMIT} lượt AI miễn phí hôm nay. Thử lại vào ngày mai nhé.",
            }
        ), 429

    try:
        raw = call_claude(api_key, content)
        parsed = json.loads(_strip_code_fence(raw))
        headline = str(parsed.get("headline", "")).strip()
        keyword = str(parsed.get("keyword", "")).strip()
        if not headline:
            raise ValueError("empty headline")
        return jsonify({"headline": headline, "keyword": keyword})
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "ignore")
        try:
            detail_json = json.loads(detail)
            message = detail_json.get("error", {}).get("message", detail)
        except Exception:
            message = detail
        return jsonify({"error": "api_error", "message": message[:400]}), 502
    except urllib.error.URLError as e:
        return jsonify({"error": "network_error", "message": f"Khong ket noi duoc toi Claude API: {e}"}), 502
    except Exception as e:
        return jsonify({"error": "parse_error", "message": f"AI tra ve khong dung dinh dang: {e}"}), 502


@app.route("/api/render", methods=["POST"])
def render_image():
    if not is_unlocked():
        return jsonify({"error": "locked", "message": "Cần nhập mã truy cập trước."}), 401

    if "photo" not in request.files:
        return jsonify({"error": "missing_photo", "message": "Chua co anh."}), 400
    headline = (request.form.get("headline") or "").strip()
    keyword = (request.form.get("keyword") or "").strip()
    badge = (request.form.get("badge") or "").strip() or bo.DEFAULT_BADGE_TEXT
    if not headline:
        return jsonify({"error": "missing_headline", "message": "Chua co headline."}), 400

    photo_bytes = request.files["photo"].read()
    try:
        markup = bo.build_markup(headline, keyword)
        jpeg_bytes = bo.render_bytes(photo_bytes, markup, badge)
    except Exception as e:
        return jsonify({"error": "render_error", "message": f"Khong tao duoc anh: {e}"}), 500

    return send_file(
        io.BytesIO(jpeg_bytes),
        mimetype="image/jpeg",
        as_attachment=False,
        download_name="phong-branded-photo.jpg",
    )


@app.errorhandler(413)
def too_large(_e):
    return jsonify({"error": "too_large", "message": "Ảnh quá lớn (giới hạn 15MB)."}), 413


app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024


def _lan_ip() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


def _open_browser(port: int):
    try:
        webbrowser.open(f"http://127.0.0.1:{port}")
    except Exception:
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", DEFAULT_PORT))

    if IS_HOSTED:
        print("=" * 56)
        print(" Dau Anh AI Master Branded Photo App - hosted mode")
        print(f"  - Dang lang nghe tren port {port}")
        print(f"  - Access code: {'BAT (co gioi han ' + str(DAILY_AI_LIMIT) + ' luot AI/ngay/nguoi)' if get_access_code() else 'TAT'}")
        print("=" * 56)
    else:
        ip = _lan_ip()
        print("=" * 56)
        print(" Dau Anh AI Master Branded Photo App da san sang!")
        print(f"  - Tren may tinh nay:            http://127.0.0.1:{port}")
        print(f"  - Tren dien thoai (cung WiFi):  http://{ip}:{port}")
        print("  (Nhan Ctrl+C trong cua so nay de tat app)")
        print("=" * 56)
        threading.Timer(1.2, _open_browser, args=(port,)).start()

    try:
        from waitress import serve

        serve(app, host="0.0.0.0", port=port)
    except ImportError:
        app.run(host="0.0.0.0", port=port, debug=False)
