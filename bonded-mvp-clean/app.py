#!/usr/bin/env python3
import json
import os
import secrets
import sqlite3
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
DB_PATH = ROOT / "data" / "bonded.sqlite3"
HOST = os.environ.get("HOST", "0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
PORT = int(os.environ.get("PORT", "8000"))
SESSIONS = {}


def connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def rows(cursor):
    return [dict(row) for row in cursor.fetchall()]


def one(cursor):
    row = cursor.fetchone()
    return dict(row) if row else None


def init_db():
    with connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT NOT NULL,
              email TEXT NOT NULL UNIQUE,
              password TEXT NOT NULL,
              role TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS profiles (
              user_id INTEGER PRIMARY KEY,
              living TEXT NOT NULL,
              household TEXT NOT NULL,
              activity TEXT NOT NULL,
              experience TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS dogs (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT NOT NULL,
              age TEXT NOT NULL,
              breed TEXT NOT NULL,
              size TEXT NOT NULL,
              energy TEXT NOT NULL,
              kids INTEGER NOT NULL,
              dogs INTEGER NOT NULL,
              trained INTEGER NOT NULL,
              urgent INTEGER NOT NULL,
              days_waiting INTEGER NOT NULL,
              views INTEGER NOT NULL,
              image TEXT NOT NULL,
              about TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS favorites (
              user_id INTEGER NOT NULL,
              dog_id INTEGER NOT NULL,
              PRIMARY KEY (user_id, dog_id)
            );

            CREATE TABLE IF NOT EXISTS applications (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              user_id INTEGER NOT NULL,
              dog_id INTEGER NOT NULL,
              status TEXT NOT NULL,
              next_step TEXT NOT NULL,
              created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS messages (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              application_id INTEGER NOT NULL,
              sender TEXT NOT NULL,
              body TEXT NOT NULL,
              created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            """
        )
        count = conn.execute("SELECT COUNT(*) AS count FROM users").fetchone()["count"]
        if count:
            return

        conn.executemany(
            "INSERT INTO users(name, email, password, role) VALUES (?, ?, ?, ?)",
            [
                ("Reese Demo", "reese@example.com", "bonded-demo", "adopter"),
                ("Denver Animal Shelter", "shelter@example.org", "bonded-demo", "shelter"),
            ],
        )
        conn.execute(
            "INSERT INTO profiles(user_id, living, household, activity, experience) VALUES (1, ?, ?, ?, ?)",
            ("Apartment", "Kids and dogs", "Daily walks", "Some dog experience"),
        )
        conn.executemany(
            """
            INSERT INTO dogs(name, age, breed, size, energy, kids, dogs, trained, urgent, days_waiting, views, image, about)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                ("Milo", "3 yr", "Golden Retriever mix", "Large", "Medium", 1, 1, 1, 0, 18, 126, "milo-clean.png", "Milo is affectionate, gentle, and happiest after a walk and a couch nap."),
                ("Luna", "2 yr", "Hound mix", "Medium", "High", 1, 1, 1, 0, 34, 88, "milo-clean.png", "Luna is smart, goofy, and loves scent games."),
                ("Daisy", "1 yr", "Terrier mix", "Small", "Medium", 1, 0, 1, 0, 12, 73, "milo-clean.png", "Daisy is bright, curious, and learning fast."),
                ("Rocky", "4 yr", "Collie mix", "Medium", "High", 0, 1, 0, 1, 47, 31, "milo-clean.png", "Rocky needs an active home and patient introductions."),
            ],
        )
        conn.executemany("INSERT INTO favorites(user_id, dog_id) VALUES (?, ?)", [(1, 1), (1, 2)])


def score(profile, dog):
    value = 74
    if profile and profile["activity"] == "Daily walks" and dog["energy"] == "Medium":
        value += 12
    if profile and profile["living"] == "Apartment" and dog["size"] in ("Small", "Medium"):
        value += 5
    if profile and "Kids" in profile["household"] and dog["kids"]:
        value += 5
    if profile and "dogs" in profile["household"].lower() and dog["dogs"]:
        value += 4
    if dog["trained"]:
        value += 4
    return min(value, 98)


def dog_json(conn, dog, user_id=None):
    profile = one(conn.execute("SELECT * FROM profiles WHERE user_id = ?", (user_id,))) if user_id else None
    favorite = False
    if user_id:
        favorite = bool(one(conn.execute("SELECT 1 FROM favorites WHERE user_id = ? AND dog_id = ?", (user_id, dog["id"]))))
    item = dict(dog)
    item["match"] = score(profile, dog)
    item["favorite"] = favorite
    item["image_url"] = f"/assets/{dog['image']}"
    return item


class App(BaseHTTPRequestHandler):
    def log_message(self, *_):
        return

    def json(self, status, payload, set_cookie=None):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        if set_cookie:
            self.send_header("Set-Cookie", set_cookie)
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        length = int(self.headers.get("Content-Length", "0"))
        return json.loads(self.rfile.read(length).decode()) if length else {}

    def current_user(self):
        jar = cookies.SimpleCookie(self.headers.get("Cookie", ""))
        token = jar.get("bonded_session")
        user_id = SESSIONS.get(token.value) if token else None
        if not user_id:
            return None
        with connect() as conn:
            return one(conn.execute("SELECT id, name, email, role FROM users WHERE id = ?", (user_id,)))

    def require(self, role=None):
        user = self.current_user()
        if not user:
            self.json(401, {"error": "Please log in"})
            return None
        if role and user["role"] != role:
            self.json(403, {"error": f"{role} account required"})
            return None
        return user

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            return self.get_api(parsed.path, parse_qs(parsed.query))
        return self.static(parsed.path)

    def do_POST(self):
        if self.path.startswith("/api/"):
            return self.post_api(urlparse(self.path).path)
        self.send_error(404)

    def do_PUT(self):
        if self.path.startswith("/api/"):
            return self.put_api(urlparse(self.path).path)
        self.send_error(404)

    def static(self, route):
        if route == "/":
            route = "/index.html"
        path = (STATIC / route.lstrip("/")).resolve()
        if not str(path).startswith(str(STATIC.resolve())) or not path.exists():
            self.send_error(404)
            return
        content_types = {".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".png": "image/png"}
        data = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_types.get(path.suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def get_api(self, route, query):
        user = self.current_user()
        with connect() as conn:
            if route == "/api/me":
                profile = one(conn.execute("SELECT * FROM profiles WHERE user_id = ?", (user["id"],))) if user and user["role"] == "adopter" else None
                return self.json(200, {"user": user, "profile": profile})

            if route == "/api/dogs":
                dogs = rows(conn.execute("SELECT * FROM dogs ORDER BY id"))
                return self.json(200, {"dogs": [dog_json(conn, dog, user["id"] if user else None) for dog in dogs]})

            if route == "/api/favorites":
                user = self.require("adopter")
                if not user:
                    return
                dogs = rows(conn.execute("SELECT d.* FROM dogs d JOIN favorites f ON f.dog_id = d.id WHERE f.user_id = ?", (user["id"],)))
                return self.json(200, {"dogs": [dog_json(conn, dog, user["id"]) for dog in dogs]})

            if route == "/api/applications":
                user = self.require()
                if not user:
                    return
                if user["role"] == "adopter":
                    apps = rows(conn.execute(
                        """
                        SELECT a.*, d.name AS dog_name, d.image AS dog_image
                        FROM applications a JOIN dogs d ON d.id = a.dog_id
                        WHERE a.user_id = ? ORDER BY a.id DESC
                        """,
                        (user["id"],),
                    ))
                else:
                    apps = rows(conn.execute(
                        """
                        SELECT a.*, d.name AS dog_name, d.image AS dog_image, u.name AS adopter_name
                        FROM applications a
                        JOIN dogs d ON d.id = a.dog_id
                        JOIN users u ON u.id = a.user_id
                        ORDER BY a.id DESC
                        """
                    ))
                return self.json(200, {"applications": apps})

            if route == "/api/shelter":
                user = self.require("shelter")
                if not user:
                    return
                dogs = rows(conn.execute("SELECT * FROM dogs ORDER BY urgent DESC, days_waiting DESC"))
                apps = rows(conn.execute(
                    """
                    SELECT a.*, d.name AS dog_name, d.image AS dog_image, u.name AS adopter_name
                    FROM applications a
                    JOIN dogs d ON d.id = a.dog_id
                    JOIN users u ON u.id = a.user_id
                    ORDER BY a.id DESC
                    """
                ))
                attention = [dog for dog in dogs if dog["urgent"] or dog["days_waiting"] > 30 or dog["views"] < 40]
                return self.json(200, {
                    "metrics": {"dogs": len(dogs), "adopters": 42, "applications": len(apps), "adoptions": 0},
                    "dogs": dogs,
                    "applications": apps,
                    "attention": attention,
                })

            if route == "/api/messages":
                app_id = query.get("application_id", [""])[0]
                messages = rows(conn.execute("SELECT * FROM messages WHERE application_id = ? ORDER BY id", (app_id,)))
                return self.json(200, {"messages": messages})

        self.json(404, {"error": "Not found"})

    def post_api(self, route):
        data = self.body()
        with connect() as conn:
            if route == "/api/login":
                user = one(conn.execute("SELECT id, name, email, role FROM users WHERE email = ? AND password = ? AND role = ?", (data.get("email"), data.get("password"), data.get("role"))))
                if not user:
                    return self.json(401, {"error": "Invalid demo login"})
                token = secrets.token_urlsafe(32)
                SESSIONS[token] = user["id"]
                return self.json(200, {"user": user}, f"bonded_session={token}; Path=/; SameSite=Lax; HttpOnly")

            if route == "/api/logout":
                return self.json(200, {"ok": True}, "bonded_session=; Path=/; Max-Age=0")

            if route == "/api/favorites":
                user = self.require("adopter")
                if not user:
                    return
                conn.execute("INSERT OR IGNORE INTO favorites(user_id, dog_id) VALUES (?, ?)", (user["id"], data.get("dog_id")))
                return self.json(200, {"ok": True})

            if route == "/api/applications":
                user = self.require("adopter")
                if not user:
                    return
                dog_id = data.get("dog_id")
                existing = one(conn.execute("SELECT id FROM applications WHERE user_id = ? AND dog_id = ?", (user["id"], dog_id)))
                if existing:
                    return self.json(200, {"id": existing["id"]})
                conn.execute("INSERT INTO applications(user_id, dog_id, status, next_step) VALUES (?, ?, ?, ?)", (user["id"], dog_id, "Under review", "Shelter review in progress"))
                app_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
                conn.execute("INSERT INTO messages(application_id, sender, body) VALUES (?, ?, ?)", (app_id, "shelter", "Thanks for applying. We are reviewing your application."))
                return self.json(200, {"id": app_id})

            if route == "/api/messages":
                user = self.require()
                if not user:
                    return
                conn.execute("INSERT INTO messages(application_id, sender, body) VALUES (?, ?, ?)", (data.get("application_id"), user["role"], data.get("body", "")))
                return self.json(200, {"ok": True})

            if route == "/api/dogs":
                user = self.require("shelter")
                if not user:
                    return
                conn.execute(
                    "INSERT INTO dogs(name, age, breed, size, energy, kids, dogs, trained, urgent, days_waiting, views, image, about) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (data.get("name", "New dog"), "2 yr", data.get("breed", "Mixed breed"), "Medium", "Medium", 1, 1, 1, 0, 0, 0, "milo-clean.png", data.get("about", "Ready for a loving home.")),
                )
                return self.json(200, {"ok": True})

        self.json(404, {"error": "Not found"})

    def put_api(self, route):
        data = self.body()
        with connect() as conn:
            if route == "/api/profile":
                user = self.require("adopter")
                if not user:
                    return
                conn.execute(
                    "UPDATE profiles SET living = ?, household = ?, activity = ?, experience = ? WHERE user_id = ?",
                    (data.get("living"), data.get("household"), data.get("activity"), data.get("experience"), user["id"]),
                )
                return self.json(200, {"ok": True})
        self.json(404, {"error": "Not found"})


if __name__ == "__main__":
    init_db()
    print(f"Bonded clean MVP running at http://{HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), App).serve_forever()
